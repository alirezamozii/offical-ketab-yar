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

const EN_ATTR_VERB_RE =
  /\b(?:said|asked|whispered|shouted|yelled|replied|muttered|murmured|snarled|cried|gasped|panted|hissed|groaned|moaned|laughed|added|continued|demanded|began|smiled|nodded|sighed|frowned|snapped|growled|called|answered|pressed|explained|insisted|interrupted|pleaded|warned|admitted|agreed|mumbled|chuckled|barked|drawled|breathed|screeched|stormed|repeated|promised)\b/i;

/**
 * Bidirectional Dialogue-vs-Attribution Scope Swapper (< 0.02ms):
 * In fiction, English places attribution AFTER the quote (`'...' said Harry.`),
 * while natural Persian places it BEFORE the quote (`هری گفت: «...»`).
 * Without swapping these two scopes before proportional/clause alignment,
 * words inside the EN quote map onto the FA speaker tag (e.g. `at` -> `هاگرید`,
 * `unicorn` -> `صدا پنهان`, `‘Isn’t he beautiful` -> `هاگرید زیر لب گفت`).
 */
export function scopeDialogueAndAttribution(
  sourceText: string,
  targetText: string,
  srcBounds: RangeTuple,
  dstBounds: RangeTuple,
  selRange: RangeTuple,
  sourceLang: 'en' | 'fa',
): { srcBounds: RangeTuple; dstBounds: RangeTuple } | null {
  const enText = sourceLang === 'en' ? sourceText : targetText;
  const faText = sourceLang === 'en' ? targetText : sourceText;
  const [enS, enE] = sourceLang === 'en' ? srcBounds : dstBounds;
  const [faS, faE] = sourceLang === 'en' ? dstBounds : srcBounds;

  const enSlice = enText.slice(enS, enE);
  const faSlice = faText.slice(faS, faE);

  // 1. Parse FA leading attribution: `<speaker + verb>: «<quote>»`
  const faAttrMatch = faSlice.match(/^(\s*[^«]{2,220}?)\s*[:：]\s*(«)/);
  if (!faAttrMatch) return null;

  const faAttrStart = faS;
  const faAttrEnd = faS + faAttrMatch[1].trimEnd().length;
  const faQuoteStart = faS + faAttrMatch[0].length - 1; // at `«`
  const faCloseQ = faSlice.indexOf('»', faAttrMatch[0].length);
  const faQuoteEnd = faCloseQ !== -1 ? faS + faCloseQ + 1 : faE;
  if (faAttrEnd <= faAttrStart || faQuoteEnd <= faQuoteStart) return null;

  // 2. Parse EN quote + trailing attribution: `‘<quote>’ said X...`
  const enTrimLead = enSlice.length - enSlice.trimStart().length;
  const openChar = enSlice[enTrimLead];
  if (openChar !== '‘' && openChar !== '“' && openChar !== '"') return null;

  const closeChar = openChar === '‘' ? '’' : openChar === '“' ? '”' : '"';
  let closePos = -1;
  for (let i = enTrimLead + 1; i < enSlice.length; i++) {
    const ch = enSlice[i];
    if (ch !== closeChar) continue;
    // Skip apostrophes inside contractions like `don’t`, `you’d`, `lookin’`
    if (closeChar === '’') {
      const prev = enSlice[i - 1] ?? '';
      const next = enSlice[i + 1] ?? '';
      if (/[A-Za-z]/.test(prev) && /[A-Za-z]/.test(next)) continue;
      // Dialect trailing apostrophe inside quote (`lookin’ through...`)
      if (/[nN]/.test(prev) && /\s+[a-z]/.test(enSlice.slice(i + 1, i + 4))) continue;
    }
    // Check if followed by comma/punctuation end or whitespace + attribution
    const after = enSlice.slice(i + 1);
    if (/^\s+\S/.test(after)) {
      closePos = i;
      break;
    }
  }
  if (closePos === -1) return null;

  const attrRelStart = closePos + 1 + (enSlice.slice(closePos + 1).length - enSlice.slice(closePos + 1).trimStart().length);
  const restAfterQ = enSlice.slice(attrRelStart);
  // Stop trailing attribution at the FIRST sentence end (`.`/`!`/`?`, skipping abbreviations
  // like `Mr.`/`Mrs.`/`Dr.`/`Prof.`/`St.`) OR second opening quote so narration sentences
  // after `said Mr. Dursley.` are NEVER swallowed or cut short!
  let sentEndRel = -1;
  for (let k = 0; k < restAfterQ.length; k++) {
    if (!/[.!?]/.test(restAfterQ[k])) continue;
    if (
      restAfterQ[k] === '.' &&
      /(?:^|\s)(?:mr|mrs|ms|dr|prof|st|[a-z])$/i.test(restAfterQ.slice(Math.max(0, k - 6), k))
    ) {
      continue;
    }
    if (k + 1 >= restAfterQ.length || /\s/.test(restAfterQ[k + 1])) {
      sentEndRel = k;
      break;
    }
  }
  const nextQuoteRel = restAfterQ.search(/[‘“"]/);
  // Guard split-quote merged dialogue (`‘A,’ said X, ‘B.’` <-> `X گفت: «A B»`)
  if (nextQuoteRel > 0 && (sentEndRel === -1 || nextQuoteRel < sentEndRel + 4)) {
    if ((faSlice.match(/«/g) ?? []).length === 1) return null;
  }
  let attrSpanLen = restAfterQ.length;
  if (sentEndRel >= 0 && sentEndRel + 1 < attrSpanLen) attrSpanLen = sentEndRel + 1;
  if (nextQuoteRel > 0 && nextQuoteRel < attrSpanLen) attrSpanLen = nextQuoteRel;
  const attrRelEnd = attrRelStart + attrSpanLen;
  const attrStr = enSlice.slice(attrRelStart, attrRelEnd).trim();
  if (!attrStr || !EN_ATTR_VERB_RE.test(attrStr)) return null;

  const enQuote: RangeTuple = [enS + enTrimLead, enS + closePos + 1];
  const enAttr: RangeTuple = [enS + attrRelStart, enS + attrRelEnd];
  const faQuote: RangeTuple = [faQuoteStart, faQuoteEnd];
  const faAttr: RangeTuple = [faAttrStart, faAttrEnd];

  // Guard against split-quote merges (`"Sure," said X. "Long rest..."` ↔ `X گفت: «...»`)
  const qRatio = (faQuote[1] - faQuote[0]) / Math.max(1, enQuote[1] - enQuote[0]);
  const aRatio = (faAttr[1] - faAttr[0]) / Math.max(1, enAttr[1] - enAttr[0]);
  if (qRatio < 0.35 || qRatio > 2.8 || aRatio < 0.3 || aRatio > 3.2) return null;

  const overlap = (a: RangeTuple, b: RangeTuple) =>
    Math.max(0, Math.min(a[1], b[1]) - Math.max(a[0], b[0]));

  const srcQuote = sourceLang === 'en' ? enQuote : faQuote;
  const dstQuote = sourceLang === 'en' ? faQuote : enQuote;
  const srcAttr = sourceLang === 'en' ? enAttr : faAttr;
  const dstAttr = sourceLang === 'en' ? faAttr : enAttr;

  const qOv = overlap(selRange, srcQuote);
  const aOv = overlap(selRange, srcAttr);

  if (qOv > 0 && aOv === 0) {
    return { srcBounds: srcQuote, dstBounds: dstQuote };
  }
  if (aOv > 0 && qOv === 0) {
    return { srcBounds: srcAttr, dstBounds: dstAttr };
  }
  return null;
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
