/**
 * src/lib/reader/highlight-engine.ts
 * -----------------------------------------------------------------------------
 * Pure TypeScript Client Engine for phrase-level bidirectional EN <-> FA
 * highlighting and quote alignment (zero React dependencies).
 *
 * Includes:
 * - DOM selection offset reader (bug-proof around nested `<mark>` tags)
 * - Word-boundary snapper powered by `Intl.Segmenter` (protects Persian ZWNJ `\u200c`)
 * - Bidirectional target mapper with Anti-Bleed (< 20% edge filter) & short-gap
 *   Persian bridging (keeps distant split compound verbs separate!)
 * - Sweep-line overlap flattener producing non-overlapping render segments
 * - Discontinuous span text joiner (` ... `)
 * - Multi-paragraph quote builder splitting selections across `[data-pid]` nodes
 * -----------------------------------------------------------------------------
 */

import type {
  AlignmentPair,
  BilingualParagraphData,
  DraftSelectionPreview,
  QuoteSpan,
  RangeTuple,
} from '@/types/alignment';

const SHORT_BRIDGE_REGEX = /^[\s،,.:؛!؟\-–—]*(?:و|به|در|از|را|که|با|تا)?[\s،,.:؛!؟\-–—]*$/;

function overlapLen(a: RangeTuple, b: RangeTuple): number {
  return Math.max(0, Math.min(a[1], b[1]) - Math.max(a[0], b[0]));
}

/**
 * Computes exact UTF-16 `[start, end]` offsets of a DOM `Range` relative to
 * `paragraphEl`'s concatenated text content, regardless of existing `<mark>` nodes.
 */
export function getSelectionOffsetsInParagraph(
  paragraphEl: HTMLElement,
  range: Range,
): RangeTuple | null {
  if (typeof document === 'undefined') return null;
  if (!paragraphEl.contains(range.commonAncestorContainer)) return null;

  const preStart = document.createRange();
  preStart.selectNodeContents(paragraphEl);
  preStart.setEnd(range.startContainer, range.startOffset);
  const start = preStart.toString().length;

  const preEnd = document.createRange();
  preEnd.selectNodeContents(paragraphEl);
  preEnd.setEnd(range.endContainer, range.endOffset);
  const end = preEnd.toString().length;

  return start < end ? [start, end] : null;
}

/**
 * Snaps a raw UTF-16 `[start, end]` range to whole-word boundaries using
 * `Intl.Segmenter` so English words and Persian words with half-spaces (`\u200c`)
 * are never split mid-letter. Leading/trailing whitespace is trimmed.
 */
export function snapToWordBoundaries(
  text: string,
  [start, end]: RangeTuple,
  lang: 'en' | 'fa',
): RangeTuple {
  const len = text.length;
  let snappedStart = Math.max(0, Math.min(len, start));
  let snappedEnd = Math.max(snappedStart, Math.min(len, end));

  if (len === 0 || snappedStart === snappedEnd) {
    return [snappedStart, snappedEnd];
  }

  // Trim whitespace first so trailing spaces from browser double-click never
  // expand into the adjacent word.
  while (snappedStart < snappedEnd && /\s/.test(text[snappedStart])) snappedStart++;
  while (snappedEnd > snappedStart && /\s/.test(text[snappedEnd - 1])) snappedEnd--;

  if (snappedStart === snappedEnd) {
    return [snappedStart, snappedEnd];
  }

  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    const segmenter = new Intl.Segmenter(lang === 'fa' ? 'fa-IR' : 'en-US', {
      granularity: 'word',
    });
    for (const seg of segmenter.segment(text)) {
      const segStart = seg.index;
      const segEnd = seg.index + seg.segment.length;
      if (!seg.isWordLike) continue;

      if (segStart < snappedStart && snappedStart < segEnd) snappedStart = segStart;
      if (segStart < snappedEnd && snappedEnd < segEnd) snappedEnd = segEnd;
    }

    // Protect Persian half-space (ZWNJ `\u200c`) compound words: if a word
    // boundary stopped right at a ZWNJ, keep extending across the compound word
    // when the adjacent character is a letter (e.g., `غبار\u200cگرفته`, `می\u200cگفتند`).
    if (lang === 'fa') {
      while (snappedStart > 1 && text[snappedStart - 1] === '\u200c' && /\p{L}/u.test(text[snappedStart - 2])) {
        let wordBegin = snappedStart - 2;
        while (wordBegin > 0 && /[\p{L}\u200c]/u.test(text[wordBegin - 1])) wordBegin--;
        snappedStart = wordBegin;
      }
      while (snappedEnd + 1 < len && text[snappedEnd] === '\u200c' && /\p{L}/u.test(text[snappedEnd + 1])) {
        let wordFinish = snappedEnd + 1;
        while (wordFinish < len && /[\p{L}\u200c]/u.test(text[wordFinish])) wordFinish++;
        snappedEnd = wordFinish;
      }
    }
  } else {
    const wordChar = lang === 'fa' ? /[\p{L}\p{N}\u200c]/u : /[\p{L}\p{N}’']/u;
    while (snappedStart > 0 && wordChar.test(text[snappedStart - 1])) snappedStart--;
    while (snappedEnd < len && wordChar.test(text[snappedEnd])) snappedEnd++;
  }

  while (snappedStart < snappedEnd && /\s/.test(text[snappedStart])) snappedStart++;
  while (snappedEnd > snappedStart && /\s/.test(text[snappedEnd - 1])) snappedEnd--;

  return [snappedStart, snappedEnd];
}

/**
 * Bidirectional mapper from a selection range in `sourceLang` to 1 or more
 * UTF-16 ranges in the target language.
 *
 * - Falls back to full paragraph `[[0, targetText.length]]` for legacy books
 *   without `alignment`.
 * - Anti-Bleed: when multiple chunks overlap the selection, edge chunks with
 *   less than 20% overlap ratio are dropped.
 * - Short-gap bridging: merges contiguous target ranges or gaps `<= 5` chars
 *   matching spaces/punctuation/short Persian linkers (`و`, `به`, `در`, `از`,
 *   `را`, `که`, `با`, `تا`). Distant split-verb parts remain separate spans!
 */
function splitSentenceRanges(text: string): RangeTuple[] {
  const ranges: RangeTuple[] = [];
  const regex = /[^.!?؟]+[.!?؟]*/g;
  for (const match of text.matchAll(regex)) {
    const raw = match[0];
    const start = match.index ?? 0;
    const trimmedStart = start + (raw.length - raw.trimStart().length);
    const trimmedEnd = start + raw.trimEnd().length;
    if (trimmedEnd > trimmedStart) {
      ranges.push([trimmedStart, trimmedEnd]);
    }
  }
  return ranges.length > 0 ? ranges : [[0, text.length]];
}

function smartProportionalTargetRange(
  sourceRange: RangeTuple,
  sourceLang: 'en' | 'fa',
  sourceText: string,
  targetText: string,
): RangeTuple[] {
  const targetLang: 'en' | 'fa' = sourceLang === 'en' ? 'fa' : 'en';
  const srcLen = sourceText.length;
  if (srcLen === 0) return [[0, targetText.length]];

  // Stage 1: Narrow to matching sentence whenever possible so highlighting one
  // word never floods the entire multi-sentence paragraph.
  const srcSentences = splitSentenceRanges(sourceText);
  const dstSentences = splitSentenceRanges(targetText);
  const srcCenter = (sourceRange[0] + sourceRange[1]) / 2;

  let srcSentIdx = srcSentences.findIndex(([s, e]) => srcCenter >= s && srcCenter <= e);
  if (srcSentIdx === -1) srcSentIdx = 0;

  const srcSent = srcSentences[srcSentIdx];
  const dstSentIdx =
    srcSentences.length === dstSentences.length
      ? srcSentIdx
      : Math.min(
          dstSentences.length - 1,
          Math.floor((srcSentIdx / Math.max(srcSentences.length, 1)) * dstSentences.length),
        );
  const dstSent = dstSentences[dstSentIdx];

  // Stage 2: Project selection ratio inside the sentence onto the target sentence
  // and snap cleanly to whole-word boundaries (protecting Persian ZWNJ).
  const srcSentLen = Math.max(1, srcSent[1] - srcSent[0]);
  const dstSentLen = Math.max(1, dstSent[1] - dstSent[0]);
  const relStart = Math.max(0, Math.min(1, (sourceRange[0] - srcSent[0]) / srcSentLen));
  const relEnd = Math.max(relStart, Math.min(1, (sourceRange[1] - srcSent[0]) / srcSentLen));

  const rawStart = dstSent[0] + Math.floor(relStart * dstSentLen);
  const rawEnd = dstSent[0] + Math.max(Math.ceil(relEnd * dstSentLen), rawStart - dstSent[0] + 1);
  const snapped = snapToWordBoundaries(targetText, [rawStart, Math.min(dstSent[1], rawEnd)], targetLang);
  return snapped[1] > snapped[0] ? [snapped] : [dstSent];
}

export function mapSelectionToTarget(
  sourceRange: RangeTuple,
  sourceLang: 'en' | 'fa',
  alignment: AlignmentPair[] | undefined,
  targetText: string,
  sourceText?: string,
): RangeTuple[] {
  if (!targetText) return [];
  if (!alignment || alignment.length === 0) {
    if (sourceText && sourceText.length > 0) {
      return smartProportionalTargetRange(sourceRange, sourceLang, sourceText, targetText);
    }
    return [[0, targetText.length]];
  }

  const hits = alignment
    .map(([enRange, faRanges]) => {
      const srcRanges = sourceLang === 'en' ? [enRange] : faRanges;
      const dstRanges = sourceLang === 'en' ? faRanges : [enRange];

      const totalSrcLen = srcRanges.reduce((sum, r) => sum + Math.max(0, r[1] - r[0]), 0) || 1;
      const totalOverlap = srcRanges.reduce((sum, r) => sum + overlapLen(sourceRange, r), 0);
      return { ratio: totalOverlap / totalSrcLen, overlap: totalOverlap, dstRanges };
    })
    .filter((h) => h.overlap > 0);

  if (hits.length === 0) return [];

  // Anti-Bleed: drop grazed edge chunks below 20% coverage when multiple chunks are hit
  const filtered = hits.length > 1 ? hits.filter((h) => h.ratio >= 0.2) : hits;
  const activeHits = filtered.length > 0 ? filtered : hits;

  const rawRanges = activeHits
    .flatMap((h) => h.dstRanges)
    .map(([s, e]) => [Math.max(0, s), Math.min(targetText.length, e)] as RangeTuple)
    .filter(([s, e]) => e > s)
    .sort((a, b) => a[0] - b[0]);

  const merged: RangeTuple[] = [];
  for (const r of rawRanges) {
    const prev = merged[merged.length - 1];
    if (!prev) {
      merged.push([r[0], r[1]]);
      continue;
    }
    const gapText = targetText.slice(prev[1], r[0]);
    if (r[0] <= prev[1] || (gapText.length <= 5 && SHORT_BRIDGE_REGEX.test(gapText))) {
      prev[1] = Math.max(prev[1], r[1]);
    } else {
      merged.push([r[0], r[1]]);
    }
  }

  return merged;
}

export interface HighlightOverlayItem {
  id: string;
  start: number;
  end: number;
  color: string;
  /** True when rendering a transient Live Preview before the user saves. */
  isPreview?: boolean;
  /** Higher values win visual background color when highlights overlap. */
  priority?: number;
}

export interface RenderSegment {
  start: number;
  end: number;
  text: string;
  quoteIds: string[];
  color?: string;
  isPreview?: boolean;
}

/**
 * Sweep-line flattener that converts overlapping highlight ranges into a clean,
 * non-overlapping list of segments for safe `<mark>` rendering without nested DOM.
 * Later (or higher-priority) highlights win the visible color.
 */
export function buildRenderSegments(
  text: string,
  highlights: HighlightOverlayItem[],
): RenderSegment[] {
  const len = text.length;
  if (len === 0) return [];
  if (!highlights || highlights.length === 0) {
    return [{ start: 0, end: len, text, quoteIds: [] }];
  }

  const clamped = highlights
    .map((h, order) => ({
      ...h,
      start: Math.max(0, Math.min(len, h.start)),
      end: Math.max(0, Math.min(len, h.end)),
      order,
    }))
    .filter((h) => h.end > h.start);

  if (clamped.length === 0) {
    return [{ start: 0, end: len, text, quoteIds: [] }];
  }

  const pointSet = new Set<number>([0, len]);
  for (const h of clamped) {
    pointSet.add(h.start);
    pointSet.add(h.end);
  }
  const points = Array.from(pointSet).sort((a, b) => a - b);

  const segments: RenderSegment[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const start = points[i];
    const end = points[i + 1];
    if (end <= start) continue;

    const active = clamped.filter((h) => h.start <= start && h.end >= end);
    if (active.length === 0) {
      segments.push({
        start,
        end,
        text: text.slice(start, end),
        quoteIds: [],
      });
      continue;
    }

    // Highest priority wins; tie-breaker is latest order in input list.
    let top = active[0];
    for (let j = 1; j < active.length; j++) {
      const candidate = active[j];
      const topPri = top.priority ?? 0;
      const candPri = candidate.priority ?? 0;
      if (candPri > topPri || (candPri === topPri && candidate.order > top.order)) {
        top = candidate;
      }
    }

    segments.push({
      start,
      end,
      text: text.slice(start, end),
      quoteIds: Array.from(new Set(active.map((h) => h.id))),
      color: top.color,
      isPreview: Boolean(top.isPreview),
    });
  }

  return segments;
}

/**
 * Extracts text for one or more spans inside a single paragraph, joining
 * discontinuous spans (e.g., split Persian compound verbs) with ` ... `.
 */
export function joinDiscontinuousSpans(
  text: string,
  ranges: RangeTuple[],
  separator: string = ' ... ',
): string {
  if (!text || ranges.length === 0) return '';
  const sorted = [...ranges].sort((a, b) => a[0] - b[0]);
  return sorted
    .map(([s, e]) => text.slice(Math.max(0, s), Math.min(text.length, e)).trim())
    .filter(Boolean)
    .join(separator);
}

/**
 * Formats all spans for a quote across one or more paragraphs into a clean
 * display string. Discontinuous spans inside a paragraph join with ` ... `.
 */
export function formatQuoteSpansText(
  spans: QuoteSpan[],
  getParagraphText: (pId: string) => string | undefined,
): string {
  if (!spans || spans.length === 0) return '';
  const byPid = new Map<string, RangeTuple[]>();
  const order: string[] = [];
  for (const sp of spans) {
    if (!byPid.has(sp.pId)) {
      byPid.set(sp.pId, []);
      order.push(sp.pId);
    }
    byPid.get(sp.pId)!.push([sp.start, sp.end]);
  }
  return order
    .map((pId) => {
      const txt = getParagraphText(pId);
      if (!txt) return '';
      return joinDiscontinuousSpans(txt, byPid.get(pId)!);
    })
    .filter(Boolean)
    .join('\n');
}

export interface ParagraphSelectionSlice {
  pId: string;
  range: RangeTuple;
}

/**
 * Builds a single unified `DraftSelectionPreview` from one or more paragraph
 * selection slices (supporting multi-paragraph selections cleanly per guardrail #4).
 */
export function buildDraftQuoteFromSelections(
  slices: ParagraphSelectionSlice[],
  sourceLang: 'en' | 'fa',
  paragraphMap: Map<string, BilingualParagraphData>,
): DraftSelectionPreview | null {
  if (!slices || slices.length === 0) return null;

  const enSpans: QuoteSpan[] = [];
  const faSpans: QuoteSpan[] = [];
  const pIds: string[] = [];

  for (const slice of slices) {
    const data = paragraphMap.get(slice.pId);
    if (!data) continue;
    const srcText = sourceLang === 'en' ? data.en : data.fa;
    const dstText = sourceLang === 'en' ? data.fa : data.en;
    if (!srcText) continue;

    const snapped = snapToWordBoundaries(srcText, slice.range, sourceLang);
    if (snapped[1] <= snapped[0]) continue;

    const mapped = mapSelectionToTarget(snapped, sourceLang, data.a, dstText, srcText);
    pIds.push(slice.pId);

    if (sourceLang === 'en') {
      enSpans.push({ pId: slice.pId, start: snapped[0], end: snapped[1] });
      for (const [ms, me] of mapped) {
        faSpans.push({ pId: slice.pId, start: ms, end: me });
      }
    } else {
      faSpans.push({ pId: slice.pId, start: snapped[0], end: snapped[1] });
      for (const [ms, me] of mapped) {
        enSpans.push({ pId: slice.pId, start: ms, end: me });
      }
    }
  }

  if (pIds.length === 0) return null;

  const getEn = (id: string) => paragraphMap.get(id)?.en;
  const getFa = (id: string) => paragraphMap.get(id)?.fa;

  return {
    sourceLang,
    enSpans,
    faSpans,
    enText: formatQuoteSpansText(enSpans, getEn),
    faText: formatQuoteSpansText(faSpans, getFa),
    pIds,
  };
}
