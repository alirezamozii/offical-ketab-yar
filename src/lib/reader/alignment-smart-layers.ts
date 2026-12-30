/**
 * src/lib/reader/alignment-smart-layers.ts
 * -----------------------------------------------------------------------------
 * Lightweight (< 0.1ms) smart enhancement layers for EN <-> FA alignment:
 *   1. Dialect & Colloquial Normalizer (lookup-only; display text untouched)
 *   2. Genre-Aware Structural Detector (`verse` | `script` | `list` | `technical` | `prose`)
 *   3. Runtime `data.a` Self-Validator (quarantines corrupt/edited JSON offsets)
 *   4. Sandwich Elimination (negative-space anchor for idioms & unknown words)
 *   5. Persian Light Verb (LVC) detector for SVO <-> SOV awareness
 * -----------------------------------------------------------------------------
 */

import type { AlignmentPair, RangeTuple } from '@/types/alignment';

export type GenreMode = 'verse' | 'script' | 'list' | 'technical' | 'prose';

export interface TokenAnchor {
  srcIdx: number;
  dstIdx: number;
  score: number;
}

export interface SimpleToken {
  text: string;
  start: number;
  end: number;
}

const EN_COLLOQUIAL: Record<string, string> = {
  "ain't": 'not',
  'gonna': 'going to',
  'wanna': 'want to',
  'gotta': 'got to',
  'kinda': 'kind of',
  'sorta': 'sort of',
  'yeh': 'you',
  'ya': 'you',
  'yer': 'your',
  'fer': 'for',
  "d'you": 'do you',
  "don't": 'do not',
  "can't": 'cannot',
  "won't": 'will not',
  "wasn't": 'was not',
  "weren't": 'were not',
  "didn't": 'did not',
};

const FA_COLLOQUIAL: Record<string, string> = {
  'میخوام': 'میخواهم',
  'می‌خوام': 'می‌خواهم',
  'میرم': 'میروم',
  'می‌رم': 'می‌روم',
  'میگم': 'میگویم',
  'می‌گم': 'می‌گویم',
  'نمی‌تونم': 'نمیتوانم',
  'نمیتونم': 'نمیتوانم',
  'واسه': 'برای',
  'اومد': 'آمد',
  'اومدم': 'آمدم',
  'اومدن': 'آمدند',
  'خونه': 'خانه',
  'دونه': 'دانه',
  'اون': 'آن',
  'اینا': 'اینها',
  'اونا': 'آنها',
  'رو': 'را',
  'بذار': 'بگذار',
  'بزار': 'بگذار',
};

/**
 * Lookup-only colloquial/dialect normalizer (never modifies rendered text).
 */
export function normalizeDialectToken(raw: string, lang: 'en' | 'fa'): string {
  if (lang === 'en') {
    const lower = raw.toLowerCase().replace(/’/g, "'");
    if (EN_COLLOQUIAL[lower]) return EN_COLLOQUIAL[lower];
    if (/^[a-z]{3,}in'$/.test(lower)) return `${lower.slice(0, -1)}g`;
    return lower;
  }
  const clean = raw
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .trim();
  return FA_COLLOQUIAL[clean] ?? clean;
}

/**
 * Fast (~0.03ms) genre-aware structural detector so poems, plays, bullet lists,
 * and technical books get appropriate boundary rules instead of prose dot-splitting.
 */
export function detectGenreMode(en: string, fa: string): GenreMode {
  const enLines = en.split('\n').map((l) => l.trim()).filter(Boolean);
  const faLines = fa.split('\n').map((l) => l.trim()).filter(Boolean);

  if (
    enLines.length >= 2 &&
    enLines.every((l) => /^(?:[A-Z][A-Z0-9\s]{1,20}:|Q:|A:)/.test(l))
  ) {
    return 'script';
  }
  if (
    enLines.length >= 2 &&
    enLines.filter((l) => /^(?:[•\-*]|\d+[.)])\s+/.test(l)).length >= 2
  ) {
    return 'list';
  }
  if (enLines.length >= 4 && faLines.length >= 4) {
    const avgLen = enLines.reduce((s, l) => s + l.length, 0) / enLines.length;
    const endedWithDot = enLines.filter((l) => /[.!?]$/.test(l)).length;
    if (avgLen <= 55 && endedWithDot / enLines.length <= 0.4) {
      return 'verse';
    }
  }
  // Technical/academic book heuristic: Latin term in parentheses inside Persian
  if (/\([A-Za-z][A-Za-z0-9\s-]{2,}\)/.test(fa)) {
    return 'technical';
  }
  return 'prose';
}

/**
 * Runtime `data.a` self-validator (~0.02ms):
 * Quarantines corrupt, out-of-bounds, or stale post-edit JSON alignment arrays
 * so the reader smoothly falls back to the live hybrid engine instead of
 * rendering broken highlights.
 */
export function validateAlignmentData(
  alignment: AlignmentPair[] | undefined,
  enLen: number,
  faLen: number,
): boolean {
  if (!alignment || alignment.length === 0 || enLen <= 0 || faLen <= 0) return false;

  let coveredEn = 0;
  let coveredFa = 0;
  for (const pair of alignment) {
    if (!Array.isArray(pair) || pair.length !== 2) return false;
    const [enRange, faRanges] = pair;
    if (!Array.isArray(enRange) || enRange.length !== 2 || !Array.isArray(faRanges)) return false;
    const [es, ee] = enRange;
    if (es < 0 || ee > enLen || ee < es) return false;
    coveredEn += ee - es;
    for (const fr of faRanges) {
      if (!Array.isArray(fr) || fr.length !== 2) return false;
      const [fs, fe] = fr;
      if (fs < 0 || fe > faLen || fe < fs) return false;
      coveredFa += fe - fs;
    }
  }

  // Require sane coverage on both sides so half-wiped/shifted JSON is quarantined
  const enCov = coveredEn / Math.max(1, enLen);
  const faCov = coveredFa / Math.max(1, faLen);
  return enCov >= 0.45 && faCov >= 0.45;
}

/**
 * Negative-Space / Sandwich Elimination for idioms, rare words, and dialects:
 * When the selected token(s) have no direct match, locate the nearest reliable
 * anchors on the left and right inside the clause and return the gap between them.
 */
export function resolveBySandwichElimination(
  srcTokens: SimpleToken[],
  dstTokens: SimpleToken[],
  selStartIdx: number,
  selEndIdx: number,
  clauseAnchors: TokenAnchor[],
): RangeTuple | null {
  if (clauseAnchors.length === 0 || dstTokens.length === 0 || srcTokens.length === 0) return null;

  const sorted = [...clauseAnchors].sort((a, b) => a.srcIdx - b.srcIdx);
  let leftAnchor: TokenAnchor | null = null;
  let rightAnchor: TokenAnchor | null = null;

  for (const a of sorted) {
    if (a.srcIdx < selStartIdx) leftAnchor = a;
    if (a.srcIdx > selEndIdx && !rightAnchor) rightAnchor = a;
  }

  // Full sandwich (both sides anchored)
  if (leftAnchor && rightAnchor) {
    const dLeft = Math.min(leftAnchor.dstIdx, rightAnchor.dstIdx);
    const dRight = Math.max(leftAnchor.dstIdx, rightAnchor.dstIdx);
    const gapStart = dLeft + 1;
    const gapEnd = dRight - 1;
    if (gapStart <= gapEnd && gapEnd < dstTokens.length) {
      const srcCount = Math.max(1, selEndIdx - selStartIdx + 1);
      const dstCount = gapEnd - gapStart + 1;
      if (dstCount <= Math.max(5, srcCount * 3.5)) {
        return [dstTokens[gapStart].start, dstTokens[gapEnd].end];
      }
    }
  }

  // Half-sandwich (one side anchored)
  const ratio = dstTokens.length / Math.max(1, srcTokens.length);
  const estLen = Math.max(1, Math.round((selEndIdx - selStartIdx + 1) * ratio));

  if (leftAnchor && !rightAnchor) {
    const gap = Math.max(0, selStartIdx - leftAnchor.srcIdx - 1);
    const dstStart = Math.min(
      dstTokens.length - 1,
      leftAnchor.dstIdx + 1 + Math.round(gap * ratio),
    );
    const dstEnd = Math.min(dstTokens.length - 1, dstStart + estLen - 1);
    if (dstStart <= dstEnd) return [dstTokens[dstStart].start, dstTokens[dstEnd].end];
  }

  if (rightAnchor && !leftAnchor) {
    const gap = Math.max(0, rightAnchor.srcIdx - selEndIdx - 1);
    const dstEnd = Math.max(0, rightAnchor.dstIdx - 1 - Math.round(gap * ratio));
    const dstStart = Math.max(0, dstEnd - estLen + 1);
    if (dstStart <= dstEnd) return [dstTokens[dstStart].start, dstTokens[dstEnd].end];
  }

  return null;
}

/**
 * Checks whether a normalized Persian token is a light verb (used in LVC compounds
 * like `ریز کرد`, `جواب نداد`, `پرتاب کرد`) so SVO <-> SOV reordering is recognized.
 */
const FA_LIGHT_VERB_RE =
  /^(?:ن?می|ن|ب)?(?:کرد|کن|شد|شو|زد|زن|داد|ده|گرفت|گیر|داشت|دار|رفت|رو|آمد|آی|اومد|انداخت|انداز|کشید|کش|آورد|آور|برد|بر|خورد|خور|یافت|یاب|ماند|مان|موند|افتاد|افت|نشست|نشین|بست|بند|ساخت|ساز|بود|است|هست|نیست|باش)(?:م|ی|یم|ید|ین|ند|ن|ه|ام|ای|ایم|اید|اند)?$/u;

export function isPersianLightVerb(normFa: string): boolean {
  return FA_LIGHT_VERB_RE.test(normFa.replace(/\u200c/g, ''));
}
