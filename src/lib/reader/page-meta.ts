/**
 * src/lib/reader/page-meta.ts
 * -----------------------------------------------------------------------------
 * Safe helpers for parsing, validating, and merging structured `ReaderPageMeta`
 * stored in `BookPage.meta` (JSON string) across Prisma, Payload, API routes,
 * AI translation merging, and the bilingual reader.
 * -----------------------------------------------------------------------------
 */

import type { AlignmentPair } from '@/types/alignment';
import type { BilingualItemType, DiagramLabelPair, ReaderBlock, ReaderPageMeta } from './types';

const VALID_ITEM_TYPES = new Set<BilingualItemType>([
  'text',
  'heading',
  'image',
  'quote',
  'table',
  'list',
  'callout',
  'code',
  'footnote',
  'divider',
  'mixed',
]);

export function normalizeItemType(raw: unknown): BilingualItemType {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (VALID_ITEM_TYPES.has(s as BilingualItemType)) {
    return s as BilingualItemType;
  }
  return 'text';
}

export function parsePageMeta(raw: unknown): ReaderPageMeta | undefined {
  if (!raw) return undefined;
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as ReaderPageMeta;
    return Object.keys(obj).length > 0 ? obj : undefined;
  }
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '{}' || trimmed === 'null') return undefined;
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const obj = parsed as ReaderPageMeta;
      return Object.keys(obj).length > 0 ? obj : undefined;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function serializePageMeta(raw: unknown): string {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return '{}';
    try {
      JSON.parse(trimmed);
      return trimmed;
    } catch {
      return '{}';
    }
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    try {
      return JSON.stringify(raw);
    } catch {
      return '{}';
    }
  }
  return '{}';
}

export interface BlockTranslationPatch {
  fa?: string;
  farsi?: string;
  altFa?: string;
  titleFa?: string;
  figureLabelFa?: string;
  tableLabelFa?: string;
  sideLabelsFa?: string[];
  captionFa?: string;
  creditFa?: string;
  attributionFa?: string;
  headersFa?: string[];
  rowsFa?: string[][];
  itemsFa?: string[];
  sectionsFa?: Array<{ headingFa?: string; itemsFa?: string[] }>;
  labels?: DiagramLabelPair[];
  /** Line-by-line Persian translations matching `block.ocrLines` order and count */
  ocrLinesFa?: string[];
  /** Optional phrase-level EN↔FA UTF-16 alignment map generated automatically */
  a?: AlignmentPair[];
  /**
   * Optional phrase-level text pairs `[["en phrase", "fa phrase"], ...]` returned
   * by AI prompts — automatically converted to exact UTF-16 `a` offsets on import
   * so LLMs never have to count character indices!
   */
  pairs?: Array<[string, string]>;
}

function normalizeWithIndexMap(
  raw: string,
  lang: 'en' | 'fa',
): { norm: string; map: number[] } {
  const chars: string[] = [];
  const map: number[] = [];
  for (let i = 0; i < raw.length; i++) {
    let ch = raw[i];
    if (lang === 'fa') {
      if (/[\u064B-\u065F\u0670\u200c]/.test(ch)) continue;
      if (ch === 'ي') ch = 'ی';
      else if (ch === 'ك') ch = 'ک';
      else if (ch === 'ة') ch = 'ه';
      else if (ch === 'أ' || ch === 'إ' || ch === 'آ') ch = 'ا';
    } else {
      ch = ch.toLowerCase();
      if (ch === '’') ch = "'";
    }
    chars.push(ch);
    map.push(i);
  }
  return { norm: chars.join(''), map };
}

function findAllOccurrences(haystack: string, needle: string): number[] {
  const out: number[] = [];
  if (!needle) return out;
  let pos = 0;
  while (pos <= haystack.length - needle.length) {
    const idx = haystack.indexOf(needle, pos);
    if (idx === -1) break;
    out.push(idx);
    pos = idx + Math.max(1, needle.length);
  }
  return out;
}

/**
 * Converts AI-friendly phrase text pairs `[["en phrase", "fa phrase"], ...]`
 * into exact UTF-16 `AlignmentPair[]` offsets using normalized index-mapped
 * matching (ZWNJ / diacritics / ي↔ی / ك↔ک tolerant) and free-interval tracking
 * so SOV-reordered verbs and `...` split phrases never jump to the wrong span.
 */
export function buildAlignmentFromPhrasePairs(
  enText: string,
  faText: string,
  pairs: Array<[string, string]> | undefined,
): AlignmentPair[] {
  if (!enText || !faText || !Array.isArray(pairs) || pairs.length === 0) return [];
  const out: AlignmentPair[] = [];
  const enNorm = normalizeWithIndexMap(enText, 'en');
  const faNorm = normalizeWithIndexMap(faText, 'fa');
  const usedFa: Array<[number, number]> = [];
  let enCursor = 0;

  const overlapsUsed = (s: number, e: number): boolean =>
    usedFa.some(([us, ue]) => Math.min(e, ue) > Math.max(s, us));

  const mapSpan = (
    idxMap: number[],
    normStart: number,
    normLen: number,
    rawLen: number,
  ): [number, number] | null => {
    if (normLen <= 0 || normStart < 0 || normStart >= idxMap.length) return null;
    const rawStart = idxMap[normStart];
    const lastNormIdx = Math.min(idxMap.length - 1, normStart + normLen - 1);
    const rawEnd = Math.min(rawLen, idxMap[lastNormIdx] + 1);
    return rawEnd > rawStart ? [rawStart, rawEnd] : null;
  };

  for (const pair of pairs) {
    if (!Array.isArray(pair) || pair.length < 2) continue;
    const enPhrase = typeof pair[0] === 'string' ? pair[0].trim() : '';
    const faPhrase = typeof pair[1] === 'string' ? pair[1].trim() : '';
    if (!enPhrase || !faPhrase) continue;

    const enNeedle = normalizeWithIndexMap(enPhrase, 'en').norm;
    if (!enNeedle) continue;
    let enNormIdx = enNorm.norm.indexOf(enNeedle, enCursor);
    if (enNormIdx === -1) enNormIdx = enNorm.norm.indexOf(enNeedle);
    if (enNormIdx === -1) continue;

    const enSpan = mapSpan(enNorm.map, enNormIdx, enNeedle.length, enText.length);
    if (!enSpan) continue;
    const relPos = (enSpan[0] / Math.max(1, enText.length)) * faText.length;

    const faParts = faPhrase
      .split(/\s*(?:\.\.\.|…)\s*/)
      .map((p) => p.trim())
      .filter(Boolean);
    const faSpans: Array<[number, number]> = [];

    for (const part of faParts) {
      const faNeedle = normalizeWithIndexMap(part, 'fa').norm;
      if (!faNeedle) continue;
      const occs = findAllOccurrences(faNorm.norm, faNeedle);
      if (occs.length === 0) continue;

      const mapped = occs
        .map((idx) => mapSpan(faNorm.map, idx, faNeedle.length, faText.length))
        .filter((s): s is [number, number] => s !== null);
      if (mapped.length === 0) continue;

      const free = mapped.filter(([s, e]) => !overlapsUsed(s, e));
      const pool = free.length > 0 ? free : mapped;
      pool.sort((a, b) => Math.abs(a[0] - relPos) - Math.abs(b[0] - relPos));
      const chosen = pool[0];
      faSpans.push(chosen);
      usedFa.push(chosen);
    }

    if (faSpans.length === 0) continue;
    faSpans.sort((a, b) => a[0] - b[0]);
    out.push([enSpan, faSpans]);
    if (enNormIdx >= enCursor) enCursor = enNormIdx + enNeedle.length;
  }

  return out;
}

export interface ApplyBlockPatchesResult {
  blocks: ReaderBlock[];
  warnings: string[];
  appliedCount: number;
}

/**
 * Merge AI-returned or manually edited per-block Persian translations back into
 * a page's `blocks` without touching image URLs, coordinates, dimensions, or
 * structure. Collects actionable warnings for unknown block IDs and array
 * length mismatches so Studio/API callers can surface them instead of dropping
 * errors silently.
 */
export function applyBlockPatches(
  blocks: ReaderBlock[],
  patches: Record<string, BlockTranslationPatch>,
): ApplyBlockPatchesResult {
  const warnings: string[] = [];
  let appliedCount = 0;

  if (!patches || typeof patches !== 'object') {
    return { blocks, warnings, appliedCount };
  }

  const knownIds = new Set(blocks.map((b) => b.id));
  for (const patchId of Object.keys(patches)) {
    if (!knownIds.has(patchId)) {
      warnings.push(`شناسه بلوک «${patchId}» در این صفحه وجود ندارد و نادیده گرفته شد.`);
    }
  }

  const nextBlocks = blocks.map((block) => {
    const patch = patches[block.id];
    if (!patch || typeof patch !== 'object') return block;
    appliedCount++;

    switch (block.type) {
      case 'heading': {
        const fa = (patch.fa ?? patch.farsi ?? '').trim();
        return fa ? { ...block, farsi: fa } : block;
      }
      case 'paragraph': {
        const fa = (patch.fa ?? patch.farsi ?? '').trim();
        const targetFa = fa || block.farsi || '';
        const computedA =
          Array.isArray(patch.a) && patch.a.length > 0
            ? patch.a
            : Array.isArray(patch.pairs) && patch.pairs.length > 0 && targetFa
              ? buildAlignmentFromPhrasePairs(block.english, targetFa, patch.pairs)
              : undefined;
        const hasAlignment = Boolean(computedA && computedA.length > 0);
        if (!fa && !hasAlignment) return block;
        return {
          ...block,
          ...(fa ? { farsi: fa } : {}),
          ...(hasAlignment ? { a: computedA } : fa ? { a: undefined } : {}),
        };
      }
      case 'quote': {
        const fa = (patch.fa ?? patch.farsi ?? '').trim();
        const attrFa = patch.attributionFa?.trim();
        return {
          ...block,
          ...(fa ? { farsi: fa } : {}),
          ...(attrFa ? { attributionFa: attrFa } : {}),
        };
      }
      case 'image': {
        let nextOcrLines = block.ocrLines;
        const ocrFaLookup = new Map<string, string>();

        if (Array.isArray(patch.ocrLinesFa) && patch.ocrLinesFa.length > 0) {
          if (block.ocrLines && block.ocrLines.length > 0) {
            if (patch.ocrLinesFa.length !== block.ocrLines.length) {
              warnings.push(
                `بلوک تصویر «${block.id}»: تعداد خطوط ocrLinesFa (${patch.ocrLinesFa.length}) با تعداد خطوط OCR اصلی (${block.ocrLines.length}) برابر نیست.`,
              );
            }
            nextOcrLines = block.ocrLines.map((line, idx) => {
              const rawFa = patch.ocrLinesFa?.[idx];
              const trimmedFa = typeof rawFa === 'string' ? rawFa.trim() : '';
              if (trimmedFa) {
                ocrFaLookup.set(line.text.trim().toLowerCase(), trimmedFa);
                return { ...line, fa: trimmedFa };
              }
              return line;
            });
          } else {
            warnings.push(
              `بلوک تصویر «${block.id}»: فیلد ocrLinesFa دریافت شد ولی این تصویر خط OCR ندارد.`,
            );
          }
        }

        if (Array.isArray(patch.sideLabelsFa) && patch.sideLabelsFa.length > 0) {
          if (block.sideLabelsEn?.length && patch.sideLabelsFa.length !== block.sideLabelsEn.length) {
            warnings.push(
              `بلوک تصویر «${block.id}»: تعداد sideLabelsFa (${patch.sideLabelsFa.length}) با sideLabelsEn (${block.sideLabelsEn.length}) برابر نیست.`,
            );
          }
        }

        let nextLabels = block.labels;
        if (Array.isArray(patch.labels) && patch.labels.length > 0) {
          nextLabels = patch.labels
            .filter((l) => l && typeof l.en === 'string')
            .map((l) => {
              const en = l.en.trim();
              const explicitFa = l.fa?.trim();
              const backfillFa = ocrFaLookup.get(en.toLowerCase());
              return { en, fa: explicitFa || backfillFa || undefined };
            });
        } else if (nextLabels && nextLabels.length > 0 && ocrFaLookup.size > 0) {
          // Automatically backfill glossary labels from translated OCR lines
          nextLabels = nextLabels.map((l) => {
            if (l.fa?.trim()) return l;
            const match = ocrFaLookup.get(l.en.trim().toLowerCase());
            return match ? { ...l, fa: match } : l;
          });
        }

        return {
          ...block,
          ...(patch.altFa?.trim() ? { altFa: patch.altFa.trim() } : {}),
          ...(patch.figureLabelFa?.trim() ? { figureLabelFa: patch.figureLabelFa.trim() } : {}),
          ...(patch.titleFa?.trim() ? { titleFa: patch.titleFa.trim() } : {}),
          ...(Array.isArray(patch.sideLabelsFa) && patch.sideLabelsFa.length > 0
            ? { sideLabelsFa: patch.sideLabelsFa.map((s) => String(s).trim()) }
            : {}),
          ...(patch.captionFa?.trim() ? { captionFa: patch.captionFa.trim() } : {}),
          ...(patch.creditFa?.trim() ? { creditFa: patch.creditFa.trim() } : {}),
          ...(nextLabels ? { labels: nextLabels } : {}),
          ...(nextOcrLines ? { ocrLines: nextOcrLines } : {}),
        };
      }
      case 'table': {
        if (Array.isArray(patch.headersFa) && patch.headersFa.length > 0) {
          if (block.headersEn?.length && patch.headersFa.length !== block.headersEn.length) {
            warnings.push(
              `بلوک جدول «${block.id}»: تعداد ستون‌های headersFa (${patch.headersFa.length}) با headersEn (${block.headersEn.length}) برابر نیست.`,
            );
          }
        }

        if (Array.isArray(patch.rowsFa) && patch.rowsFa.length > 0) {
          if (patch.rowsFa.length !== block.rowsEn.length) {
            warnings.push(
              `بلوک جدول «${block.id}»: تعداد ردیف‌های rowsFa (${patch.rowsFa.length}) با rowsEn (${block.rowsEn.length}) برابر نیست.`,
            );
          } else {
            block.rowsEn.forEach((row, rIdx) => {
              const faRow = patch.rowsFa?.[rIdx];
              if (Array.isArray(faRow) && faRow.length !== row.length) {
                warnings.push(
                  `بلوک جدول «${block.id}» ردیف ${rIdx + 1}: تعداد سلول‌های فارسی (${faRow.length}) با اصلی (${row.length}) برابر نیست.`,
                );
              }
            });
          }
        }

        if (block.sections && Array.isArray(patch.sectionsFa) && patch.sectionsFa.length > 0) {
          if (patch.sectionsFa.length !== block.sections.length) {
            warnings.push(
              `بلوک جدول «${block.id}»: تعداد بخش‌های sectionsFa (${patch.sectionsFa.length}) با sections (${block.sections.length}) برابر نیست.`,
            );
          } else {
            block.sections.forEach((sec, idx) => {
              const sp = patch.sectionsFa?.[idx];
              if (sp?.itemsFa && sp.itemsFa.length > 0 && sp.itemsFa.length !== sec.itemsEn.length) {
                warnings.push(
                  `بلوک جدول «${block.id}» بخش ${idx + 1}: تعداد موارد فارسی (${sp.itemsFa.length}) با اصلی (${sec.itemsEn.length}) برابر نیست.`,
                );
              }
            });
          }
        }

        return {
          ...block,
          ...(patch.tableLabelFa?.trim() ? { tableLabelFa: patch.tableLabelFa.trim() } : {}),
          ...(patch.titleFa?.trim() ? { titleFa: patch.titleFa.trim() } : {}),
          ...(patch.captionFa?.trim() ? { captionFa: patch.captionFa.trim() } : {}),
          ...(patch.creditFa?.trim() ? { creditFa: patch.creditFa.trim() } : {}),
          ...(Array.isArray(patch.headersFa) && patch.headersFa.length > 0
            ? { headersFa: patch.headersFa.map((h) => String(h).trim()) }
            : {}),
          ...(Array.isArray(patch.rowsFa) && patch.rowsFa.length > 0
            ? {
                rowsFa: patch.rowsFa.map((row) =>
                  Array.isArray(row) ? row.map((c) => String(c).trim()) : [],
                ),
              }
            : {}),
          ...(block.sections && Array.isArray(patch.sectionsFa) && patch.sectionsFa.length > 0
            ? {
                sections: block.sections.map((sec, idx) => {
                  const sp = patch.sectionsFa?.[idx];
                  if (!sp) return sec;
                  return {
                    ...sec,
                    ...(sp.headingFa?.trim() ? { headingFa: sp.headingFa.trim() } : {}),
                    ...(Array.isArray(sp.itemsFa) && sp.itemsFa.length > 0
                      ? { itemsFa: sp.itemsFa.map((it) => String(it).trim()) }
                      : {}),
                  };
                }),
              }
            : {}),
        };
      }
      case 'list':
      case 'callout': {
        if (Array.isArray(patch.itemsFa) && patch.itemsFa.length > 0 && patch.itemsFa.length !== block.itemsEn.length) {
          warnings.push(
            `بلوک «${block.id}» (${block.type}): تعداد موارد itemsFa (${patch.itemsFa.length}) با itemsEn (${block.itemsEn.length}) برابر نیست.`,
          );
        }
        return {
          ...block,
          ...(patch.titleFa?.trim() ? { titleFa: patch.titleFa.trim() } : {}),
          ...(Array.isArray(patch.itemsFa) && patch.itemsFa.length > 0
            ? { itemsFa: patch.itemsFa.map((it) => String(it).trim()) }
            : {}),
        };
      }
      case 'footnote': {
        const fa = (patch.fa ?? patch.farsi ?? '').trim();
        return fa ? { ...block, farsi: fa } : block;
      }
      default:
        return block;
    }
  });

  return { blocks: nextBlocks, warnings, appliedCount };
}

/**
 * Backward-compatible wrapper around `applyBlockPatches` returning only the
 * merged blocks array.
 */
export function mergeBlockTranslations(
  blocks: ReaderBlock[],
  patches: Record<string, BlockTranslationPatch>,
): ReaderBlock[] {
  return applyBlockPatches(blocks, patches).blocks;
}

/**
 * Extract only the translatable text payload from a page's blocks so AI prompts
 * stay compact and NEVER expose image URLs, blurhashes, or binary metadata.
 * Includes OCR-only images so baked-in English diagram labels get translated.
 */
export function extractTranslatableBlocks(
  blocks: ReaderBlock[],
  options: { includeProse?: boolean } = {},
): Array<Record<string, unknown>> {
  const { includeProse = true } = options;
  const out: Array<Record<string, unknown>> = [];
  for (const b of blocks) {
    if (b.type === 'divider' || b.type === 'code') continue;
    if (b.type === 'image') {
      if (b.presentation === 'logo' || b.presentation === 'divider') continue;
      if (
        b.alt?.trim() ||
        b.figureLabel ||
        b.titleEn ||
        b.sideLabelsEn?.length ||
        b.captionEn ||
        b.creditEn ||
        b.labels?.length ||
        b.ocrLines?.length
      ) {
        out.push({
          id: b.id,
          type: 'image',
          ...(b.alt?.trim() ? { alt: b.alt.trim() } : {}),
          ...(b.figureLabel ? { figureLabel: b.figureLabel } : {}),
          ...(b.titleEn ? { titleEn: b.titleEn } : {}),
          ...(b.sideLabelsEn?.length ? { sideLabelsEn: b.sideLabelsEn } : {}),
          ...(b.captionEn ? { captionEn: b.captionEn } : {}),
          ...(b.creditEn ? { creditEn: b.creditEn } : {}),
          ...(b.labels?.length ? { labels: b.labels.map((l) => l.en) } : {}),
          ...(b.ocrLines?.length ? { ocrText: b.ocrLines.map((l) => l.text) } : {}),
        });
      }
      continue;
    }
    if (b.type === 'heading' || b.type === 'paragraph') {
      if (includeProse) {
        out.push({ id: b.id, type: b.type, en: b.english });
      }
      continue;
    }
    if (b.type === 'quote') {
      out.push({
        id: b.id,
        type: 'quote',
        en: b.english,
        ...(b.attributionEn ? { attributionEn: b.attributionEn } : {}),
      });
      continue;
    }
    if (b.type === 'table') {
      out.push({
        id: b.id,
        type: 'table',
        ...(b.tableLabel ? { tableLabel: b.tableLabel } : {}),
        ...(b.titleEn ? { titleEn: b.titleEn } : {}),
        ...(b.sections?.length
          ? { sections: b.sections.map((s) => ({ headingEn: s.headingEn, itemsEn: s.itemsEn })) }
          : {
              ...(b.headersEn?.length ? { headersEn: b.headersEn } : {}),
              rowsEn: b.rowsEn,
            }),
        ...(b.captionEn ? { captionEn: b.captionEn } : {}),
        ...(b.creditEn ? { creditEn: b.creditEn } : {}),
      });
      continue;
    }
    if (b.type === 'list' || b.type === 'callout') {
      out.push({
        id: b.id,
        type: b.type,
        ...(b.titleEn ? { titleEn: b.titleEn } : {}),
        itemsEn: b.itemsEn,
      });
      continue;
    }
    if (b.type === 'footnote') {
      out.push({ id: b.id, type: 'footnote', label: b.label, en: b.english });
    }
  }
  return out;
}

/**
 * Determine whether a single structured block still lacks Persian translation
 * on its visible translatable fields.
 */
export function hasUntranslatedBlockContent(block: ReaderBlock): boolean {
  switch (block.type) {
    case 'heading':
    case 'paragraph':
    case 'footnote':
      return Boolean(block.english.trim()) && !block.farsi?.trim();
    case 'quote':
      return (
        (Boolean(block.english.trim()) && !block.farsi?.trim()) ||
        (Boolean(block.attributionEn?.trim()) && !block.attributionFa?.trim())
      );
    case 'image': {
      if (block.presentation === 'logo' || block.presentation === 'divider') return false;
      const missingMeta =
        (Boolean(block.captionEn?.trim()) && !block.captionFa?.trim()) ||
        (Boolean(block.titleEn?.trim()) && !block.titleFa?.trim()) ||
        (Boolean(block.figureLabel?.trim()) && !block.figureLabelFa?.trim()) ||
        (Boolean(block.creditEn?.trim()) && !block.creditFa?.trim()) ||
        (Boolean(block.sideLabelsEn?.length) &&
          (!block.sideLabelsFa ||
            block.sideLabelsFa.filter((s) => s?.trim()).length < (block.sideLabelsEn?.length ?? 0)));
      const missingOcr = Boolean(block.ocrLines?.some((l) => l.text.trim() && !l.fa?.trim()));
      const missingLabels = Boolean(block.labels?.some((l) => l.en.trim() && !l.fa?.trim()));
      return missingMeta || missingOcr || missingLabels;
    }
    case 'table': {
      if (block.titleEn?.trim() && !block.titleFa?.trim()) return true;
      if (block.captionEn?.trim() && !block.captionFa?.trim()) return true;
      if (block.creditEn?.trim() && !block.creditFa?.trim()) return true;
      if (block.headersEn?.length && !block.headersFa?.some((h) => h?.trim())) return true;
      if (block.sections?.length) {
        return block.sections.some(
          (s) =>
            (s.headingEn?.trim() && !s.headingFa?.trim()) ||
            (s.itemsEn.length > 0 && (!s.itemsFa || s.itemsFa.length < s.itemsEn.length)),
        );
      }
      return block.rowsEn.length > 0 && (!block.rowsFa || block.rowsFa.length < block.rowsEn.length);
    }
    case 'list':
    case 'callout':
      return (
        (Boolean(block.titleEn?.trim()) && !block.titleFa?.trim()) ||
        (block.itemsEn.length > 0 && (!block.itemsFa || block.itemsFa.filter((i) => i?.trim()).length < block.itemsEn.length))
      );
    default:
      return false;
  }
}

function splitProseParagraphs(text: string | null | undefined): string[] {
  if (!text || !text.trim()) return [];
  return text
    .split(/\n{2,}/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function cleanHeadingPrefix(text: string): string {
  return text.replace(/^#{1,3}\s+/, '').trim();
}

function normalizeProseMatchKey(text: string): string {
  return text.replace(/^#{1,3}\s+/, '').replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * Hydrate `meta.blocks` prose (`heading` & `paragraph`) with page-level
 * `english` and `farsi` text so Reading Mode (`ReaderBlocksView`) never shows
 * missing or stale Farsi translations when edits were saved on the page record.
 */
export function hydrateBlocksWithPageProse(
  blocks: ReaderBlock[],
  pageEnglish?: string | null,
  pageFarsi?: string | null,
): ReaderBlock[] {
  const enTrim = (pageEnglish || '').trim();
  const faTrim = (pageFarsi || '').trim();
  if (!blocks || blocks.length === 0) return blocks;

  const proseIndices: number[] = [];
  let hasQuoteListOrCallout = false;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.type === 'heading' || b.type === 'paragraph') {
      proseIndices.push(i);
    } else if (b.type === 'quote' || b.type === 'list' || b.type === 'callout') {
      hasQuoteListOrCallout = true;
    }
  }

  // If this page only has images/tables/dividers in meta.blocks but also has prose on page,
  // append a synthetic paragraph block so prose edited in Edit Mode isn't hidden in Read Mode.
  if (proseIndices.length === 0) {
    if (!hasQuoteListOrCallout && (enTrim || faTrim)) {
      return [
        ...blocks,
        {
          id: 'page-prose-0',
          type: 'paragraph',
          english: enTrim,
          farsi: faTrim || undefined,
        },
      ];
    }
    return blocks;
  }

  if (!enTrim && !faTrim) return blocks;

  const enParas = splitProseParagraphs(enTrim);
  const faParas = splitProseParagraphs(faTrim);

  // Build normalized English -> Farsi map when counts match
  const exactFaByEn = new Map<string, string>();
  if (enParas.length > 0 && enParas.length === faParas.length) {
    for (let i = 0; i < enParas.length; i++) {
      const key = normalizeProseMatchKey(enParas[i]);
      if (key && faParas[i]) exactFaByEn.set(key, faParas[i]);
    }
  }

  const next = blocks.slice();
  const allMissingFarsi = proseIndices.every((idx) => {
    const b = blocks[idx];
    return (b.type === 'heading' || b.type === 'paragraph') && !b.farsi?.trim();
  });

  if (proseIndices.length === 1) {
    const idx = proseIndices[0];
    const blk = blocks[idx];
    if (blk.type === 'heading' || blk.type === 'paragraph') {
      const nextEn = enTrim ? (blk.type === 'heading' ? cleanHeadingPrefix(enTrim) : enTrim) : blk.english;
      const nextFa = faTrim
        ? blk.type === 'heading'
          ? cleanHeadingPrefix(faTrim)
          : faTrim
        : blk.farsi;
      if (nextEn !== blk.english || nextFa !== blk.farsi) {
        if (blk.type === 'paragraph') {
          const textActuallyChanged =
            normalizeProseMatchKey(nextEn) !== normalizeProseMatchKey(blk.english) ||
            normalizeProseMatchKey(nextFa ?? '') !== normalizeProseMatchKey(blk.farsi ?? '');
          next[idx] = {
            ...blk,
            english: nextEn,
            ...(nextFa ? { farsi: nextFa } : {}),
            ...(textActuallyChanged ? { a: undefined } : {}),
          };
        } else {
          next[idx] = { ...blk, english: nextEn, ...(nextFa ? { farsi: nextFa } : {}) };
        }
      }
    }
    return next;
  }

  proseIndices.forEach((idx, order) => {
    const blk = blocks[idx];
    if (blk.type !== 'heading' && blk.type !== 'paragraph') return;
    const rawEn = enParas[order];
    const nextEn =
      enParas.length === proseIndices.length && rawEn
        ? blk.type === 'heading'
          ? cleanHeadingPrefix(rawEn)
          : rawEn
        : blk.english;

    const matchedFa =
      exactFaByEn.get(normalizeProseMatchKey(blk.english)) ||
      (faParas.length === proseIndices.length ? faParas[order] : undefined) ||
      (!blk.farsi?.trim() && order < faParas.length ? faParas[order] : undefined) ||
      (allMissingFarsi && order === 0 && faParas.length === 1 ? faParas[0] : undefined);

    const nextFa = matchedFa
      ? blk.type === 'heading'
        ? cleanHeadingPrefix(matchedFa)
        : matchedFa
      : blk.farsi;

    if (nextEn !== blk.english || nextFa !== blk.farsi) {
      if (blk.type === 'paragraph') {
        const textActuallyChanged =
          normalizeProseMatchKey(nextEn) !== normalizeProseMatchKey(blk.english) ||
          normalizeProseMatchKey(nextFa ?? '') !== normalizeProseMatchKey(blk.farsi ?? '');
        next[idx] = {
          ...blk,
          english: nextEn,
          ...(nextFa ? { farsi: nextFa } : {}),
          ...(textActuallyChanged ? { a: undefined } : {}),
        };
      } else {
        next[idx] = {
          ...blk,
          english: nextEn,
          ...(nextFa ? { farsi: nextFa } : {}),
        };
      }
    }
  });

  return next;
}

/**
 * Sync edited page-level `english` / `farsi` text back into `meta.blocks`
 * so saved `BookPage.meta` JSON stays aligned with prose edits and EPUB imports.
 */
export function syncProseToMetaBlocks(
  meta: ReaderPageMeta | undefined,
  pageEnglish?: string | null,
  pageFarsi?: string | null,
): ReaderPageMeta | undefined {
  if (!meta?.blocks || meta.blocks.length === 0) return meta;
  const hydrated = hydrateBlocksWithPageProse(meta.blocks, pageEnglish, pageFarsi);
  if (hydrated === meta.blocks) return meta;
  return {
    ...meta,
    blocks: hydrated,
  };
}

