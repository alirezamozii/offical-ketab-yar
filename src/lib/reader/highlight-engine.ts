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
const ABBREV_END_RE =
  /(?:^|\s)(?:Mr|Mrs|Ms|Dr|Prof|St|Sr|Jr|Vs|vs|etc|e\.g|i\.e|[A-Z])\.$/;

function splitSentenceRanges(text: string): RangeTuple[] {
  const ranges: RangeTuple[] = [];
  let sentStart = 0;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch !== '.' && ch !== '!' && ch !== '?' && ch !== '؟') continue;

    // Avoid splitting on decimal numbers (e.g. 3.14) or ellipses (...)
    const next = text[i + 1];
    if (ch === '.' && (next === '.' || (next && /\d/.test(next)))) continue;

    // Avoid splitting on common English abbreviations like "Mr." / "Mrs." / "J.K."
    if (ch === '.') {
      const prefix = text.slice(Math.max(0, i - 10), i + 1);
      if (ABBREV_END_RE.test(prefix)) continue;
    }

    // Consume trailing closing quotes/brackets or repeated punctuation
    let end = i + 1;
    while (end < text.length && /[.!?؟"'”’)\]]/.test(text[end])) end++;

    // Only treat as boundary if followed by whitespace or end of text
    if (end < text.length && !/\s/.test(text[end])) continue;

    const raw = text.slice(sentStart, end);
    const trimmedStart = sentStart + (raw.length - raw.trimStart().length);
    const trimmedEnd = sentStart + raw.trimEnd().length;
    if (trimmedEnd > trimmedStart) {
      ranges.push([trimmedStart, trimmedEnd]);
    }
    sentStart = end;
    i = end - 1;
  }

  if (sentStart < text.length) {
    const raw = text.slice(sentStart);
    const trimmedStart = sentStart + (raw.length - raw.trimStart().length);
    const trimmedEnd = sentStart + raw.trimEnd().length;
    if (trimmedEnd > trimmedStart) {
      ranges.push([trimmedStart, trimmedEnd]);
    }
  }

  return ranges.length > 0 ? ranges : [[0, text.length]];
}

const PERSIAN_DIGIT_MAP: Record<string, string> = {
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
  '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
};

function normalizeFaForMatch(input: string): string {
  return input
    .replace(/[\u064B-\u065F\u0670]/g, '') // strip Arabic diacritics
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ة/g, 'ه')
    .replace(/أ|إ|آ/g, 'ا')
    .replace(/\u200c/g, '') // strip ZWNJ for fuzzy compare
    .replace(/[۰-۹٠-٩]/g, (d) => PERSIAN_DIGIT_MAP[d] ?? d)
    .toLowerCase()
    .trim();
}

function normalizeEnForMatch(input: string): string {
  return input.toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9'\s-]/g, '').trim();
}

function toPhoneticSkeleton(raw: string, lang: 'en' | 'fa'): string {
  if (lang === 'en') {
    const s = raw.toLowerCase().replace(/[^a-z]/g, '');
    let out = '';
    for (let i = 0; i < s.length; i++) {
      const two = s.slice(i, i + 2);
      if (two === 'sh') { out += 'ʃ'; i++; continue; }
      if (two === 'ch') { out += 'C'; i++; continue; }
      if (two === 'ph') { out += 'f'; i++; continue; }
      if (two === 'th') { out += 't'; i++; continue; }
      if (two === 'kh') { out += 'x'; i++; continue; }
      if (two === 'gh') { out += 'G'; i++; continue; }
      if (two === 'qu') { out += 'k'; i++; continue; }
      if (two === 'ck') { out += 'k'; i++; continue; }
      const ch = s[i];
      if ('aeiouy'.includes(ch)) continue;
      if (ch === 'c') out += 'k';
      else if (ch === 'j') out += 'g';
      else if (ch === 'w') out += 'v';
      else if (ch === 'x') out += 'ks';
      else out += ch;
    }
    return out.replace(/(.)\1+/g, '$1');
  }

  // Persian -> shared consonant skeleton
  const s = normalizeFaForMatch(raw);
  const map: Record<string, string> = {
    ب: 'b', پ: 'p', ت: 't', ط: 't', ث: 's', س: 's', ص: 's',
    ج: 'g', گ: 'g', چ: 'C', ح: 'h', ه: 'h', خ: 'x', د: 'd',
    ذ: 'z', ز: 'z', ض: 'z', ظ: 'z', ر: 'r', ژ: 'z', ش: 'ʃ',
    غ: 'G', ق: 'k', ف: 'f', ک: 'k', ل: 'l', م: 'm', ن: 'n',
    و: 'v',
  };
  let out = '';
  for (const ch of s) {
    const mapped = map[ch];
    if (mapped) out += mapped;
  }
  return out.replace(/(.)\1+/g, '$1');
}

function levenshteinSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const m = a.length;
  const n = b.length;
  const dp = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) dp[j] = j;
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = tmp;
    }
  }
  return 1 - dp[n] / Math.max(m, n);
}

interface WordToken {
  start: number;
  end: number;
  text: string;
  norm: string;
}

function tokenizeWordsInRange(text: string, range: RangeTuple, lang: 'en' | 'fa'): WordToken[] {
  const slice = text.slice(range[0], range[1]);
  const tokens: WordToken[] = [];
  const regex = lang === 'fa' ? /[\p{L}\p{N}\u200c]+/gu : /[A-Za-z0-9’']+/g;
  for (const match of slice.matchAll(regex)) {
    const word = match[0];
    const start = range[0] + (match.index ?? 0);
    const end = start + word.length;
    tokens.push({
      start,
      end,
      text: word,
      norm: lang === 'fa' ? normalizeFaForMatch(word) : normalizeEnForMatch(word),
    });
  }
  return tokens;
}

function stripCommonFaSuffix(norm: string): string {
  return norm.replace(/(?:های|ها|تر|ترین|اند|یم|ید|ند|ای|ان)$/, '');
}

export type AlignmentConfidence = 'exact' | 'anchor' | 'phonetic' | 'sentence' | 'approx';

export interface TargetAlignmentResult {
  ranges: RangeTuple[];
  confidence: AlignmentConfidence;
}

/**
 * 4-Tier Hybrid EN <-> FA alignment engine:
 *  - Tier 1 (`exact`): Precomputed phrase-level `alignment` pairs (`data.a`)
 *  - Tier 2 (`anchor`): Exact / stemmed lexical match from `candidateTranslations`
 *  - Tier 3 (`phonetic`): Shared consonant-skeleton match for proper nouns & loanwords
 *    (e.g. `Dursley` <-> `دورسلی`, `Privet` <-> `پرایوت` with zero dictionary lookup)
 *  - Tier 4 (`sentence` / `approx`): Abbreviation-aware sentence scoping + whole-word
 *    proportional projection (never floods an entire multi-sentence paragraph).
 */
export function resolveTargetWithConfidence(
  sourceRange: RangeTuple,
  sourceLang: 'en' | 'fa',
  alignment: AlignmentPair[] | undefined,
  targetText: string,
  sourceText?: string,
  candidateTranslations?: string[],
): TargetAlignmentResult {
  if (!targetText) return { ranges: [], confidence: 'approx' };

  // Tier 1: Exact precomputed phrase-level alignment
  if (alignment && alignment.length > 0) {
    const hits = alignment
      .map(([enRange, faRanges]) => {
        const srcRanges = sourceLang === 'en' ? [enRange] : faRanges;
        const dstRanges = sourceLang === 'en' ? faRanges : [enRange];
        const totalSrcLen = srcRanges.reduce((sum, r) => sum + Math.max(0, r[1] - r[0]), 0) || 1;
        const totalOverlap = srcRanges.reduce((sum, r) => sum + overlapLen(sourceRange, r), 0);
        return { ratio: totalOverlap / totalSrcLen, overlap: totalOverlap, dstRanges };
      })
      .filter((h) => h.overlap > 0);

    if (hits.length === 0) return { ranges: [], confidence: 'exact' };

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
    return { ranges: merged, confidence: 'exact' };
  }

  // Legacy callers without sourceText keep backwards-compatible full range
  if (!sourceText || sourceText.length === 0) {
    return { ranges: [[0, targetText.length]], confidence: 'approx' };
  }

  const targetLang: 'en' | 'fa' = sourceLang === 'en' ? 'fa' : 'en';
  const srcSentences = splitSentenceRanges(sourceText);
  const dstSentences = splitSentenceRanges(targetText);
  const srcLen = sourceText.length;
  const selLen = Math.max(1, sourceRange[1] - sourceRange[0]);

  // If the user selected almost the entire paragraph (>= 85%), highlight the full target paragraph.
  if (selLen / Math.max(1, srcLen) >= 0.85) {
    return { ranges: [[0, targetText.length]], confidence: 'sentence' };
  }

  // Find ALL sentences overlapped by the selection (fixes INCOMPLETE_FULL_PARA & multi-sentence selections)
  const overlappedIdxs: number[] = [];
  for (let i = 0; i < srcSentences.length; i++) {
    if (overlapLen(sourceRange, srcSentences[i]) > 0) overlappedIdxs.push(i);
  }

  if (overlappedIdxs.length > 1) {
    const firstIdx = overlappedIdxs[0];
    const lastIdx = overlappedIdxs[overlappedIdxs.length - 1];
    const coveredLen = srcSentences[lastIdx][1] - srcSentences[firstIdx][0];
    const mapIdx = (idx: number) =>
      srcSentences.length === dstSentences.length
        ? idx
        : Math.min(
            dstSentences.length - 1,
            Math.floor((idx / Math.max(srcSentences.length, 1)) * dstSentences.length),
          );

    // If selection covers >= 65% of the spanned multi-sentence range, return the full spanned target sentences.
    if (selLen / Math.max(1, coveredLen) >= 0.65) {
      const dstFirst = dstSentences[mapIdx(firstIdx)][0];
      const dstLast = dstSentences[mapIdx(lastIdx)][1];
      return { ranges: [[dstFirst, dstLast]], confidence: 'sentence' };
    }
  }

  const srcCenter = (sourceRange[0] + sourceRange[1]) / 2;
  let srcSentIdx = srcSentences.findIndex(([s, e]) => srcCenter >= s && srcCenter <= e);
  if (srcSentIdx === -1) srcSentIdx = overlappedIdxs[0] ?? 0;

  const srcSent = srcSentences[srcSentIdx];
  const dstSentIdx =
    srcSentences.length === dstSentences.length
      ? srcSentIdx
      : Math.min(
          dstSentences.length - 1,
          Math.floor((srcSentIdx / Math.max(srcSentences.length, 1)) * dstSentences.length),
        );
  const dstSent = dstSentences[dstSentIdx];

  const srcSentLen = Math.max(1, srcSent[1] - srcSent[0]);
  const dstSentLen = Math.max(1, dstSent[1] - dstSent[0]);
  const relCenter = Math.max(0, Math.min(1, (srcCenter - srcSent[0]) / srcSentLen));

  // If the selection is contained within a single sentence and covers >= 70% of it,
  // highlight that entire target sentence.
  if (overlappedIdxs.length <= 1 && selLen / srcSentLen >= 0.7) {
    return { ranges: [dstSent], confidence: 'sentence' };
  }

  const selectedSource = sourceText.slice(sourceRange[0], sourceRange[1]).trim();
  const srcWordTokens = tokenizeWordsInRange(sourceText, sourceRange, sourceLang);
  const dstTokens = tokenizeWordsInRange(targetText, dstSent, targetLang);

  // Tier 2: Lexical anchor match using provided dictionary/translation candidates
  if (candidateTranslations && candidateTranslations.length > 0 && dstTokens.length > 0) {
    let bestRange: RangeTuple | null = null;
    let bestScore = 0;
    let bestDist = Infinity;

    const normalizedCandidates = candidateTranslations
      .map((c) => (targetLang === 'fa' ? normalizeFaForMatch(c) : normalizeEnForMatch(c)))
      .filter((c) => c.length >= 2);

    for (const cand of normalizedCandidates) {
      const candWords = cand.split(/\s+/).filter(Boolean);
      const winSize = Math.min(candWords.length, dstTokens.length);
      if (winSize === 0) continue;

      for (let i = 0; i <= dstTokens.length - winSize; i++) {
        const spanTokens = dstTokens.slice(i, i + winSize);
        const spanNorm = spanTokens.map((t) => t.norm).join(' ');
        let score = 0;
        if (spanNorm === cand) score = 1.0;
        else if (
          targetLang === 'fa' &&
          stripCommonFaSuffix(spanNorm) === stripCommonFaSuffix(cand) &&
          stripCommonFaSuffix(cand).length >= 2
        ) {
          score = 0.88;
        } else if (spanNorm.length >= 3 && (spanNorm.includes(cand) || cand.includes(spanNorm))) {
          score = 0.8;
        }

        if (score <= 0) continue;
        const tokCenter = (spanTokens[0].start + spanTokens[winSize - 1].end) / 2;
        const tokRel = (tokCenter - dstSent[0]) / dstSentLen;
        const dist = Math.abs(tokRel - relCenter);

        if (score > bestScore || (score === bestScore && dist < bestDist)) {
          bestScore = score;
          bestDist = dist;
          bestRange = [spanTokens[0].start, spanTokens[winSize - 1].end];
        }
      }
    }

    if (bestRange && bestScore >= 0.8) {
      const snapped = snapToWordBoundaries(targetText, bestRange, targetLang);
      if (snapped[1] > snapped[0]) {
        return { ranges: [snapped], confidence: 'anchor' };
      }
    }
  }

  // Tier 3: Phonetic consonant-skeleton match for proper nouns & loanwords (1-3 words)
  if (srcWordTokens.length > 0 && srcWordTokens.length <= 3 && dstTokens.length > 0) {
    const matchedRanges: RangeTuple[] = [];
    for (const srcTok of srcWordTokens) {
      const srcSkel = toPhoneticSkeleton(srcTok.text, sourceLang);
      if (srcSkel.length < 3) continue;

      let bestTok: WordToken | null = null;
      let bestSim = 0;
      let bestDist = Infinity;

      for (const dstTok of dstTokens) {
        const dstSkel = toPhoneticSkeleton(dstTok.text, targetLang);
        if (dstSkel.length < 3) continue;
        const sim = levenshteinSimilarity(srcSkel, dstSkel);
        const tokRel = ((dstTok.start + dstTok.end) / 2 - dstSent[0]) / dstSentLen;
        const dist = Math.abs(tokRel - relCenter);

        if (sim > bestSim || (sim === bestSim && dist < bestDist)) {
          bestSim = sim;
          bestDist = dist;
          bestTok = dstTok;
        }
      }

      if (bestTok && bestSim >= 0.75) {
        matchedRanges.push([bestTok.start, bestTok.end]);
      }
    }

    if (matchedRanges.length > 0) {
      matchedRanges.sort((a, b) => a[0] - b[0]);
      const merged: RangeTuple[] = [];
      for (const r of matchedRanges) {
        const prev = merged[merged.length - 1];
        if (prev && r[0] - prev[1] <= 5) {
          prev[1] = Math.max(prev[1], r[1]);
        } else {
          merged.push([r[0], r[1]]);
        }
      }
      return { ranges: merged, confidence: 'phonetic' };
    }
  }

  // Tier 4: Tight proportional whole-word projection within the matching sentence
  const relStart = Math.max(0, Math.min(1, (sourceRange[0] - srcSent[0]) / srcSentLen));
  const relEnd = Math.max(relStart, Math.min(1, (sourceRange[1] - srcSent[0]) / srcSentLen));

  // Suppress unused variable warning for selectedSource
  void selectedSource;

  const rawStart = dstSent[0] + Math.floor(relStart * dstSentLen);
  const rawEnd = dstSent[0] + Math.max(Math.ceil(relEnd * dstSentLen), rawStart - dstSent[0] + 1);
  const snapped = snapToWordBoundaries(targetText, [rawStart, Math.min(dstSent[1], rawEnd)], targetLang);
  return {
    ranges: snapped[1] > snapped[0] ? [snapped] : [dstSent],
    confidence: 'approx',
  };
}

export function mapSelectionToTarget(
  sourceRange: RangeTuple,
  sourceLang: 'en' | 'fa',
  alignment: AlignmentPair[] | undefined,
  targetText: string,
  sourceText?: string,
  candidateTranslations?: string[],
): RangeTuple[] {
  return resolveTargetWithConfidence(
    sourceRange,
    sourceLang,
    alignment,
    targetText,
    sourceText,
    candidateTranslations,
  ).ranges;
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
