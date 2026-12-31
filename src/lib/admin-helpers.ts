/**
 * Pure helper utilities shared by the Bookzi admin panel,
 * the unified Real-Reader editor, and prompt/JSON validation.
 */

export type InlineFormatKind =
  | 'bold'
  | 'italic'
  | 'heading'
  | 'quote'
  | 'highlight'
  | 'vocab';

export interface EditablePage {
  pageNumber: number;
  english: string;
  farsi: string;
  type: string;
  meta?: unknown;
}

export interface EditableChapter {
  order: number;
  title: string;
  titleFa: string;
  slug: string;
  startPage: number;
}

export interface FormatResult {
  text: string;
  selectionStart: number;
  selectionEnd: number;
}

/**
 * Wrap or prefix the selected text (or insert a placeholder) using Bookzi's
 * lightweight markdown-compatible inline formatting tokens.
 */
export function applyInlineFormat(
  text: string,
  start: number,
  end: number,
  kind: InlineFormatKind,
): FormatResult {
  const safeStart = Math.max(0, Math.min(start, text.length));
  const safeEnd = Math.max(safeStart, Math.min(end, text.length));
  const before = text.slice(0, safeStart);
  const selected = text.slice(safeStart, safeEnd);
  const after = text.slice(safeEnd);

  const wrap = (prefix: string, suffix: string, placeholder: string): FormatResult => {
    const content = selected || placeholder;
    // Toggle off if already wrapped identically
    if (
      selected &&
      before.endsWith(prefix) &&
      after.startsWith(suffix)
    ) {
      const nextBefore = before.slice(0, before.length - prefix.length);
      const nextAfter = after.slice(suffix.length);
      return {
        text: `${nextBefore}${selected}${nextAfter}`,
        selectionStart: nextBefore.length,
        selectionEnd: nextBefore.length + selected.length,
      };
    }
    const nextText = `${before}${prefix}${content}${suffix}${after}`;
    return {
      text: nextText,
      selectionStart: safeStart + prefix.length,
      selectionEnd: safeStart + prefix.length + content.length,
    };
  };

  const prefixLine = (marker: string, placeholder: string): FormatResult => {
    const lineStart = before.lastIndexOf('\n') + 1;
    const lineEndIdx = text.indexOf('\n', safeEnd);
    const lineEnd = lineEndIdx === -1 ? text.length : lineEndIdx;
    const lineContent = text.slice(lineStart, lineEnd);

    if (lineContent.startsWith(marker)) {
      const stripped = lineContent.slice(marker.length);
      const nextText = `${text.slice(0, lineStart)}${stripped}${text.slice(lineEnd)}`;
      return {
        text: nextText,
        selectionStart: Math.max(lineStart, safeStart - marker.length),
        selectionEnd: Math.max(lineStart, safeEnd - marker.length),
      };
    }

    const content = lineContent || placeholder;
    const nextText = `${text.slice(0, lineStart)}${marker}${content}${text.slice(lineEnd)}`;
    return {
      text: nextText,
      selectionStart: lineStart + marker.length,
      selectionEnd: lineStart + marker.length + content.length,
    };
  };

  switch (kind) {
    case 'bold':
      return wrap('**', '**', 'متن ضخیم');
    case 'italic':
      return wrap('*', '*', 'متن مورب');
    case 'highlight':
      return wrap('==', '==', 'بخش برجسته');
    case 'vocab':
      return wrap('[[', ']]', 'واژه کلیدی');
    case 'heading':
      return prefixLine('## ', 'عنوان بخش');
    case 'quote':
      return prefixLine('> ', 'نقل‌قول');
  }
}

/**
 * Count non-empty paragraphs separated by blank lines.
 */
export function countParagraphs(text: string | null | undefined): number {
  if (!text) return 0;
  return text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean).length;
}

/**
 * Compare English & Persian paragraph parity for the bilingual reader.
 */
export function checkParagraphParity(
  english: string | null | undefined,
  farsi: string | null | undefined,
): {
  englishCount: number;
  farsiCount: number;
  isMatched: boolean;
  isMissingTranslation: boolean;
  delta: number;
} {
  const englishCount = countParagraphs(english);
  const farsiCount = countParagraphs(farsi);
  const isMissingTranslation = englishCount > 0 && farsiCount === 0;
  return {
    englishCount,
    farsiCount,
    isMatched: englishCount === farsiCount,
    isMissingTranslation,
    delta: farsiCount - englishCount,
  };
}

/**
 * Split a paragraph/page text into two clean segments at cursor offset.
 */
export function splitTextAtCursor(text: string, cursorPos: number): [string, string] {
  const safe = Math.max(0, Math.min(cursorPos, text.length));
  const first = text.slice(0, safe).trimEnd();
  const second = text.slice(safe).trimStart();
  return [first, second];
}

/**
 * Ensure page numbers are strictly sequential starting at 1.
 */
export function renumberPages<T extends { pageNumber: number }>(pages: T[]): T[] {
  return pages.map((p, idx) => ({
    ...p,
    pageNumber: idx + 1,
  }));
}

/**
 * Create a blank editable page ready for insertion.
 */
export function createEmptyPage(pageNumber: number): EditablePage {
  return {
    pageNumber,
    english: '',
    farsi: '',
    type: 'text',
  };
}

/**
 * Move an item in an array and return a new array.
 */
export function reorderItems<T>(items: T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= items.length ||
    toIndex >= items.length
  ) {
    return items.slice();
  }
  const next = items.slice();
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

/**
 * Generate a clean URL-friendly slug from English or Persian-safe ASCII.
 */
export function makeCleanSlug(value: string, fallback = 'item'): string {
  const slug = value
    .toLowerCase()
    .trim()
    .replace(/['"`]/g, '')
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || fallback;
}

export interface JsonValidationSummary {
  valid: boolean;
  error?: string;
  warnings: string[];
  summary: string[];
  parsed?: unknown;
}

/**
 * Extract raw JSON text from possible markdown code fences.
 */
export function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) return fenced[1].trim();
  // Strip Gemini Web's "JSON\nTree\nCode" widget header or surrounding prose
  const firstObj = trimmed.indexOf('{');
  const lastObj = trimmed.lastIndexOf('}');
  const firstArr = trimmed.indexOf('[');
  const lastArr = trimmed.lastIndexOf(']');
  if (firstObj !== -1 && lastObj > firstObj && (firstArr === -1 || firstObj < firstArr)) {
    return trimmed.slice(firstObj, lastObj + 1).trim();
  }
  if (firstArr !== -1 && lastArr > firstArr) {
    return trimmed.slice(firstArr, lastArr + 1).trim();
  }
  return trimmed;
}

/**
 * Validate imported JSON payload against the selected AI prompt schema
 * so admins receive crisp Persian feedback before hitting the server.
 */
export function validateImportedJson(
  promptId: string,
  rawInput: string,
): JsonValidationSummary {
  const cleaned = stripJsonFences(rawInput);
  if (!cleaned) {
    return { valid: false, error: 'متن JSON خالی است.', warnings: [], summary: [] };
  }

  let parsed: any;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err: any) {
    return {
      valid: false,
      error: `ساختار JSON نامعتبر است: ${err?.message || 'خطای نحو'}`,
      warnings: [],
      summary: [],
    };
  }

  const warnings: string[] = [];
  const summary: string[] = [];

  if (promptId === 'author') {
    if (!parsed?.name || typeof parsed.name !== 'string') {
      return { valid: false, error: 'فیلد الزامی name برای نویسنده یافت نشد.', warnings, summary };
    }
    summary.push(`نویسنده: ${parsed.nameFa || parsed.name}`);
    if (!parsed.bioFa) warnings.push('بیوگرافی کوتاه فارسی (bioFa) خالی است.');
    if (!parsed.biographyFa) warnings.push('زندگی‌نامه کامل فارسی (biographyFa) خالی است.');
  } else if (promptId === 'book-info') {
    const book = parsed?.book || parsed;
    if (!book?.title || typeof book.title !== 'string') {
      return { valid: false, error: 'فیلد الزامی title برای کتاب یافت نشد.', warnings, summary };
    }
    summary.push(`کتاب: ${book.title}`);
    if (book.level) summary.push(`سطح: ${book.level}`);
    if (Array.isArray(book.genres) && book.genres.length > 0) {
      summary.push(`${book.genres.length} ژانر`);
    }
    if (!book.description) warnings.push('توضیحات کتاب (description) خالی است.');
  } else if (promptId === 'book-content' || promptId === 'epub-batch') {
    const pages = Array.isArray(parsed) ? parsed : parsed?.pages;
    if (!Array.isArray(pages) || pages.length === 0) {
      return { valid: false, error: 'آرایه معتبر pages در خروجی وجود ندارد.', warnings, summary };
    }
    summary.push(`${pages.length} صفحه`);
    if (Array.isArray(parsed?.chapters) && parsed.chapters.length > 0) {
      summary.push(`${parsed.chapters.length} فصل`);
    }
    if (promptId === 'book-content' && !parsed?.bookSlug && !parsed?.slug) {
      warnings.push('فیلد bookSlug مشخص نشده است.');
    }
    let mismatches = 0;
    for (const p of pages) {
      const en = p?.english ?? p?.en ?? '';
      const fa = p?.farsi ?? p?.fa ?? '';
      if (en && fa && !checkParagraphParity(en, fa).isMatched) {
        mismatches++;
      }
    }
    if (mismatches > 0) {
      warnings.push(`تعداد پاراگراف در ${mismatches} صفحه با متن انگلیسی برابر نیست.`);
    }
  } else if (promptId === 'full-bundle') {
    const book = parsed?.book || parsed;
    if (!book?.title) {
      return { valid: false, error: 'فیلد title در بخش book الزامی است.', warnings, summary };
    }
    summary.push(`کتاب: ${book.title}`);
    if (parsed?.author?.name) summary.push(`نویسنده: ${parsed.author.nameFa || parsed.author.name}`);
    if (Array.isArray(parsed?.chapters)) summary.push(`${parsed.chapters.length} فصل`);
    if (Array.isArray(parsed?.pages)) summary.push(`${parsed.pages.length} صفحه`);
    else warnings.push('آرایه pages در پکیج کامل موجود نیست.');
  } else if (promptId === 'blog-post') {
    if (!parsed?.title) {
      return { valid: false, error: 'فیلد الزامی title برای مقاله یافت نشد.', warnings, summary };
    }
    summary.push(`مقاله: ${parsed.title}`);
    if (Array.isArray(parsed?.tags)) summary.push(`${parsed.tags.length} برچسب`);
    if (!parsed.excerpt) warnings.push('خلاصه مقاله (excerpt) خالی است.');
    if (!parsed.content) warnings.push('متن اصلی مقاله (content) خالی است.');
  } else if (promptId === 'quotes') {
    const quotes = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.quotes)
        ? parsed.quotes
        : parsed?.text
          ? [parsed]
          : [];
    if (quotes.length === 0) {
      return { valid: false, error: 'هیچ نقل‌قول معتبری در JSON یافت نشد.', warnings, summary };
    }
    summary.push(`${quotes.length} نقل‌قول`);
    const missingFa = quotes.filter((q: any) => !q?.textFa?.trim()).length;
    if (missingFa > 0) {
      warnings.push(`${missingFa} نقل‌قول بدون ترجمه فارسی است.`);
    }
  }

  return { valid: true, warnings, summary, parsed };
}

/**
 * Filter users by status/role segment and search query.
 */
export type UserSegmentFilter = 'all' | 'active' | 'banned' | 'staff';

export function filterManagedUsers<
  T extends {
    name: string | null;
    username: string | null;
    email: string | null;
    role: string;
    banned: boolean;
  },
>(users: T[], segment: UserSegmentFilter, query: string): T[] {
  const q = query.trim().toLowerCase();
  return users.filter((u) => {
    if (segment === 'active' && u.banned) return false;
    if (segment === 'banned' && !u.banned) return false;
    if (segment === 'staff' && !['OWNER', 'ADMIN', 'owner', 'admin', 'editor'].includes(u.role)) {
      return false;
    }
    if (!q) return true;
    return (
      (u.name || '').toLowerCase().includes(q) ||
      (u.username || '').toLowerCase().includes(q) ||
      (u.email || '').toLowerCase().includes(q)
    );
  });
}

/**
 * Format a number with Persian digits and thousands separator.
 */
export function formatFaNumber(value: number | null | undefined): string {
  const num = Number.isFinite(Number(value)) ? Number(value) : 0;
  return new Intl.NumberFormat('fa-IR').format(num);
}

/**
 * Format minutes into compact Persian hours/minutes copy.
 */
export function formatReadingDurationFa(minutes: number | null | undefined): string {
  const total = Math.max(0, Math.round(Number(minutes) || 0));
  if (total < 60) return `${formatFaNumber(total)} دقیقه`;
  const hours = Math.floor(total / 60);
  const rem = total % 60;
  if (rem === 0) return `${formatFaNumber(hours)} ساعت`;
  return `${formatFaNumber(hours)} ساعت و ${formatFaNumber(rem)} دقیقه`;
}

/**
 * Format CEFR level into clear Persian label.
 */
export function getCefrLabelFa(level: string | null | undefined): string {
  switch ((level || '').toUpperCase()) {
    case 'A1':
      return 'A1 · مبتدی';
    case 'A2':
      return 'A2 · مقدماتی';
    case 'B1':
      return 'B1 · متوسط';
    case 'B2':
      return 'B2 · متوسط پیشرفته';
    case 'C1':
      return 'C1 · پیشرفته';
    case 'C2':
      return 'C2 · مسلط';
    default:
      return level || 'نامشخص';
  }
}

/**
 * Compute book content completion ratio for editorial tables.
 */
export function computeTranslationProgress(
  pages: Array<{ english?: string; farsi?: string }>,
): { total: number; translated: number; percent: number } {
  const total = pages.length;
  if (total === 0) return { total: 0, translated: 0, percent: 0 };
  const translated = pages.filter((p) => (p.farsi || '').trim().length > 0).length;
  return {
    total,
    translated,
    percent: Math.round((translated / total) * 100),
  };
}

export interface RichTranslationProgress {
  pages: { total: number; translated: number; percent: number };
  blocks: { total: number; translated: number; percent: number };
  ocrLines: { total: number; translated: number; percent: number };
  /** Overall percentage weighting pages + structured blocks/OCR when present */
  overallPercent: number;
}

/**
 * Compute comprehensive translation completion across plain page prose,
 * structured blocks (images, tables, lists, callouts, quotes, footnotes),
 * and baked-in diagram OCR lines.
 */
export function computeRichTranslationProgress(
  pages: Array<{ english?: string; farsi?: string; meta?: unknown }>,
): RichTranslationProgress {
  const pageStats = computeTranslationProgress(pages);

  let blocksTotal = 0;
  let blocksTranslated = 0;
  let ocrTotal = 0;
  let ocrTranslated = 0;

  for (const p of pages) {
    const meta = p.meta;
    let parsedBlocks: unknown[] | undefined;
    if (meta && typeof meta === 'object' && Array.isArray((meta as { blocks?: unknown[] }).blocks)) {
      parsedBlocks = (meta as { blocks: unknown[] }).blocks;
    } else if (typeof meta === 'string' && meta.trim() && meta.trim() !== '{}') {
      try {
        const obj = JSON.parse(meta);
        if (obj && typeof obj === 'object' && Array.isArray(obj.blocks)) {
          parsedBlocks = obj.blocks;
        }
      } catch {
        // ignore invalid JSON meta
      }
    }

    if (!parsedBlocks) continue;
    for (const raw of parsedBlocks) {
      if (!raw || typeof raw !== 'object') continue;
      const b = raw as Record<string, unknown>;
      const type = String(b.type || '');
      if (type === 'divider' || type === 'code') continue;

      if (type === 'image') {
        if (b.presentation === 'logo' || b.presentation === 'divider') continue;
        const ocrLines = Array.isArray(b.ocrLines) ? (b.ocrLines as Array<{ text?: string; fa?: string }>) : [];
        const hasText =
          Boolean(String(b.figureLabel || '').trim()) ||
          Boolean(String(b.titleEn || '').trim()) ||
          Boolean(String(b.captionEn || '').trim()) ||
          Boolean(String(b.creditEn || '').trim()) ||
          (Array.isArray(b.sideLabelsEn) && b.sideLabelsEn.length > 0) ||
          (Array.isArray(b.labels) && b.labels.length > 0) ||
          ocrLines.length > 0;
        if (!hasText) continue;

        blocksTotal++;
        let lineDone = 0;
        for (const l of ocrLines) {
          if (String(l?.text || '').trim()) {
            ocrTotal++;
            if (String(l?.fa || '').trim()) {
              ocrTranslated++;
              lineDone++;
            }
          }
        }
        const metaMissing =
          (Boolean(String(b.captionEn || '').trim()) && !String(b.captionFa || '').trim()) ||
          (Boolean(String(b.titleEn || '').trim()) && !String(b.titleFa || '').trim()) ||
          (Boolean(String(b.figureLabel || '').trim()) && !String(b.figureLabelFa || '').trim()) ||
          (Boolean(String(b.creditEn || '').trim()) && !String(b.creditFa || '').trim());
        const ocrMissing = ocrLines.filter((l) => String(l?.text || '').trim()).length > lineDone;
        if (!metaMissing && !ocrMissing) blocksTranslated++;
        continue;
      }

      if (type === 'heading' || type === 'paragraph') {
        continue;
      }

      if (type === 'footnote' || type === 'quote') {
        if (!String(b.english || '').trim()) continue;
        blocksTotal++;
        if (String(b.farsi || '').trim()) blocksTranslated++;
        continue;
      }

      if (type === 'table') {
        blocksTotal++;
        const sections = Array.isArray(b.sections) ? (b.sections as Array<{ itemsEn?: unknown[]; itemsFa?: unknown[]; headingEn?: string; headingFa?: string }>) : [];
        if (sections.length > 0) {
          const allDone = sections.every(
            (s) =>
              (!String(s.headingEn || '').trim() || Boolean(String(s.headingFa || '').trim())) &&
              (!Array.isArray(s.itemsEn) || s.itemsEn.length === 0 || (Array.isArray(s.itemsFa) && s.itemsFa.length >= s.itemsEn.length)),
          );
          if (allDone) blocksTranslated++;
        } else {
          const rowsEn = Array.isArray(b.rowsEn) ? b.rowsEn : [];
          const rowsFa = Array.isArray(b.rowsFa) ? b.rowsFa : [];
          if (rowsEn.length === 0 || rowsFa.length >= rowsEn.length) blocksTranslated++;
        }
        continue;
      }

      if (type === 'list' || type === 'callout') {
        const itemsEn = Array.isArray(b.itemsEn) ? b.itemsEn : [];
        const itemsFa = Array.isArray(b.itemsFa) ? b.itemsFa : [];
        if (itemsEn.length === 0 && !String(b.titleEn || '').trim()) continue;
        blocksTotal++;
        const titleOk = !String(b.titleEn || '').trim() || Boolean(String(b.titleFa || '').trim());
        if (titleOk && itemsFa.length >= itemsEn.length) blocksTranslated++;
      }
    }
  }

  const blockPercent = blocksTotal > 0 ? Math.round((blocksTranslated / blocksTotal) * 100) : pageStats.percent;
  const ocrPercent = ocrTotal > 0 ? Math.round((ocrTranslated / ocrTotal) * 100) : 0;
  const totalUnits = pageStats.total + blocksTotal + ocrTotal;
  const doneUnits = pageStats.translated + blocksTranslated + ocrTranslated;
  const overallPercent = totalUnits > 0 ? Math.round((doneUnits / totalUnits) * 100) : 0;

  return {
    pages: pageStats,
    blocks: { total: blocksTotal, translated: blocksTranslated, percent: blockPercent },
    ocrLines: { total: ocrTotal, translated: ocrTranslated, percent: ocrPercent },
    overallPercent,
  };
}
