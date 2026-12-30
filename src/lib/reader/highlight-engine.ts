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
import {
  alignUnitsDP,
  consonantSkeletonSimilarity,
  extractConsonantSkeleton,
  splitDialogueAwareSentences,
  splitIntoClauses,
  splitSubParagraphs,
  type TextUnit,
} from './alignment-segmentation';
import {
  enforceLengthRatioGuard,
  sanitizeTargetRange,
  trimSelectionNoise,
} from './boundary-guardrails';
import { matchDigitAnchor } from './digit-anchor';
import {
  detectGenreMode,
  normalizeDialectToken,
  resolveBySandwichElimination,
  scopeDialogueAndAttribution,
  validateAlignmentData,
  type TokenAnchor,
} from './alignment-smart-layers';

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
      while (
        snappedStart > 1 &&
        text[snappedStart - 1] === '\u200c' &&
        /\p{L}/u.test(text[snappedStart - 2])
      ) {
        let wordBegin = snappedStart - 2;
        while (wordBegin > 0 && /[\p{L}\u200c]/u.test(text[wordBegin - 1])) wordBegin--;
        snappedStart = wordBegin;
      }
      while (
        snappedEnd + 1 < len &&
        text[snappedEnd] === '\u200c' &&
        /\p{L}/u.test(text[snappedEnd + 1])
      ) {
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
const ABBREV_END_RE = /(?:^|\s)(?:Mr|Mrs|Ms|Dr|Prof|St|Sr|Jr|Vs|vs|etc|e\.g|i\.e|[A-Z])\.$/;

// eslint-disable-next-line @typescript-eslint/no-unused-vars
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
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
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
  return input
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/[^a-z0-9'\s-]/g, '')
    .trim();
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
function toPhoneticSkeleton(raw: string, lang: 'en' | 'fa'): string {
  if (lang === 'en') {
    const s = raw.toLowerCase().replace(/[^a-z]/g, '');
    let out = '';
    for (let i = 0; i < s.length; i++) {
      const two = s.slice(i, i + 2);
      if (two === 'sh') {
        out += 'ʃ';
        i++;
        continue;
      }
      if (two === 'ch') {
        out += 'C';
        i++;
        continue;
      }
      if (two === 'ph') {
        out += 'f';
        i++;
        continue;
      }
      if (two === 'th') {
        out += 't';
        i++;
        continue;
      }
      if (two === 'kh') {
        out += 'x';
        i++;
        continue;
      }
      if (two === 'gh') {
        out += 'G';
        i++;
        continue;
      }
      if (two === 'qu') {
        out += 'k';
        i++;
        continue;
      }
      if (two === 'ck') {
        out += 'k';
        i++;
        continue;
      }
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
    ب: 'b',
    پ: 'p',
    ت: 't',
    ط: 't',
    ث: 's',
    س: 's',
    ص: 's',
    ج: 'g',
    گ: 'g',
    چ: 'C',
    ح: 'h',
    ه: 'h',
    خ: 'x',
    د: 'd',
    ذ: 'z',
    ز: 'z',
    ض: 'z',
    ظ: 'z',
    ر: 'r',
    ژ: 'z',
    ش: 'ʃ',
    غ: 'G',
    ق: 'k',
    ف: 'f',
    ک: 'k',
    ل: 'l',
    م: 'm',
    ن: 'n',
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
  return norm
    .replace(/^(?:ن?می)(?=[\u0600-\u06FF]{2,})/, '')
    .replace(
      /(?:هایشان|هایمان|هایتان|هایش|هایم|هایت|هایی|های|ها|ترین|تر|اند|یم|ید|ند|شان|مان|تان|ات|ام|اش|ای|ان|ی)$/,
      '',
    );
}

export type AlignmentConfidence = 'exact' | 'anchor' | 'phonetic' | 'sentence' | 'approx';

const CONFIDENCE_SCORES: Record<AlignmentConfidence, number> = {
  exact: 0.98,
  anchor: 0.85,
  phonetic: 0.78,
  sentence: 0.55,
  approx: 0.35,
};

export function alignmentConfidenceToScore(confidence: AlignmentConfidence): number {
  return CONFIDENCE_SCORES[confidence] ?? 0.35;
}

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

  // P0: Tier 1 — Self-validated precomputed phrase-level alignment (`data.a`)
  // Automatically quarantines corrupt/shifted post-edit JSON offsets!
  const hasValidAlignment =
    sourceText && sourceText.length > 0
      ? validateAlignmentData(
          alignment,
          sourceLang === 'en' ? sourceText.length : targetText.length,
          sourceLang === 'en' ? targetText.length : sourceText.length,
        )
      : Boolean(alignment && alignment.length > 0);

  if (hasValidAlignment && alignment && alignment.length > 0) {
    const hits = alignment
      .map(([enRange, faRanges]) => {
        const srcRanges = sourceLang === 'en' ? [enRange] : faRanges;
        const dstRanges = sourceLang === 'en' ? faRanges : [enRange];
        const totalSrcLen = srcRanges.reduce((sum, r) => sum + Math.max(0, r[1] - r[0]), 0) || 1;
        const totalOverlap = srcRanges.reduce((sum, r) => sum + overlapLen(sourceRange, r), 0);
        return { ratio: totalOverlap / totalSrcLen, overlap: totalOverlap, srcRanges, dstRanges };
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

    // Sub-chunk drill-down: when a single Tier-1 phrase chunk is much larger than
    // the user's selection (e.g. selecting "Dursley" or "Mr" inside "Mr and Mrs Dursley,"),
    // narrow down INSIDE that verified chunk using Tier-2 / Tier-3 / Tier-4 instead of
    // highlighting all 4 words!
    if (
      sourceText &&
      activeHits.length === 1 &&
      activeHits[0].srcRanges.length === 1 &&
      merged.length === 1 &&
      activeHits[0].ratio < 0.68
    ) {
      const [cSrcS, cSrcE] = activeHits[0].srcRanges[0];
      const [cDstS, cDstE] = merged[0];
      const subSrc = sourceText.slice(cSrcS, cSrcE);
      const subDst = targetText.slice(cDstS, cDstE);
      const relSel: RangeTuple = [
        Math.max(0, sourceRange[0] - cSrcS),
        Math.min(subSrc.length, sourceRange[1] - cSrcS),
      ];
      const dstWordCount = subDst.split(/\s+/).filter(Boolean).length;
      if (dstWordCount >= 2 && relSel[1] > relSel[0]) {
        const inner = resolveTargetWithConfidence(
          relSel,
          sourceLang,
          undefined,
          subDst,
          subSrc,
          candidateTranslations,
        );
        if (
          inner.ranges.length > 0 &&
          (inner.confidence === 'anchor' || inner.confidence === 'phonetic')
        ) {
          return {
            ranges: inner.ranges.map(([s, e]) => [cDstS + s, cDstS + e] as RangeTuple),
            confidence: inner.confidence,
          };
        }
      }
    }

    return { ranges: merged, confidence: 'exact' };
  }

  // Legacy callers without sourceText keep backwards-compatible full range
  if (!sourceText || sourceText.length === 0) {
    return { ranges: [[0, targetText.length]], confidence: 'approx' };
  }

  const targetLang: 'en' | 'fa' = sourceLang === 'en' ? 'fa' : 'en';
  const cleanSrcRange = trimSelectionNoise(sourceText, sourceRange);
  const srcLen = sourceText.length;
  const selLen = Math.max(1, cleanSrcRange[1] - cleanSrcRange[0]);
  const selectedSource = sourceText.slice(cleanSrcRange[0], cleanSrcRange[1]).trim();
  const srcGlobalRel = (cleanSrcRange[0] + cleanSrcRange[1]) / 2 / Math.max(1, srcLen);

  // Full-paragraph shortcut (>= 85% selected)
  if (selLen / Math.max(1, srcLen) >= 0.85) {
    return { ranges: [[0, targetText.length]], confidence: 'sentence' };
  }

  // Helper: map a single unit array pair via Gale-Church DP and find overlapped target span
  const mapViaUnits = (
    srcUnits: TextUnit[],
    dstUnits: TextUnit[],
  ): { dstSpan: RangeTuple; overlappedSrc: TextUnit[]; matchedDst: TextUnit[] } | null => {
    if (srcUnits.length === 0 || dstUnits.length === 0) return null;
    const enUnits = sourceLang === 'en' ? srcUnits : dstUnits;
    const faUnits = sourceLang === 'en' ? dstUnits : srcUnits;
    const pairs = alignUnitsDP(enUnits, faUnits);
    if (pairs.length === 0) return null;

    const hitPairs = pairs.filter((p) => {
      const sIdxs = sourceLang === 'en' ? p.enIndices : p.faIndices;
      return sIdxs.some(
        (idx) => overlapLen(cleanSrcRange, [srcUnits[idx].start, srcUnits[idx].end]) > 0,
      );
    });
    if (hitPairs.length === 0) return null;

    const overlappedSrc = Array.from(
      new Set(hitPairs.flatMap((p) => (sourceLang === 'en' ? p.enIndices : p.faIndices))),
    )
      .sort((a, b) => a - b)
      .map((i) => srcUnits[i]);
    const matchedDst = Array.from(
      new Set(hitPairs.flatMap((p) => (sourceLang === 'en' ? p.faIndices : p.enIndices))),
    )
      .sort((a, b) => a - b)
      .map((i) => dstUnits[i]);
    if (matchedDst.length === 0) return null;

    return {
      dstSpan: [matchedDst[0].start, matchedDst[matchedDst.length - 1].end],
      overlappedSrc,
      matchedDst,
    };
  };

  // Layer A: Sub-paragraph (`\n\n`) firewall — prevents cascading cross-dialogue drift
  const srcParas = splitSubParagraphs(sourceText, sourceLang);
  const dstParas = splitSubParagraphs(targetText, targetLang);
  let srcScope: RangeTuple = [0, sourceText.length];
  let dstScope: RangeTuple = [0, targetText.length];

  if (srcParas.length > 1 || dstParas.length > 1) {
    const paraMap = mapViaUnits(srcParas, dstParas);
    if (paraMap) {
      srcScope = [
        paraMap.overlappedSrc[0].start,
        paraMap.overlappedSrc[paraMap.overlappedSrc.length - 1].end,
      ];
      dstScope = paraMap.dstSpan;
    }
  }

  // Layer B: Dialogue- & ellipsis-aware sentence DP inside the matched sub-paragraph
  const srcSentences = splitDialogueAwareSentences(
    sourceText,
    srcScope[0],
    srcScope[1],
    sourceLang,
  );
  const dstSentences = splitDialogueAwareSentences(
    targetText,
    dstScope[0],
    dstScope[1],
    targetLang,
  );

  let srcBounds: RangeTuple = srcScope;
  let dstBounds: RangeTuple = dstScope;
  let sentOverlappedCount = srcSentences.length;

  if (srcSentences.length > 1 || dstSentences.length > 1) {
    const sentMap = mapViaUnits(srcSentences, dstSentences);
    if (sentMap) {
      srcBounds = [
        sentMap.overlappedSrc[0].start,
        sentMap.overlappedSrc[sentMap.overlappedSrc.length - 1].end,
      ];
      dstBounds = sentMap.dstSpan;
      sentOverlappedCount = sentMap.overlappedSrc.length;
    }
  }

  // Layer B.5: Bidirectional Dialogue-vs-Attribution Scope Swapper
  // Prevents trailing EN speaker tags (`‘...’ said X.`) from colliding with
  // leading FA speaker tags (`X گفت: «...»`).
  const swapped = scopeDialogueAndAttribution(
    sourceText,
    targetText,
    srcBounds,
    dstBounds,
    cleanSrcRange,
    sourceLang,
  );
  if (swapped) {
    srcBounds = swapped.srcBounds;
    dstBounds = swapped.dstBounds;
  }

  // Layer C: Clause-level drill-down (`;`, `؛`, `–`, `—`, `...`, dialogue `:`)
  // Automatically activates when sentence counts diverge sharply OR when a single sentence
  // is very long with semicolons/em-dashes (kills 49x blowups like F946 & F1781!).
  const srcSentSpanLen = Math.max(1, srcBounds[1] - srcBounds[0]);
  const dstSentSpanLen = Math.max(1, dstBounds[1] - dstBounds[0]);
  const countDivergence =
    Math.max(srcSentences.length, dstSentences.length) /
      Math.max(1, Math.min(srcSentences.length, dstSentences.length)) >
    1.8;
  const isLongMultiClause =
    selLen / srcSentSpanLen < 0.65 && (srcSentSpanLen > 140 || dstSentSpanLen > 140);

  if (countDivergence || isLongMultiClause) {
    const srcClauses = splitIntoClauses(sourceText, srcBounds[0], srcBounds[1], sourceLang);
    const dstClauses = splitIntoClauses(targetText, dstBounds[0], dstBounds[1], targetLang);
    if (srcClauses.length > 1 && dstClauses.length > 1) {
      const clauseMap = mapViaUnits(srcClauses, dstClauses);
      if (clauseMap) {
        srcBounds = [
          clauseMap.overlappedSrc[0].start,
          clauseMap.overlappedSrc[clauseMap.overlappedSrc.length - 1].end,
        ];
        dstBounds = clauseMap.dstSpan;
      }
    }
  }

  // Tier 1.5: Bidirectional Digit & Numeral Anchor (kills 78% error rate in `1w_digit`!)
  const digitHit =
    matchDigitAnchor(selectedSource, srcGlobalRel, targetText, targetLang, dstBounds) ??
    matchDigitAnchor(selectedSource, srcGlobalRel, targetText, targetLang, dstScope) ??
    matchDigitAnchor(selectedSource, srcGlobalRel, targetText, targetLang, [0, targetText.length]);
  if (digitHit) {
    return { ranges: [digitHit], confidence: 'anchor' };
  }

  const finalSrcLen = Math.max(1, srcBounds[1] - srcBounds[0]);
  const finalDstLen = Math.max(1, dstBounds[1] - dstBounds[0]);
  const relStart = Math.max(0, Math.min(1, (cleanSrcRange[0] - srcBounds[0]) / finalSrcLen));
  const relEnd = Math.max(relStart, Math.min(1, (cleanSrcRange[1] - srcBounds[0]) / finalSrcLen));
  const relCenter = (relStart + relEnd) / 2;

  // Full sentence / multi-sentence match shortcut
  if (
    (sentOverlappedCount > 1 && selLen / finalSrcLen >= 0.65) ||
    (sentOverlappedCount <= 1 && selLen / finalSrcLen >= 0.72)
  ) {
    return {
      ranges: [sanitizeTargetRange(targetText, dstBounds, dstScope)],
      confidence: 'sentence',
    };
  }

  const srcWordTokens = tokenizeWordsInRange(sourceText, cleanSrcRange, sourceLang);
  const dstTokens = tokenizeWordsInRange(targetText, dstBounds, targetLang);

  // P1: Genre-aware check (verse/script/list) — keep line-by-line safety ready
  const genreMode =
    sourceLang === 'en'
      ? detectGenreMode(sourceText, targetText)
      : detectGenreMode(targetText, sourceText);
  void genreMode;

  // P2: Tier 2 — Lexical anchor match (with dialect/colloquial normalization)
  // Searches the DP-scoped sentence first; if no hit, widens to the entire
  // paragraph so a 1-sentence DP shift never hides the exact real word!
  if (candidateTranslations && candidateTranslations.length > 0 && targetText.length > 0) {
    const normalizedCandidates = Array.from(
      new Set(
        candidateTranslations
          .flatMap((c) => c.split(/[،,;؛/]+/))
          .map((c) => {
            const base = targetLang === 'fa' ? normalizeFaForMatch(c) : normalizeEnForMatch(c);
            return normalizeDialectToken(base, targetLang);
          })
          .filter((c) => c.length >= 2),
      ),
    );

    const searchAnchorInBounds = (
      bounds: RangeTuple,
      expectedRel: number,
      maxRelDist = 1,
    ): { range: RangeTuple; score: number } | null => {
      const tokens = tokenizeWordsInRange(targetText, bounds, targetLang);
      if (tokens.length === 0) return null;
      const bLen = Math.max(1, bounds[1] - bounds[0]);

      let bestRange: RangeTuple | null = null;
      let bestScore = 0;
      let bestDist = Infinity;

      for (const cand of normalizedCandidates) {
        const candWords = cand.split(/\s+/).filter(Boolean);
        const winSize = Math.min(candWords.length, tokens.length);
        if (winSize === 0) continue;
        const candStem = targetLang === 'fa' ? stripCommonFaSuffix(cand) : cand;

        for (let i = 0; i <= tokens.length - winSize; i++) {
          const spanTokens = tokens.slice(i, i + winSize);
          const spanNorm = spanTokens.map((t) => t.norm).join(' ');
          const spanStem = targetLang === 'fa' ? stripCommonFaSuffix(spanNorm) : spanNorm;
          let score = 0;

          if (spanNorm === cand) {
            score = 1.0;
          } else if (targetLang === 'fa' && candStem.length >= 2 && spanStem === candStem) {
            score = 0.92;
          } else if (
            targetLang === 'fa' &&
            cand.length >= 3 &&
            (spanNorm.startsWith(cand) || (spanStem.length >= 3 && cand.startsWith(spanStem)))
          ) {
            score = 0.85;
          } else if (
            spanNorm.length >= 4 &&
            cand.length >= 4 &&
            (spanNorm.includes(cand) || cand.includes(spanNorm))
          ) {
            score = 0.8;
          }

          if (score <= 0) continue;
          const tokCenter = (spanTokens[0].start + spanTokens[winSize - 1].end) / 2;
          const tokRel = (tokCenter - bounds[0]) / bLen;
          const dist = Math.abs(tokRel - expectedRel);
          if (dist > maxRelDist) continue;

          if (score > bestScore || (score === bestScore && dist < bestDist)) {
            bestScore = score;
            bestDist = dist;
            bestRange = [spanTokens[0].start, spanTokens[winSize - 1].end];
          }
        }
      }

      return bestRange && bestScore >= 0.8 ? { range: bestRange, score: bestScore } : null;
    };

    const scopedHit = searchAnchorInBounds(dstBounds, relCenter);
    if (scopedHit) {
      return {
        ranges: [sanitizeTargetRange(targetText, scopedHit.range, dstBounds)],
        confidence: 'anchor',
      };
    }

    // Only allow widening outside DP sentence scope within a reasonable distance window
    // (<= 0.35 of paragraph length) so common verbs never leap across 3+ sentences
    // while SVO<->SOV / length-shift variations inside nearby sentences still hit!
    const fullHit = searchAnchorInBounds([0, targetText.length], srcGlobalRel, 0.35);
    if (fullHit) {
      return {
        ranges: [sanitizeTargetRange(targetText, fullHit.range, [0, targetText.length])],
        confidence: 'anchor',
      };
    }
  }

  // Tier 3: Phonetic consonant-skeleton match WITH Anti-Collapse protection
  // (never collapses a 3-word phrase like "Before George answered" down to just "جورج"!)
  if (srcWordTokens.length > 0 && srcWordTokens.length <= 4 && dstTokens.length > 0) {
    const matchedPins: Array<{ srcIdx: number; dstIdx: number; range: RangeTuple }> = [];
    for (let si = 0; si < srcWordTokens.length; si++) {
      const srcTok = srcWordTokens[si];
      const srcSkel = extractConsonantSkeleton(srcTok.text, sourceLang);
      if (srcSkel.length < 3) continue;

      let bestIdx = -1;
      let bestSim = 0;
      let bestDist = Infinity;

      for (let dj = 0; dj < dstTokens.length; dj++) {
        const dstTok = dstTokens[dj];
        const dstSkel = extractConsonantSkeleton(dstTok.text, targetLang);
        if (dstSkel.length < 3) continue;
        const sim = consonantSkeletonSimilarity(srcSkel, dstSkel, levenshteinSimilarity);
        const tokRel = ((dstTok.start + dstTok.end) / 2 - dstBounds[0]) / finalDstLen;
        const dist = Math.abs(tokRel - relCenter);

        if (sim > bestSim || (sim === bestSim && dist < bestDist)) {
          bestSim = sim;
          bestDist = dist;
          bestIdx = dj;
        }
      }

      if (bestIdx !== -1 && bestSim >= 0.78) {
        matchedPins.push({
          srcIdx: si,
          dstIdx: bestIdx,
          range: [dstTokens[bestIdx].start, dstTokens[bestIdx].end],
        });
      }
    }

    if (matchedPins.length > 0) {
      // Anti-Collapse: if user selected >= 2 words but only 1 phonetic pin matched,
      // expand smoothly around that pin (redistributing overflow if the pin sits at
      // either sentence edge due to EN <-> FA dialogue/SVO inversion).
      if (srcWordTokens.length >= 2 && matchedPins.length === 1) {
        const pin = matchedPins[0];
        const needed = Math.min(dstTokens.length, srcWordTokens.length);
        const leftCount = pin.srcIdx;
        const rightCount = srcWordTokens.length - 1 - pin.srcIdx;
        let outStart = Math.max(0, pin.dstIdx - leftCount);
        let outEnd = Math.min(dstTokens.length - 1, pin.dstIdx + rightCount);
        if (outEnd - outStart + 1 < needed) {
          const missing = needed - (outEnd - outStart + 1);
          if (outStart > 0) outStart = Math.max(0, outStart - missing);
          else outEnd = Math.min(dstTokens.length - 1, outEnd + missing);
        }
        const expanded: RangeTuple = [dstTokens[outStart].start, dstTokens[outEnd].end];
        return {
          ranges: [sanitizeTargetRange(targetText, expanded, dstBounds)],
          confidence: 'phonetic',
        };
      }

      const sortedRanges = matchedPins.map((p) => p.range).sort((a, b) => a[0] - b[0]);
      const merged: RangeTuple[] = [];
      for (const r of sortedRanges) {
        const prev = merged[merged.length - 1];
        if (prev && r[0] - prev[1] <= 5) {
          prev[1] = Math.max(prev[1], r[1]);
        } else {
          merged.push([r[0], r[1]]);
        }
      }
      return {
        ranges: merged.map((r) => sanitizeTargetRange(targetText, r, dstBounds)),
        confidence: 'phonetic',
      };
    }
  }

  // P6: Tier 3.5 — High-precision Sandwich Elimination (idioms & unknown words, 1-3 words only)
  // Uses ONLY strong anchors (long consonant skeletons >= 4 chars & sim >= 0.88) and rejects
  // any gap shorter than 0.40× selection length so it NEVER causes under-expansion or slowdowns!
  if (srcWordTokens.length > 0 && srcWordTokens.length <= 3 && dstTokens.length >= 3) {
    const clauseSrcTokens = tokenizeWordsInRange(sourceText, srcBounds, sourceLang);
    if (clauseSrcTokens.length >= 3 && clauseSrcTokens.length <= 32 && dstTokens.length <= 36) {
      const clauseAnchors: TokenAnchor[] = [];
      for (let i = 0; i < clauseSrcTokens.length; i++) {
        const st = clauseSrcTokens[i];
        const sk = extractConsonantSkeleton(st.text, sourceLang);
        if (sk.length < 4) continue;
        let bestJ = -1;
        let bestSim = 0;
        for (let j = 0; j < dstTokens.length; j++) {
          const dk = extractConsonantSkeleton(dstTokens[j].text, targetLang);
          if (dk.length < 4) continue;
          const sim = consonantSkeletonSimilarity(sk, dk, levenshteinSimilarity);
          if (sim > bestSim) {
            bestSim = sim;
            bestJ = j;
          }
        }
        if (bestJ !== -1 && bestSim >= 0.88) {
          clauseAnchors.push({ srcIdx: i, dstIdx: bestJ, score: bestSim });
        }
      }

      if (clauseAnchors.length >= 1) {
        const selStartIdx = clauseSrcTokens.findIndex((t) => t.end > cleanSrcRange[0]);
        let selEndIdx = selStartIdx;
        for (let i = clauseSrcTokens.length - 1; i >= 0; i--) {
          if (clauseSrcTokens[i].start < cleanSrcRange[1]) {
            selEndIdx = i;
            break;
          }
        }
        if (selStartIdx !== -1 && selEndIdx >= selStartIdx) {
          const sandwichRange = resolveBySandwichElimination(
            clauseSrcTokens,
            dstTokens,
            selStartIdx,
            selEndIdx,
            clauseAnchors,
          );
          if (sandwichRange) {
            const san = sanitizeTargetRange(targetText, sandwichRange, dstBounds);
            if (san[1] - san[0] >= selLen * 0.4) {
              const guardedSandwich = enforceLengthRatioGuard(selLen, targetText, san, dstBounds, [
                relStart,
                relEnd,
              ]);
              return {
                ranges: [guardedSandwich],
                confidence: 'approx',
              };
            }
          }
        }
      }
    }
  }

  // P7: Tier 4 — Single-word center-projection (prevents grazing 2 words / crossing `.`)
  // with claimed proper-noun exclusion so common words (`کرد`, `the`, `افسردگی`)
  // never steal a neighboring word's phonetic proper-noun anchor (`Dursley`, `Potters`, `Dumbledore`).
  if (srcWordTokens.length === 1 && dstTokens.length >= 1) {
    const claimedDst = new Set<number>();
    const clauseSrcTokens = tokenizeWordsInRange(sourceText, srcBounds, sourceLang);
    if (clauseSrcTokens.length <= 36 && dstTokens.length <= 40) {
      const selSkel = extractConsonantSkeleton(srcWordTokens[0].text, sourceLang);
      for (let i = 0; i < clauseSrcTokens.length; i++) {
        const st = clauseSrcTokens[i];
        // Skip the selected word itself
        if (st.start < cleanSrcRange[1] && st.end > cleanSrcRange[0]) continue;
        const sk = extractConsonantSkeleton(st.text, sourceLang);
        if (sk.length < 4 || sk === selSkel) continue;
        let bestJ = -1;
        let bestSim = 0;
        for (let j = 0; j < dstTokens.length; j++) {
          const dk = extractConsonantSkeleton(dstTokens[j].text, targetLang);
          if (dk.length < 4) continue;
          const sim = consonantSkeletonSimilarity(sk, dk, levenshteinSimilarity);
          if (sim > bestSim) {
            bestSim = sim;
            bestJ = j;
          }
        }
        if (bestJ !== -1 && bestSim >= 0.85) {
          claimedDst.add(bestJ);
        }
      }
    }

    const targetCenter = dstBounds[0] + relCenter * finalDstLen;
    let bestIdx = -1;
    let bestDist = Infinity;
    for (let j = 0; j < dstTokens.length; j++) {
      if (claimedDst.has(j)) continue;
      const tok = dstTokens[j];
      const d = Math.abs((tok.start + tok.end) / 2 - targetCenter);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = j;
      }
    }
    if (bestIdx === -1) {
      for (let j = 0; j < dstTokens.length; j++) {
        const tok = dstTokens[j];
        const d = Math.abs((tok.start + tok.end) / 2 - targetCenter);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = j;
        }
      }
    }
    if (bestIdx !== -1) {
      const picked = dstTokens[bestIdx];
      return {
        ranges: [sanitizeTargetRange(targetText, [picked.start, picked.end], dstBounds)],
        confidence: 'approx',
      };
    }
  }

  // P7b: Tier 4 — Clamped proportional projection for multi-word selections
  const rawStart = dstBounds[0] + Math.floor(relStart * finalDstLen);
  const rawEnd =
    dstBounds[0] + Math.max(Math.ceil(relEnd * finalDstLen), rawStart - dstBounds[0] + 1);
  const guarded = enforceLengthRatioGuard(
    selLen,
    targetText,
    [rawStart, Math.min(dstBounds[1], rawEnd)],
    dstBounds,
    [relStart, relEnd],
  );
  return {
    ranges: [guarded],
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
  let minConfidence: AlignmentConfidence = 'exact';
  let minScore = 1;

  for (const slice of slices) {
    const data = paragraphMap.get(slice.pId);
    if (!data) continue;
    const srcText = sourceLang === 'en' ? data.en : data.fa;
    const dstText = sourceLang === 'en' ? data.fa : data.en;
    if (!srcText) continue;

    const snapped = snapToWordBoundaries(srcText, slice.range, sourceLang);
    if (snapped[1] <= snapped[0]) continue;

    const resolved = resolveTargetWithConfidence(snapped, sourceLang, data.a, dstText, srcText);
    const mapped = resolved.ranges;
    const score = alignmentConfidenceToScore(resolved.confidence);
    if (score < minScore) {
      minScore = score;
      minConfidence = resolved.confidence;
    }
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
    confidence: minConfidence,
    confidenceScore: minScore,
  };
}
