/**
 * scripts/export-confirmed-failures.ts
 * -----------------------------------------------------------------------------
 * Splits ONLY strictly VERIFIED, undeniable EN <-> FA alignment errors into
 * exactly 10 clean, LLM-uploadable files under `alignment-failures/`.
 *
 * Every single record contains:
 *   - Full English paragraph (`enFull`)
 *   - Full Persian paragraph (`faFull`)
 *   - Exact selected source slice (`srcSelected`, `srcRange`)
 *   - Exact mapped target slice (`dstSelected`, `dstRanges`)
 *   - Verified error reason(s) (`reasons`) + confidence (`confidence`)
 *
 * No noisy heuristic-only flags (like SENT_COUNT_MISMATCH alone or
 * LOW_CONFIDENCE_APPROX alone) are included.
 * -----------------------------------------------------------------------------
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  resolveTargetWithConfidence,
  snapToWordBoundaries,
  type AlignmentConfidence,
} from '../src/lib/reader/highlight-engine';
import type { AlignmentPair, RangeTuple } from '../src/types/alignment';

interface RawDbPage {
  bookSlug: string;
  pageNumber: number;
  english: string;
  farsi: string;
  type: string;
  meta: Record<string, unknown> | null;
}

interface VerifiedFailure {
  id: string;
  bookSlug: string;
  source: string;
  direction: 'en->fa' | 'fa->en';
  category: string;
  confidence: AlignmentConfidence;
  reasons: string[];
  srcRange: RangeTuple;
  srcSelected: string;
  dstRanges: RangeTuple[];
  dstSelected: string;
  lengthRatio: number;
  srcCoverage: number;
  dstCoverage: number;
  enFull: string;
  faFull: string;
}

const DB_DUMP_PATH = path.resolve(process.cwd(), 'scratch_db_pages.json');
const OUT_DIR = path.resolve(process.cwd(), 'alignment-failures');
const PARTS = 10;

const PERSIAN_TO_EN_DIGIT: Record<string, string> = {
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
  '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
};

const normDigits = (s: string) => s.replace(/[۰-۹٠-٩]/g, (d) => PERSIAN_TO_EN_DIGIT[d] ?? d);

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

const rng = mulberry32(2027);
const randInt = (min: number, max: number) => min + Math.floor(rng() * (max - min + 1));

function tokenizeWords(text: string, lang: 'en' | 'fa'): RangeTuple[] {
  const re = lang === 'fa' ? /[\p{L}\p{N}\u200c]+/gu : /[A-Za-z0-9’']+/g;
  return Array.from(text.matchAll(re)).map((m) => {
    const s = m.index ?? 0;
    return [s, s + m[0].length] as RangeTuple;
  });
}

function splitSentences(text: string): RangeTuple[] {
  const out: RangeTuple[] = [];
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch !== '.' && ch !== '!' && ch !== '?' && ch !== '؟') continue;
    const prev = text.slice(Math.max(0, i - 10), i + 1);
    if (ch === '.' && /(?:^|\s)(?:Mr|Mrs|Ms|Dr|Prof|St|Sr|Jr|etc|e\.g|i\.e|[A-Z])\.$/.test(prev)) {
      continue;
    }
    if (ch === '.' && (text[i + 1] === '.' || (text[i + 1] && /\d/.test(text[i + 1])))) continue;
    let end = i + 1;
    while (end < text.length && /[.!?؟"'”’»)\]]/.test(text[end])) end++;
    if (end < text.length && !/\s/.test(text[end])) continue;
    const raw = text.slice(start, end);
    const ts = start + (raw.length - raw.trimStart().length);
    const te = start + raw.trimEnd().length;
    if (te > ts) out.push([ts, te]);
    start = end;
    i = end - 1;
  }
  if (start < text.length) {
    const raw = text.slice(start);
    const ts = start + (raw.length - raw.trimStart().length);
    const te = start + raw.trimEnd().length;
    if (te > ts) out.push([ts, te]);
  }
  return out.length ? out : [[0, text.length]];
}

// Strict, HIGH-PRECISION failure verifier — zero guesswork!
function verifyRealFailure(
  category: string,
  srcText: string,
  dstText: string,
  srcSelected: string,
  dstRanges: RangeTuple[],
  dstSelected: string,
): string[] {
  const reasons: string[] = [];
  const srcCov = srcSelected.length / Math.max(1, srcText.length);
  const dstCov = dstSelected.length / Math.max(1, dstText.length);
  const lenRatio = dstSelected.length / Math.max(1, srcSelected.length);

  // 1. Empty or punctuation-only target for meaningful source selection
  const srcHasLetterOrDigit = /[\p{L}\p{N}]/u.test(srcSelected);
  const dstHasLetterOrDigit = /[\p{L}\p{N}]/u.test(dstSelected);
  if (dstRanges.length === 0 || !dstSelected.trim()) {
    reasons.push('EMPTY_TARGET');
  } else if (srcHasLetterOrDigit && !dstHasLetterOrDigit) {
    reasons.push('PUNCTUATION_ONLY_TARGET');
  }

  // 2. Hard digit mismatch: exact number exists in target paragraph, yet mapped span missed it!
  if (category === '1w_digit') {
    const num = normDigits(srcSelected).replace(/[^\d.]/g, '');
    if (num && normDigits(dstText).includes(num) && !normDigits(dstSelected).includes(num)) {
      reasons.push(`DIGIT_NOT_MATCHED(${num})`);
    }
  }

  // 3. Undeniable flood: 1-2 words mapped to >= 50% of a substantial paragraph (>= 90 chars)
  if ((category.startsWith('1w') || category === '2w') && dstCov >= 0.5 && dstText.length >= 90) {
    reasons.push('FLOOD_SMALL_SELECTION_TO_PARAGRAPH');
  }

  // 4. Mid-word cut or dangling ZWNJ boundary in target output
  for (const [s, e] of dstRanges) {
    if (dstText[s] === '\u200c' || dstText[e - 1] === '\u200c') {
      reasons.push('DANGLING_ZWNJ_BOUNDARY');
      break;
    }
    const before = s > 0 ? dstText[s - 1] : ' ';
    const after = e < dstText.length ? dstText[e] : ' ';
    const wc = /[\p{L}\p{N}]/u;
    if (
      (s > 0 && wc.test(before) && wc.test(dstText[s] ?? '')) ||
      (e < dstText.length && wc.test(dstText[e - 1] ?? '') && wc.test(after))
    ) {
      reasons.push('MID_WORD_CUT');
      break;
    }
  }

  // 5. Full paragraph clearly truncated (< 85% of target paragraph)
  if (category === 'full_paragraph' && dstCov < 0.85) {
    reasons.push('FULL_PARAGRAPH_TRUNCATED');
  }

  // 6. Extreme, undeniably broken length ratio (excluding very tiny 1-3 char words)
  if (srcSelected.length >= 10 && dstSelected.trim()) {
    if (lenRatio >= 4.5 && dstSelected.length >= 60) {
      reasons.push(`EXTREME_OVER_EXPANSION(${lenRatio.toFixed(2)}x)`);
    } else if (lenRatio <= 0.2 && srcCov >= 0.2) {
      reasons.push(`EXTREME_UNDER_EXPANSION(${lenRatio.toFixed(2)}x)`);
    }
  }

  // 7. Single-word English-to-Persian or Persian-to-English producing huge multi-sentence output (> 110 chars)
  if (category.startsWith('1w') && dstSelected.length >= 110) {
    reasons.push('SINGLE_WORD_MAPPED_TO_LONG_SENTENCE');
  }

  return reasons;
}

function generateSelections(text: string, lang: 'en' | 'fa'): Array<{ category: string; range: RangeTuple }> {
  const out: Array<{ category: string; range: RangeTuple }> = [];
  const words = tokenizeWords(text, lang);
  const sents = splitSentences(text);
  const push = (cat: string, r: RangeTuple) => {
    const s = Math.max(0, Math.min(text.length, r[0]));
    const e = Math.max(s, Math.min(text.length, r[1]));
    if (e > s) out.push({ category: cat, range: [s, e] });
  };

  if (words.length >= 1) push('1w_start', words[0]);
  if (words.length >= 3) push('1w_mid', words[Math.floor(words.length / 2)]);
  if (words.length >= 2) push('1w_end', words[words.length - 1]);
  if (words.length >= 4) {
    for (let i = 0; i < 3; i++) push('1w_random', words[randInt(0, words.length - 1)]);
  }
  const digitW = words.find((r) => /\d|[۰-۹]/.test(text.slice(r[0], r[1])));
  if (digitW) push('1w_digit', digitW);

  if (lang === 'en') {
    const prop = words.slice(1).find(([s, e]) => /^[A-Z][a-z]{3,}$/.test(text.slice(s, e)));
    if (prop) push('1w_proper', prop);
  } else {
    const zw = words.find(([s, e]) => text.slice(s, e).includes('\u200c'));
    if (zw) push('1w_zwnj', zw);
  }

  for (const n of [2, 3, 4, 5, 6]) {
    if (words.length >= n) {
      const i = randInt(0, words.length - n);
      push(`${n}w`, [words[i][0], words[i + n - 1][1]]);
    }
  }

  const comma = lang === 'fa' ? '،' : ',';
  const ci = text.indexOf(comma);
  if (ci > 6 && ci < text.length - 6) {
    const ps = Math.max(0, text.lastIndexOf(' ', Math.max(0, ci - 22)));
    const pe = Math.min(text.length, text.indexOf(' ', Math.min(text.length - 1, ci + 18)));
    push('pre_comma', [ps, ci]);
    if (pe > ci + 3) {
      push('post_comma', [ci + 1, pe]);
      push('span_comma', [ps, pe]);
    }
  }

  if (sents.length >= 2) {
    const idx = randInt(0, sents.length - 2);
    const s0 = sents[idx];
    const s1 = sents[idx + 1];
    const ps = Math.max(s0[0], s0[1] - 25);
    const pe = Math.min(s1[1], s1[0] + 25);
    push('pre_period', [ps, s0[1]]);
    push('post_period', [s1[0], pe]);
    push('span_period', [ps, pe]);
    push('last_sentence', sents[sents.length - 1]);
    push('2_sentences', [sents[0][0], sents[1][1]]);
  }
  if (sents.length >= 3) {
    push('1_sentence_random', sents[randInt(1, sents.length - 2)]);
    push('3_sentences', [sents[0][0], sents[2][1]]);
  }
  if (sents.length >= 1) push('1_sentence', sents[0]);
  push('full_paragraph', [0, text.length]);

  const sp = text.match(/[;:?؟!—…]|\.\.\./);
  if (sp && sp.index !== undefined) {
    push('pre_punct', [Math.max(0, sp.index - 20), sp.index]);
    push('post_punct', [sp.index + 1, Math.min(text.length, sp.index + 22)]);
    push('around_punct', [Math.max(0, sp.index - 18), Math.min(text.length, sp.index + 18)]);
  }

  return out;
}

function main() {
  const rawPages: RawDbPage[] = JSON.parse(fs.readFileSync(DB_DUMP_PATH, 'utf8'));
  const failures: VerifiedFailure[] = [];
  const reasonCounts: Record<string, number> = {};
  let totalChecked = 0;

  for (const page of rawPages) {
    const enClean = stripHtml(page.english);
    const faClean = stripHtml(page.farsi);
    if (enClean.length < 25 || faClean.length < 25) continue;

    const enParas = enClean.split(/\n+/).map((p) => p.trim()).filter((p) => p.length >= 20);
    const faParas = faClean.split(/\n+/).map((p) => p.trim()).filter((p) => p.length >= 20);

    const pairs: Array<{ en: string; fa: string; idx: number }> =
      enParas.length === faParas.length && enParas.length > 0
        ? enParas.map((en, idx) => ({ en, fa: faParas[idx], idx }))
        : [{ en: enClean, fa: faClean, idx: 0 }];

    const alignment = Array.isArray((page.meta as { alignment?: unknown })?.alignment)
      ? ((page.meta as { alignment: AlignmentPair[] }).alignment)
      : undefined;

    for (const pair of pairs) {
      for (const direction of ['en->fa', 'fa->en'] as const) {
        const srcLang: 'en' | 'fa' = direction === 'en->fa' ? 'en' : 'fa';
        const srcText = srcLang === 'en' ? pair.en : pair.fa;
        const dstText = srcLang === 'en' ? pair.fa : pair.en;

        for (const sel of generateSelections(srcText, srcLang)) {
          const snappedSrc = snapToWordBoundaries(srcText, sel.range, srcLang);
          if (snappedSrc[1] <= snappedSrc[0]) continue;
          const srcSelected = srcText.slice(snappedSrc[0], snappedSrc[1]);

          const res = resolveTargetWithConfidence(snappedSrc, srcLang, alignment, dstText, srcText);
          const dstSelected = res.ranges
            .map(([s, e]) => dstText.slice(Math.max(0, s), Math.min(dstText.length, e)))
            .join(' ... ');

          totalChecked++;
          const reasons = verifyRealFailure(
            sel.category,
            srcText,
            dstText,
            srcSelected,
            res.ranges,
            dstSelected,
          );
          if (reasons.length === 0) continue;

          for (const r of reasons) {
            const key = r.replace(/\([^)]*\)/, '');
            reasonCounts[key] = (reasonCounts[key] ?? 0) + 1;
          }

          failures.push({
            id: `F${failures.length + 1}`,
            bookSlug: page.bookSlug,
            source: `${page.bookSlug}:${page.pageNumber}#${pair.idx}`,
            direction,
            category: sel.category,
            confidence: res.confidence,
            reasons,
            srcRange: snappedSrc,
            srcSelected,
            dstRanges: res.ranges,
            dstSelected,
            lengthRatio: Number((dstSelected.length / Math.max(1, srcSelected.length)).toFixed(3)),
            srcCoverage: Number((srcSelected.length / Math.max(1, srcText.length)).toFixed(3)),
            dstCoverage: Number((dstSelected.length / Math.max(1, dstText.length)).toFixed(3)),
            enFull: pair.en,
            faFull: pair.fa,
          });
        }
      }
    }
  }

  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });

  // Shuffle deterministically before splitting so EVERY part has diverse error types & books!
  for (let i = failures.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [failures[i], failures[j]] = [failures[j], failures[i]];
  }

  const chunkSize = Math.ceil(failures.length / PARTS);
  const indexLines: string[] = [
    '# Confirmed EN <-> FA Alignment Failures (10 Parts)',
    '',
    `- **Total test cases checked:** ${totalChecked.toLocaleString()}`,
    `- **Total STRICTLY VERIFIED failures:** **${failures.length.toLocaleString()}** (${((failures.length / Math.max(1, totalChecked)) * 100).toFixed(2)}%)`,
    '- Every single item contains the **FULL English paragraph (`enFull`)**, **FULL Persian paragraph (`faFull`)**, **exact selected source (`srcSelected`)**, **exact wrong mapped output (`dstSelected`)**, and **verified failure reason (`reasons`)**.',
    '',
    '## Error Counts by Verified Reason',
    '| Reason | Count |',
    '|---|---:|',
    ...Object.entries(reasonCounts)
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `| \`${k}\` | ${v.toLocaleString()} |`),
    '',
    '## Files (10 Balanced Sharded Parts)',
    '| File | Records | Size |',
    '|---|---:|---:|',
  ];

  for (let p = 0; p < PARTS; p++) {
    const slice = failures.slice(p * chunkSize, (p + 1) * chunkSize);
    const num = String(p + 1).padStart(2, '0');
    const fileName = `failures-part-${num}.json`;
    const filePath = path.join(OUT_DIR, fileName);
    fs.writeFileSync(
      filePath,
      JSON.stringify(
        {
          part: p + 1,
          totalParts: PARTS,
          recordCount: slice.length,
          failures: slice,
        },
        null,
        2,
      ),
      'utf8',
    );
    const kb = (fs.statSync(filePath).size / 1024).toFixed(1);
    indexLines.push(`| \`${fileName}\` | ${slice.length} | ${kb} KB |`);
  }

  fs.writeFileSync(path.join(OUT_DIR, 'INDEX.md'), indexLines.join('\n'), 'utf8');

  console.log(`✅ Checked ${totalChecked.toLocaleString()} real cases.`);
  console.log(`✅ Found ${failures.length.toLocaleString()} STRICTLY VERIFIED failures (NO noisy flags).`);
  console.log(`✅ Exported 10 balanced JSON files + INDEX.md -> ${OUT_DIR}`);
  console.log('   Breakdown:', reasonCounts);
}

main();
