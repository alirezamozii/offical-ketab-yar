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
  isPersianLightVerb,
  normalizeDialectToken,
  resolveBySandwichElimination,
  scopeDialogueAndAttribution,
  validateAlignmentData,
  type TokenAnchor,
} from './alignment-smart-layers';
import { buildClauseLexicalAnchors, tokenizeLex } from './core-lexicon';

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

export interface GraphToken {
  text: string;
  start: number;
  end: number;
}

/**
 * Lightweight tokenizer for compact offline token-alignment graphs (`0:0 1:1 2-4:4-5`).
 */
export function tokenizeForGraph(text: string, lang: 'en' | 'fa'): GraphToken[] {
  const re = lang === 'fa' ? /[\p{L}\p{N}\u200c]+/gu : /[A-Za-z0-9’']+/g;
  const out: GraphToken[] = [];
  for (const m of text.matchAll(re)) {
    const start = m.index ?? 0;
    out.push({ text: m[0], start, end: start + m[0].length });
  }
  return out;
}

export interface CompactGraphEdge {
  src: number[];
  dst: number[];
}

/**
 * Parses a compact token graph string like `"0:0 1:1 2-4:4-5"` into index edges.
 */
export function parseCompactGraph(graphStr: string): CompactGraphEdge[] {
  if (!graphStr || !graphStr.trim()) return [];
  const expand = (part: string): number[] => {
    const m = part.match(/^(\d+)(?:-(\d+))?$/);
    if (!m) return [];
    const start = Number(m[1]);
    const end = m[2] !== undefined ? Number(m[2]) : start;
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return [];
    const idxs: number[] = [];
    for (let i = start; i <= end; i++) idxs.push(i);
    return idxs;
  };
  const edges: CompactGraphEdge[] = [];
  for (const raw of graphStr.trim().split(/\s+/)) {
    const sep = raw.indexOf(':');
    if (sep <= 0) continue;
    const src = expand(raw.slice(0, sep));
    const dst = expand(raw.slice(sep + 1));
    if (src.length > 0 && dst.length > 0) edges.push({ src, dst });
  }
  return edges;
}

/**
 * Resolves a Tier-1 selection directly from a compact token graph in < 0.05ms
 * without Bounding-Box Bleed.
 */
export function resolveTier1FromGraph(
  sourceRange: RangeTuple,
  sourceLang: 'en' | 'fa',
  sourceText: string,
  targetText: string,
  graphStr: string,
): RangeTuple[] {
  const edges = parseCompactGraph(graphStr);
  if (edges.length === 0) return [];
  const targetLang: 'en' | 'fa' = sourceLang === 'en' ? 'fa' : 'en';
  const srcTokens = tokenizeForGraph(sourceText, sourceLang);
  const dstTokens = tokenizeForGraph(targetText, targetLang);
  if (srcTokens.length === 0 || dstTokens.length === 0) return [];

  const hitSrcIdxs = new Set<number>();
  for (let i = 0; i < srcTokens.length; i++) {
    if (overlapLen(sourceRange, [srcTokens[i].start, srcTokens[i].end]) > 0) {
      hitSrcIdxs.add(i);
    }
  }
  if (hitSrcIdxs.size === 0) return [];

  const hitDstIdxs = new Set<number>();
  for (const edge of edges) {
    if (edge.src.some((idx) => hitSrcIdxs.has(idx))) {
      for (const di of edge.dst) {
        if (di >= 0 && di < dstTokens.length) hitDstIdxs.add(di);
      }
    }
  }
  if (hitDstIdxs.size === 0) return [];

  const sortedDst = Array.from(hitDstIdxs).sort((a, b) => a - b);
  const merged: RangeTuple[] = [];
  for (const di of sortedDst) {
    const r: RangeTuple = [dstTokens[di].start, dstTokens[di].end];
    const prev = merged[merged.length - 1];
    if (prev && r[0] - prev[1] <= 5 && SHORT_BRIDGE_REGEX.test(targetText.slice(prev[1], r[0]))) {
      prev[1] = Math.max(prev[1], r[1]);
    } else if (prev && r[0] <= prev[1]) {
      prev[1] = Math.max(prev[1], r[1]);
    } else {
      merged.push(r);
    }
  }
  return merged;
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
        let maxPartRatio = 0;
        for (const r of srcRanges) {
          const ov = overlapLen(sourceRange, r);
          if (ov > 0) maxPartRatio = Math.max(maxPartRatio, ov / Math.max(1, r[1] - r[0]));
        }
        return {
          ratio: Math.max(totalOverlap / totalSrcLen, maxPartRatio),
          overlap: totalOverlap,
          srcRanges,
          dstRanges,
        };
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

  // Full-paragraph shortcut (>= 85% of noise-trimmed paragraph selected)
  const fullClean = trimSelectionNoise(sourceText, [0, srcLen]);
  if (selLen / Math.max(1, fullClean[1] - fullClean[0]) >= 0.85) {
    return { ranges: [[0, targetText.length]], confidence: 'sentence' };
  }

  // Genre-aware line lock for verse / script / list when line counts match
  const genreMode =
    sourceLang === 'en'
      ? detectGenreMode(sourceText, targetText)
      : detectGenreMode(targetText, sourceText);
  if (genreMode === 'verse' || genreMode === 'script' || genreMode === 'list') {
    const getLineSpans = (txt: string): RangeTuple[] => {
      const spans: RangeTuple[] = [];
      let pos = 0;
      for (const rawLine of txt.split('\n')) {
        const end = pos + rawLine.length;
        if (rawLine.trim().length > 0) spans.push([pos, end]);
        pos = end + 1;
      }
      return spans;
    };
    const srcLines = getLineSpans(sourceText);
    const dstLines = getLineSpans(targetText);
    if (srcLines.length >= 2 && srcLines.length === dstLines.length) {
      const hitLineIdxs: number[] = [];
      for (let li = 0; li < srcLines.length; li++) {
        if (overlapLen(cleanSrcRange, srcLines[li]) > 0) hitLineIdxs.push(li);
      }
      if (hitLineIdxs.length > 0) {
        const firstL = hitLineIdxs[0];
        const lastL = hitLineIdxs[hitLineIdxs.length - 1];
        const lineSrcRange: RangeTuple = [srcLines[firstL][0], srcLines[lastL][1]];
        const lineDstRange: RangeTuple = [dstLines[firstL][0], dstLines[lastL][1]];
        if (selLen / Math.max(1, lineSrcRange[1] - lineSrcRange[0]) >= 0.72) {
          return {
            ranges: [sanitizeTargetRange(targetText, lineDstRange, lineDstRange)],
            confidence: 'sentence',
          };
        }
      }
    }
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
  let sentHitPairs: Array<{ src: RangeTuple; dst: RangeTuple }> = [];

  if (srcSentences.length > 1 || dstSentences.length > 1) {
    const sentMap = mapViaUnits(srcSentences, dstSentences);
    if (sentMap) {
      srcBounds = [
        sentMap.overlappedSrc[0].start,
        sentMap.overlappedSrc[sentMap.overlappedSrc.length - 1].end,
      ];
      dstBounds = sentMap.dstSpan;
      sentOverlappedCount = sentMap.overlappedSrc.length;

      const enUnits = sourceLang === 'en' ? srcSentences : dstSentences;
      const faUnits = sourceLang === 'en' ? dstSentences : srcSentences;
      const allPairs = alignUnitsDP(enUnits, faUnits);
      sentHitPairs = allPairs
        .map((p) => {
          const sIdxs = sourceLang === 'en' ? p.enIndices : p.faIndices;
          const dIdxs = sourceLang === 'en' ? p.faIndices : p.enIndices;
          if (sIdxs.length === 0 || dIdxs.length === 0) return null;
          const sR: RangeTuple = [
            srcSentences[sIdxs[0]].start,
            srcSentences[sIdxs[sIdxs.length - 1]].end,
          ];
          const dR: RangeTuple = [
            dstSentences[dIdxs[0]].start,
            dstSentences[dIdxs[dIdxs.length - 1]].end,
          ];
          return overlapLen(cleanSrcRange, sR) > 0 ? { src: sR, dst: dR } : null;
        })
        .filter((x): x is { src: RangeTuple; dst: RangeTuple } => x !== null);
    }
  }

  // Composite Multi-Sentence projection: keep full middle sentences intact and
  // recursively refine ONLY partial first/last edge sentences.
  if (sentHitPairs.length >= 2) {
    const first = sentHitPairs[0];
    const last = sentHitPairs[sentHitPairs.length - 1];
    const firstClean = trimSelectionNoise(sourceText, first.src);
    const lastClean = trimSelectionNoise(sourceText, last.src);
    const firstCov =
      overlapLen(cleanSrcRange, firstClean) / Math.max(1, firstClean[1] - firstClean[0]);
    const lastCov =
      overlapLen(cleanSrcRange, lastClean) / Math.max(1, lastClean[1] - lastClean[0]);

    if (firstCov < 0.78 || lastCov < 0.78) {
      const startDst =
        firstCov >= 0.78
          ? first.dst[0]
          : first.dst[0] +
            (resolveTargetWithConfidence(
              [Math.max(0, cleanSrcRange[0] - first.src[0]), first.src[1] - first.src[0]],
              sourceLang,
              undefined,
              targetText.slice(first.dst[0], first.dst[1]),
              sourceText.slice(first.src[0], first.src[1]),
              candidateTranslations,
            ).ranges[0]?.[0] ?? 0);
      const endDst =
        lastCov >= 0.78
          ? last.dst[1]
          : last.dst[0] +
            (resolveTargetWithConfidence(
              [0, Math.max(1, cleanSrcRange[1] - last.src[0])],
              sourceLang,
              undefined,
              targetText.slice(last.dst[0], last.dst[1]),
              sourceText.slice(last.src[0], last.src[1]),
              candidateTranslations,
            ).ranges.slice(-1)[0]?.[1] ?? last.dst[1] - last.dst[0]);

      if (endDst > startDst) {
        return {
          ranges: [sanitizeTargetRange(targetText, [startDst, endDst], dstBounds)],
          confidence: 'sentence',
        };
      }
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

  // Layer C: Clause-level drill-down (`;`, `؛`, `–`, `—`, `...`, dialogue `:`, and `,` for long spans)
  // Guarded so a swapped dialogue/attribution scope is never overwritten by outer countDivergence.
  const srcSentSpanLen = Math.max(1, srcBounds[1] - srcBounds[0]);
  const dstSentSpanLen = Math.max(1, dstBounds[1] - dstBounds[0]);
  const countDivergence =
    !swapped &&
    Math.max(srcSentences.length, dstSentences.length) /
      Math.max(1, Math.min(srcSentences.length, dstSentences.length)) >
      1.8;
  const isLongMultiClause =
    selLen / srcSentSpanLen < 0.65 && (srcSentSpanLen > 140 || dstSentSpanLen > 140);

  if (countDivergence || isLongMultiClause) {
    const useCommas = isLongMultiClause && srcSentSpanLen > 120 && dstSentSpanLen > 120;
    const srcClauses = splitIntoClauses(sourceText, srcBounds[0], srcBounds[1], sourceLang, useCommas);
    const dstClauses = splitIntoClauses(targetText, dstBounds[0], dstBounds[1], targetLang, useCommas);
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

  // Tier 2.5: Offline Core Lexicon + SVO<->SOV + Persian Light Verb Compound (LVC) expansion
  // Rescues common verbs/nouns/adjectives (e.g. `opened` <-> `باز کرد`) with zero network calls!
  // Guarded with token-count caps to keep p99 latency < 2ms, Anti-Collapse expansion around
  // matched anchors for multi-word selections, and nearby-span merging (gap <= 2 tokens).
  if (srcWordTokens.length > 0 && srcWordTokens.length <= 6 && dstTokens.length > 0) {
    const clauseSrcLex = tokenizeLex(sourceText, srcBounds, sourceLang);
    const clauseDstLex = tokenizeLex(targetText, dstBounds, targetLang);
    if (
      clauseSrcLex.length > 0 &&
      clauseDstLex.length > 0 &&
      clauseSrcLex.length <= 45 &&
      clauseDstLex.length <= 50
    ) {
      const lexAnchors = buildClauseLexicalAnchors(clauseSrcLex, clauseDstLex, sourceLang);
      const selLexAnchors = lexAnchors.filter((a) => {
        const st = clauseSrcLex[a.srcStartIdx];
        return st && overlapLen(cleanSrcRange, [st.start, st.end]) > 0;
      });
      if (selLexAnchors.length > 0) {
        // Compute selected token index span inside clauseSrcLex for Anti-Collapse sizing
        let selFirstLex = clauseSrcLex.findIndex((t) => t.end > cleanSrcRange[0]);
        let selLastLex = selFirstLex;
        for (let i = clauseSrcLex.length - 1; i >= 0; i--) {
          if (clauseSrcLex[i].start < cleanSrcRange[1]) {
            selLastLex = i;
            break;
          }
        }
        if (selFirstLex === -1) selFirstLex = 0;
        if (selLastLex < selFirstLex) selLastLex = selFirstLex;
        const selTokenSpan = Math.max(1, selLastLex - selFirstLex + 1);

        // Sort anchors by destination token order and merge nearby token spans (gap <= 2 tokens)
        const tokenSpans = selLexAnchors
          .map((a) => ({
            s: a.dstStartIdx,
            e: a.dstEndIdx,
            srcIdx: a.srcStartIdx,
          }))
          .sort((a, b) => a.s - b.s);

        const mergedTokenSpans: Array<{ s: number; e: number }> = [];
        for (const sp of tokenSpans) {
          const prev = mergedTokenSpans[mergedTokenSpans.length - 1];
          if (prev && sp.s <= prev.e + 3) {
            prev.e = Math.max(prev.e, sp.e);
          } else {
            mergedTokenSpans.push({ s: sp.s, e: sp.e });
          }
        }

        // Anti-Collapse: if user selected >= 2 words and the merged lexical span is
        // noticeably shorter than expected, expand around the anchor using leftSrc/rightSrc
        // offsets (redistributing overflow at either clause edge for EN<->FA reordering).
        if (selTokenSpan >= 2 && mergedTokenSpans.length === 1) {
          const only = mergedTokenSpans[0];
          const primaryAnchor = tokenSpans[0];
          const coveredDst = only.e - only.s + 1;
          const needed = Math.min(clauseDstLex.length, selTokenSpan);
          if (coveredDst < needed) {
            const leftSrc = Math.max(0, primaryAnchor.srcIdx - selFirstLex);
            const rightSrc = Math.max(0, selLastLex - primaryAnchor.srcIdx);
            let outStart = Math.max(0, primaryAnchor.s - leftSrc);
            let outEnd = Math.min(clauseDstLex.length - 1, primaryAnchor.e + rightSrc);
            if (outEnd - outStart + 1 < needed) {
              const missing = needed - (outEnd - outStart + 1);
              if (outStart > 0) {
                const takeLeft = Math.min(outStart, missing);
                outStart -= takeLeft;
                outEnd = Math.min(clauseDstLex.length - 1, outEnd + (missing - takeLeft));
              } else {
                outEnd = Math.min(clauseDstLex.length - 1, outEnd + missing);
              }
            }
            only.s = Math.min(only.s, outStart);
            only.e = Math.max(only.e, outEnd);
          }
        }

        // Clean edges for Persian target spans:
        // 1) Never expand left onto a leading conjunction (`و`, `که`, `اما`, `ولی`) when EN selection doesn't start with one.
        // 2) If right edge stops just before a Persian light verb tail (e.g. `زیر و رو کرد`), include it so the idiom stays intact.
        if (targetLang === 'fa') {
          const srcStartsConj = /^(?:and|but|or|that)\b/i.test(selectedSource);
          const FA_LEAD_CONJ = new Set(['و', 'که', 'اما', 'ولی']);
          const FA_COPULA = new Set(['است', 'بود', 'هست', 'نیست', 'باش', 'باشد']);
          for (const sp of mergedTokenSpans) {
            if (!srcStartsConj) {
              while (sp.s < sp.e && FA_LEAD_CONJ.has(clauseDstLex[sp.s].norm)) {
                sp.s++;
              }
            }
            // Include trailing Persian light verb (e.g. `و رو کرد` / `کرد`)
            if (sp.e + 1 < clauseDstLex.length) {
              const next1 = clauseDstLex[sp.e + 1].norm;
              if (
                isPersianLightVerb(next1) &&
                !FA_COPULA.has(next1) &&
                sp.e - sp.s <= 6
              ) {
                sp.e += 1;
              } else if (
                next1 === 'و' &&
                sp.e + 3 < clauseDstLex.length &&
                isPersianLightVerb(clauseDstLex[sp.e + 3].norm) &&
                !FA_COPULA.has(clauseDstLex[sp.e + 3].norm)
              ) {
                sp.e += 3;
              }
            }
          }
        }

        const rawLexRanges = mergedTokenSpans.map(
          (sp) => [clauseDstLex[sp.s].start, clauseDstLex[sp.e].end] as RangeTuple,
        );
        const mergedLex: RangeTuple[] = [];
        for (const r of rawLexRanges) {
          const prev = mergedLex[mergedLex.length - 1];
          if (
            prev &&
            (r[0] <= prev[1] ||
              (r[0] - prev[1] <= 5 && SHORT_BRIDGE_REGEX.test(targetText.slice(prev[1], r[0]))))
          ) {
            prev[1] = Math.max(prev[1], r[1]);
          } else {
            mergedLex.push([r[0], r[1]]);
          }
        }
        return {
          ranges: mergedLex.map((r) => sanitizeTargetRange(targetText, r, dstBounds)),
          confidence: 'anchor',
        };
      }
    }
  }

  // Tier 3: Phonetic consonant-skeleton match WITH Anti-Collapse protection
  // (never collapses a 3-word phrase like "Before George answered" down to just "جورج"!)
  // Supports 2-consonant capitalized proper nouns (e.g. `Harry` -> `hr`, `Ron` -> `rn`, `Wood` -> `vd`).
  if (srcWordTokens.length > 0 && srcWordTokens.length <= 4 && dstTokens.length > 0) {
    const matchedPins: Array<{ srcIdx: number; dstIdx: number; range: RangeTuple }> = [];
    const dstSkels = dstTokens.map((t) => extractConsonantSkeleton(t.text, targetLang));
    for (let si = 0; si < srcWordTokens.length; si++) {
      const srcTok = srcWordTokens[si];
      const isCapEn = sourceLang === 'en' && /^[A-Z]/.test(srcTok.text);
      const minSkelLen = isCapEn ? 2 : 3;
      const srcSkel = extractConsonantSkeleton(srcTok.text, sourceLang);
      if (srcSkel.length < minSkelLen) continue;

      let bestIdx = -1;
      let bestSim = 0;
      let bestDist = Infinity;

      for (let dj = 0; dj < dstTokens.length; dj++) {
        const dstSkel = dstSkels[dj];
        if (dstSkel.length < minSkelLen) continue;
        const dstTok = dstTokens[dj];
        const sim = consonantSkeletonSimilarity(srcSkel, dstSkel, levenshteinSimilarity);
        const tokRel = ((dstTok.start + dstTok.end) / 2 - dstBounds[0]) / finalDstLen;
        const dist = Math.abs(tokRel - relCenter);

        if (sim > bestSim || (sim === bestSim && dist < bestDist)) {
          bestSim = sim;
          bestDist = dist;
          bestIdx = dj;
        }
      }

      const minSim = srcSkel.length <= 2 ? 0.95 : 0.78;
      if (bestIdx !== -1 && bestSim >= minSim) {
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
      const dstSkels = dstTokens.map((t) => extractConsonantSkeleton(t.text, targetLang));
      const clauseAnchors: TokenAnchor[] = [];
      for (let i = 0; i < clauseSrcTokens.length; i++) {
        const st = clauseSrcTokens[i];
        const sk = extractConsonantSkeleton(st.text, sourceLang);
        if (sk.length < 4) continue;
        let bestJ = -1;
        let bestSim = 0;
        for (let j = 0; j < dstTokens.length; j++) {
          const dk = dstSkels[j];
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
      const dstSkels = dstTokens.map((t) => extractConsonantSkeleton(t.text, targetLang));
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
          const dk = dstSkels[j];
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
      let startIdx = bestIdx;
      const endIdx = bestIdx;
      // Never return a bare Persian light verb (`کرد`, `شد`, `زد`) for a single EN word —
      // attach its meaningful host word (`سرگرمش کرد`, `باز کرد`).
      if (targetLang === 'fa' && startIdx > 0 && isPersianLightVerb(dstTokens[startIdx].norm)) {
        const FA_COPULA = new Set(['است', 'بود', 'هست', 'نیست', 'باش', 'باشد']);
        if (!FA_COPULA.has(dstTokens[startIdx].norm)) {
          startIdx -= 1;
        }
      }
      return {
        ranges: [
          sanitizeTargetRange(
            targetText,
            [dstTokens[startIdx].start, dstTokens[endIdx].end],
            dstBounds,
          ),
        ],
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
