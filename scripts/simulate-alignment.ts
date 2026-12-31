/**
 * scripts/simulate-alignment.ts
 * -----------------------------------------------------------------------------
 * FULL-DATABASE RANDOMIZED EN <-> FA ALIGNMENT STRESS-TEST SIMULATOR
 *
 * Runs the REAL production engine (`src/lib/reader/highlight-engine.ts`) across:
 *   - ALL bilingual pages & paragraphs in local PostgreSQL (`scratch_db_pages.json`)
 *   - Dedicated synthetic stress-test suite (abbreviations, decimals, quotes,
 *     semicolons, colons, ellipses, ZWNJ, Arabic variants, SOV reorder, dupes)
 *   - Seeded deterministic PRNG (`mulberry32`) for thorough, reproducible
 *     randomized coverage across the start, middle, end, and random spans of
 *     every sentence, punctuation boundary, and paragraph.
 *
 * Usage:
 *   pnpm exec tsx scripts/simulate-alignment.ts [--seed=42] [--max-json-cases=8000]
 *
 * Outputs:
 *   - alignment-simulation-report.json   (summary + p50/p95/p99 + stratified cases)
 *   - alignment-simulation-report.md     (deep LLM-ready breakdown by book/cat/flag)
 * -----------------------------------------------------------------------------
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  buildDraftQuoteFromSelections,
  resolveTargetWithConfidence,
  snapToWordBoundaries,
  type AlignmentConfidence,
} from '../src/lib/reader/highlight-engine';
import { splitDialogueAwareSentences } from '../src/lib/reader/alignment-segmentation';
import type { AlignmentPair, BilingualParagraphData, RangeTuple } from '../src/types/alignment';

interface RawDbPage {
  bookSlug: string;
  pageNumber: number;
  english: string;
  farsi: string;
  type: string;
  meta: Record<string, unknown> | null;
}

interface ParaSample {
  id: string;
  bookSlug: string;
  pageNumber: number;
  source: string;
  en: string;
  fa: string;
  alignment?: AlignmentPair[];
  tags: string[];
}

interface SimCase {
  id: string;
  sampleId: string;
  bookSlug: string;
  source: string;
  category: string;
  direction: 'en->fa' | 'fa->en';
  hasAlignment: boolean;
  tags: string[];
  srcLen: number;
  dstLen: number;
  srcRange: RangeTuple;
  srcSelected: string;
  dstRanges: RangeTuple[];
  dstSelected: string;
  dstCoverageRatio: number;
  srcCoverageRatio: number;
  lengthRatio: number;
  confidence: AlignmentConfidence;
  elapsedMs: number;
  flags: string[];
  enContext?: string;
  faContext?: string;
}

// ── CLI args ────────────────────────────────────────────────────────────────
const seedArg = process.argv.find((a) => a.startsWith('--seed='));
const SEED = seedArg ? Number(seedArg.split('=')[1]) || 42 : 42;
const maxJsonArg = process.argv.find((a) => a.startsWith('--max-json-cases='));
const MAX_JSON_CASES = maxJsonArg ? Number(maxJsonArg.split('=')[1]) || 6000 : 6000;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rng = mulberry32(SEED);
const randInt = (min: number, maxInclusive: number) =>
  min + Math.floor(rng() * (maxInclusive - min + 1));

const DB_DUMP_PATH = path.resolve(process.cwd(), 'scratch_db_pages.json');
const OUT_JSON = path.resolve(process.cwd(), 'alignment-simulation-report.json');
const OUT_MD = path.resolve(process.cwd(), 'alignment-simulation-report.md');

function stripHtml(s: string): string {
  return (s || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .trim();
}

function detectTags(en: string, fa: string): string[] {
  const tags: string[] = [];
  if (/\b(?:Mr|Mrs|Ms|Dr|Prof|St|Sr|Jr|etc|e\.g|i\.e)\./.test(en)) tags.push('abbrev');
  if (/\b[A-Z]\.[A-Z]\./.test(en)) tags.push('initials');
  if (en.includes(',') || fa.includes('،')) tags.push('comma');
  if (en.includes(';') || fa.includes('؛')) tags.push('semicolon');
  if (en.includes(':') || fa.includes(':')) tags.push('colon');
  if (en.includes('?') || fa.includes('؟')) tags.push('question');
  if (en.includes('!') || fa.includes('!')) tags.push('exclamation');
  if (en.includes('...') || en.includes('…') || fa.includes('…')) tags.push('ellipsis');
  if (/[""«»"']/.test(en) || /[""«»]/.test(fa)) tags.push('quotes');
  if (/[—–]/.test(en) || /[—–]/.test(fa)) tags.push('dash');
  if (/\([^)]+\)/.test(en) || /\([^)]+\)/.test(fa)) tags.push('parens');
  if (/\d+\.\d+/.test(en)) tags.push('decimal');
  if (/\d/.test(en) || /[۰-۹]/.test(fa)) tags.push('digits');
  if (fa.includes('\u200c')) tags.push('zwnj');
  if (/[يك]/.test(fa)) tags.push('arabic_chars');
  if (en.includes('\n') || fa.includes('\n')) tags.push('multiline');
  const sentCountEn = (en.match(/[.!?]+(?:\s|$)/g) || []).length;
  if (sentCountEn >= 3 || en.length > 260) tags.push('long_para');
  if (sentCountEn <= 1 && en.length < 110) tags.push('short_para');
  return tags;
}

function tokenizeWordRanges(text: string, lang: 'en' | 'fa'): RangeTuple[] {
  const re = lang === 'fa' ? /[\p{L}\p{N}\u200c]+/gu : /[A-Za-z0-9’']+/g;
  const out: RangeTuple[] = [];
  for (const m of text.matchAll(re)) {
    const start = m.index ?? 0;
    out.push([start, start + m[0].length]);
  }
  return out;
}

function splitRealSentences(text: string, lang: 'en' | 'fa'): RangeTuple[] {
  const units = splitDialogueAwareSentences(text, 0, text.length, lang);
  const ranges: RangeTuple[] = units
    .filter((u) => u.end > u.start)
    .map((u) => [u.start, u.end] as RangeTuple);
  return ranges.length ? ranges : [[0, text.length]];
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const PERSIAN_TO_EN_DIGIT: Record<string, string> = {
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
  '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
};

function normalizeDigits(s: string): string {
  return s.replace(/[۰-۹٠-٩]/g, (d) => PERSIAN_TO_EN_DIGIT[d] ?? d);
}

function buildFlags(
  category: string,
  srcText: string,
  dstText: string,
  srcSelected: string,
  dstRanges: RangeTuple[],
  dstSelected: string,
  confidence: AlignmentConfidence,
  tags: string[],
  srcLang: 'en' | 'fa' = 'en',
): string[] {
  const flags: string[] = [];
  const srcCov = srcSelected.length / Math.max(1, srcText.length);
  const dstCov = dstSelected.length / Math.max(1, dstText.length);
  const lenRatio = dstSelected.length / Math.max(1, srcSelected.length);

  if (dstRanges.length === 0 || !dstSelected.trim()) flags.push('EMPTY_TARGET');

  // Word-level flood detection (highlighting 1-3 words should NOT swallow most of a paragraph!)
  if (/^(?:1w|2w|3w|sub_word)/.test(category) && dstCov > 0.55 && dstText.length > 50) {
    flags.push('FLOOD_PARAGRAPH');
  }
  // Digit mismatch check: match whole number with non-digit boundaries (`1` must not match inside `31`)
  if (category === '1w_digit') {
    const num = normalizeDigits(srcSelected).replace(/[^\d.]/g, '');
    if (num) {
      const wholeNumRe = new RegExp(`(?<!\\d)${escapeRegExp(num)}(?!\\d)`);
      if (wholeNumRe.test(normalizeDigits(dstText)) && !wholeNumRe.test(normalizeDigits(dstSelected))) {
        flags.push('DIGIT_MISMATCH');
      }
    }
  }
  if (category === 'full_paragraph' && dstCov < 0.85) flags.push('INCOMPLETE_FULL_PARA');
  if (dstSelected.trim() && lenRatio > 3.2 && srcSelected.length >= 6) flags.push('LEN_RATIO_HIGH');
  if (dstSelected.trim() && lenRatio < 0.25 && srcSelected.length >= 10) flags.push('LEN_RATIO_LOW');
  if (dstRanges.length > 1) flags.push('MULTI_SPAN_SPLIT');
  if (/^(?:1w|2w|3w|sub_word)/.test(category) && confidence === 'approx') {
    flags.push('LOW_CONFIDENCE_APPROX');
  }

  // Word boundary & ZWNJ integrity
  for (const [s, e] of dstRanges) {
    if (dstText[s] === '\u200c' || dstText[e - 1] === '\u200c') {
      flags.push('ZWNJ_BOUNDARY_ISSUE');
      break;
    }
    const before = s > 0 ? dstText[s - 1] : ' ';
    const after = e < dstText.length ? dstText[e] : ' ';
    const wordChar = /[\p{L}\p{N}]/u;
    if (
      (s > 0 && wordChar.test(before) && wordChar.test(dstText[s] ?? '')) ||
      (e < dstText.length && wordChar.test(dstText[e - 1] ?? '') && wordChar.test(after))
    ) {
      flags.push('MID_WORD_CUT');
      break;
    }
  }

  const dstLang: 'en' | 'fa' = srcLang === 'en' ? 'fa' : 'en';
  const sCnt = splitRealSentences(srcText, srcLang).length;
  const dCnt = splitRealSentences(dstText, dstLang).length;
  if (sCnt !== dCnt) flags.push('SENT_COUNT_MISMATCH');
  if (tags.includes('abbrev')) flags.push('HAS_ABBREV');
  if (srcCov > 0.95 && category !== 'full_paragraph') flags.push('ALMOST_FULL_SRC');

  return Array.from(new Set(flags));
}

function generateSelectionsForText(
  text: string,
  lang: 'en' | 'fa',
): Array<{ category: string; range: RangeTuple }> {
  const selections: Array<{ category: string; range: RangeTuple }> = [];
  const words = tokenizeWordRanges(text, lang);
  const sents = splitRealSentences(text, lang);

  const pushUnique = (category: string, range: RangeTuple) => {
    const s = Math.max(0, Math.min(text.length, range[0]));
    const e = Math.max(s, Math.min(text.length, range[1]));
    if (e <= s) return;
    selections.push({ category, range: [s, e] });
  };

  // Single words: start, mid, end + sentence-initial & sentence-final + 3 random words
  if (words.length >= 1) pushUnique('1w_start', words[0]);
  if (words.length >= 3) pushUnique('1w_mid', words[Math.floor(words.length / 2)]);
  if (words.length >= 2) pushUnique('1w_end', words[words.length - 1]);

  if (words.length >= 4) {
    for (let k = 0; k < 3; k++) {
      pushUnique('1w_random', words[randInt(0, words.length - 1)]);
    }
  }

  // First & last word of a random sentence (when >= 2 sentences)
  if (sents.length >= 1) {
    const sIdx = randInt(0, sents.length - 1);
    const sWords = words.filter(([ws, we]) => ws >= sents[sIdx][0] && we <= sents[sIdx][1]);
    if (sWords.length >= 1) pushUnique('1w_first_of_sent', sWords[0]);
    if (sWords.length >= 2) pushUnique('1w_last_of_sent', sWords[sWords.length - 1]);
  }

  // Partial mid-word selection (tests snapToWordBoundaries safety)
  const longWord = words.find(([s, e]) => e - s >= 6);
  if (longWord) {
    pushUnique('sub_word_raw', [longWord[0] + 1, longWord[1] - 1]);
  }

  // Proper noun (capitalized non-first word in EN)
  if (lang === 'en') {
    for (let i = 1; i < words.length; i++) {
      const w = text.slice(words[i][0], words[i][1]);
      if (/^[A-Z][a-z]{3,}$/.test(w)) {
        pushUnique('1w_proper', words[i]);
        break;
      }
    }
  }

  // Persian ZWNJ compound word
  if (lang === 'fa') {
    const zwnjWord = words.find(([s, e]) => text.slice(s, e).includes('\u200c'));
    if (zwnjWord) pushUnique('1w_zwnj', zwnjWord);
  }

  // Digit token (integer or decimal)
  const digitWord = words.find((r) => /\d|[۰-۹]/.test(text.slice(r[0], r[1])));
  if (digitWord) pushUnique('1w_digit', digitWord);

  // Randomized n-grams: 2, 3, 4, 5, 6 words (each sampled at a random position!)
  for (const n of [2, 3, 4, 5, 6]) {
    if (words.length >= n) {
      const startIdx = randInt(0, words.length - n);
      pushUnique(`${n}w`, [words[startIdx][0], words[startIdx + n - 1][1]]);
      // Add a second random position for 2w & 3w on longer paragraphs
      if ((n === 2 || n === 3) && words.length >= n + 6) {
        const startIdx2 = randInt(0, words.length - n);
        pushUnique(`${n}w`, [words[startIdx2][0], words[startIdx2 + n - 1][1]]);
      }
    }
  }

  // Comma boundaries: pre, post, and spanning across comma
  const commaChar = lang === 'fa' ? '،' : ',';
  const commaIdx = text.indexOf(commaChar);
  if (commaIdx > 6 && commaIdx < text.length - 6) {
    const preStart = Math.max(0, text.lastIndexOf(' ', Math.max(0, commaIdx - 22)));
    pushUnique('pre_comma', [preStart, commaIdx]);
    const postEnd = Math.min(text.length, text.indexOf(' ', Math.min(text.length - 1, commaIdx + 18)));
    if (postEnd > commaIdx + 3) {
      pushUnique('post_comma', [commaIdx + 1, postEnd]);
      pushUnique('span_comma', [preStart, postEnd]);
    }
  }

  // Period boundaries: pre, post, and spanning across period
  if (sents.length >= 2) {
    const splitAt = randInt(0, sents.length - 2);
    const s0 = sents[splitAt];
    const s1 = sents[splitAt + 1];
    const preStart = Math.max(s0[0], s0[1] - 25);
    const postEnd = Math.min(s1[1], s1[0] + 25);
    pushUnique('pre_period', [preStart, s0[1]]);
    pushUnique('post_period', [s1[0], postEnd]);
    pushUnique('span_period', [preStart, postEnd]);
  }

  // Special punctuation boundaries (; : ? ؟ ! — … ...)
  const specialMatch = text.match(/[;:?؟!—…]|\.\.\./);
  if (specialMatch && specialMatch.index !== undefined) {
    const idx = specialMatch.index;
    pushUnique('pre_punct', [Math.max(0, idx - 20), idx]);
    pushUnique('post_punct', [idx + 1, Math.min(text.length, idx + 22)]);
    pushUnique('around_punct', [Math.max(0, idx - 18), Math.min(text.length, idx + 18)]);
  }

  // Sentence-level: first sentence, random sentence, last sentence, 2 & 3 sentences, full paragraph
  if (sents.length >= 1) pushUnique('1_sentence', sents[0]);
  if (sents.length >= 3) pushUnique('1_sentence_random', sents[randInt(1, sents.length - 2)]);
  if (sents.length >= 2) {
    pushUnique('last_sentence', sents[sents.length - 1]);
    pushUnique('2_sentences', [sents[0][0], sents[1][1]]);
  }
  if (sents.length >= 3) pushUnique('3_sentences', [sents[0][0], sents[2][1]]);
  pushUnique('full_paragraph', [0, text.length]);

  return selections;
}

const SYNTHETIC_SAMPLES: ParaSample[] = [
  {
    id: 'syn-abbrev-decimal',
    bookSlug: 'synthetic',
    pageNumber: 1,
    source: 'synthetic:abbrev_decimal',
    en: 'Dr. Carter measured 3.14 grams at 9:30 a.m. in St. Louis, e.g., right before Prof. Lin arrived; wait—did Mrs. Hall agree?',
    fa: 'دکتر کارتر مقدار ۳.۱۴ گرم را ساعت ۹:۳۰ صبح در سنت لوئیس، مثلاً درست قبل از رسیدن پروفسور لین، اندازه‌گیری کرد؛ صبر کن—آیا خانم هال موافقت کرد؟',
    tags: [],
  },
  {
    id: 'syn-quotes-ellipsis',
    bookSlug: 'synthetic',
    pageNumber: 2,
    source: 'synthetic:quotes_ellipsis',
    en: '"I never meant to break it..." whispered Sarah, staring at the old clock (the one her grandfather built in 1968). "Do you believe me?"',
    fa: 'سارا در حالی که به ساعت قدیمی (همان ساعتی که پدربزرگش در سال ۱۹۶۸ ساخته بود) خیره شده بود، زمزمه کرد: «هرگز قصد شکستنش را نداشتم...» و پرسید: «باورم می‌کنی؟»',
    tags: [],
  },
  {
    id: 'syn-duplicate-words',
    bookSlug: 'synthetic',
    pageNumber: 3,
    source: 'synthetic:duplicate_words',
    en: 'The old man told the young man that a wise man listens twice before a proud man speaks once.',
    fa: 'پیرمرد به مرد جوان گفت که مرد عاقل دو بار گوش می‌دهد پیش از آنکه مرد مغرور یک بار سخن بگوید.',
    tags: [],
  },
  {
    id: 'syn-sov-reorder',
    bookSlug: 'synthetic',
    pageNumber: 4,
    source: 'synthetic:sov_reorder',
    en: 'Although the storm had already destroyed the small wooden bridge near the village, the brave doctor quietly crossed the freezing river before sunrise.',
    fa: 'با وجود اینکه طوفان پل چوبی کوچک نزدیک روستا را از قبل ویران کرده بود، پزشک شجاع پیش از طلوع آفتاب به‌آرامی از رودخانه یخ‌زده عبور کرد.',
    tags: [],
  },
  {
    id: 'syn-zwnj-heavy',
    bookSlug: 'synthetic',
    pageNumber: 5,
    source: 'synthetic:zwnj_heavy',
    en: 'She was carefully rewriting her handwritten notes while rain-soaked travelers were hurrying past the dimly lit bookstore.',
    fa: 'او با دقت داشت یادداشت‌های دست‌نویسش را بازنویسی می‌کرد در حالی که مسافران باران‌خورده با شتاب از کنار کتاب‌فروشی کم‌نور می‌گذشتند.',
    tags: [],
  },
  {
    id: 'syn-arabic-variants',
    bookSlug: 'synthetic',
    pageNumber: 6,
    source: 'synthetic:arabic_variants',
    en: 'Every student needs a quiet library, good books, and a patient teacher to master a new language.',
    fa: 'هر دانش‌آموزي به يك كتابخانه آرام، كتاب‌هاي خوب و معلمي صبور نياز دارد تا بر زبان جديدي مسلط شود.',
    tags: [],
  },
  {
    id: 'syn-multiline',
    bookSlug: 'synthetic',
    pageNumber: 7,
    source: 'synthetic:multiline',
    en: 'Line one introduces the problem: time was running out.\nLine two raises the stakes; nobody knew the code!\nLine three resolves it—the door finally opened.',
    fa: 'خط اول مشکل را معرفی می‌کند: زمان رو به اتمام بود.\nخط دوم حساسیت را بالا می‌برد؛ هیچ‌کس رمز را نمی‌دانست!\nخط سوم آن را حل می‌کند—در سرانجام باز شد.',
    tags: [],
  },
];

function parsePageMetaObj(rawMeta: unknown): Record<string, unknown> | null {
  if (!rawMeta) return null;
  if (typeof rawMeta === 'string') {
    try {
      const parsed = JSON.parse(rawMeta);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  }
  return typeof rawMeta === 'object' && !Array.isArray(rawMeta)
    ? (rawMeta as Record<string, unknown>)
    : null;
}

function loadAllRealSamples(): ParaSample[] {
  if (!fs.existsSync(DB_DUMP_PATH)) {
    console.warn(`⚠️ ${DB_DUMP_PATH} not found — using synthetic suite only.`);
    return [];
  }
  const rawPages: RawDbPage[] = JSON.parse(fs.readFileSync(DB_DUMP_PATH, 'utf8'));
  const samples: ParaSample[] = [];

  for (const page of rawPages) {
    const enClean = stripHtml(page.english);
    const faClean = stripHtml(page.farsi);
    if (enClean.length < 25 || faClean.length < 25) continue;

    const metaObj = parsePageMetaObj(page.meta);
    const pageLevelAlign = Array.isArray(metaObj?.alignment)
      ? (metaObj.alignment as AlignmentPair[])
      : undefined;
    const metaBlocks = Array.isArray(metaObj?.blocks)
      ? (metaObj.blocks as Array<Record<string, unknown>>)
      : [];
    const blockAlignByEn = new Map<string, AlignmentPair[]>();
    for (const blk of metaBlocks) {
      if (blk && blk.type === 'paragraph' && typeof blk.english === 'string' && Array.isArray(blk.a) && blk.a.length > 0) {
        blockAlignByEn.set(stripHtml(blk.english), blk.a as AlignmentPair[]);
      }
    }

    const enParas = enClean.split(/\n+/).map((p) => p.trim()).filter((p) => p.length >= 20);
    const faParas = faClean.split(/\n+/).map((p) => p.trim()).filter((p) => p.length >= 20);

    if (enParas.length === faParas.length && enParas.length > 0) {
      for (let i = 0; i < enParas.length; i++) {
        samples.push({
          id: `${page.bookSlug}-p${page.pageNumber}-${i}`,
          bookSlug: page.bookSlug,
          pageNumber: page.pageNumber,
          source: `${page.bookSlug}:${page.pageNumber}#${i}`,
          en: enParas[i],
          fa: faParas[i],
          alignment: blockAlignByEn.get(enParas[i]) ?? pageLevelAlign,
          tags: detectTags(enParas[i], faParas[i]),
        });
      }
    } else {
      samples.push({
        id: `${page.bookSlug}-p${page.pageNumber}-all`,
        bookSlug: page.bookSlug,
        pageNumber: page.pageNumber,
        source: `${page.bookSlug}:${page.pageNumber}`,
        en: enClean,
        fa: faClean,
        alignment: pageLevelAlign,
        tags: detectTags(enClean, faClean),
      });
    }
  }

  return samples;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return Number(sorted[idx].toFixed(3));
}

function main() {
  const startedAt = Date.now();
  const realSamples = loadAllRealSamples();
  const synSamples = SYNTHETIC_SAMPLES.map((s) => ({ ...s, tags: detectTags(s.en, s.fa) }));
  const allSamples = [...synSamples, ...realSamples];

  console.log(
    `🔬 FULL-DB simulation (seed=${SEED}): ${allSamples.length} paragraphs (${realSamples.length} real DB + ${synSamples.length} synthetic)...`,
  );

  const CRITICAL_FLAGS = new Set([
    'EMPTY_TARGET',
    'FLOOD_PARAGRAPH',
    'DIGIT_MISMATCH',
    'INCOMPLETE_FULL_PARA',
    'LEN_RATIO_HIGH',
    'LEN_RATIO_LOW',
    'MID_WORD_CUT',
    'ZWNJ_BOUNDARY_ISSUE',
  ]);

  const byBook: Record<string, { paragraphs: number; cases: number; critical: number }> = {};
  const byCategory: Record<string, { total: number; flagged: number; sumMs: number; conf: Record<string, number> }> = {};
  const byFlag: Record<string, number> = {};
  const byConfidence: Record<string, number> = {};
  const byDirection: Record<string, { total: number; flagged: number }> = {};
  const latencies: number[] = [];

  // Keep stratified interesting cases + synthetic + random failures without blowing RAM
  const keptCases: SimCase[] = [];
  const worstByFlag: Record<string, SimCase[]> = {};
  const synCases: SimCase[] = [];
  const seenParaIdsByBook = new Map<string, Set<string>>();

  let caseCounter = 0;
  let totalCritical = 0;
  let totalMs = 0;
  let maxMs = 0;

  for (const sample of allSamples) {
    let bookParaSet = seenParaIdsByBook.get(sample.bookSlug);
    if (!bookParaSet) {
      bookParaSet = new Set();
      seenParaIdsByBook.set(sample.bookSlug, bookParaSet);
    }
    bookParaSet.add(sample.id);

    byBook[sample.bookSlug] = byBook[sample.bookSlug] ?? { paragraphs: 0, cases: 0, critical: 0 };

    for (const direction of ['en->fa', 'fa->en'] as const) {
      const srcLang: 'en' | 'fa' = direction === 'en->fa' ? 'en' : 'fa';
      const srcText = srcLang === 'en' ? sample.en : sample.fa;
      const dstText = srcLang === 'en' ? sample.fa : sample.en;
      const selections = generateSelectionsForText(srcText, srcLang);

      for (const sel of selections) {
        const snappedSrc = snapToWordBoundaries(srcText, sel.range, srcLang);
        if (snappedSrc[1] <= snappedSrc[0]) continue;
        const srcSelected = srcText.slice(snappedSrc[0], snappedSrc[1]);

        const t0 = performance.now();
        const res = resolveTargetWithConfidence(
          snappedSrc,
          srcLang,
          sample.alignment,
          dstText,
          srcText,
        );
        const elapsedMs = Number((performance.now() - t0).toFixed(3));
        const dstSelected = res.ranges
          .map(([s, e]) => dstText.slice(Math.max(0, s), Math.min(dstText.length, e)))
          .join(' ... ');

        const flags = buildFlags(
          sel.category,
          srcText,
          dstText,
          srcSelected,
          res.ranges,
          dstSelected,
          res.confidence,
          sample.tags,
          srcLang,
        );

        caseCounter++;
        totalMs += elapsedMs;
        if (elapsedMs > maxMs) maxMs = elapsedMs;
        if (latencies.length < 50000 || rng() < 0.25) latencies.push(elapsedMs);

        byBook[sample.bookSlug].cases++;
        byConfidence[res.confidence] = (byConfidence[res.confidence] ?? 0) + 1;
        byDirection[direction] = byDirection[direction] ?? { total: 0, flagged: 0 };
        byDirection[direction].total++;

        byCategory[sel.category] = byCategory[sel.category] ?? { total: 0, flagged: 0, sumMs: 0, conf: {} };
        const cat = byCategory[sel.category];
        cat.total++;
        cat.sumMs += elapsedMs;
        cat.conf[res.confidence] = (cat.conf[res.confidence] ?? 0) + 1;

        let hasCrit = false;
        for (const f of flags) {
          byFlag[f] = (byFlag[f] ?? 0) + 1;
          if (CRITICAL_FLAGS.has(f)) hasCrit = true;
        }
        if (hasCrit) {
          totalCritical++;
          cat.flagged++;
          byBook[sample.bookSlug].critical++;
          byDirection[direction].flagged++;
        }

        const isSyn = sample.bookSlug === 'synthetic';
        const shouldSave =
          isSyn ||
          (hasCrit && keptCases.length < MAX_JSON_CASES) ||
          (!hasCrit && rng() < 0.015 && keptCases.length < MAX_JSON_CASES);

        if (shouldSave) {
          const item: SimCase = {
            id: `C${caseCounter}`,
            sampleId: sample.id,
            bookSlug: sample.bookSlug,
            source: sample.source,
            category: sel.category,
            direction,
            hasAlignment: Boolean(sample.alignment && sample.alignment.length > 0),
            tags: sample.tags,
            srcLen: srcText.length,
            dstLen: dstText.length,
            srcRange: snappedSrc,
            srcSelected: srcSelected.slice(0, 180),
            dstRanges: res.ranges,
            dstSelected: dstSelected.slice(0, 180),
            dstCoverageRatio: Number((dstSelected.length / Math.max(1, dstText.length)).toFixed(3)),
            srcCoverageRatio: Number((srcSelected.length / Math.max(1, srcText.length)).toFixed(3)),
            lengthRatio: Number((dstSelected.length / Math.max(1, srcSelected.length)).toFixed(3)),
            confidence: res.confidence,
            elapsedMs,
            flags,
            ...(hasCrit
              ? { enContext: sample.en.slice(0, 280), faContext: sample.fa.slice(0, 280) }
              : {}),
          };
          if (isSyn) synCases.push(item);
          if (keptCases.length < MAX_JSON_CASES) keptCases.push(item);
          for (const f of flags) {
            if (!CRITICAL_FLAGS.has(f)) continue;
            worstByFlag[f] = worstByFlag[f] ?? [];
            if (worstByFlag[f].length < 20) worstByFlag[f].push(item);
            else if (rng() < 0.05) worstByFlag[f][randInt(0, 19)] = item; // reservoir sampling for diversity!
          }
        }
      }
    }
  }

  for (const [slug, set] of seenParaIdsByBook.entries()) {
    byBook[slug].paragraphs = set.size;
  }

  latencies.sort((a, b) => a - b);

  // Randomized multi-paragraph cross-boundary stress tests (20 random adjacent pairs)
  const multiParaResults: Array<{ id: string; source: string; enText: string; faText: string }> = [];
  for (let i = 0; i < Math.min(20, Math.max(0, realSamples.length - 1)); i++) {
    const idx = randInt(0, realSamples.length - 2);
    const a = realSamples[idx];
    const b = realSamples[idx + 1];
    if (a.bookSlug !== b.bookSlug) continue;
    const map = new Map<string, BilingualParagraphData>([
      ['p1', { id: 'p1', en: a.en, fa: a.fa }],
      ['p2', { id: 'p2', en: b.en, fa: b.fa }],
    ]);
    const cut1 = randInt(10, Math.min(45, a.en.length));
    const cut2 = randInt(10, Math.min(45, b.en.length));
    const draft = buildDraftQuoteFromSelections(
      [
        { pId: 'p1', range: [Math.max(0, a.en.length - cut1), a.en.length] },
        { pId: 'p2', range: [0, cut2] },
      ],
      'en',
      map,
    );
    if (draft) {
      multiParaResults.push({
        id: `MP${multiParaResults.length + 1}`,
        source: `${a.source} -> ${b.source}`,
        enText: draft.enText.slice(0, 140),
        faText: draft.faText.slice(0, 140),
      });
    }
  }

  const totalDurationSec = Number(((Date.now() - startedAt) / 1000).toFixed(2));
  const summary = {
    generatedAt: new Date().toISOString(),
    seed: SEED,
    durationSec: totalDurationSec,
    totalParagraphs: allSamples.length,
    realDbParagraphs: realSamples.length,
    syntheticParagraphs: synSamples.length,
    totalCases: caseCounter,
    savedJsonCases: keptCases.length,
    totalCriticalFlagged: totalCritical,
    criticalRatePct: Number(((totalCritical / Math.max(1, caseCounter)) * 100).toFixed(2)),
    latency: {
      avgMs: Number((totalMs / Math.max(1, caseCounter)).toFixed(3)),
      p50Ms: percentile(latencies, 50),
      p95Ms: percentile(latencies, 95),
      p99Ms: percentile(latencies, 99),
      maxMs,
    },
    byBook,
    byDirection,
    byConfidence,
    byFlag,
    byCategory: Object.fromEntries(
      Object.entries(byCategory).map(([k, v]) => [
        k,
        {
          total: v.total,
          flagged: v.flagged,
          flagPct: Number(((v.flagged / Math.max(1, v.total)) * 100).toFixed(2)),
          avgMs: Number((v.sumMs / Math.max(1, v.total)).toFixed(3)),
          conf: v.conf,
        },
      ]),
    ),
  };

  fs.writeFileSync(
    OUT_JSON,
    JSON.stringify({ summary, multiParaResults, worstByFlag, cases: keptCases }, null, 2),
    'utf8',
  );

  // Build Markdown report
  const esc = (s: string) => s.replace(/\n/g, ' ↵ ').replace(/\|/g, '\\|').slice(0, 85);
  const lines: string[] = [];
  lines.push('# Bookzi FULL-DB Randomized EN <-> FA Alignment Simulation Report');
  lines.push('');
  lines.push(`- **Generated:** ${summary.generatedAt} (seed=\`${SEED}\`)`);
  lines.push(`- **Paragraphs Tested:** **${summary.totalParagraphs.toLocaleString()}** (${summary.realDbParagraphs.toLocaleString()} real DB across ALL 4 books + ${summary.syntheticParagraphs} synthetic edge cases)`);
  lines.push(`- **Total Selection Cases Executed:** **${summary.totalCases.toLocaleString()}** (randomized, bidirectional \`en->fa\` & \`fa->en\`)`);
  lines.push(`- **Critical Flagged Cases:** **${summary.totalCriticalFlagged.toLocaleString()}** (**${summary.criticalRatePct}%**)`);
  lines.push(`- **Latency:** avg **${summary.latency.avgMs} ms** | p50 **${summary.latency.p50Ms} ms** | p95 **${summary.latency.p95Ms} ms** | p99 **${summary.latency.p99Ms} ms** | max **${summary.latency.maxMs} ms** | total runtime **${summary.durationSec}s**`);
  lines.push('');

  lines.push('## 1. Breakdown by Book');
  lines.push('| Book | Paragraphs | Cases | Critical Flagged | Flag % |');
  lines.push('|---|---:|---:|---:|---:|');
  for (const [slug, b] of Object.entries(byBook).sort((a, b) => b[1].cases - a[1].cases)) {
    lines.push(
      `| \`${slug}\` | ${b.paragraphs} | ${b.cases.toLocaleString()} | ${b.critical.toLocaleString()} | ${((b.critical / Math.max(1, b.cases)) * 100).toFixed(2)}% |`,
    );
  }
  lines.push('');

  lines.push('## 2. Confidence Distribution');
  lines.push('| Confidence | Count | Share |');
  lines.push('|---|---:|---:|');
  for (const [k, v] of Object.entries(byConfidence).sort((a, b) => b[1] - a[1])) {
    lines.push(`| \`${k}\` | ${v.toLocaleString()} | ${((v / Math.max(1, caseCounter)) * 100).toFixed(1)}% |`);
  }
  lines.push('');

  lines.push('## 3. Anomaly Flags (All Cases)');
  lines.push('| Flag | Count | Share |');
  lines.push('|---|---:|---:|');
  for (const [k, v] of Object.entries(byFlag).sort((a, b) => b[1] - a[1])) {
    lines.push(`| \`${k}\` | ${v.toLocaleString()} | ${((v / Math.max(1, caseCounter)) * 100).toFixed(2)}% |`);
  }
  lines.push('');

  lines.push('## 4. Breakdown by Selection Category (All Cases)');
  lines.push('| Category | Total | Critical Flagged | Flag % | Avg ms | Confidence Mix |');
  lines.push('|---|---:|---:|---:|---:|---|');
  for (const [cat, st] of Object.entries(summary.byCategory).sort((a, b) => b[1].flagPct - a[1].flagPct)) {
    const mix = Object.entries(st.conf)
      .map(([k, v]) => `${k}:${v}`)
      .join(', ');
    lines.push(
      `| \`${cat}\` | ${st.total.toLocaleString()} | ${st.flagged.toLocaleString()} | ${st.flagPct}% | ${st.avgMs} | ${mix} |`,
    );
  }
  lines.push('');

  lines.push('## 5. Reservoir-Sampled Real-DB Failures per Critical Flag');
  for (const flag of Object.keys(worstByFlag)) {
    const hits = worstByFlag[flag];
    lines.push(`### Flag: \`${flag}\` (${(byFlag[flag] ?? 0).toLocaleString()} total occurrences)`);
    lines.push('| ID | Source | Dir | Cat | Src Selected | Mapped Dst | Ratio | Conf |');
    lines.push('|---|---|---|---|---|---|---:|---|');
    for (const c of hits.slice(0, 15)) {
      lines.push(
        `| ${c.id} | ${c.source} | ${c.direction} | \`${c.category}\` | ${esc(c.srcSelected)} | ${esc(c.dstSelected)} | ${c.lengthRatio}x | \`${c.confidence}\` |`,
      );
    }
    lines.push('');
  }

  lines.push('## 6. Synthetic Edge-Case Snapshot');
  lines.push('| ID | Source | Dir | Cat | Src | Dst | Conf | Flags |');
  lines.push('|---|---|---|---|---|---|---|---|');
  for (const c of synCases.slice(0, 80)) {
    lines.push(
      `| ${c.id} | ${c.source} | ${c.direction} | \`${c.category}\` | ${esc(c.srcSelected)} | ${esc(c.dstSelected)} | \`${c.confidence}\` | ${c.flags.join(', ') || '—'} |`,
    );
  }
  lines.push('');

  lines.push('## 7. Random Multi-Paragraph Cross-Boundary Results');
  for (const mp of multiParaResults) {
    lines.push(`- **${mp.id}** (\`${mp.source}\`)`);
    lines.push(`  - EN: \`${mp.enText.replace(/\n/g, ' ↵ ')}\``);
    lines.push(`  - FA: \`${mp.faText.replace(/\n/g, ' ↵ ')}\``);
  }

  fs.writeFileSync(OUT_MD, lines.join('\n'), 'utf8');

  console.log(`✅ FULL-DB simulation finished in ${totalDurationSec}s!`);
  console.log(`   Paragraphs: ${allSamples.length} | Total cases: ${caseCounter}`);
  console.log(`   Critical flagged: ${totalCritical} (${summary.criticalRatePct}%)`);
  console.log(
    `   Latency: avg=${summary.latency.avgMs}ms p50=${summary.latency.p50Ms}ms p95=${summary.latency.p95Ms}ms p99=${summary.latency.p99Ms}ms max=${summary.latency.maxMs}ms`,
  );
  console.log(`   JSON report: ${OUT_JSON} (${(fs.statSync(OUT_JSON).size / 1024 / 1024).toFixed(2)} MB)`);
  console.log(`   MD report:   ${OUT_MD}`);
}

main();
