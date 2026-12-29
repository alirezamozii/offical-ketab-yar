/**
 * src/lib/reader/pipeline/extractor.ts
 * -----------------------------------------------------------------------------
 * Deterministic Persian normalization, tag stripping, auto-repair, and UTF-16
 * alignment offset extractor.
 *
 * Guarantees:
 * - Output `cleanFa` contains NO `<N>...</N>` tags.
 * - Arabic `ي` -> Persian `ی`, Arabic `ك` -> Persian `ک`, whitespace collapsed
 *   BEFORE computing UTF-16 offsets so DB strings and highlight indices match.
 * - Stranded punctuation immediately following a closing tag is folded cleanly
 *   when appropriate, and if exactly one chunk tag is missing while untagged
 *   Persian text remains, auto-repair attaches that remainder to the missing tag.
 * - Returns `coverage` in `[0, 1]`; callers should retry once or fall back to
 *   sentence-level alignment when `coverage < 0.85`.
 * -----------------------------------------------------------------------------
 */

import type { AlignmentPair, RangeTuple } from '@/types/alignment';

export const MIN_ALIGNMENT_COVERAGE = 0.85;

export interface ExtractedAlignmentResult {
  cleanFa: string;
  alignment: AlignmentPair[];
  coverage: number;
  repaired: boolean;
  missingTagIds: number[];
}

/** Normalize Arabic variants and whitespace before computing UTF-16 offsets. */
export function normalizePersianForAlignment(raw: string): string {
  return raw
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/^```\w*\s*|\s*```$/g, ''))
    .replace(/\r\n/g, ' ')
    .replace(/[\r\n]+/g, ' ')
    .replace(/[ \t\f\v]+/g, ' ')
    .trim();
}

/** Strip any leftover stray/malformed numeric XML tags from output text. */
function stripStrayTags(text: string): string {
  return text.replace(/<\/?\d+>/g, '');
}

export function extractPersianAlignment(
  taggedFa: string,
  enChunks: RangeTuple[],
): ExtractedAlignmentResult {
  const normalized = normalizePersianForAlignment(taggedFa);
  const validTagCount = enChunks.length;
  const faMap = new Map<number, RangeTuple[]>();
  const strayTextRanges: RangeTuple[] = [];
  const tagRegex = /<(\d+)>([\s\S]*?)<\/\1>/g;

  let cleanFa = '';
  let lastIndex = 0;
  let repaired = false;
  let match: RegExpExecArray | null;

  while ((match = tagRegex.exec(normalized)) !== null) {
    const rawBetween = stripStrayTags(normalized.slice(lastIndex, match.index));
    if (rawBetween !== normalized.slice(lastIndex, match.index)) {
      repaired = true;
    }

    if (rawBetween.length > 0) {
      const bStart = cleanFa.length;
      cleanFa += rawBetween;
      const bEnd = cleanFa.length;
      // Record non-punctuation, non-whitespace stranded prose for possible auto-repair
      if (/[\p{L}\p{N}]/u.test(rawBetween)) {
        strayTextRanges.push([bStart, bEnd]);
      }
    }

    const id = Number(match[1]);
    const rawInner = match[2];
    const cleanInner = stripStrayTags(rawInner);
    if (cleanInner !== rawInner) {
      repaired = true;
    }

    // Trim leading/trailing spaces inside a tag and preserve them outside so
    // highlight marks don't carry awkward padding whitespace.
    const leadingWs = cleanInner.match(/^\s*/)?.[0] ?? '';
    const trailingWs = cleanInner.match(/\s*$/)?.[0] ?? '';
    const trimmedInner = cleanInner.slice(leadingWs.length, cleanInner.length - trailingWs.length);

    if (leadingWs) cleanFa += leadingWs;
    const start = cleanFa.length;
    cleanFa += trimmedInner;
    const end = cleanFa.length;
    if (trailingWs) cleanFa += trailingWs;

    if (id >= 1 && id <= validTagCount && end > start) {
      if (!faMap.has(id)) faMap.set(id, []);
      faMap.get(id)!.push([start, end]);
    } else if (id > validTagCount || id < 1) {
      repaired = true;
      if (/[\p{L}\p{N}]/u.test(trimmedInner)) {
        strayTextRanges.push([start, end]);
      }
    }

    lastIndex = tagRegex.lastIndex;
  }

  const tailRaw = normalized.slice(lastIndex);
  const tailClean = stripStrayTags(tailRaw);
  if (tailClean !== tailRaw) {
    repaired = true;
  }
  if (tailClean.length > 0) {
    const tStart = cleanFa.length;
    cleanFa += tailClean;
    const tEnd = cleanFa.length;
    if (/[\p{L}\p{N}]/u.test(tailClean)) {
      strayTextRanges.push([tStart, tEnd]);
    }
  }

  // Recompute missing tags before repair
  let missingTagIds: number[] = [];
  for (let id = 1; id <= validTagCount; id++) {
    if (!faMap.has(id) || faMap.get(id)!.length === 0) {
      missingTagIds.push(id);
    }
  }

  // Deterministic Auto-Repair: if exactly one tag is missing and there is
  // stranded untagged Persian text, assign those trimmed spans to it.
  if (missingTagIds.length === 1 && strayTextRanges.length > 0) {
    const missingId = missingTagIds[0];
    const repairedRanges: RangeTuple[] = [];
    for (const [s, e] of strayTextRanges) {
      let rs = s;
      let re = e;
      while (rs < re && /\s/.test(cleanFa[rs])) rs++;
      while (re > rs && /\s/.test(cleanFa[re - 1])) re--;
      if (re > rs) repairedRanges.push([rs, re]);
    }
    if (repairedRanges.length > 0) {
      faMap.set(missingId, repairedRanges);
      repaired = true;
      missingTagIds = [];
    }
  }

  // Sort each tag's Persian ranges in reading order
  const alignment: AlignmentPair[] = [];
  let matchedCount = 0;

  enChunks.forEach((enRange, idx) => {
    const ranges = (faMap.get(idx + 1) ?? []).slice().sort((a, b) => a[0] - b[0]);
    if (ranges.length > 0) matchedCount++;
    alignment.push([enRange, ranges]);
  });

  // Final whitespace trim adjustment (keep offsets accurate if leading space existed)
  const leadingTrim = cleanFa.length - cleanFa.trimStart().length;
  const trimmedFa = cleanFa.trim();
  const finalAlignment: AlignmentPair[] =
    leadingTrim > 0 || trimmedFa.length !== cleanFa.length
      ? alignment.map(([enRange, faRanges]) => [
          enRange,
          faRanges
            .map(
              ([s, e]) =>
                [
                  Math.max(0, Math.min(trimmedFa.length, s - leadingTrim)),
                  Math.max(0, Math.min(trimmedFa.length, e - leadingTrim)),
                ] as RangeTuple,
            )
            .filter(([s, e]) => e > s),
        ])
      : alignment;

  const coverage = validTagCount === 0 ? 1 : matchedCount / validTagCount;

  return {
    cleanFa: trimmedFa,
    alignment: finalAlignment,
    coverage,
    repaired,
    missingTagIds,
  };
}
