/**
 * src/lib/reader/boundary-guardrails.ts
 * -----------------------------------------------------------------------------
 * Strict edge-noise trimming, full-word boundary clamping, ZWNJ protection,
 * and length-ratio flood protection for EN <-> FA highlight alignment.
 * -----------------------------------------------------------------------------
 */

import type { RangeTuple } from '@/types/alignment';

const WORD_CHAR_RE = /[\p{L}\p{N}]/u;
const EDGE_NOISE_RE = /[\s\u200C\u200D\u200E\u200F"'‘’“”«»()[\]{}<>.,;:!?؟،؛…–—\-]/u;
const DANGLING_ZWNJ_OR_DIACRITIC_RE = /[\u200C\u200D\u064B-\u065F\u0670]/u;

/**
 * Strips leading/trailing punctuation, quotes, and newlines ONLY for overlap
 * calculations so `post_punct` / `around_punct` selections don't bleed into the
 * previous sentence or paragraph.
 */
export function trimSelectionNoise(text: string, range: RangeTuple): RangeTuple {
  let [s, e] = range;
  s = Math.max(0, Math.min(text.length, s));
  e = Math.max(s, Math.min(text.length, e));

  if (!WORD_CHAR_RE.test(text.slice(s, e))) return [s, e];

  while (s < e && EDGE_NOISE_RE.test(text[s])) s++;
  while (e > s && EDGE_NOISE_RE.test(text[e - 1])) e--;
  return [s, e];
}

/**
 * Mandatory post-processor guaranteeing:
 *  - Output NEVER consists solely of punctuation (eliminates PUNCTUATION_ONLY_TARGET)
 *  - Output NEVER starts/ends with dangling ZWNJ `\u200c` or Arabic diacritics
 *  - Internal ZWNJ compound words (`می‌شود`, `دانش‌آموزان`) remain intact
 *  - Output stays clamped within `clampBounds` (e.g. a clause or sub-paragraph)
 */
export function sanitizeTargetRange(
  dstText: string,
  range: RangeTuple,
  clampBounds: RangeTuple = [0, dstText.length],
): RangeTuple {
  const [minB, maxB] = [
    Math.max(0, clampBounds[0]),
    Math.min(dstText.length, clampBounds[1]),
  ];
  if (maxB <= minB) return [0, 0];

  let s = Math.max(minB, Math.min(maxB, range[0]));
  let e = Math.max(s, Math.min(maxB, range[1]));

  // 1. If selection has zero letters/digits, jump to nearest real word char inside clampBounds.
  if (!WORD_CHAR_RE.test(dstText.slice(s, e))) {
    const center = Math.floor((s + e) / 2);
    let left = center;
    let right = center;
    let found = -1;

    while (left >= minB || right < maxB) {
      if (right < maxB && WORD_CHAR_RE.test(dstText[right])) {
        found = right;
        break;
      }
      if (left >= minB && WORD_CHAR_RE.test(dstText[left])) {
        found = left;
        break;
      }
      left--;
      right++;
    }

    if (found === -1) return [minB, maxB];
    s = found;
    e = found + 1;
  }

  // 2. Trim outer non-word punctuation inside the match.
  while (s < e && !WORD_CHAR_RE.test(dstText[s])) s++;
  while (e > s && !WORD_CHAR_RE.test(dstText[e - 1])) e--;

  // 3. Snap to full word boundaries; ZWNJ only counts as inner-word when flanked by letters.
  const isInnerWordChar = (idx: number): boolean => {
    const ch = dstText[idx];
    if (WORD_CHAR_RE.test(ch)) return true;
    if (ch === '\u200C' || ch === "'" || ch === '’' || ch === '-') {
      return (
        idx > minB &&
        idx + 1 < maxB &&
        WORD_CHAR_RE.test(dstText[idx - 1]) &&
        WORD_CHAR_RE.test(dstText[idx + 1])
      );
    }
    return false;
  };

  while (s > minB && isInnerWordChar(s - 1)) s--;
  while (e < maxB && isInnerWordChar(e)) e++;

  // 4. Trim any dangling ZWNJ or combining diacritics from either edge.
  while (s < e && DANGLING_ZWNJ_OR_DIACRITIC_RE.test(dstText[s])) s++;
  while (e > s && DANGLING_ZWNJ_OR_DIACRITIC_RE.test(dstText[e - 1])) e--;

  return [s, e];
}

/**
 * Prevents short selections from flooding into huge target sentences/paragraphs.
 */
export function enforceLengthRatioGuard(
  srcLen: number,
  dstText: string,
  candidateRange: RangeTuple,
  clauseBounds: RangeTuple,
  srcRelInClause: RangeTuple,
): RangeTuple {
  const candLen = candidateRange[1] - candidateRange[0];
  const ratio = candLen / Math.max(1, srcLen);

  if (srcLen <= 45 && ratio > 3.2 && candLen > 60) {
    const [cStart, cEnd] = clauseBounds;
    const cLen = cEnd - cStart;
    const targetLen = Math.min(cLen, Math.max(srcLen * 1.1, Math.min(srcLen * 2.2, 85)));
    const center = cStart + ((srcRelInClause[0] + srcRelInClause[1]) / 2) * cLen;
    const newS = Math.max(cStart, Math.round(center - targetLen / 2));
    const newE = Math.min(cEnd, Math.round(newS + targetLen));
    return sanitizeTargetRange(dstText, [newS, newE], clauseBounds);
  }

  return sanitizeTargetRange(dstText, candidateRange, clauseBounds);
}
