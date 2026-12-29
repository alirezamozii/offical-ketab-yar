import {
  applyBlockPatches,
  syncProseToMetaBlocks,
  type BlockTranslationPatch,
} from '@/lib/reader/page-meta';
import type { ReaderPageMeta } from '@/lib/reader/types';

export interface EpubTranslationConflict {
  pageNumber: number;
  oldFarsi: string;
  newFarsi: string;
  action: 'pending' | 'overwrite' | 'keep';
}

export interface EpubTranslationApplyInput {
  parsedBook: {
    pages: Array<{
      pageNumber: number;
      english: string;
      farsi?: string;
      meta?: ReaderPageMeta;
      [key: string]: unknown;
    }>;
    chapters?: Array<{
      order: number;
      title: string;
      titleFa?: string;
      startPage?: number;
      [key: string]: unknown;
    }>;
    [key: string]: unknown;
  };
  payload: unknown;
}

export interface EpubTranslationApplyResult {
  mergedPages: EpubTranslationApplyInput['parsedBook']['pages'];
  mergedChapters: EpubTranslationApplyInput['parsedBook']['chapters'];
  conflicts: EpubTranslationConflict[];
  warnings: string[];
  matchedPagesCount: number;
  blocksPatchedCount: number;
  chaptersPatchedCount: number;
  emptyPageNumbers: number[];
}

function normalizeSnippet(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/^#{1,3}\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function findMatchingBookPage(
  inc: Record<string, unknown>,
  pages: EpubTranslationApplyInput['parsedBook']['pages'],
  byPageNumber: Map<number, number>,
  pageByBlockId: Map<string, number>,
): number | null {
  const rawPageNum = Number(inc.pageNumber);
  if (Number.isFinite(rawPageNum) && rawPageNum > 0 && byPageNumber.has(rawPageNum)) {
    return rawPageNum;
  }

  // Fallback 1: match by structured block ID across ALL pages
  if (inc.blocks && typeof inc.blocks === 'object' && !Array.isArray(inc.blocks)) {
    for (const blockId of Object.keys(inc.blocks)) {
      const targetPage = pageByBlockId.get(blockId);
      if (targetPage !== undefined) return targetPage;
    }
  }

  // Fallback 2: match by normalized English text snippet (>= 24 chars) across ALL pages
  const snippet = normalizeSnippet(inc.en ?? inc.english);
  if (snippet.length >= 24) {
    const prefix = snippet.slice(0, 80);
    for (const p of pages) {
      const pNorm = normalizeSnippet(p.english);
      if (pNorm && (pNorm === snippet || pNorm.startsWith(prefix) || snippet.startsWith(pNorm.slice(0, 80)))) {
        return p.pageNumber;
      }
    }
  }

  return null;
}

/**
 * Globally merges AI-translated JSON (pages, blocks/OCR patches, and chapters)
 * across the entire parsed EPUB book regardless of the currently active filter.
 */
export function applyEpubTranslationsPayload({
  parsedBook,
  payload,
}: EpubTranslationApplyInput): EpubTranslationApplyResult {
  const pages = parsedBook.pages || [];
  const chapters = parsedBook.chapters || [];
  const rawObj =
    payload && typeof payload === 'object' && !Array.isArray(payload)
      ? (payload as Record<string, unknown>)
      : null;
  const incomingPages: unknown[] = Array.isArray(payload)
    ? payload
    : Array.isArray(rawObj?.pages)
      ? (rawObj.pages as unknown[])
      : [];
  const incomingChapters: unknown[] = Array.isArray(rawObj?.chapters)
    ? (rawObj.chapters as unknown[])
    : [];

  const byPageNumber = new Map<number, number>();
  const pageByBlockId = new Map<string, number>();

  pages.forEach((p, idx) => {
    const pNum = Number(p.pageNumber);
    if (Number.isFinite(pNum) && pNum > 0) {
      byPageNumber.set(pNum, idx);
      const blocks = p.meta?.blocks;
      if (Array.isArray(blocks)) {
        for (const blk of blocks) {
          if (blk && typeof blk.id === 'string') {
            pageByBlockId.set(blk.id, pNum);
          }
        }
      }
    }
  });

  const matchedIncomingByPage = new Map<number, Record<string, unknown>>();
  const unmatchedNumbers: number[] = [];
  let invalidCount = 0;

  for (const rawItem of incomingPages) {
    if (!rawItem || typeof rawItem !== 'object') {
      invalidCount++;
      continue;
    }
    const inc = rawItem as Record<string, unknown>;
    const targetPageNum = findMatchingBookPage(inc, pages, byPageNumber, pageByBlockId);
    if (targetPageNum !== null) {
      matchedIncomingByPage.set(targetPageNum, inc);
    } else {
      const candidateNum = Number(inc.pageNumber);
      if (Number.isFinite(candidateNum) && candidateNum > 0) {
        unmatchedNumbers.push(candidateNum);
      } else {
        invalidCount++;
      }
    }
  }

  const warnings: string[] = [];
  if (invalidCount > 0) {
    warnings.push(`${invalidCount} مورد در JSON ورودی شماره صفحه یا محتوای قابل تطبیق نداشت و نادیده گرفته شد.`);
  }
  if (unmatchedNumbers.length > 0) {
    const sample = unmatchedNumbers.slice(0, 8).join(', ');
    warnings.push(
      `شماره صفحه‌های زیر در کتاب یافت نشدند: ${sample}${unmatchedNumbers.length > 8 ? '...' : ''}`,
    );
  }

  const conflicts: EpubTranslationConflict[] = [];
  const emptyPageNumbers: number[] = [];
  let blocksPatchedCount = 0;
  let matchedPagesCount = 0;

  const mergedPages = pages.map((existing) => {
    const inc = matchedIncomingByPage.get(existing.pageNumber);
    if (!inc) return existing;

    matchedPagesCount++;
    const incomingFa = String(inc.fa ?? inc.farsi ?? '').trim();
    const existingFa = String(existing.farsi ?? '').trim();
    let nextMeta = existing.meta;
    const hasBlocksPayload = Boolean(inc.blocks && typeof inc.blocks === 'object' && !Array.isArray(inc.blocks));

    if (!incomingFa && !hasBlocksPayload) {
      emptyPageNumbers.push(existing.pageNumber);
    }

    if (hasBlocksPayload) {
      if (existing.meta?.blocks && Array.isArray(existing.meta.blocks)) {
        const patchRes = applyBlockPatches(
          existing.meta.blocks,
          inc.blocks as Record<string, BlockTranslationPatch>,
        );
        blocksPatchedCount += patchRes.appliedCount;
        nextMeta = {
          ...existing.meta,
          blocks: patchRes.blocks,
        };
        for (const w of patchRes.warnings) {
          warnings.push(`صفحه ${existing.pageNumber}: ${w}`);
        }
      } else {
        warnings.push(
          `صفحه ${existing.pageNumber}: داده blocks دریافت شد ولی این صفحه بلوک ساختاریافته ندارد.`,
        );
      }
    }

    const nextFarsi = incomingFa || existingFa;
    if (nextMeta?.blocks && Array.isArray(nextMeta.blocks) && nextMeta.blocks.length > 0 && nextFarsi) {
      nextMeta = syncProseToMetaBlocks(nextMeta, existing.english, nextFarsi);
    }

    if (incomingFa && existingFa && existingFa !== incomingFa) {
      conflicts.push({
        pageNumber: existing.pageNumber,
        oldFarsi: existingFa,
        newFarsi: incomingFa,
        action: 'pending',
      });
    }

    return {
      ...existing,
      farsi: nextFarsi,
      meta: nextMeta,
    };
  });

  if (emptyPageNumbers.length > 0) {
    const sample = emptyPageNumbers.slice(0, 8).join(', ');
    warnings.push(
      `برای صفحه‌های ${sample}${emptyPageNumbers.length > 8 ? '...' : ''} نه متن ترجمه (fa) و نه blocks ارسال شده بود.`,
    );
  }

  // Merge translated chapter titles globally across parsedBook.chapters
  let chaptersPatchedCount = 0;
  let mergedChapters = chapters;
  if (incomingChapters.length > 0 && chapters.length > 0) {
    const byOrder = new Map<number, string>();
    const byNormTitle = new Map<string, string>();
    for (const rawCh of incomingChapters) {
      if (!rawCh || typeof rawCh !== 'object') continue;
      const ch = rawCh as Record<string, unknown>;
      const titleFa = String(ch.titleFa ?? ch.fa ?? '').trim();
      if (!titleFa) continue;
      const ord = Number(ch.order);
      if (Number.isFinite(ord) && ord > 0) {
        byOrder.set(ord, titleFa);
      }
      const normEn = normalizeSnippet(ch.title ?? ch.titleEn);
      if (normEn) {
        byNormTitle.set(normEn, titleFa);
      }
    }

    mergedChapters = chapters.map((ch) => {
      const nextFa =
        byOrder.get(ch.order) ||
        byNormTitle.get(normalizeSnippet(ch.title)) ||
        '';
      if (nextFa && nextFa !== ch.titleFa) {
        chaptersPatchedCount++;
        return { ...ch, titleFa: nextFa };
      }
      return ch;
    });
  }

  return {
    mergedPages,
    mergedChapters,
    conflicts,
    warnings,
    matchedPagesCount,
    blocksPatchedCount,
    chaptersPatchedCount,
    emptyPageNumbers,
  };
}
