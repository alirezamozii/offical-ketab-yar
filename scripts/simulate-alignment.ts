/**
 * scripts/simulate-alignment.ts
 * -----------------------------------------------------------------------------
 * Massive real-data + edge-case bidirectional EN <-> FA alignment simulation.
 *
 * Tests the REAL production engine (`src/lib/reader/highlight-engine.ts`) on:
 *   - All 4 real books (912 bilingual pages) exported from local PostgreSQL
 *   - Dedicated synthetic stress-test suite (abbreviations, ZWNJ, quotes,
 *     semicolons, colons, ellipses, decimals, duplicate words, split verbs,
 *     Arabic/Persian variants, digits, multi-paragraph cross-boundaries)
 *
 * Outputs:
 *   - alignment-simulation-report.json   (complete machine-readable dataset)
 *   - alignment-simulation-report.md     (curated LLM-ready audit report)
 *
 * Run:
 *   pnpm exec tsx scripts/simulate-alignment.ts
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
  source: string; // bookSlug:pageNumber or 'synthetic:...'
  en: string;
  fa: string;
  alignment?: AlignmentPair[];
  tags: string[];
}

interface SimCase {
  id: string;
  sampleId: string;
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
  dstCoverageRatio: number; // dstSelected.length / dstLen
  srcCoverageRatio: number; // srcSelected.length / srcLen
  lengthRatio: number; // dstSelected.length / max(1, srcSelected.length)
  confidence: AlignmentConfidence;
  elapsedMs: number;
  flags: string[];
  // Optional excerpt of paragraph for LLM context on flagged cases
  enContext?: string;
  faContext?: string;
}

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

function splitBasicSentences(text: string): RangeTuple[] {
  const ranges: RangeTuple[] = [];
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch !== '.' && ch !== '!' && ch !== '?' && ch !== '؟') continue;
    const prev = text.slice(Math.max(0, i - 6), i + 1);
    if (ch === '.' && /(?:^|\s)(?:Mr|Mrs|Ms|Dr|Prof|St|Sr|Jr|etc|[A-Z])\.$/.test(prev)) continue;
    if (ch === '.' && (text[i + 1] === '.' || (text[i + 1] && /\d/.test(text[i + 1])))) continue;
    let end = i + 1;
    while (end < text.length && /[.!?؟"'”’»)\]]/.test(text[end])) end++;
    if (end < text.length && !/\s/.test(text[end])) continue;
    const raw = text.slice(start, end);
    const ts = start + (raw.length - raw.trimStart().length);
    const te = start + raw.trimEnd().length;
    if (te > ts) ranges.push([ts, te]);
    start = end;
    i = end - 1;
  }
  if (start < text.length) {
    const raw = text.slice(start);
    const ts = start + (raw.length - raw.trimStart().length);
    const te = start + raw.trimEnd().length;
    if (te > ts) ranges.push([ts, te]);
  }
  return ranges.length ? ranges : [[0, text.length]];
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
): string[] {
  const flags: string[] = [];
  const srcCov = srcSelected.length / Math.max(1, srcText.length);
  const dstCov = dstSelected.length / Math.max(1, dstText.length);
  const lenRatio = dstSelected.length / Math.max(1, srcSelected.length);

  if (dstRanges.length === 0 || !dstSelected.trim()) flags.push('EMPTY_TARGET');
  if (/^1w|^[23]w/.test(category) && dstCov > 0.65 && dstText.length > 50) {
    flags.push('FLOOD_PARAGRAPH');
  }
  if (category === 'full_paragraph' && dstCov < 0.85) flags.push('INCOMPLETE_FULL_PARA');
  if (dstSelected.trim() && lenRatio > 3.2 && srcSelected.length >= 6) flags.push('LEN_RATIO_HIGH');
  if (dstSelected.trim() && lenRatio < 0.25 && srcSelected.length >= 10) flags.push('LEN_RATIO_LOW');
  if (dstRanges.length > 1) flags.push('MULTI_SPAN_SPLIT');
  if (/^1w|^[23]w/.test(category) && confidence === 'approx') flags.push('LOW_CONFIDENCE_APPROX');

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

  const sCnt = splitBasicSentences(srcText).length;
  const dCnt = splitBasicSentences(dstText).length;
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
  const sents = splitBasicSentences(text);

  const pushUnique = (category: string, range: RangeTuple) => {
    if (range[1] <= range[0]) return;
    selections.push({ category, range });
  };

  // Single words: start, mid, end
  if (words.length >= 1) pushUnique('1w_start', words[0]);
  if (words.length >= 3) pushUnique('1w_mid', words[Math.floor(words.length / 2)]);
  if (words.length >= 2) pushUnique('1w_end', words[words.length - 1]);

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

  // Digit token
  const digitWord = words.find((r) => /\d|[۰-۹]/.test(text.slice(r[0], r[1])));
  if (digitWord) pushUnique('1w_digit', digitWord);

  // N-grams: 2, 3, 4, 5, 6 words (taken from middle / diverse positions)
  for (const n of [2, 3, 4, 5, 6]) {
    if (words.length >= n) {
      const startIdx = Math.min(words.length - n, Math.max(0, Math.floor((words.length - n) / 2)));
      pushUnique(`${n}w`, [words[startIdx][0], words[startIdx + n - 1][1]]);
    }
  }

  // Pre-comma & post-comma
  const commaChar = lang === 'fa' ? '،' : ',';
  const commaIdx = text.indexOf(commaChar);
  if (commaIdx > 6 && commaIdx < text.length - 6) {
    const preStart = Math.max(0, text.lastIndexOf(' ', Math.max(0, commaIdx - 22)));
    pushUnique('pre_comma', [preStart, commaIdx]);
    const postEnd = Math.min(text.length, text.indexOf(' ', Math.min(text.length - 1, commaIdx + 18)));
    if (postEnd > commaIdx + 3) pushUnique('post_comma', [commaIdx + 1, postEnd]);
  }

  // Pre-period & post-period (between sentences)
  if (sents.length >= 2) {
    const s0 = sents[0];
    const s1 = sents[1];
    const preStart = Math.max(s0[0], s0[1] - 25);
    pushUnique('pre_period', [preStart, s0[1]]);
    const postEnd = Math.min(s1[1], s1[0] + 25);
    pushUnique('post_period', [s1[0], postEnd]);
  }

  // Around special punctuation (; : ? ؟ ! — ...)
  const specialMatch = text.match(/[;:?؟!—…]|\.\.\./);
  if (specialMatch && specialMatch.index !== undefined) {
    const idx = specialMatch.index;
    const lo = Math.max(0, idx - 18);
    const hi = Math.min(text.length, idx + 18);
    pushUnique('around_punct', [lo, hi]);
  }

  // Sentences: 1, 2, 3
  if (sents.length >= 1) pushUnique('1_sentence', sents[0]);
  if (sents.length >= 2) pushUnique('2_sentences', [sents[0][0], sents[1][1]]);
  if (sents.length >= 3) pushUnique('3_sentences', [sents[0][0], sents[2][1]]);

  // Whole paragraph
  pushUnique('full_paragraph', [0, text.length]);

  return selections;
}

const SYNTHETIC_SAMPLES: ParaSample[] = [
  {
    id: 'syn-abbrev-decimal',
    source: 'synthetic:abbrev_decimal',
    en: 'Dr. Carter measured 3.14 grams at 9:30 a.m. in St. Louis, e.g., right before Prof. Lin arrived; wait—did Mrs. Hall agree?',
    fa: 'دکتر کارتر مقدار ۳.۱۴ گرم را ساعت ۹:۳۰ صبح در سنت لوئیس، مثلاً درست قبل از رسیدن پروفسور لین، اندازه‌گیری کرد؛ صبر کن—آیا خانم هال موافقت کرد؟',
    tags: [],
  },
  {
    id: 'syn-quotes-ellipsis',
    source: 'synthetic:quotes_ellipsis',
    en: '"I never meant to break it..." whispered Sarah, staring at the old clock (the one her grandfather built in 1968). "Do you believe me?"',
    fa: 'سارا در حالی که به ساعت قدیمی (همان ساعتی که پدربزرگش در سال ۱۹۶۸ ساخته بود) خیره شده بود، زمزمه کرد: «هرگز قصد شکستنش را نداشتم...» و پرسید: «باورم می‌کنی؟»',
    tags: [],
  },
  {
    id: 'syn-duplicate-words',
    source: 'synthetic:duplicate_words',
    en: 'The old man told the young man that a wise man listens twice before a proud man speaks once.',
    fa: 'پیرمرد به مرد جوان گفت که مرد عاقل دو بار گوش می‌دهد پیش از آنکه مرد مغرور یک بار سخن بگوید.',
    tags: [],
  },
  {
    id: 'syn-sov-reorder',
    source: 'synthetic:sov_reorder',
    en: 'Although the storm had already destroyed the small wooden bridge near the village, the brave doctor quietly crossed the freezing river before sunrise.',
    fa: 'با وجود اینکه طوفان پل چوبی کوچک نزدیک روستا را از قبل ویران کرده بود، پزشک شجاع پیش از طلوع آفتاب به‌آرامی از رودخانه یخ‌زده عبور کرد.',
    tags: [],
  },
  {
    id: 'syn-zwnj-heavy',
    source: 'synthetic:zwnj_heavy',
    en: 'She was carefully rewriting her handwritten notes while rain-soaked travelers were hurrying past the dimly lit bookstore.',
    fa: 'او با دقت داشت یادداشت‌های دست‌نویسش را بازنویسی می‌کرد در حالی که مسافران باران‌خورده با شتاب از کنار کتاب‌فروشی کم‌نور می‌گذشتند.',
    tags: [],
  },
  {
    id: 'syn-arabic-variants',
    source: 'synthetic:arabic_variants',
    en: 'Every student needs a quiet library, good books, and a patient teacher to master a new language.',
    fa: 'هر دانش‌آموزي به يك كتابخانه آرام، كتاب‌هاي خوب و معلمي صبور نياز دارد تا بر زبان جديدي مسلط شود.',
    tags: [],
  },
  {
    id: 'syn-multiline',
    source: 'synthetic:multiline',
    en: 'Line one introduces the problem: time was running out.\nLine two raises the stakes; nobody knew the code!\nLine three resolves it—the door finally opened.',
    fa: 'خط اول مشکل را معرفی می‌کند: زمان رو به اتمام بود.\nخط دوم حساسیت را بالا می‌برد؛ هیچ‌کس رمز را نمی‌دانست!\nخط سوم آن را حل می‌کند—در سرانجام باز شد.',
    tags: [],
  },
];

function loadRealSamples(): ParaSample[] {
  if (!fs.existsSync(DB_DUMP_PATH)) {
    console.warn(`⚠️ ${DB_DUMP_PATH} not found — using synthetic suite only.`);
    return [];
  }
  const rawPages: RawDbPage[] = JSON.parse(fs.readFileSync(DB_DUMP_PATH, 'utf8'));
  const byBook = new Map<string, ParaSample[]>();

  for (const page of rawPages) {
    const enClean = stripHtml(page.english);
    const faClean = stripHtml(page.farsi);
    if (enClean.length < 35 || faClean.length < 35) continue;

    // Split page into paragraphs if aligned line counts match, else treat whole page as 1 sample
    const enParas = enClean.split(/\n+/).map((p) => p.trim()).filter((p) => p.length >= 25);
    const faParas = faClean.split(/\n+/).map((p) => p.trim()).filter((p) => p.length >= 25);

    const pairs: Array<{ en: string; fa: string; idx: number }> = [];
    if (enParas.length === faParas.length && enParas.length > 0) {
      for (let i = 0; i < enParas.length; i++) {
        pairs.push({ en: enParas[i], fa: faParas[i], idx: i });
      }
    } else {
      pairs.push({ en: enClean, fa: faClean, idx: 0 });
    }

    const list = byBook.get(page.bookSlug) ?? [];
    for (const pair of pairs) {
      list.push({
        id: `${page.bookSlug}-p${page.pageNumber}-${pair.idx}`,
        source: `${page.bookSlug}:${page.pageNumber}`,
        en: pair.en,
        fa: pair.fa,
        alignment: Array.isArray((page.meta as { alignment?: unknown })?.alignment)
          ? ((page.meta as { alignment: AlignmentPair[] }).alignment)
          : undefined,
        tags: detectTags(pair.en, pair.fa),
      });
    }
    byBook.set(page.bookSlug, list);
  }

  // Diverse sampling across EVERY book: keep up to 45 rich paragraphs per book
  // prioritizing edge-case tags (abbrev, question, semicolon, colon, ellipsis, quotes, digits, zwnj)
  const selected: ParaSample[] = [];
  for (const [, list] of byBook.entries()) {
    const scored = list
      .map((s) => ({
        s,
        score:
          s.tags.length * 10 +
          (s.alignment ? 50 : 0) +
          (s.tags.includes('abbrev') ? 25 : 0) +
          (s.tags.includes('question') ? 15 : 0) +
          (s.tags.includes('semicolon') || s.tags.includes('colon') ? 15 : 0) +
          (s.tags.includes('ellipsis') || s.tags.includes('dash') ? 12 : 0) +
          (s.en.length > 180 && s.en.length < 700 ? 10 : 0),
      }))
      .sort((a, b) => b.score - a.score);

    const top = scored.slice(0, 35).map((x) => x.s);
    // Also grab 10 evenly spaced samples from across the entire book for breadth
    const step = Math.max(1, Math.floor(list.length / 10));
    const spread: ParaSample[] = [];
    for (let i = 0; i < list.length && spread.length < 10; i += step) {
      const item = list[i];
      if (!top.some((t) => t.id === item.id)) spread.push(item);
    }
    selected.push(...top, ...spread);
  }

  return selected;
}

function main() {
  const startedAt = Date.now();
  const realSamples = loadRealSamples();
  const synSamples = SYNTHETIC_SAMPLES.map((s) => ({ ...s, tags: detectTags(s.en, s.fa) }));
  const allSamples = [...synSamples, ...realSamples];

  console.log(
    `🔬 Starting alignment simulation: ${allSamples.length} paragraphs (${realSamples.length} real DB + ${synSamples.length} synthetic edge cases)...`,
  );

  const cases: SimCase[] = [];
  let caseCounter = 0;

  for (const sample of allSamples) {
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
        );

        const isInteresting =
          flags.some((f) =>
            [
              'EMPTY_TARGET',
              'FLOOD_PARAGRAPH',
              'INCOMPLETE_FULL_PARA',
              'LEN_RATIO_HIGH',
              'LEN_RATIO_LOW',
              'MID_WORD_CUT',
              'ZWNJ_BOUNDARY_ISSUE',
              'SENT_COUNT_MISMATCH',
            ].includes(f),
          );

        cases.push({
          id: `C${++caseCounter}`,
          sampleId: sample.id,
          source: sample.source,
          category: sel.category,
          direction,
          hasAlignment: Boolean(sample.alignment && sample.alignment.length > 0),
          tags: sample.tags,
          srcLen: srcText.length,
          dstLen: dstText.length,
          srcRange: snappedSrc,
          srcSelected,
          dstRanges: res.ranges,
          dstSelected,
          dstCoverageRatio: Number((dstSelected.length / Math.max(1, dstText.length)).toFixed(3)),
          srcCoverageRatio: Number((srcSelected.length / Math.max(1, srcText.length)).toFixed(3)),
          lengthRatio: Number((dstSelected.length / Math.max(1, srcSelected.length)).toFixed(3)),
          confidence: res.confidence,
          elapsedMs,
          flags,
          ...(isInteresting
            ? {
                enContext: sample.en.slice(0, 320),
                faContext: sample.fa.slice(0, 320),
              }
            : {}),
        });
      }
    }
  }

  // Multi-paragraph cross-boundary stress tests
  const multiParaTests: Array<{ id: string; en1: string; fa1: string; en2: string; fa2: string }> = [
    {
      id: 'multi-1',
      en1: 'First paragraph ends carefully with a warning.',
      fa1: 'پاراگراف اول با یک هشدار با دقت به پایان می‌رسد.',
      en2: 'Second paragraph begins immediately with a brave decision.',
      fa2: 'پاراگراف دوم بلافاصله با یک تصمیم شجاعانه آغاز می‌شود.',
    },
  ];
  if (realSamples.length >= 2) {
    multiParaTests.push({
      id: 'multi-real-db',
      en1: realSamples[0].en,
      fa1: realSamples[0].fa,
      en2: realSamples[1].en,
      fa2: realSamples[1].fa,
    });
  }

  const multiParaResults = multiParaTests.map((t) => {
    const p1: BilingualParagraphData = { id: 'p1', en: t.en1, fa: t.fa1 };
    const p2: BilingualParagraphData = { id: 'p2', en: t.en2, fa: t.fa2 };
    const map = new Map([
      ['p1', p1],
      ['p2', p2],
    ]);
    const draft = buildDraftQuoteFromSelections(
      [
        { pId: 'p1', range: [Math.max(0, t.en1.length - 25), t.en1.length] },
        { pId: 'p2', range: [0, Math.min(25, t.en2.length)] },
      ],
      'en',
      map,
    );
    return {
      id: t.id,
      enText: draft?.enText ?? '',
      faText: draft?.faText ?? '',
      enSpans: draft?.enSpans ?? [],
      faSpans: draft?.faSpans ?? [],
    };
  });

  // Aggregate metrics
  const byCategory: Record<string, { total: number; flagged: number; avgMs: number; conf: Record<string, number> }> = {};
  const byFlag: Record<string, number> = {};
  const byConfidence: Record<string, number> = {};
  const byDirection: Record<string, { total: number; flagged: number }> = {};

  const CRITICAL_FLAGS = new Set([
    'EMPTY_TARGET',
    'FLOOD_PARAGRAPH',
    'INCOMPLETE_FULL_PARA',
    'LEN_RATIO_HIGH',
    'LEN_RATIO_LOW',
    'MID_WORD_CUT',
    'ZWNJ_BOUNDARY_ISSUE',
  ]);

  let totalCritical = 0;
  let totalMs = 0;
  let maxMs = 0;

  for (const c of cases) {
    totalMs += c.elapsedMs;
    if (c.elapsedMs > maxMs) maxMs = c.elapsedMs;

    byConfidence[c.confidence] = (byConfidence[c.confidence] ?? 0) + 1;

    byDirection[c.direction] = byDirection[c.direction] ?? { total: 0, flagged: 0 };
    byDirection[c.direction].total++;

    byCategory[c.category] = byCategory[c.category] ?? { total: 0, flagged: 0, avgMs: 0, conf: {} };
    const cat = byCategory[c.category];
    cat.total++;
    cat.avgMs += c.elapsedMs;
    cat.conf[c.confidence] = (cat.conf[c.confidence] ?? 0) + 1;

    let hasCrit = false;
    for (const f of c.flags) {
      byFlag[f] = (byFlag[f] ?? 0) + 1;
      if (CRITICAL_FLAGS.has(f)) hasCrit = true;
    }
    if (hasCrit) {
      totalCritical++;
      cat.flagged++;
      byDirection[c.direction].flagged++;
    }
  }

  for (const cat of Object.values(byCategory)) {
    cat.avgMs = Number((cat.avgMs / Math.max(1, cat.total)).toFixed(3));
  }

  const totalDurationSec = Number(((Date.now() - startedAt) / 1000).toFixed(2));
  const summary = {
    generatedAt: new Date().toISOString(),
    durationSec: totalDurationSec,
    totalSamples: allSamples.length,
    realDbSamples: realSamples.length,
    syntheticSamples: synSamples.length,
    totalCases: cases.length,
    totalCriticalFlagged: totalCritical,
    criticalRatePct: Number(((totalCritical / Math.max(1, cases.length)) * 100).toFixed(2)),
    avgElapsedMs: Number((totalMs / Math.max(1, cases.length)).toFixed(3)),
    maxElapsedMs: maxMs,
    byDirection,
    byConfidence,
    byFlag,
    byCategory,
  };

  // Write full JSON report
  fs.writeFileSync(
    OUT_JSON,
    JSON.stringify({ summary, multiParaResults, cases }, null, 2),
    'utf8',
  );

  // Build concise, high-signal Markdown report for LLM review
  const lines: string[] = [];
  lines.push('# Bookzi Bidirectional EN <-> FA Alignment Simulation Report');
  lines.push('');
  lines.push(`- **Generated:** ${summary.generatedAt}`);
  lines.push(`- **Total Paragraphs Tested:** ${summary.totalSamples} (${summary.realDbSamples} real DB + ${summary.syntheticSamples} synthetic edge cases)`);
  lines.push(`- **Total Selection Cases:** ${summary.totalCases} (both \`en->fa\` and \`fa->en\`)`);
  lines.push(`- **Critical Flagged Cases:** ${summary.totalCriticalFlagged} (**${summary.criticalRatePct}%**)`);
  lines.push(`- **Latency:** avg **${summary.avgElapsedMs} ms**, max **${summary.maxElapsedMs} ms**, total runtime **${summary.durationSec}s**`);
  lines.push('');

  lines.push('## 1. Confidence Distribution');
  lines.push('| Confidence | Count | Share |');
  lines.push('|---|---:|---:|');
  for (const [k, v] of Object.entries(byConfidence).sort((a, b) => b[1] - a[1])) {
    lines.push(`| \`${k}\` | ${v} | ${((v / Math.max(1, cases.length)) * 100).toFixed(1)}% |`);
  }
  lines.push('');

  lines.push('## 2. Anomaly Flags');
  lines.push('| Flag | Count | Share |');
  lines.push('|---|---:|---:|');
  for (const [k, v] of Object.entries(byFlag).sort((a, b) => b[1] - a[1])) {
    lines.push(`| \`${k}\` | ${v} | ${((v / Math.max(1, cases.length)) * 100).toFixed(1)}% |`);
  }
  lines.push('');

  lines.push('## 3. Breakdown by Selection Category');
  lines.push('| Category | Total | Critical Flagged | Flag % | Avg ms | Confidence Mix |');
  lines.push('|---|---:|---:|---:|---:|---|');
  for (const [cat, st] of Object.entries(byCategory).sort((a, b) => b[1].flagged - a[1].flagged)) {
    const mix = Object.entries(st.conf)
      .map(([k, v]) => `${k}:${v}`)
      .join(', ');
    lines.push(
      `| \`${cat}\` | ${st.total} | ${st.flagged} | ${((st.flagged / Math.max(1, st.total)) * 100).toFixed(1)}% | ${st.avgMs} | ${mix} |`,
    );
  }
  lines.push('');

  lines.push('## 4. Synthetic Edge-Case Results (All Highlight Types)');
  lines.push('| ID | Source | Dir | Cat | Src Selected | Dst Mapped | Conf | Flags |');
  lines.push('|---|---|---|---|---|---|---|---|');
  const synCases = cases
    .filter((c) => c.source.startsWith('synthetic:'))
    .slice(0, 120);
  for (const c of synCases) {
    const esc = (s: string) => s.replace(/\n/g, ' ↵ ').replace(/\|/g, '\\|').slice(0, 90);
    lines.push(
      `| ${c.id} | ${c.source} | ${c.direction} | \`${c.category}\` | ${esc(c.srcSelected)} | ${esc(c.dstSelected)} | \`${c.confidence}\` | ${c.flags.join(', ') || '—'} |`,
    );
  }
  lines.push('');

  lines.push('## 5. Worst Real-DB Failures (Sampled per Critical Flag)');
  for (const flag of Array.from(CRITICAL_FLAGS)) {
    const hits = cases
      .filter((c) => !c.source.startsWith('synthetic:') && c.flags.includes(flag))
      .slice(0, 12);
    if (hits.length === 0) continue;
    lines.push(`### Flag: \`${flag}\` (${byFlag[flag]} total occurrences)`);
    lines.push('| ID | Source | Dir | Cat | Src | Mapped Dst | Ratio | Conf |');
    lines.push('|---|---|---|---|---|---|---:|---|');
    for (const c of hits) {
      const esc = (s: string) => s.replace(/\n/g, ' ↵ ').replace(/\|/g, '\\|').slice(0, 80);
      lines.push(
        `| ${c.id} | ${c.source} | ${c.direction} | \`${c.category}\` | ${esc(c.srcSelected)} | ${esc(c.dstSelected)} | ${c.lengthRatio}x | \`${c.confidence}\` |`,
      );
    }
    lines.push('');
  }

  lines.push('## 6. Multi-Paragraph Cross-Boundary Tests');
  for (const mp of multiParaResults) {
    lines.push(`- **${mp.id}**`);
    lines.push(`  - EN: \`${mp.enText.replace(/\n/g, ' ↵ ')}\``);
    lines.push(`  - FA: \`${mp.faText.replace(/\n/g, ' ↵ ')}\``);
  }

  fs.writeFileSync(OUT_MD, lines.join('\n'), 'utf8');

  console.log(`✅ Simulation finished in ${totalDurationSec}s!`);
  console.log(`   Total cases: ${cases.length} | Critical flagged: ${totalCritical} (${summary.criticalRatePct}%)`);
  console.log(`   Avg latency: ${summary.avgElapsedMs} ms | Max: ${summary.maxElapsedMs} ms`);
  console.log(`   JSON report: ${OUT_JSON}`);
  console.log(`   MD report:   ${OUT_MD}`);
}

main();
