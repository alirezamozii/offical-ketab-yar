import path from 'node:path';
import zlib from 'node:zlib';
import JSZip from 'jszip';
import { XMLParser } from 'fast-xml-parser';
import * as cheerio from 'cheerio';
import type { AnyNode, Element } from 'domhandler';
import type {
  BilingualItemType,
  InlineRun,
  ReaderBlock,
  ReaderPageMeta,
  TableSection,
} from './reader/types';
import { processEpubImage, sanitizeMediaFilename, type ProcessedEpubImage } from './epub-media';
import type { DominantColors } from './extract-colors';

// ---------------------------------------------------------------------------
// Security & Archive Limits
// ---------------------------------------------------------------------------

export const MAX_EPUB_FILE_BYTES = 100 * 1024 * 1024; // 100 MB
const MAX_ZIP_ENTRIES = 5000;
const MAX_SINGLE_ENTRY_BYTES = 30 * 1024 * 1024; // 30 MB
const MAX_TOTAL_UNCOMPRESSED_BYTES = 250 * 1024 * 1024; // 250 MB

// ---------------------------------------------------------------------------
// Public Types
// ---------------------------------------------------------------------------

export interface ZipEntry {
  path: string;
  uncompressedSize: number;
  getData: () => Buffer;
  getText: () => string;
}

export interface ExtractedAsset {
  filename: string;
  url: string;
  sourceHref: string;
  processed: ProcessedEpubImage;
}

export interface ParsedEpubChapter {
  order: number;
  title: string;
  titleFa: string;
  slug: string;
  startPage: number;
  endPage: number;
  wordCount: number;
  pageCount: number;
}

export interface ParsedEpubPage {
  pageNumber: number;
  chapterOrder: number;
  english: string;
  farsi: string;
  wordCount: number;
  paragraphCount: number;
  type: BilingualItemType;
  meta?: ReaderPageMeta;
}

export interface ParsedEpubStats {
  figures: number;
  diagrams: number;
  photos: number;
  tables: number;
  lists: number;
  quotes: number;
  callouts: number;
  footnotes: number;
  dividers: number;
}

export interface ParsedEpubResult {
  title: string;
  titleFa: string;
  slug: string;
  subtitle?: string;
  description: string;
  language: string;
  level: string;
  publisher?: string;
  publishedYear: number;
  isbn?: string;
  genres: string[];
  author: {
    name: string;
    nameFa: string;
    slug: string;
  };
  cover?: {
    sourceHref: string;
    url: string;
    blurhash: string;
    width: number;
    height: number;
    colors: DominantColors;
  };
  totalWords: number;
  totalPages: number;
  chapters: ParsedEpubChapter[];
  pages: ParsedEpubPage[];
  stats: ParsedEpubStats;
  assets?: ExtractedAsset[];
}

export interface ParseEpubRichOptions {
  /** Target approximate page count (used for calibration). */
  targetPageCount?: number;
  /** Target words per page when targetPageCount is not set. Defaults to 260. */
  wordsPerPage?: number;
  /** Public URL prefix for extracted images, e.g. "/uploads/books/atomic-habits". */
  mediaBaseUrl?: string;
  /** Optional book slug override (used in asset URLs). */
  slugOverride?: string;
  /** Optional hook to skip image pixel conversion (used by lightweight unit tests). */
  skipMediaProcessing?: boolean;
}

// ---------------------------------------------------------------------------
// Backward-compatible synchronous ZIP parser (hardened against truncation)
// ---------------------------------------------------------------------------

function buildZipEntry(
  fileName: string,
  compressionMethod: number,
  compressedData: Buffer,
  uncompressedSize: number,
): ZipEntry {
  const entry: ZipEntry = {
    path: fileName,
    uncompressedSize,
    getData: () => {
      if (compressionMethod === 0) return compressedData;
      if (compressionMethod === 8) {
        return zlib.inflateRawSync(compressedData, { maxOutputLength: MAX_SINGLE_ENTRY_BYTES });
      }
      throw new Error(`Unsupported compression method: ${compressionMethod}`);
    },
    getText: () => entry.getData().toString('utf8'),
  };
  return entry;
}

function registerZipEntry(entries: Map<string, ZipEntry>, fileName: string, entry: ZipEntry) {
  const norm = fileName.replace(/\\/g, '/');
  entries.set(fileName, entry);
  entries.set(norm, entry);
}

export function parseZipBuffer(buffer: Buffer): Map<string, ZipEntry> {
  const entries = new Map<string, ZipEntry>();
  if (!Buffer.isBuffer(buffer) || buffer.length < 22) {
    return entries;
  }

  // Prefer Central Directory via End of Central Directory (handles Data Descriptors)
  const minEocdOffset = Math.max(0, buffer.length - 65557);
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= minEocdOffset; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset >= 0) {
    const cdSize = buffer.readUInt32LE(eocdOffset + 12);
    const cdOffset = buffer.readUInt32LE(eocdOffset + 16);
    const cdEnd = Math.min(buffer.length, cdOffset + cdSize);
    let cursor = cdOffset;
    let count = 0;
    let totalUncompressed = 0;

    while (cursor >= 0 && cursor + 46 <= cdEnd && count < MAX_ZIP_ENTRIES) {
      if (buffer.readUInt32LE(cursor) !== 0x02014b50) break;
      const compressionMethod = buffer.readUInt16LE(cursor + 10);
      const compressedSize = buffer.readUInt32LE(cursor + 20);
      const uncompressedSize = buffer.readUInt32LE(cursor + 24);
      const fileNameLength = buffer.readUInt16LE(cursor + 28);
      const extraFieldLength = buffer.readUInt16LE(cursor + 30);
      const commentLength = buffer.readUInt16LE(cursor + 32);
      const localHeaderOffset = buffer.readUInt32LE(cursor + 42);

      const nameStart = cursor + 46;
      const nameEnd = nameStart + fileNameLength;
      if (nameEnd > cdEnd) break;

      if (
        uncompressedSize <= MAX_SINGLE_ENTRY_BYTES &&
        totalUncompressed + uncompressedSize <= MAX_TOTAL_UNCOMPRESSED_BYTES
      ) {
        const fileName = buffer.toString('utf8', nameStart, nameEnd);
        if (
          localHeaderOffset + 30 <= buffer.length &&
          buffer.readUInt32LE(localHeaderOffset) === 0x04034b50
        ) {
          const localNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
          const localExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
          const dataOffset = localHeaderOffset + 30 + localNameLen + localExtraLen;
          if (dataOffset <= buffer.length && dataOffset + compressedSize <= buffer.length) {
            const compressedData = buffer.subarray(dataOffset, dataOffset + compressedSize);
            registerZipEntry(
              entries,
              fileName,
              buildZipEntry(fileName, compressionMethod, compressedData, uncompressedSize),
            );
            totalUncompressed += uncompressedSize;
            count++;
          }
        }
      }

      cursor = nameEnd + extraFieldLength + commentLength;
    }

    if (entries.size > 0) return entries;
  }

  // Fallback: scan Local File Headers when Central Directory is missing/truncated
  let offset = 0;
  let count = 0;
  while (offset + 30 <= buffer.length && count < MAX_ZIP_ENTRIES) {
    if (buffer.readUInt32LE(offset) === 0x04034b50) {
      const compressionMethod = buffer.readUInt16LE(offset + 8);
      const compressedSize = buffer.readUInt32LE(offset + 18);
      const uncompressedSize = buffer.readUInt32LE(offset + 22);
      const fileNameLength = buffer.readUInt16LE(offset + 26);
      const extraFieldLength = buffer.readUInt16LE(offset + 28);

      const nameStart = offset + 30;
      const nameEnd = nameStart + fileNameLength;
      const dataOffset = nameEnd + extraFieldLength;
      const dataEnd = dataOffset + compressedSize;

      if (nameEnd > buffer.length || dataOffset > buffer.length || dataEnd > buffer.length) {
        break;
      }

      const fileName = buffer.toString('utf8', nameStart, nameEnd);
      const compressedData = buffer.subarray(dataOffset, dataEnd);
      registerZipEntry(
        entries,
        fileName,
        buildZipEntry(fileName, compressionMethod, compressedData, uncompressedSize),
      );
      count++;
      offset = dataEnd;
    } else {
      offset++;
    }
  }

  return entries;
}

// ---------------------------------------------------------------------------
// Helpers: Slugs, Paths, XML, Inline Text
// ---------------------------------------------------------------------------

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function asArray<T>(val: T | T[] | undefined | null): T[] {
  if (val === undefined || val === null) return [];
  return Array.isArray(val) ? val : [val];
}

function safeDecodeURIComponent(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function resolveZipPath(baseDir: string, rawHref: string): string {
  const withoutHash = rawHref.split('#')[0].split('?')[0];
  const decoded = safeDecodeURIComponent(withoutHash).replace(/\\/g, '/').trim();
  if (!decoded) return '';
  const combined = baseDir ? path.posix.join(baseDir, decoded) : path.posix.normalize(decoded);
  const clean = combined.replace(/^\/+/, '');
  if (clean.startsWith('..')) return '';
  return clean;
}

function extractTextFromXmlNode(node: unknown): string {
  if (node === null || node === undefined) return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node).trim();
  if (typeof node === 'object') {
    const rec = node as Record<string, unknown>;
    if (rec['#text'] !== undefined) return String(rec['#text']).trim();
  }
  return '';
}

/**
 * Expand XML self-closing non-void tags (e.g. `<span epub:type="pagebreak" .../>`,
 * `<a id="x"/>`) into explicit open/close pairs so Cheerio's forgiving HTML5
 * parser NEVER treats them as unclosed wrappers that swallow subsequent text!
 */
const VOID_HTML_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
  'image',
  'circle',
  'ellipse',
  'line',
  'path',
  'polygon',
  'polyline',
  'rect',
  'stop',
  'use',
]);

export function expandSelfClosingNonVoidTags(markup: string): string {
  return markup.replace(
    /<([a-zA-Z][\w:-]*)(\s[^<>]*?)?\s*\/>/g,
    (match, tagName: string, attrs = '') => {
      if (VOID_HTML_TAGS.has(tagName.toLowerCase())) return match;
      return `<${tagName}${attrs}></${tagName}>`;
    },
  );
}

function decodeHtmlToPlainText(raw: string): string {
  if (!raw) return '';
  let current = raw;
  // Run up to 2 passes to handle double-escaped OPF strings (e.g. &amp;lt;p&amp;gt;).
  for (let pass = 0; pass < 2; pass++) {
    const $ = cheerio.load(`<div>${expandSelfClosingNonVoidTags(current)}</div>`, { xmlMode: false });
    $('script, style').remove();
    $('br').replaceWith('\n');
    $('p, li, div, h1, h2, h3, h4, h5, h6').append('\n');
    const extracted = $('div')
      .first()
      .text()
      .replace(/\u00a0/g, ' ');
    if (extracted === current) break;
    current = extracted;
    if (!/<\/?[a-z][\s\S]*?>|&(?:lt|gt|amp|quot|apos|nbsp|#\d+|#x[\da-f]+);/i.test(current)) {
      break;
    }
  }
  return current
    .replace(/<[^>]*>/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function cleanMetadataPlainText(raw: string): string {
  if (!raw) return '';
  return decodeHtmlToPlainText(raw).replace(/\s+/g, ' ').trim();
}

function normalizeInlineWhitespace(text: string): string {
  return text.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ');
}

function compactText(text: string): string {
  return normalizeInlineWhitespace(text).trim();
}

function isSafeExternalHref(href: string): boolean {
  const trimmed = href.trim();
  if (!trimmed) return false;
  return /^https?:\/\//i.test(trimmed) || /^mailto:/i.test(trimmed);
}

function guessGenresFromText(title: string, description: string, subjects: string[]): string[] {
  const found = new Set<string>();
  for (const s of subjects) {
    const clean = s.trim();
    if (clean && clean.length <= 40) found.add(clean);
  }
  if (found.size > 0) return Array.from(found).slice(0, 5);

  const hay = `${title} ${description}`.toLowerCase();
  const rules: Array<[RegExp, string]> = [
    [/habit|self[- ]help|productiv|behavior|mindset|personal growth|motiv|discipline/, 'Self-Help'],
    [/psycholog|brain|dopamine|emotion|mental|cognitive/, 'Psychology'],
    [/business|startup|leader|manage|strateg|finance|econom|market/, 'Business'],
    [/philosoph|stoic|meaning|ethic/, 'Philosophy'],
    [/science|physic|biolog|neuro|research|data/, 'Science'],
    [/histor|war|civiliz|century|biograph/, 'History'],
    [/fantasy|magic|wizard|dragon/, 'Fantasy'],
    [/mystery|murder|detective|crime|thriller/, 'Mystery'],
    [/romance|love story/, 'Romance'],
  ];
  for (const [rx, label] of rules) {
    if (rx.test(hay)) found.add(label);
  }
  if (found.size === 0) found.add('Non-Fiction');
  return Array.from(found).slice(0, 4);
}

function inferReadingLevel(title: string, description: string, genres: string[]): string {
  const hay = `${title} ${description} ${genres.join(' ')}`.toLowerCase();
  if (/academic|quantum|treatise|critique|metaphysic|neurobiology/.test(hay)) return 'C1';
  if (/self-help|habits|business|psychology|practical|simple|easy/.test(hay)) return 'B2';
  if (/children|kids|beginner|graded/.test(hay)) return 'A2';
  return 'B2';
}

// ---------------------------------------------------------------------------
// OPF / Manifest / Spine / TOC Parsing
// ---------------------------------------------------------------------------

interface ManifestItem {
  id: string;
  href: string;
  resolvedPath: string;
  mediaType: string;
  properties: string;
}

interface TocEntry {
  href: string;
  resolvedPath: string;
  title: string;
}

interface ParsedOpf {
  opfDir: string;
  title: string;
  subtitle?: string;
  shortTitle: string;
  author: string;
  description: string;
  language: string;
  publisher?: string;
  publishedYear: number;
  isbn?: string;
  subjects: string[];
  coverHref?: string;
  coverResolvedPath?: string;
  manifestById: Map<string, ManifestItem>;
  manifestByPath: Map<string, ManifestItem>;
  spineItems: ManifestItem[];
  navItem?: ManifestItem;
  ncxItem?: ManifestItem;
  guideCoverPath?: string;
  guideStartPath?: string;
  guideTocPath?: string;
}

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  removeNSPrefix: false,
  parseTagValue: false,
  trimValues: true,
});

function parseOpfDocument(opfXml: string, opfPath: string): ParsedOpf {
  const doc = xmlParser.parse(opfXml);
  const pkg = doc?.package || doc?.['opf:package'] || {};
  const opfDirRaw = path.posix.dirname(opfPath.replace(/\\/g, '/'));
  const opfDir = opfDirRaw === '.' ? '' : opfDirRaw;

  const metadata = pkg.metadata || pkg['opf:metadata'] || {};

  // Title (+ optional subtitle refinement)
  const titles = asArray(metadata['dc:title']);
  let rawTitle = 'Untitled Book';
  let subtitle: string | undefined;
  const metas = asArray(metadata.meta);

  if (titles.length > 0) {
    rawTitle = cleanMetadataPlainText(extractTextFromXmlNode(titles[0])) || 'Untitled Book';
    if (titles.length > 1) {
      const second = cleanMetadataPlainText(extractTextFromXmlNode(titles[1]));
      if (second) subtitle = second;
    }
  }

  // Split "Title: Subtitle" cleanly for short slugs while keeping full title
  let shortTitle = rawTitle;
  if (!subtitle && rawTitle.includes(':')) {
    const [head, ...rest] = rawTitle.split(':');
    if (head.trim().length >= 3 && rest.join(':').trim().length >= 3) {
      shortTitle = head.trim();
      subtitle = rest.join(':').trim();
    }
  }

  // Creator / Author (prefer role="aut" when multiple exist)
  const creators = asArray(metadata['dc:creator']);
  let author = 'Unknown Author';
  if (creators.length > 0) {
    const autId = metas.find(
      (m) =>
        m &&
        typeof m === 'object' &&
        (m as Record<string, unknown>)['@_property'] === 'role' &&
        extractTextFromXmlNode(m) === 'aut',
    ) as Record<string, unknown> | undefined;
    const refId = autId?.['@_refines'] ? String(autId['@_refines']).replace(/^#/, '') : '';
    const matchedCreator = refId
      ? creators.find(
          (c) => c && typeof c === 'object' && (c as Record<string, unknown>)['@_id'] === refId,
        )
      : creators[0];
    author =
      cleanMetadataPlainText(extractTextFromXmlNode(matchedCreator || creators[0])) ||
      'Unknown Author';
  }

  // Description (EPUB descriptions often contain escaped HTML like &lt;b&gt;...&lt;/b&gt;)
  const rawDesc = extractTextFromXmlNode(asArray(metadata['dc:description'])[0]);
  const description = decodeHtmlToPlainText(rawDesc).slice(0, 2000);

  const language = cleanMetadataPlainText(extractTextFromXmlNode(asArray(metadata['dc:language'])[0])) || 'en';
  const publisher =
    cleanMetadataPlainText(extractTextFromXmlNode(asArray(metadata['dc:publisher'])[0])) || undefined;

  const rawDate = extractTextFromXmlNode(asArray(metadata['dc:date'])[0]);
  const yearMatch = rawDate.match(/\b(1[4-9]\d{2}|20\d{2})\b/);
  const publishedYear = yearMatch ? Number(yearMatch[1]) : 1900;

  // ISBN
  const identifiers = asArray(metadata['dc:identifier']);
  let isbn: string | undefined;
  for (const idNode of identifiers) {
    const txt = extractTextFromXmlNode(idNode)
      .replace(/^urn:isbn:/i, '')
      .replace(/[-\s]/g, '');
    if (/^(97[89])?\d{9}[\dXx]$/.test(txt)) {
      isbn = txt;
      break;
    }
  }

  const subjects = asArray(metadata['dc:subject'])
    .map((s) => cleanMetadataPlainText(extractTextFromXmlNode(s)))
    .filter(Boolean);

  // Manifest
  const manifestItems = asArray(pkg.manifest?.item);
  const manifestById = new Map<string, ManifestItem>();
  const manifestByPath = new Map<string, ManifestItem>();
  let navItem: ManifestItem | undefined;
  let ncxItem: ManifestItem | undefined;
  let coverItem: ManifestItem | undefined;

  for (const raw of manifestItems) {
    if (!raw || typeof raw !== 'object') continue;
    const rec = raw as Record<string, unknown>;
    const id = String(rec['@_id'] || '').trim();
    const href = String(rec['@_href'] || '').trim();
    const mediaType = String(rec['@_media-type'] || '')
      .trim()
      .toLowerCase();
    const properties = String(rec['@_properties'] || '').trim();
    if (!id || !href) continue;
    const resolvedPath = resolveZipPath(opfDir, href);
    const item: ManifestItem = { id, href, resolvedPath, mediaType, properties };
    manifestById.set(id, item);
    if (resolvedPath) manifestByPath.set(resolvedPath.toLowerCase(), item);

    if (/\bnav\b/i.test(properties)) navItem = item;
    if (mediaType === 'application/x-dtbncx+xml' || /\.ncx$/i.test(href)) ncxItem = item;
    if (/\bcover-image\b/i.test(properties) && mediaType.startsWith('image/')) coverItem = item;
  }

  // Fallback EPUB 2 <meta name="cover" content="cover-id"/>
  if (!coverItem) {
    const coverMeta = metas.find(
      (m) =>
        m &&
        typeof m === 'object' &&
        String((m as Record<string, unknown>)['@_name'] || '').toLowerCase() === 'cover',
    ) as Record<string, unknown> | undefined;
    const coverId = coverMeta?.['@_content'] ? String(coverMeta['@_content']).trim() : '';
    if (coverId) {
      const candidate = manifestById.get(coverId);
      if (candidate && candidate.mediaType.startsWith('image/')) {
        coverItem = candidate;
      }
    }
  }

  // Spine
  const spineRefs = asArray(pkg.spine?.itemref);
  const spineItems: ManifestItem[] = [];
  for (const ref of spineRefs) {
    if (!ref || typeof ref !== 'object') continue;
    const idref = String((ref as Record<string, unknown>)['@_idref'] || '').trim();
    const item = manifestById.get(idref);
    if (item) spineItems.push(item);
  }

  // Guide references
  const guideRefs = asArray(pkg.guide?.reference);
  let guideCoverPath: string | undefined;
  let guideStartPath: string | undefined;
  let guideTocPath: string | undefined;
  for (const g of guideRefs) {
    if (!g || typeof g !== 'object') continue;
    const rec = g as Record<string, unknown>;
    const type = String(rec['@_type'] || '').toLowerCase();
    const href = String(rec['@_href'] || '');
    const resolved = resolveZipPath(opfDir, href);
    if (!resolved) continue;
    if (type === 'cover') guideCoverPath = resolved;
    if (type === 'text' || type === 'start') guideStartPath = guideStartPath || resolved;
    if (type === 'toc') guideTocPath = resolved;
  }

  return {
    opfDir,
    title: shortTitle,
    subtitle,
    shortTitle,
    author,
    description,
    language,
    publisher,
    publishedYear,
    isbn,
    subjects,
    coverHref: coverItem?.href,
    coverResolvedPath: coverItem?.resolvedPath,
    manifestById,
    manifestByPath,
    spineItems,
    navItem,
    ncxItem,
    guideCoverPath,
    guideStartPath,
    guideTocPath,
  };
}

function parseTocFromNav(navXml: string, navDir: string): TocEntry[] {
  const $ = cheerio.load(navXml, { xmlMode: true });
  const candidates = [
    $('nav[epub\\:type="toc"]').first(),
    $('nav[role="doc-toc"]').first(),
    $('nav#toc').first(),
    $('nav').first(),
  ];
  const root = candidates.find((c) => c.length > 0) || $('nav').first();
  const entries: TocEntry[] = [];
  root.find('a[href]').each((_, el) => {
    const href = $(el).attr('href') || '';
    const title = cleanMetadataPlainText(compactText($(el).text()));
    const resolvedPath = resolveZipPath(navDir, href);
    if (resolvedPath && title) {
      entries.push({ href, resolvedPath, title });
    }
  });
  return entries;
}

function parseTocFromNcx(ncxXml: string, ncxDir: string): TocEntry[] {
  const $ = cheerio.load(ncxXml, { xmlMode: true });
  const entries: TocEntry[] = [];
  $('navPoint').each((_, el) => {
    const title = cleanMetadataPlainText(
      compactText($(el).children('navLabel').children('text').text()),
    );
    const href = $(el).children('content').attr('src') || '';
    const resolvedPath = resolveZipPath(ncxDir, href);
    if (resolvedPath && title) {
      entries.push({ href, resolvedPath, title });
    }
  });
  return entries;
}

// ---------------------------------------------------------------------------
// Skip-vs-Content Classifier (fixes old `hp02_` & `includes('cover')` bugs!)
// ---------------------------------------------------------------------------

/**
 * Generic promotional / download-link / newsletter / upsell filter for ANY EPUB.
 * Removes publisher boilerplate like "You can download this chapter at: ..." or
 * "Get a printable template at ..." while preserving real editorial prose.
 */
const PROMO_CTA_PATTERNS: RegExp[] = [
  /you can download (?:this chapter|a printable|a copy|a free|the (?:pdf|workbook|template|bonus|cheat sheet|guide))/i,
  /download (?:this chapter|a free (?:pdf|guide|chapter|template|workbook|cheat sheet)|the (?:companion|printable) (?:pdf|guide|workbook|cheat sheet))/i,
  /interested readers can (?:learn more|get a (?:free )?template|download|find (?:a|the) (?:free )?template|sign up) at\b/i,
  /you can (?:find|get|grab|access) (?:a |the )?(?:free |blank |printable )?(?:pdf|template|cheat sheet|tracker|workbook|bonus chapter|contract) at\b/i,
  /(?:subscribe|sign up) (?:to|for) my (?:free )?(?:weekly |monthly )?newsletter/i,
  /^[a-z0-9-]+(?:\.[a-z0-9-]+)+\/(?:newsletter|bonus|free|download|cheatsheet|workbook|resources?|templates?)\/?$/i,
  // Generic eBook release / fan-rip / site-credit / watermark metadata
  /\b(?:epub\s*(?:base\s*)?r?\d+\.\d+|ePubLibre|z[- ]?library|libgen|library genesis|oceanofpdf|pdfdrive|1lib\.[a-z]+|z[- ]?lib\.[a-z]+|annas[- ]?archive|b[- ]?ok\.[a-z]+)\b/i,
  /^(?:original title|cover art|cover design|cover illustration|digital editor|editor digital|typeset(?:ting)? by|proofread(?:ing)? by|formatted by|converted by|scanned by|maquetación|corrección|traducción|diseño de portada)\s*:/i,
  /^(?:https?:\/\/|www\.)\S+$/i,
  /^(?:[a-z0-9-]+\.)+(?:com|org|net|io|sk|ru|es|de|fr|uk|info|me|cc|to|is)(?:\/\S*)?$/i,
  /^[A-Za-z0-9_.-]+\s+\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}$/,
];

const SITE_LOGO_IMAGE_RE =
  /(?:epl[_-]?logo|ex[_-]?libris|exlibris|watermark|z[-_]?lib|libgen|epublibre|begg\b|site[_-]?logo|calibre[_-]?logo)/i;

export function isPromotionalBlurb(text: string): boolean {
  const clean = text.trim();
  if (!clean || clean.length > 360) return false;
  return PROMO_CTA_PATTERNS.some((rx) => rx.test(clean));
}

function isFrontOrBackmatterFile(item: ManifestItem, opf: ParsedOpf, tocTitle?: string): boolean {
  const resolvedLower = item.resolvedPath.toLowerCase();
  const baseName = path.posix.basename(resolvedLower);

  if (opf.guideCoverPath && resolvedLower === opf.guideCoverPath.toLowerCase()) return true;
  if (opf.guideTocPath && resolvedLower === opf.guideTocPath.toLowerCase()) return true;
  if (opf.navItem && resolvedLower === opf.navItem.resolvedPath.toLowerCase()) return true;

  // Standalone footnote / endnote / advertisement / index / colophon / release-info files
  if (/^\d*[_-]?footnote\b/i.test(baseName)) return true;
  if (
    /^(?:\d+[_-])?(cover|portada|portadilla|contraportada|cubierta|title[_-]?page|titulo|title|copyright|creditos|créditos|credits|sinopsis|synopsis|dedication|dedicatoria|contents|toc|indice|índice|index|acknowledgments?|acknowledgements?|agradecimientos|next[-_]?reads|also[-_]?by|about[-_]?the[-_]?author|sobre[-_]?el[-_]?autor|colophon|ad[-_]?card|newsletter|what[-_]?should[-_]?you[-_]?read|legal|imprint|info|license|licence|disclaimer|bibliografia|bibliografía)\b/i.test(
      baseName,
    )
  ) {
    return true;
  }

  // Filter using exact TOC title when available (English, Spanish, French, etc.)
  if (tocTitle) {
    const t = tocTitle.trim().toLowerCase();
    if (
      /^(cover|cubierta|portada|portadilla|contraportada|title|title page|título|titulo|copyright|credits|creditos|créditos|sinopsis|synopsis|dedication|dedicatoria|contents|table of contents|índice|indice|index|notes|endnotes|acknowledgments?|acknowledgements?|agradecimientos|about the author|sobre el autor|also by|next reads|newsletter|praise for|colophon|imprint|legal|what should you read next\??)$/.test(
        t,
      )
    ) {
      return true;
    }
  }

  return false;
}

// ---------------------------------------------------------------------------
// Inline Runs & Figure Label Helpers
// ---------------------------------------------------------------------------

const FIGURE_LABEL_RE =
  /^(FIGURE|FIG\.?|CHART|DIAGRAM|MAP|GRAPH|ILLUSTRATION|TABLE|EXHIBIT)\s*(\d+(?:\.\d+|[A-Za-z])?)\s*[:.\-–—]?\s*/i;

function splitFigureLabel(text: string): { label?: string; rest: string } {
  const m = text.match(FIGURE_LABEL_RE);
  if (!m) return { rest: text.trim() };
  const label = `${m[1].replace(/\.$/, '').toUpperCase()} ${m[2]}`;
  const rest = text.slice(m[0].length).trim();
  return { label, rest };
}

function mergeAdjacentRuns(runs: InlineRun[]): InlineRun[] {
  const out: InlineRun[] = [];
  for (const r of runs) {
    if (!r.text) continue;
    const prev = out[out.length - 1];
    if (
      prev &&
      prev.type === r.type &&
      (r.type === 'text' ||
        r.type === 'bold' ||
        r.type === 'italic' ||
        r.type === 'code' ||
        r.type === 'sub')
    ) {
      prev.text += r.text;
    } else {
      out.push({ ...r });
    }
  }
  // Trim leading/trailing pure whitespace
  if (out.length > 0) {
    out[0] = { ...out[0], text: out[0].text.replace(/^\s+/, '') };
    out[out.length - 1] = {
      ...out[out.length - 1],
      text: out[out.length - 1].text.replace(/\s+$/, ''),
    };
  }
  return out.filter((r) => r.text.length > 0);
}

function hasRichFormatting(runs: InlineRun[]): boolean {
  return runs.some((r) => r.type !== 'text');
}

interface FootnoteLookup {
  id: string;
  label: string;
  text: string;
  imageUrl?: string;
  imageCaption?: string;
}

/** Walk DOM children to extract typed InlineRuns (no raw HTML kept!). */
function extractInlineRuns(
  $: cheerio.CheerioAPI,
  node: AnyNode,
  opts: {
    baseDir: string;
    footnoteByPath: Map<string, FootnoteLookup>;
    collectedFootnotes: FootnoteLookup[];
    seenFootnoteIds: Set<string>;
  },
  inheritedStyle: 'text' | 'bold' | 'italic' | 'code' | 'sup' | 'sub' = 'text',
): InlineRun[] {
  const runs: InlineRun[] = [];

  const walk = (n: AnyNode, style: typeof inheritedStyle) => {
    if (n.type === 'text') {
      const txt = normalizeInlineWhitespace(n.data || '');
      if (txt) runs.push({ type: style, text: txt });
      return;
    }
    if (n.type !== 'tag') return;
    const el = n as Element;
    const tag = el.name.toLowerCase();
    const cls = ($(el).attr('class') || '').toLowerCase();
    const epubType = ($(el).attr('epub:type') || '').toLowerCase();
    const role = ($(el).attr('role') || '').toLowerCase();

    // Ignore scripts, styles, and invisible pagebreak markers
    if (
      tag === 'script' ||
      tag === 'style' ||
      epubType === 'pagebreak' ||
      role === 'doc-pagebreak'
    ) {
      return;
    }
    if (tag === 'br') {
      runs.push({ type: 'text', text: ' ' });
      return;
    }

    // Inline noteref -> resolve footnote & emit clickable sup run
    if (tag === 'a' && (epubType.includes('noteref') || role === 'doc-noteref')) {
      const href = $(el).attr('href') || '';
      const label = compactText($(el).text()) || '*';
      const targetPath = resolveZipPath(opts.baseDir, href);
      const frag = href.includes('#') ? href.split('#')[1] : '';
      const fn =
        (frag && opts.footnoteByPath.get(`${targetPath.toLowerCase()}#${frag.toLowerCase()}`)) ||
        opts.footnoteByPath.get(targetPath.toLowerCase());
      if (fn) {
        if (!opts.seenFootnoteIds.has(fn.id)) {
          opts.seenFootnoteIds.add(fn.id);
          opts.collectedFootnotes.push({ ...fn, label });
        }
        runs.push({ type: 'sup', text: label, refId: fn.id });
        return;
      }
      runs.push({ type: 'sup', text: label });
      return;
    }

    // Safe external link OR cross-file note/commentary reference
    if (tag === 'a') {
      const href = $(el).attr('href') || '';
      const txt = compactText($(el).text());
      if (txt && isSafeExternalHref(href)) {
        runs.push({ type: 'link', text: txt, href });
        return;
      }
      if (href && !/^https?:\/\//i.test(href) && !/^mailto:/i.test(href) && href.includes('#')) {
        const targetPath = resolveZipPath(opts.baseDir, href);
        const frag = href.split('#')[1]?.split('?')[0] || '';
        const fn = frag
          ? opts.footnoteByPath.get(`${targetPath.toLowerCase()}#${frag.toLowerCase()}`)
          : undefined;
        if (fn && txt) {
          if (!opts.seenFootnoteIds.has(fn.id)) {
            opts.seenFootnoteIds.add(fn.id);
            opts.collectedFootnotes.push(fn);
          }
          const isNumericLabel = /^[*†‡§\d]+$/.test(txt);
          if (isNumericLabel || epubType.includes('noteref') || /\bsup\b/.test(cls)) {
            runs.push({ type: 'sup', text: txt, refId: fn.id });
          } else {
            runs.push({ type: 'noteRef', text: txt, refId: fn.id });
          }
          return;
        }
      }
      // Internal non-footnote link (e.g. endnote number) -> render text cleanly without broken href
      if (epubType.includes('noteref') || /\bsup\b/.test(cls)) {
        runs.push({ type: 'sup', text: txt });
        return;
      }
      el.children.forEach((child) => walk(child, style));
      return;
    }

    let nextStyle = style;
    if (tag === 'strong' || tag === 'b' || /\bbold\b/.test(cls)) nextStyle = 'bold';
    else if (tag === 'em' || tag === 'i' || /\bitalic\b/.test(cls)) nextStyle = 'italic';
    else if (tag === 'code' || tag === 'kbd' || tag === 'samp') nextStyle = 'code';
    else if (tag === 'sup' || /\bsup\b/.test(cls)) nextStyle = 'sup';
    else if (tag === 'sub' || /\bsub\b/.test(cls)) nextStyle = 'sub';

    el.children.forEach((child) => walk(child, nextStyle));
  };

  if (node.type === 'tag') {
    (node as Element).children.forEach((child) => walk(child, inheritedStyle));
  }
  return mergeAdjacentRuns(runs);
}

function runsToPlainText(runs: InlineRun[]): string {
  return runs
    .map((r) => (r.type === 'sup' && /^[*†‡§\d]+$/.test(r.text.trim()) ? r.text : r.text))
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

// ---------------------------------------------------------------------------
// Block Flattening (for Search, TTS, Sentence Aligner, Compatibility)
// ---------------------------------------------------------------------------

export function flattenBlocksToText(
  blocks: ReaderBlock[],
  lang: 'english' | 'farsi' = 'english',
): string {
  const parts: string[] = [];
  for (const b of blocks) {
    switch (b.type) {
      case 'heading': {
        const txt = lang === 'farsi' ? b.farsi : b.english;
        if (txt?.trim()) parts.push(txt.trim());
        break;
      }
      case 'paragraph': {
        const txt = lang === 'farsi' ? b.farsi : b.english;
        if (txt?.trim()) parts.push(txt.trim());
        break;
      }
      case 'quote': {
        const txt = lang === 'farsi' ? b.farsi : b.english;
        const attr = lang === 'farsi' ? b.attributionFa : b.attributionEn;
        if (txt?.trim()) parts.push(attr?.trim() ? `${txt.trim()} — ${attr.trim()}` : txt.trim());
        break;
      }
      case 'image': {
        if (b.presentation === 'divider' || b.presentation === 'logo') break;
        const pieces =
          lang === 'farsi'
            ? [b.titleFa, b.captionFa, b.creditFa]
            : [b.titleEn, b.captionEn, b.creditEn];
        const joined = pieces.filter((p): p is string => Boolean(p && p.trim())).join(' — ');
        if (joined) parts.push(joined);
        break;
      }
      case 'table': {
        const lines: string[] = [];
        const title = lang === 'farsi' ? b.titleFa : b.titleEn;
        if (title?.trim()) lines.push(title.trim());
        if (b.sections?.length) {
          for (const sec of b.sections) {
            const h = lang === 'farsi' ? sec.headingFa : sec.headingEn;
            const items = lang === 'farsi' ? sec.itemsFa : sec.itemsEn;
            if (h?.trim()) lines.push(h.trim());
            if (items?.length) lines.push(items.join(' | '));
          }
        } else {
          const headers = lang === 'farsi' ? b.headersFa : b.headersEn;
          const rows = lang === 'farsi' ? b.rowsFa : b.rowsEn;
          if (headers?.length) lines.push(headers.join(' | '));
          if (rows?.length) {
            for (const row of rows) lines.push(row.join(' | '));
          }
        }
        const cap = lang === 'farsi' ? b.captionFa : b.captionEn;
        if (cap?.trim()) lines.push(cap.trim());
        if (lines.length) parts.push(lines.join('\n'));
        break;
      }
      case 'list': {
        const title = lang === 'farsi' ? b.titleFa : b.titleEn;
        const items = lang === 'farsi' ? b.itemsFa : b.itemsEn;
        const lines: string[] = [];
        if (title?.trim()) lines.push(title.trim());
        if (items?.length) {
          items.forEach((it, idx) => {
            lines.push(b.ordered ? `${idx + 1}. ${it}` : `• ${it}`);
          });
        }
        if (lines.length) parts.push(lines.join('\n'));
        break;
      }
      case 'callout': {
        const title = lang === 'farsi' ? b.titleFa : b.titleEn;
        const items = lang === 'farsi' ? b.itemsFa : b.itemsEn;
        const lines: string[] = [];
        if (title?.trim()) lines.push(title.trim());
        if (items?.length) lines.push(...items);
        if (lines.length) parts.push(lines.join('\n'));
        break;
      }
      case 'code': {
        if (lang === 'english' && b.content.trim()) parts.push(b.content.trim());
        break;
      }
      case 'footnote': {
        const txt = lang === 'farsi' ? b.farsi : b.english;
        if (txt?.trim()) parts.push(`[${b.label}] ${txt.trim()}`);
        break;
      }
      case 'divider':
        break;
    }
  }
  return parts.join('\n\n');
}

function derivePageType(blocks: ReaderBlock[]): BilingualItemType {
  const meaningful = blocks.filter((b) => b.type !== 'divider' && b.type !== 'footnote');
  if (meaningful.length === 0) return 'text';
  const unique = new Set(meaningful.map((b) => b.type));
  if (unique.size === 1) {
    const only = meaningful[0].type;
    if (only === 'paragraph') return 'text';
    return only;
  }
  return 'mixed';
}

function countBlockWords(block: ReaderBlock): number {
  const text = flattenBlocksToText([block], 'english');
  if (!text) return block.type === 'image' ? 30 : 0;
  return text.split(/\s+/).filter(Boolean).length;
}

// ---------------------------------------------------------------------------
// Pseudo-Table Parser (handles InDesign/Penguin `div.table` structures)
// ---------------------------------------------------------------------------

function parsePseudoTable(
  $: cheerio.CheerioAPI,
  el: Element,
  inlineOpts: Parameters<typeof extractInlineRuns>[2],
): { sections: TableSection[]; rowsEn: string[][] } | null {
  const children = $(el).children().toArray();
  const sections: TableSection[] = [];
  let current: TableSection | null = null;

  for (const child of children) {
    const cls = ($(child).attr('class') || '').toLowerCase();
    const runs = extractInlineRuns($, child, inlineOpts);
    const text = runsToPlainText(runs);
    if (!text) continue;

    const isHead =
      /table-column-head|table-head|subhead|col-head/i.test(cls) ||
      /^h[1-6]$/.test(child.name.toLowerCase());

    if (isHead) {
      current = { headingEn: text, itemsEn: [], itemsRunsEn: [] };
      sections.push(current);
    } else {
      if (!current) {
        current = { headingEn: '', itemsEn: [], itemsRunsEn: [] };
        sections.push(current);
      }
      current.itemsEn.push(text);
      current.itemsRunsEn!.push(runs);
    }
  }

  if (sections.length === 0) return null;
  // Also strip empty itemsRunsEn if none have rich formatting
  for (const s of sections) {
    if (s.itemsRunsEn && !s.itemsRunsEn.some(hasRichFormatting)) {
      delete s.itemsRunsEn;
    }
  }
  return {
    sections,
    rowsEn: sections.flatMap((s) => s.itemsEn.map((it) => [it])),
  };
}

function parseHtmlTable(
  $: cheerio.CheerioAPI,
  tableEl: Element,
): {
  headersEn?: string[];
  rowsEn: string[][];
  captionEn?: string;
  borderless: boolean;
} | null {
  const cls = ($(tableEl).attr('class') || '').toLowerCase();
  const borderless = /noborder|borderless/.test(cls);
  const captionEn = compactText($(tableEl).children('caption').text()) || undefined;

  const rows: Array<{ cells: string[]; isHeaderRow: boolean }> = [];
  $(tableEl)
    .find('tr')
    .each((_, tr) => {
      const cells: string[] = [];
      let headCount = 0;
      $(tr)
        .children('th, td')
        .each((__, cell) => {
          const cellCls = ($(cell).attr('class') || '').toLowerCase();
          const text = compactText($(cell).text());
          cells.push(text);
          if (cell.name.toLowerCase() === 'th' || /head/.test(cellCls)) headCount++;
        });
      if (cells.length > 0 && cells.some((c) => c.length > 0)) {
        const parentTag =
          tr.parent && 'name' in tr.parent ? String(tr.parent.name).toLowerCase() : '';
        rows.push({
          cells,
          isHeaderRow: parentTag === 'thead' || (cells.length > 0 && headCount === cells.length),
        });
      }
    });

  if (rows.length === 0) return null;
  let headersEn: string[] | undefined;
  let dataRows = rows;
  if (rows[0].isHeaderRow) {
    headersEn = rows[0].cells;
    dataRows = rows.slice(1);
  }
  return {
    headersEn,
    rowsEn: dataRows.map((r) => r.cells),
    captionEn,
    borderless,
  };
}

// ---------------------------------------------------------------------------
// Document Block Extractor
// ---------------------------------------------------------------------------

interface ImageLookupResult {
  url: string;
  processed: ProcessedEpubImage;
  sourceHref: string;
}

interface ExtractChapterOptions {
  xhtml: string;
  filePath: string;
  chapterOrder: number;
  tocTitle?: string;
  footnoteByPath: Map<string, FootnoteLookup>;
  getOrProcessImage: (
    resolvedPath: string,
    hints: {
      sourceHref: string;
      alt?: string;
      className?: string;
      isInsideFigure?: boolean;
    },
  ) => Promise<ImageLookupResult | null>;
  fallbackTitle: string;
}

async function extractChapterBlocks(opts: ExtractChapterOptions): Promise<{
  title: string;
  blocks: ReaderBlock[];
  firstPrintPage?: string;
}> {
  const $ = cheerio.load(expandSelfClosingNonVoidTags(opts.xhtml), { xmlMode: false });
  const baseDir = path.posix.dirname(opts.filePath.replace(/\\/g, '/'));
  const fileDir = baseDir === '.' ? '' : baseDir;

  const collectedFootnotes: FootnoteLookup[] = [];
  const seenFootnoteIds = new Set<string>();
  const inlineOpts = {
    baseDir: fileDir,
    footnoteByPath: opts.footnoteByPath,
    collectedFootnotes,
    seenFootnoteIds,
  };

  let firstPrintPage: string | undefined;
  $('[epub\\:type="pagebreak"], [role="doc-pagebreak"]').each((_, el) => {
    if (!firstPrintPage) {
      const t = $(el).attr('title') || compactText($(el).text());
      if (t) firstPrintPage = t.trim();
    }
  });

  const blocks: ReaderBlock[] = [];
  let seq = 0;
  const nextId = () =>
    `c${String(opts.chapterOrder).padStart(2, '0')}-b${String(++seq).padStart(4, '0')}`;

  // Pending metadata attached to the next image or table (text ABOVE image/table)
  let pendingTitleEn: string | undefined;
  let pendingSideLabels: string[] | undefined;
  let pendingTableTitle: string | undefined;
  let pendingSummaryTitle: string | undefined;

  const resolveImage = async (
    imgEl: Element,
    isInsideFigure: boolean,
  ): Promise<ReaderBlock | null> => {
    const src = $(imgEl).attr('src') || $(imgEl).attr('xlink:href') || $(imgEl).attr('href') || '';
    if (!src || src.startsWith('data:')) return null;
    const resolvedPath = resolveZipPath(fileDir, src);
    if (!resolvedPath) return null;

    const alt = compactText($(imgEl).attr('alt') || '');
    const className = $(imgEl).attr('class') || '';
    const imgStyle = ($(imgEl).attr('style') || '').toLowerCase();
    const parentEl = $(imgEl).parent();
    const parentCls = (parentEl.attr('class') || '').toLowerCase();
    const parentStyle = (parentEl.attr('style') || '').toLowerCase();
    const combinedCls = `${className.toLowerCase()} ${parentCls}`;
    const combinedStyle = `${imgStyle}; ${parentStyle}`;

    const widthMatch = parentCls.match(/\bw(\d{2,3})c?\b/);
    const stylePctMatch =
      imgStyle.match(/(?:max-)?width\s*:\s*(\d{1,3}(?:\.\d+)?)\s*%/) ||
      parentStyle.match(/(?:max-)?width\s*:\s*(\d{1,3}(?:\.\d+)?)\s*%/);
    const attrWidthPx = Number($(imgEl).attr('width') || 0);
    let maxWidthPct: number | undefined;
    if (stylePctMatch) {
      maxWidthPct = Math.min(100, Math.max(18, Math.round(Number(stylePctMatch[1]))));
    } else if (widthMatch) {
      maxWidthPct = Math.min(100, Math.max(18, Number(widthMatch[1])));
    } else if (attrWidthPx > 0 && attrWidthPx <= 520) {
      maxWidthPct = Math.min(100, Math.max(18, Math.round((attrWidthPx / 680) * 100)));
    }

    let align: 'center' | 'left' | 'right' | 'float-left' | 'float-right' | undefined;
    if (/float\s*:\s*right/.test(combinedStyle) || /\bfloat[-_]?right\b/.test(combinedCls)) {
      align = 'float-right';
    } else if (/float\s*:\s*left/.test(combinedStyle) || /\bfloat[-_]?left\b/.test(combinedCls)) {
      align = 'float-left';
    } else if (/text-align\s*:\s*right/.test(combinedStyle) || /\balign[-_]?right\b/.test(combinedCls)) {
      align = 'right';
    } else if (/text-align\s*:\s*left/.test(combinedStyle) || /\balign[-_]?left\b/.test(combinedCls)) {
      align = 'left';
    } else if (/text-align\s*:\s*center/.test(combinedStyle) || /\balign[-_]?center\b/.test(combinedCls)) {
      align = 'center';
    }

    const imgData = await opts.getOrProcessImage(resolvedPath, {
      sourceHref: src,
      alt,
      className,
      isInsideFigure,
    });
    if (!imgData) return null;

    // Convert decorative dot divider images (like Atomic Habits' Revised_dots.jpg)
    // into a crisp, zero-payload theme-matched Bookzi dot ornament!
    if (imgData.processed.presentation === 'divider') {
      return { id: nextId(), type: 'divider', style: 'dots' };
    }

    const block: ReaderBlock = {
      id: nextId(),
      type: 'image',
      url: imgData.url,
      alt: alt || '',
      width: imgData.processed.width,
      height: imgData.processed.height,
      aspectRatio: imgData.processed.aspectRatio,
      blurhash: imgData.processed.blurhash || undefined,
      presentation: imgData.processed.presentation,
      hasLightBg: imgData.processed.hasLightBg,
      isMonochrome: imgData.processed.isMonochrome,
      isTransparent: imgData.processed.isTransparent,
      maxWidthPct,
      ...(align ? { align } : {}),
      sourceHref: imgData.sourceHref,
    };
    return block;
  };

  const attachPendingAboveToImage = (imgBlock: Extract<ReaderBlock, { type: 'image' }>) => {
    if (pendingTitleEn) {
      const split = splitFigureLabel(pendingTitleEn);
      if (split.label && !imgBlock.figureLabel) imgBlock.figureLabel = split.label;
      if (split.rest && !imgBlock.titleEn) imgBlock.titleEn = split.rest;
      else if (!split.label && !imgBlock.titleEn) imgBlock.titleEn = pendingTitleEn;
      pendingTitleEn = undefined;
    }
    if (pendingSideLabels?.length) {
      imgBlock.sideLabelsEn = pendingSideLabels;
      pendingSideLabels = undefined;
    }
  };

  const flushPendingTitlesAsBlocks = () => {
    if (pendingTableTitle) {
      blocks.push({
        id: nextId(),
        type: 'heading',
        level: 4,
        english: pendingTableTitle,
      });
      pendingTableTitle = undefined;
    }
    if (pendingTitleEn) {
      blocks.push({
        id: nextId(),
        type: 'heading',
        level: 3,
        english: pendingTitleEn,
      });
      pendingTitleEn = undefined;
    }
    if (pendingSideLabels?.length) {
      blocks.push({
        id: nextId(),
        type: 'heading',
        level: 3,
        english: pendingSideLabels.join('  /  '),
      });
      pendingSideLabels = undefined;
    }
    if (pendingSummaryTitle) {
      blocks.push({
        id: nextId(),
        type: 'heading',
        level: 3,
        english: pendingSummaryTitle,
      });
      pendingSummaryTitle = undefined;
    }
  };

  const walkBlockChildren = async (container: AnyNode) => {
    const children = $(container).children().toArray();
    for (let i = 0; i < children.length; i++) {
      const el = children[i];
      if (el.type !== 'tag') continue;
      const tag = el.name.toLowerCase();
      const cls = ($(el).attr('class') || '').toLowerCase();
      const epubType = ($(el).attr('epub:type') || '').toLowerCase();

      if (tag === 'script' || tag === 'style' || tag === 'meta' || tag === 'link') continue;
      if (epubType === 'footnote' || /\bfootnote\b/.test(cls)) continue;

      // Horizontal rule
      if (tag === 'hr') {
        flushPendingTitlesAsBlocks();
        blocks.push({ id: nextId(), type: 'divider', style: 'line' });
        continue;
      }

      // Headings
      if (/^h[1-6]$/.test(tag)) {
        const level = Number(tag[1]) as 1 | 2 | 3 | 4 | 5 | 6;

        // Special pattern: side-by-side comparison labels right above an image
        // e.g. <h3 class="x05-Head-A-2">BEFORE <span class="FR">AFTER</span></h3>
        const spanRight = $(el).children('span.FR, span.fr, span.right').first();
        const nextEl = children[i + 1];
        const nextHasImage =
          nextEl &&
          nextEl.type === 'tag' &&
          (nextEl.name.toLowerCase() === 'figure' ||
            nextEl.name.toLowerCase() === 'img' ||
            $(nextEl).find('img, image').length > 0);

        if (spanRight.length && nextHasImage) {
          const rightTxt = compactText(spanRight.text());
          const clone = $(el).clone();
          clone.find('span.FR, span.fr, span.right').remove();
          const leftTxt = compactText(clone.text());
          if (leftTxt && rightTxt) {
            flushPendingTitlesAsBlocks();
            pendingSideLabels = [leftTxt, rightTxt];
            continue;
          }
        }

        const runs = extractInlineRuns($, el, inlineOpts);
        const text = runsToPlainText(runs);
        if (!text) continue;
        if (isPromotionalBlurb(text)) continue;

        // Merge standalone chapter number heading (e.g., <h1>1</h1> + <h2>Title</h2>)
        const prev = blocks[blocks.length - 1];
        if (
          prev &&
          prev.type === 'heading' &&
          /^(?:\d{1,3}|chapter\s+\d+|the\s+\d+(?:st|nd|rd|th)\s+law|conclusion|appendix|introduction|advanced\s+tactics)$/i.test(
            prev.english.trim(),
          ) &&
          level <= 2 &&
          text.length > 2
        ) {
          prev.english = `${prev.english.trim()}: ${text}`;
          delete prev.runsEn;
          continue;
        }

        flushPendingTitlesAsBlocks();
        blocks.push({
          id: nextId(),
          type: 'heading',
          level,
          english: text,
          runsEn: hasRichFormatting(runs) ? runs : undefined,
        });
        continue;
      }

      // <figure> (with figcaption ABOVE or BELOW img!)
      if (tag === 'figure') {
        const imgEl = $(el).find('img, image').first().get(0);
        if (imgEl) {
          const imgBlock = await resolveImage(imgEl, true);
          if (imgBlock && imgBlock.type === 'image') {
            attachPendingAboveToImage(imgBlock);
            const figChildren = $(el).children().toArray();
            const imgIdx = figChildren.findIndex((c) => c === imgEl || $(c).find(imgEl).length > 0);
            figChildren.forEach((fc, idx) => {
              if (fc.type === 'tag' && fc.name.toLowerCase() === 'figcaption') {
                const capText = compactText($(fc).text());
                if (!capText) return;
                const split = splitFigureLabel(capText);
                if (idx < imgIdx) {
                  // Text ABOVE image
                  if (split.label) imgBlock.figureLabel = split.label;
                  imgBlock.titleEn = split.rest || capText;
                } else {
                  // Text BELOW image
                  if (split.label && !imgBlock.figureLabel) imgBlock.figureLabel = split.label;
                  imgBlock.captionEn = split.rest || capText;
                }
              }
            });
            if (imgBlock.titleEn && !imgBlock.alt) {
              imgBlock.alt = imgBlock.titleEn;
            } else if (imgBlock.captionEn && !imgBlock.alt) {
              imgBlock.alt = imgBlock.captionEn.slice(0, 180);
            }
            blocks.push(imgBlock);
            continue;
          }
          if (imgBlock) {
            blocks.push(imgBlock);
            continue;
          }
        }
        // Figure containing a table
        const innerTable = $(el).find('table').first().get(0);
        if (innerTable) {
          const parsedTbl = parseHtmlTable($, innerTable);
          if (parsedTbl) {
            const cap = compactText($(el).find('figcaption').text());
            blocks.push({
              id: nextId(),
              type: 'table',
              titleEn: pendingTableTitle || undefined,
              captionEn: cap || parsedTbl.captionEn,
              headersEn: parsedTbl.headersEn,
              rowsEn: parsedTbl.rowsEn,
              borderless: parsedTbl.borderless,
            });
            pendingTableTitle = undefined;
            continue;
          }
        }
        await walkBlockChildren(el);
        continue;
      }

      // Real HTML <table>
      if (tag === 'table') {
        const parsedTbl = parseHtmlTable($, el);
        if (parsedTbl) {
          const splitTitle = pendingTableTitle ? splitFigureLabel(pendingTableTitle) : undefined;
          blocks.push({
            id: nextId(),
            type: 'table',
            tableLabel: splitTitle?.label,
            titleEn: splitTitle ? splitTitle.rest || pendingTableTitle : undefined,
            captionEn: parsedTbl.captionEn,
            headersEn: parsedTbl.headersEn,
            rowsEn: parsedTbl.rowsEn,
            borderless: parsedTbl.borderless,
          });
          pendingTableTitle = undefined;
          continue;
        }
      }

      // Standalone <img>
      if (tag === 'img') {
        const imgBlock = await resolveImage(el, false);
        if (imgBlock) {
          if (imgBlock.type === 'image') attachPendingAboveToImage(imgBlock);
          blocks.push(imgBlock);
        }
        continue;
      }

      // Blockquote / Epigraph
      if (tag === 'blockquote') {
        flushPendingTitlesAsBlocks();
        const citeEl = $(el).find('cite, footer, p.attribution, p.source').first();
        const attributionEn = citeEl.length ? compactText(citeEl.text()) : undefined;
        if (citeEl.length) citeEl.remove();
        const text = compactText($(el).text());
        if (text) {
          blocks.push({
            id: nextId(),
            type: 'quote',
            english: text,
            attributionEn: attributionEn || undefined,
          });
        }
        continue;
      }

      // Lists (or Chapter Summary callout if preceded by Chapter Summary heading)
      if (tag === 'ul' || tag === 'ol') {
        const itemsEn: string[] = [];
        const itemsRunsEn: InlineRun[][] = [];
        $(el)
          .children('li')
          .each((_, li) => {
            const runs = extractInlineRuns($, li, inlineOpts);
            const txt = runsToPlainText(runs);
            if (txt) {
              itemsEn.push(txt);
              itemsRunsEn.push(runs);
            }
          });
        if (itemsEn.length > 0) {
          const hasRuns = itemsRunsEn.some(hasRichFormatting);
          if (pendingSummaryTitle) {
            blocks.push({
              id: nextId(),
              type: 'callout',
              variant: 'summary',
              titleEn: pendingSummaryTitle,
              itemsEn,
              itemsRunsEn: hasRuns ? itemsRunsEn : undefined,
            });
            pendingSummaryTitle = undefined;
          } else {
            flushPendingTitlesAsBlocks();
            blocks.push({
              id: nextId(),
              type: 'list',
              ordered: tag === 'ol',
              itemsEn,
              itemsRunsEn: hasRuns ? itemsRunsEn : undefined,
            });
          }
        }
        continue;
      }

      // Code / preformatted block
      if (tag === 'pre') {
        flushPendingTitlesAsBlocks();
        const content = $(el).text().trim();
        if (content) {
          blocks.push({ id: nextId(), type: 'code', content });
        }
        continue;
      }

      // Paragraphs
      if (tag === 'p') {
        // Sometimes an image is nested inside <p>
        const innerImg = $(el).find('img, image').first().get(0);
        if (innerImg && !compactText($(el).text())) {
          const imgBlock = await resolveImage(innerImg, false);
          if (imgBlock) {
            if (imgBlock.type === 'image') attachPendingAboveToImage(imgBlock);
            blocks.push(imgBlock);
          }
          continue;
        }

        const runs = extractInlineRuns($, el, inlineOpts);
        const text = runsToPlainText(runs);
        if (!text) continue;
        if (isPromotionalBlurb(text)) continue;

        // Skip bare standalone chapter heading repeat if identical to last heading
        const prevBlock = blocks[blocks.length - 1];
        if (
          prevBlock &&
          prevBlock.type === 'heading' &&
          prevBlock.english.toLowerCase() === text.toLowerCase()
        ) {
          continue;
        }

        // Chapter Summary head -> glue to following list as a Callout Card
        if (/chapter-summary-head|summary-head/i.test(cls) || /^chapter summary$/i.test(text)) {
          flushPendingTitlesAsBlocks();
          pendingSummaryTitle = text;
          continue;
        }

        // Table / Figure title paragraph sitting right above a table/image
        if (/table-title|figure-title|caption-top/i.test(cls)) {
          flushPendingTitlesAsBlocks();
          const nextEl = children[i + 1];
          const nextCls =
            nextEl?.type === 'tag' ? ($(nextEl).attr('class') || '').toLowerCase() : '';
          const nextTag = nextEl?.type === 'tag' ? nextEl.name.toLowerCase() : '';
          if (nextTag === 'table' || /\btable\b/.test(nextCls)) {
            pendingTableTitle = text;
            continue;
          }
          if (
            nextTag === 'figure' ||
            nextTag === 'img' ||
            (nextEl && $(nextEl).find('img, image').length > 0)
          ) {
            pendingTitleEn = text;
            continue;
          }
        }

        // Caption paragraph sitting directly AFTER an image/table
        if (
          prevBlock &&
          (prevBlock.type === 'image' || prevBlock.type === 'table') &&
          (/caption|credit|source/i.test(cls) || FIGURE_LABEL_RE.test(text))
        ) {
          const split = splitFigureLabel(text);
          if (prevBlock.type === 'image') {
            if (/credit|source/i.test(cls) && prevBlock.captionEn) {
              prevBlock.creditEn = text;
            } else {
              if (split.label && !prevBlock.figureLabel) prevBlock.figureLabel = split.label;
              prevBlock.captionEn = split.rest || text;
            }
          } else {
            if (/credit|source/i.test(cls) && prevBlock.captionEn) {
              prevBlock.creditEn = text;
            } else {
              if (split.label && !prevBlock.tableLabel) prevBlock.tableLabel = split.label;
              prevBlock.captionEn = split.rest || text;
            }
          }
          continue;
        }

        // Standalone credit/source right after image/table caption
        if (
          prevBlock &&
          (prevBlock.type === 'image' || prevBlock.type === 'table') &&
          /^(source|credit|adapted from|photo by|courtesy of)\s*[:]/i.test(text)
        ) {
          prevBlock.creditEn = text;
          continue;
        }

        flushPendingTitlesAsBlocks();
        blocks.push({
          id: nextId(),
          type: 'paragraph',
          english: text,
          runsEn: hasRichFormatting(runs) ? runs : undefined,
        });
        continue;
      }

      // Styled pseudo-table `<div class="table">` (Penguin / InDesign EPUBs!)
      if ((tag === 'div' || tag === 'section') && /\btable\b/.test(cls)) {
        const pseudo = parsePseudoTable($, el, inlineOpts);
        if (pseudo) {
          const splitTitle = pendingTableTitle ? splitFigureLabel(pendingTableTitle) : undefined;
          blocks.push({
            id: nextId(),
            type: 'table',
            tableLabel: splitTitle?.label,
            titleEn: splitTitle ? splitTitle.rest || pendingTableTitle : undefined,
            sections: pseudo.sections,
            rowsEn: pseudo.rowsEn,
          });
          pendingTableTitle = undefined;
          continue;
        }
      }

      // Generic wrapper div/section/article/aside: unwrap single image or recurse
      if (
        tag === 'div' ||
        tag === 'section' ||
        tag === 'article' ||
        tag === 'aside' ||
        tag === 'main'
      ) {
        // Direct container with just an image
        const directChildren = $(el).children().toArray();
        const imgs = $(el).find('img, image').toArray();
        const onlyImgContent = imgs.length === 1 && !compactText($(el).text());
        if (onlyImgContent) {
          const imgBlock = await resolveImage(imgs[0], false);
          if (imgBlock) {
            if (imgBlock.type === 'image') attachPendingAboveToImage(imgBlock);
            blocks.push(imgBlock);
          }
          continue;
        }
        if (directChildren.length === 0) {
          const text = compactText($(el).text());
          if (text) {
            flushPendingTitlesAsBlocks();
            blocks.push({ id: nextId(), type: 'paragraph', english: text });
          }
          continue;
        }
        await walkBlockChildren(el);
      }
    }
  };

  const body = $('body').first();
  if (body.length) {
    await walkBlockChildren(body.get(0)!);
  }
  flushPendingTitlesAsBlocks();

  // Append any footnotes cited in this chapter cleanly as footnote blocks
  for (const fn of collectedFootnotes) {
    blocks.push({
      id: nextId(),
      type: 'footnote',
      refId: fn.id,
      label: fn.label,
      english: fn.text,
      ...(fn.imageUrl ? { imageUrl: fn.imageUrl } : {}),
      ...(fn.imageCaption ? { imageCaption: fn.imageCaption } : {}),
    });
  }

  // Pick cleanest chapter title: TOC > first heading > <title> > fallback
  const firstHeading = blocks.find((b) => b.type === 'heading') as
    | Extract<ReaderBlock, { type: 'heading' }>
    | undefined;
  const htmlTitle = compactText($('title').text());
  const title = (opts.tocTitle || firstHeading?.english || htmlTitle || opts.fallbackTitle)
    .replace(/\s+/g, ' ')
    .trim();

  return { title, blocks, firstPrintPage };
}

// ---------------------------------------------------------------------------
// Block-Aware Pagination Solver (never splits figures/tables/lists/callouts!)
// ---------------------------------------------------------------------------

function collectBlockNoteRefIds(blk: ReaderBlock): string[] {
  const ids: string[] = [];
  const visitRuns = (runs?: InlineRun[]) => {
    if (!runs) return;
    for (const r of runs) {
      if ((r.type === 'sup' || r.type === 'noteRef') && r.refId) {
        ids.push(r.refId);
      }
    }
  };
  if (blk.type === 'paragraph' || blk.type === 'heading') {
    visitRuns(blk.runsEn);
    visitRuns(blk.runsFa);
  } else if (blk.type === 'list' || blk.type === 'callout') {
    blk.itemsRunsEn?.forEach(visitRuns);
    blk.itemsRunsFa?.forEach(visitRuns);
  } else if (blk.type === 'table' && blk.sections) {
    for (const sec of blk.sections) {
      sec.itemsRunsEn?.forEach(visitRuns);
      sec.itemsRunsFa?.forEach(visitRuns);
    }
  }
  return ids;
}

function paginateBlocks(blocks: ReaderBlock[], targetWords: number): ReaderBlock[][] {
  if (blocks.length === 0) return [];
  const footnoteByRef = new Map<string, Extract<ReaderBlock, { type: 'footnote' }>>();
  const bodyBlocks: ReaderBlock[] = [];
  for (const blk of blocks) {
    if (blk.type === 'footnote') {
      footnoteByRef.set(blk.refId, blk);
    } else {
      bodyBlocks.push(blk);
    }
  }

  const pages: ReaderBlock[][] = [];
  let current: ReaderBlock[] = [];
  let currentWords = 0;

  for (let i = 0; i < bodyBlocks.length; i++) {
    const blk = bodyBlocks[i];
    const w = countBlockWords(blk);
    const nextWords = currentWords + w;

    // Avoid orphan headings at the bottom of a page: peek next block
    const isHeading = blk.type === 'heading';
    const shouldBreak =
      current.length > 0 &&
      currentWords >= targetWords * 0.65 &&
      (nextWords > targetWords * 1.2 || (isHeading && currentWords >= targetWords * 0.75));

    if (shouldBreak) {
      pages.push(current);
      current = [blk];
      currentWords = w;
    } else {
      current.push(blk);
      currentWords = nextWords;
    }
  }

  if (current.length > 0) {
    // Merge trailing lone divider into previous page
    if (pages.length > 0 && current.every((b) => b.type === 'divider')) {
      pages[pages.length - 1].push(...current);
    } else {
      pages.push(current);
    }
  }

  // Colocate each footnote onto the exact page where its inline refId appears
  if (footnoteByRef.size > 0 && pages.length > 0) {
    const placedRefs = new Set<string>();
    for (const page of pages) {
      const seenOnPage = new Set<string>();
      for (const blk of page) {
        for (const refId of collectBlockNoteRefIds(blk)) {
          if (seenOnPage.has(refId)) continue;
          seenOnPage.add(refId);
          const fn = footnoteByRef.get(refId);
          if (fn) {
            page.push(fn);
            placedRefs.add(refId);
          }
        }
      }
    }
    // Any unplaced footnote falls back cleanly to the last page of the chapter
    for (const [refId, fn] of footnoteByRef.entries()) {
      if (!placedRefs.has(refId)) {
        pages[pages.length - 1].push(fn);
      }
    }
  }

  return pages;
}

function collectStats(pages: ParsedEpubPage[]): ParsedEpubStats {
  const stats: ParsedEpubStats = {
    figures: 0,
    diagrams: 0,
    photos: 0,
    tables: 0,
    lists: 0,
    quotes: 0,
    callouts: 0,
    footnotes: 0,
    dividers: 0,
  };
  for (const p of pages) {
    const blocks = p.meta?.blocks || [];
    for (const b of blocks) {
      if (b.type === 'image') {
        stats.figures++;
        if (b.presentation === 'diagram') stats.diagrams++;
        else if (b.presentation === 'photo') stats.photos++;
      } else if (b.type === 'table') stats.tables++;
      else if (b.type === 'list') stats.lists++;
      else if (b.type === 'quote') stats.quotes++;
      else if (b.type === 'callout') stats.callouts++;
      else if (b.type === 'footnote') stats.footnotes++;
      else if (b.type === 'divider') stats.dividers++;
    }
  }
  return stats;
}

// ---------------------------------------------------------------------------
// Primary Async Rich EPUB Parser (JSZip + fast-xml-parser + Cheerio + Sharp)
// ---------------------------------------------------------------------------

export async function parseEpubRichBuffer(
  buffer: Buffer,
  options: ParseEpubRichOptions = {},
): Promise<ParsedEpubResult> {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('فایل EPUB خالی یا نامعتبر است.');
  }
  if (buffer.length > MAX_EPUB_FILE_BYTES) {
    throw new Error('حجم فایل EPUB بیش از حد مجاز (۱۰۰ مگابایت) است.');
  }

  const zip = await JSZip.loadAsync(buffer);
  const fileNames = Object.keys(zip.files).filter((k) => !zip.files[k].dir);
  if (fileNames.length > MAX_ZIP_ENTRIES) {
    throw new Error('تعداد فایل‌های داخل EPUB بیش از حد مجاز است.');
  }

  const zipByLower = new Map<string, JSZip.JSZipObject>();
  for (const name of fileNames) {
    zipByLower.set(name.replace(/\\/g, '/').toLowerCase(), zip.files[name]);
  }

  const getEntryBuffer = async (targetPath: string): Promise<Buffer | null> => {
    const norm = targetPath.replace(/\\/g, '/').replace(/^\/+/, '');
    const obj = zip.file(norm) || zipByLower.get(norm.toLowerCase());
    if (!obj) return null;
    const data = await obj.async('nodebuffer');
    if (data.length > MAX_SINGLE_ENTRY_BYTES) {
      throw new Error(`فایل داخلی «${norm}» بیش از حد بزرگ است.`);
    }
    return data;
  };

  const getEntryText = async (targetPath: string): Promise<string | null> => {
    const data = await getEntryBuffer(targetPath);
    return data ? data.toString('utf8') : null;
  };

  // 1. Locate OPF via META-INF/container.xml
  const containerXml = await getEntryText('META-INF/container.xml');
  let opfPath = '';
  if (containerXml) {
    try {
      const container = xmlParser.parse(containerXml);
      const rootfile = asArray(container?.container?.rootfiles?.rootfile)[0] as
        | Record<string, unknown>
        | undefined;
      if (rootfile?.['@_full-path']) opfPath = String(rootfile['@_full-path']);
    } catch {
      const m = containerXml.match(/full-path=["']([^"']+)["']/i);
      if (m?.[1]) opfPath = m[1];
    }
  }
  if (!opfPath) {
    opfPath = fileNames.find((f) => /\.opf$/i.test(f)) || '';
  }
  const opfXml = opfPath ? await getEntryText(opfPath) : null;
  if (!opfXml) throw new Error('فایل استاندارد content.opf درون EPUB یافت نشد.');

  const opf = parseOpfDocument(opfXml, opfPath);
  const bookSlug = options.slugOverride || slugify(opf.shortTitle) || 'book';
  const mediaBaseUrl = (options.mediaBaseUrl || `/uploads/books/${bookSlug}`).replace(/\/+$/, '');

  // 2. Parse TOC (prefer EPUB 3 nav.xhtml, fallback to EPUB 2 toc.ncx)
  let tocEntries: TocEntry[] = [];
  if (opf.navItem) {
    const navXml = await getEntryText(opf.navItem.resolvedPath);
    if (navXml) {
      const navDir = path.posix.dirname(opf.navItem.resolvedPath);
      tocEntries = parseTocFromNav(navXml, navDir === '.' ? '' : navDir);
    }
  }
  if (tocEntries.length === 0 && opf.ncxItem) {
    const ncxXml = await getEntryText(opf.ncxItem.resolvedPath);
    if (ncxXml) {
      const ncxDir = path.posix.dirname(opf.ncxItem.resolvedPath);
      tocEntries = parseTocFromNcx(ncxXml, ncxDir === '.' ? '' : ncxDir);
    }
  }
  const tocTitleByPath = new Map<string, string>();
  for (const t of tocEntries) {
    const key = t.resolvedPath.toLowerCase();
    if (!tocTitleByPath.has(key)) tocTitleByPath.set(key, t.title);
  }

  // 4. Image deduplication & processing cache (defined before notes pass so note illustrations can be processed too)
  const assetByResolvedPath = new Map<string, ExtractedAsset>();
  const usedFilenames = new Set<string>();
  const getOrProcessImage = async (
    resolvedPath: string,
    hints: {
      sourceHref: string;
      alt?: string;
      className?: string;
      isInsideFigure?: boolean;
      isCover?: boolean;
    },
  ): Promise<ImageLookupResult | null> => {
    if (options.skipMediaProcessing) return null;
    if (
      !hints.isCover &&
      (SITE_LOGO_IMAGE_RE.test(path.posix.basename(resolvedPath)) ||
        SITE_LOGO_IMAGE_RE.test(hints.alt || ''))
    ) {
      return null;
    }
    const cacheKey = resolvedPath.toLowerCase();
    const cached = assetByResolvedPath.get(cacheKey);
    if (cached) {
      return { url: cached.url, processed: cached.processed, sourceHref: cached.sourceHref };
    }
    const raw = await getEntryBuffer(resolvedPath);
    if (!raw || raw.length === 0) return null;
    // Skip unsupported binary formats gracefully
    if (!/\.(png|jpe?g|webp|gif|avif)$/i.test(resolvedPath)) return null;

    try {
      const processed = await processEpubImage(raw, hints);
      const stem = sanitizeMediaFilename(resolvedPath);
      let filename = `${stem}${processed.ext}`;
      let dup = 2;
      while (usedFilenames.has(filename)) {
        filename = `${stem}-${dup++}${processed.ext}`;
      }
      usedFilenames.add(filename);
      const url = `${mediaBaseUrl}/${filename}`;
      const asset: ExtractedAsset = { filename, url, sourceHref: hints.sourceHref, processed };
      assetByResolvedPath.set(cacheKey, asset);
      return { url, processed, sourceHref: hints.sourceHref };
    } catch {
      return null;
    }
  };

  // 3. Build footnote lookup map from standalone footnote / commentary / notes XHTML files
  const footnoteByPath = new Map<string, FootnoteLookup>();
  const standaloneNotePaths = new Set<string>();
  let fnSeq = 0;
  for (const item of opf.spineItems) {
    if (!item.mediaType.includes('html') && !/\.x?html?$/i.test(item.href)) continue;
    const baseName = path.posix.basename(item.resolvedPath);
    if (!/footnote|endnote|commentary|notes?\d*\.x?html?$|longer\.x?html?$/i.test(baseName)) {
      continue;
    }
    const xml = await getEntryText(item.resolvedPath);
    if (!xml) continue;
    const $fn = cheerio.load(expandSelfClosingNonVoidTags(xml), { xmlMode: false });
    const noteDir = path.posix.dirname(item.resolvedPath);
    const noteBaseDir = noteDir === '.' ? '' : noteDir;
    let foundInFile = 0;
    let lastEntry: FootnoteLookup | null = null;
    const selector =
      '[epub\\:type="footnote"], [role="doc-footnote"], p.footnote, div.footnote, p.indent1, p.caption';
    const els = $fn(selector).toArray();
    for (const el of els) {
      const $el = $fn(el);
      const cls = ($el.attr('class') || '').toLowerCase();

      // Attach caption line directly following a footnote illustration
      if (cls.includes('caption') && lastEntry && lastEntry.imageUrl && !lastEntry.imageCaption) {
        const cap = compactText($el.text());
        if (cap) lastEntry.imageCaption = cap;
        continue;
      }

      const imgEl = $el.find('img, image').first();
      const imgSrc = imgEl.attr('src') || imgEl.attr('xlink:href') || '';
      const imgResolved = imgSrc ? resolveZipPath(noteBaseDir, imgSrc) : '';
      const isGenericIndent = el.tagName === 'p' && cls.includes('indent1');
      const anchorWithId = $el.find('a[id]').first();
      const idAttr = $el.attr('id') || anchorWithId.attr('id') || '';

      const clone = $el.clone();
      clone.find('img, image').remove();
      const labelEl = clone.find('a[href]').first();
      const rawLabel = compactText(labelEl.text());
      const label = rawLabel || '*';
      if (labelEl.length && /^[*†‡§\d.:–-]+$/.test(rawLabel)) {
        labelEl.remove();
      }
      const text = compactText(clone.text()).replace(/^[–—\-\s\u00a0]*\d*[.\s\u00a0]*/, '').trim();

      // Image-only footnote element attaches to the immediately preceding footnote entry
      if (imgResolved && !text && lastEntry) {
        const processedImg = await getOrProcessImage(imgResolved, {
          sourceHref: imgResolved,
          alt: imgEl.attr('alt') || lastEntry.label,
          isInsideFigure: true,
        });
        if (processedImg && !lastEntry.imageUrl) {
          lastEntry.imageUrl = processedImg.url;
        }
        continue;
      }

      if (!idAttr && isGenericIndent) continue;
      if (!text || isPromotionalBlurb(text)) continue;

      const resolvedId = idAttr || `fn-${++fnSeq}`;
      const entry: FootnoteLookup = { id: `fn_${++fnSeq}`, label, text };
      if (imgResolved) {
        const processedImg = await getOrProcessImage(imgResolved, {
          sourceHref: imgResolved,
          alt: imgEl.attr('alt') || label,
          isInsideFigure: true,
        });
        if (processedImg) entry.imageUrl = processedImg.url;
      }
      if (!footnoteByPath.has(item.resolvedPath.toLowerCase())) {
        footnoteByPath.set(item.resolvedPath.toLowerCase(), entry);
      }
      footnoteByPath.set(`${item.resolvedPath.toLowerCase()}#${resolvedId.toLowerCase()}`, entry);
      lastEntry = entry;
      foundInFile++;
    }
    if (foundInFile > 0) {
      standaloneNotePaths.add(item.resolvedPath.toLowerCase());
    }
  }

  // 5. Extract Cover Image (with dominant gradient palette!)
  let coverResult: ParsedEpubResult['cover'];
  let coverCandidatePath = opf.coverResolvedPath;
  if (!coverCandidatePath && opf.guideCoverPath) {
    const coverHtml = await getEntryText(opf.guideCoverPath);
    if (coverHtml) {
      const $c = cheerio.load(expandSelfClosingNonVoidTags(coverHtml), { xmlMode: false });
      const src =
        $c('img, image').first().attr('src') || $c('img, image').first().attr('xlink:href');
      if (src) {
        const cDir = path.posix.dirname(opf.guideCoverPath);
        coverCandidatePath = resolveZipPath(cDir === '.' ? '' : cDir, src);
      }
    }
  }
  if (coverCandidatePath && !options.skipMediaProcessing) {
    const processedCover = await getOrProcessImage(coverCandidatePath, {
      sourceHref: coverCandidatePath,
      isCover: true,
    });
    if (processedCover?.processed.colors) {
      coverResult = {
        sourceHref: coverCandidatePath,
        url: processedCover.url,
        blurhash: processedCover.processed.blurhash,
        width: processedCover.processed.width,
        height: processedCover.processed.height,
        colors: processedCover.processed.colors,
      };
    }
  }

  // 6. Filter Spine Items -> Actual Reading Chapters (skip standalone note files that are colocated inline)
  const contentItems = opf.spineItems.filter((item) => {
    if (!item.mediaType.includes('html') && !/\.x?html?$/i.test(item.href)) return false;
    if (standaloneNotePaths.has(item.resolvedPath.toLowerCase())) return false;
    const tocTitle = tocTitleByPath.get(item.resolvedPath.toLowerCase());
    return !isFrontOrBackmatterFile(item, opf, tocTitle);
  });

  // Extract rich blocks per chapter
  interface RawRichChapter {
    title: string;
    blocks: ReaderBlock[];
    firstPrintPage?: string;
  }

  const rawChapters: RawRichChapter[] = [];
  let chapterIdx = 1;
  for (const item of contentItems) {
    const xhtml = await getEntryText(item.resolvedPath);
    if (!xhtml) continue;
    const tocTitle = tocTitleByPath.get(item.resolvedPath.toLowerCase());
    const extracted = await extractChapterBlocks({
      xhtml,
      filePath: item.resolvedPath,
      chapterOrder: chapterIdx,
      tocTitle,
      footnoteByPath,
      getOrProcessImage,
      fallbackTitle: `Chapter ${chapterIdx}`,
    });
    const meaningful = extracted.blocks.filter((b) => b.type !== 'divider');
    if (meaningful.length === 0) continue;
    rawChapters.push(extracted);
    chapterIdx++;
  }

  // 7. Compute target words per page (calibrate if targetPageCount provided)
  let wordsPerPage = options.wordsPerPage ?? 260;
  if (options.targetPageCount && options.targetPageCount > 0 && rawChapters.length > 0) {
    let low = 60;
    let high = 1600;
    let bestDiff = Number.POSITIVE_INFINITY;
    for (let iter = 0; iter < 24; iter++) {
      const mid = (low + high) / 2;
      const count = rawChapters.reduce((acc, ch) => acc + paginateBlocks(ch.blocks, mid).length, 0);
      const diff = Math.abs(count - options.targetPageCount);
      if (diff < bestDiff) {
        bestDiff = diff;
        wordsPerPage = mid;
      }
      if (count === options.targetPageCount) break;
      if (count > options.targetPageCount) low = mid;
      else high = mid;
    }
  }

  // 8. Build final pages + chapters
  const pages: ParsedEpubPage[] = [];
  const chapters: ParsedEpubChapter[] = [];
  let globalPageNum = 1;
  let globalWords = 0;

  rawChapters.forEach((ch, idx) => {
    const chOrder = idx + 1;
    const blockPages = paginateBlocks(ch.blocks, wordsPerPage);
    const startPage = globalPageNum;
    let chWords = 0;

    for (const blkPage of blockPages) {
      const english = flattenBlocksToText(blkPage, 'english');
      const words = english.split(/\s+/).filter(Boolean).length;
      const paraCount = blkPage.filter(
        (b) => b.type === 'paragraph' || b.type === 'heading' || b.type === 'quote',
      ).length;

      const meta: ReaderPageMeta = {
        version: 1,
        chapterOrder: chOrder,
        chapterTitle: ch.title,
        printPage: ch.firstPrintPage,
        blocks: blkPage,
      };

      pages.push({
        pageNumber: globalPageNum,
        chapterOrder: chOrder,
        english,
        farsi: '',
        wordCount: words,
        paragraphCount: Math.max(1, paraCount),
        type: derivePageType(blkPage),
        meta,
      });

      globalPageNum++;
      chWords += words;
      globalWords += words;
    }

    const endPage = globalPageNum - 1;
    const chSlugPart = slugify(ch.title) || `section-${chOrder}`;
    chapters.push({
      order: chOrder,
      title: ch.title,
      titleFa: ch.title,
      slug: `chapter-${chOrder}-${chSlugPart}`.slice(0, 80),
      startPage,
      endPage,
      wordCount: chWords,
      pageCount: endPage - startPage + 1,
    });
  });

  const genres = guessGenresFromText(opf.title, opf.description, opf.subjects);
  const level = inferReadingLevel(opf.title, opf.description, genres);

  return {
    title: opf.title,
    titleFa: opf.title,
    slug: bookSlug,
    subtitle: opf.subtitle,
    description: opf.description || `Official bilingual edition of ${opf.title}.`,
    language: opf.language.split('-')[0].toLowerCase() || 'en',
    level,
    publisher: opf.publisher,
    publishedYear: opf.publishedYear,
    isbn: opf.isbn,
    genres,
    author: {
      name: opf.author,
      nameFa: opf.author,
      slug: slugify(opf.author) || 'unknown-author',
    },
    cover: coverResult,
    totalWords: globalWords,
    totalPages: pages.length,
    chapters,
    pages,
    stats: collectStats(pages),
    assets: options.skipMediaProcessing ? [] : Array.from(assetByResolvedPath.values()),
  };
}

// ---------------------------------------------------------------------------
// Backward-Compatible Synchronous Parser (keeps existing tests & callers fast)
// ---------------------------------------------------------------------------

function extractSyncChapterBlocks(
  html: string,
  chapterOrder: number,
): {
  title: string;
  blocks: ReaderBlock[];
} {
  const $ = cheerio.load(expandSelfClosingNonVoidTags(html), { xmlMode: false });
  $('script, style').remove();
  const rawHeadingTitle = compactText($('h1, h2, h3').first().text());
  const blocks: ReaderBlock[] = [];
  let seq = 0;
  const nextId = () =>
    `c${String(chapterOrder).padStart(2, '0')}-b${String(++seq).padStart(4, '0')}`;

  const inlineOpts = {
    baseDir: '',
    footnoteByPath: new Map<string, FootnoteLookup>(),
    collectedFootnotes: [] as FootnoteLookup[],
    seenFootnoteIds: new Set<string>(),
  };

  $('body')
    .find('h1, h2, h3, h4, p, blockquote, li')
    .each((_, el) => {
      const tag = el.name.toLowerCase();
      const runs = extractInlineRuns($, el, inlineOpts);
      const text = runsToPlainText(runs);
      if (!text) return;
      if (
        /^—?\s*(?:CHAPTER|PART|BOOK)\s+(?:[A-Z0-9]+|ONE|TWO|THREE|FOUR|FIVE|SIX|SEVEN|EIGHT|NINE|TEN)\s*—?$/i.test(
          text,
        )
      ) {
        return;
      }
      if (/^h[1-4]$/.test(tag)) {
        blocks.push({
          id: nextId(),
          type: 'heading',
          level: Number(tag[1]) as 1 | 2 | 3 | 4,
          english: text,
        });
      } else if (tag === 'blockquote') {
        blocks.push({ id: nextId(), type: 'quote', english: text });
      } else {
        blocks.push({ id: nextId(), type: 'paragraph', english: text });
      }
    });

  const firstH = blocks.find((b) => b.type === 'heading') as
    | Extract<ReaderBlock, { type: 'heading' }>
    | undefined;
  const title =
    rawHeadingTitle ||
    firstH?.english ||
    compactText($('title').text()) ||
    `Chapter ${chapterOrder}`;
  return { title, blocks };
}

export function parseEpubBuffer(buffer: Buffer, targetPageCount?: number): ParsedEpubResult {
  const entries = parseZipBuffer(buffer);
  const containerEntry =
    entries.get('META-INF/container.xml') || entries.get('META-INF\\container.xml');
  let opfPath = 'OEBPS/content.opf';
  if (containerEntry) {
    const m = containerEntry.getText().match(/full-path=["']([^"']+)["']/i);
    if (m?.[1]) opfPath = m[1];
  }
  const opfEntry =
    entries.get(opfPath) ||
    entries.get(opfPath.replace(/\\/g, '/')) ||
    Array.from(entries.values()).find((e) => e.path.endsWith('.opf'));

  if (!opfEntry) throw new Error('Invalid EPUB: content.opf not found');
  const opf = parseOpfDocument(opfEntry.getText(), opfEntry.path);

  const contentItems = opf.spineItems.filter((item) => {
    const h = item.href.toLowerCase();
    return (
      !h.startsWith('hp02_') &&
      !h.includes('preview') &&
      !h.includes('teaser') &&
      !isFrontOrBackmatterFile(item, opf)
    );
  });

  const rawChapters: Array<{ title: string; blocks: ReaderBlock[] }> = [];
  let idx = 1;
  for (const item of contentItems) {
    const entry =
      entries.get(item.resolvedPath) ||
      entries.get(item.href) ||
      Array.from(entries.values()).find((e) => e.path.endsWith(item.href));
    if (!entry) continue;
    const parsed = extractSyncChapterBlocks(entry.getText(), idx);
    if (parsed.blocks.length === 0) continue;
    rawChapters.push(parsed);
    idx++;
  }

  let wordsPerPage = 220;
  if (targetPageCount && targetPageCount > 0 && rawChapters.length > 0) {
    let low = 40;
    let high = 1500;
    let bestDiff = Number.POSITIVE_INFINITY;
    for (let iter = 0; iter < 30; iter++) {
      const mid = (low + high) / 2;
      const totalP = rawChapters.reduce(
        (acc, ch) => acc + paginateBlocks(ch.blocks, mid).length,
        0,
      );
      if (Math.abs(totalP - targetPageCount) < bestDiff) {
        bestDiff = Math.abs(totalP - targetPageCount);
        wordsPerPage = mid;
      }
      if (totalP === targetPageCount) break;
      if (totalP > targetPageCount) low = mid;
      else high = mid;
    }
  }

  const pages: ParsedEpubPage[] = [];
  const chapters: ParsedEpubChapter[] = [];
  let globalPageNum = 1;
  let globalWords = 0;

  rawChapters.forEach((ch, i) => {
    const chOrder = i + 1;
    const blockPages = paginateBlocks(ch.blocks, wordsPerPage);
    const startPage = globalPageNum;
    let chWords = 0;

    for (const blkPage of blockPages) {
      const english = flattenBlocksToText(blkPage, 'english');
      const words = english.split(/\s+/).filter(Boolean).length;
      pages.push({
        pageNumber: globalPageNum,
        chapterOrder: chOrder,
        english,
        farsi: '',
        wordCount: words,
        paragraphCount: blkPage.length,
        type: derivePageType(blkPage),
        meta: { version: 1, chapterOrder: chOrder, chapterTitle: ch.title, blocks: blkPage },
      });
      globalPageNum++;
      chWords += words;
      globalWords += words;
    }

    const endPage = globalPageNum - 1;
    chapters.push({
      order: chOrder,
      title: ch.title,
      titleFa: `فصل ${chOrder}: ${ch.title}`,
      slug: `chapter-${chOrder}-${slugify(ch.title)}`,
      startPage,
      endPage,
      wordCount: chWords,
      pageCount: endPage - startPage + 1,
    });
  });

  const syncGenres = guessGenresFromText(opf.title, opf.description, opf.subjects);
  return {
    title: opf.title,
    titleFa: opf.title,
    slug: slugify(opf.shortTitle),
    subtitle: opf.subtitle,
    description: opf.description,
    language: opf.language.split('-')[0].toLowerCase() || 'en',
    level: inferReadingLevel(opf.title, opf.description, syncGenres),
    publisher: opf.publisher,
    publishedYear: opf.publishedYear,
    isbn: opf.isbn,
    genres: syncGenres,
    author: {
      name: opf.author,
      nameFa: opf.author,
      slug: slugify(opf.author),
    },
    totalWords: globalWords,
    totalPages: pages.length,
    chapters,
    pages,
    stats: collectStats(pages),
  };
}
