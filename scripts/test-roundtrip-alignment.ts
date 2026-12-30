/**
 * scripts/test-roundtrip-alignment.ts
 * -----------------------------------------------------------------------------
 * Bidirectional Round-Trip Consistency Benchmark (`EN -> FA -> EN` and
 * `FA -> EN -> FA`) across real BookPage paragraphs from `scratch_db_pages.json`.
 *
 * Detects asymmetric fixes ("fixing one side while breaking the bridge back"):
 *  - Maps a source span `S` -> target span `T`
 *  - Reverses `T` back -> `S'`
 *  - Computes character-level IoU(S, S') and also checks sub-span monotonicity
 *
 * Usage:
 *   pnpm exec tsx scripts/test-roundtrip-alignment.ts
 */

import fs from 'node:fs';
import path from 'node:path';
import { resolveTargetWithConfidence } from '../src/lib/reader/highlight-engine';
import type { RangeTuple } from '../src/types/alignment';

interface DbPage {
  bookSlug: string;
  pageNumber: number;
  english: string;
  farsi: string;
}

function iou(a: RangeTuple, b: RangeTuple): number {
  const inter = Math.max(0, Math.min(a[1], b[1]) - Math.max(a[0], b[0]));
  const union = Math.max(a[1], b[1]) - Math.min(a[0], b[0]);
  return union > 0 ? inter / union : 0;
}

function seededRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function pickWordSpans(text: string, count: number, rng: () => number): RangeTuple[] {
  const words: RangeTuple[] = [];
  for (const m of text.matchAll(/[\p{L}\p{N}\u200c]+/gu)) {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    if (m[0].length >= 2) words.push([start, end]);
  }
  if (words.length < 3) return [];

  const spans: RangeTuple[] = [];
  for (let i = 0; i < count; i++) {
    const startIdx = Math.floor(rng() * words.length);
    const len = 1 + Math.floor(rng() * Math.min(5, words.length - startIdx));
    spans.push([words[startIdx][0], words[startIdx + len - 1][1]]);
  }
  return spans;
}

function main() {
  const dumpPath = path.resolve(process.cwd(), 'scratch_db_pages.json');
  if (!fs.existsSync(dumpPath)) {
    console.error('Missing scratch_db_pages.json');
    process.exit(1);
  }

  const pages = JSON.parse(fs.readFileSync(dumpPath, 'utf8')) as DbPage[];
  const rng = seededRng(2027);

  let total = 0;
  let exactMatch = 0; // IoU >= 0.85
  let strongMatch = 0; // IoU >= 0.5
  let brokenBridge = 0; // IoU < 0.2
  let subPieceChecks = 0;
  let subPieceBroken = 0;
  let iouSum = 0;

  const worstExamples: Array<{
    dir: string;
    bookSlug: string;
    page: number;
    iou: number;
    src: string;
    mid: string;
    back: string;
  }> = [];

  for (const p of pages) {
    const en = (p.english || '').trim();
    const fa = (p.farsi || '').trim();
    if (en.length < 30 || fa.length < 30) continue;

    // Split paragraph-by-paragraph where counts match to mirror reader [data-pid]
    const enParas = en.split(/\n{2,}/).map((x) => x.trim()).filter(Boolean);
    const faParas = fa.split(/\n{2,}/).map((x) => x.trim()).filter(Boolean);
    if (enParas.length !== faParas.length) continue;

    for (let pi = 0; pi < enParas.length; pi++) {
      const ep = enParas[pi];
      const fp = faParas[pi];
      if (ep.length < 25 || fp.length < 25) continue;

      for (const dir of ['en->fa->en', 'fa->en->fa'] as const) {
        const srcLang: 'en' | 'fa' = dir === 'en->fa->en' ? 'en' : 'fa';
        const dstLang: 'en' | 'fa' = srcLang === 'en' ? 'fa' : 'en';
        const srcText = srcLang === 'en' ? ep : fp;
        const dstText = srcLang === 'en' ? fp : ep;

        const spans = pickWordSpans(srcText, 2, rng);
        for (const sRange of spans) {
          const fwd = resolveTargetWithConfidence(sRange, srcLang, undefined, dstText, srcText);
          if (!fwd.ranges.length) continue;
          const mRange: RangeTuple = [
            fwd.ranges[0][0],
            fwd.ranges[fwd.ranges.length - 1][1],
          ];
          if (mRange[1] <= mRange[0]) continue;

          const bwd = resolveTargetWithConfidence(mRange, dstLang, undefined, srcText, dstText);
          if (!bwd.ranges.length) continue;
          const bRange: RangeTuple = [
            bwd.ranges[0][0],
            bwd.ranges[bwd.ranges.length - 1][1],
          ];

          const score = iou(sRange, bRange);
          total++;
          iouSum += score;
          if (score >= 0.85) exactMatch++;
          if (score >= 0.5) strongMatch++;
          if (score < 0.2) {
            brokenBridge++;
            if (worstExamples.length < 10) {
              worstExamples.push({
                dir,
                bookSlug: p.bookSlug,
                page: p.pageNumber,
                iou: Number(score.toFixed(2)),
                src: srcText.slice(sRange[0], sRange[1]).slice(0, 60),
                mid: dstText.slice(mRange[0], mRange[1]).slice(0, 60),
                back: srcText.slice(bRange[0], bRange[1]).slice(0, 60),
              });
            }
          }

          // Piece-by-piece sub-span reverse check for multi-word spans
          const midSlice = dstText.slice(mRange[0], mRange[1]);
          const midWords = Array.from(midSlice.matchAll(/[\p{L}\p{N}\u200c]+/gu));
          if (midWords.length >= 2) {
            const firstW = midWords[0];
            const lastW = midWords[midWords.length - 1];
            const sub1: RangeTuple = [mRange[0] + (firstW.index ?? 0), mRange[0] + (firstW.index ?? 0) + firstW[0].length];
            const sub2: RangeTuple = [mRange[0] + (lastW.index ?? 0), mRange[0] + (lastW.index ?? 0) + lastW[0].length];
            const r1 = resolveTargetWithConfidence(sub1, dstLang, undefined, srcText, dstText);
            const r2 = resolveTargetWithConfidence(sub2, dstLang, undefined, srcText, dstText);
            if (r1.ranges.length && r2.ranges.length) {
              subPieceChecks++;
              // Both sub-pieces should stay roughly near the original source span (not jump across paragraph)
              const p1 = r1.ranges[0];
              const p2 = r2.ranges[0];
              const expanded: RangeTuple = [Math.max(0, sRange[0] - 25), Math.min(srcText.length, sRange[1] + 25)];
              if (iou(p1, expanded) === 0 && iou(p2, expanded) === 0) {
                subPieceBroken++;
              }
            }
          }
        }
      }
    }
  }

  console.log('\n=== Bidirectional Round-Trip Alignment Report ===');
  console.log(`Total round-trips      : ${total}`);
  console.log(`Mean IoU               : ${((iouSum / Math.max(1, total)) * 100).toFixed(2)}%`);
  console.log(`Exact (IoU >= 0.85)    : ${exactMatch} (${((exactMatch / Math.max(1, total)) * 100).toFixed(2)}%)`);
  console.log(`Strong (IoU >= 0.50)   : ${strongMatch} (${((strongMatch / Math.max(1, total)) * 100).toFixed(2)}%)`);
  console.log(`Broken bridge (< 0.20) : ${brokenBridge} (${((brokenBridge / Math.max(1, total)) * 100).toFixed(2)}%)`);
  console.log(`Sub-piece checks       : ${subPieceChecks}`);
  console.log(`Sub-piece far drift    : ${subPieceBroken} (${((subPieceBroken / Math.max(1, subPieceChecks)) * 100).toFixed(2)}%)`);

  if (worstExamples.length > 0) {
    console.log('\n--- Sample Broken Bridges ---');
    for (const ex of worstExamples) {
      console.log(`[${ex.dir}] ${ex.bookSlug}:p${ex.page} (IoU=${ex.iou})  "${ex.src}" -> "${ex.mid}" -> "${ex.back}"`);
    }
  }
}

main();
