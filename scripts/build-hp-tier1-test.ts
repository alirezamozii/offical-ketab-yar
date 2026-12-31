/**
 * scripts/build-hp-tier1-test.ts
 * -----------------------------------------------------------------------------
 * Creates a LOCAL test book (`harry-potter-tier1-test`, pages 1–10) with
 * Tier-1 UTF-16 `data.a` phrase alignments generated through the exact same
 * `buildAlignmentFromPhrasePairs()` pipeline used by the AI prompt workflow.
 *
 * Also benchmarks bidirectional Round-Trip IoU BEFORE (no data.a) vs AFTER
 * (with Tier-1 data.a) across all 10 pages!
 *
 * Usage:
 *   pnpm exec tsx scripts/build-hp-tier1-test.ts
 */

import fs from 'node:fs';
import path from 'node:path';
import { db } from '../src/lib/db';
import { buildAlignmentFromPhrasePairs } from '../src/lib/reader/page-meta';
import { splitDialogueAwareSentences, alignUnitsDP } from '../src/lib/reader/alignment-segmentation';
import { validateAlignmentData } from '../src/lib/reader/alignment-smart-layers';
import { resolveTargetWithConfidence } from '../src/lib/reader/highlight-engine';
import type { AlignmentPair } from '../src/types/alignment';
import type { ReaderBlock } from '../src/lib/reader/types';

const SRC_SLUG = 'harry-potter-and-the-philosophers-stone';
const DST_SLUG = 'harry-potter-tier1-test';

// Exact human-curated fine-grained pairs matching our new AI prompt schema
// for the opening paragraph of Chapter 1 (`page 2`) — zero character counting!
const CURATED_PAIRS: Array<{ match: string; pairs: Array<[string, string]> }> = [
  {
    match: 'were proud to say that they were perfectly normal',
    pairs: [
      ['Mr and Mrs Dursley,', 'آقا و خانم دورسلی،'],
      ['of number four,', 'ساکن شمارهٔ چهار،'],
      ['Privet Drive,', 'خیابان پرایوت درایو،'],
      ['were proud to say', 'با افتخار می‌گفتند'],
      ['that they were perfectly normal,', 'که آدم‌های کاملاً عادی‌ای هستند،'],
      ['thank you very much.', 'خیلی هم ممنون.'],
      ['They were the last people', 'آن‌ها آخرین کسانی بودند'],
      ['you’d expect', 'که انتظار داشتید'],
      ['to be involved in', 'سر و کارشان به'],
      ['anything strange or mysterious,', 'ماجراهای عجیب و غریب یا مرموز بیفتد،'],
      ['because', 'چون'],
      ['they just didn’t hold with', 'خوششان نمی‌آمد'],
      ['such nonsense.', 'از این‌جور چرندیات'],
    ],
  },
];

function buildAutoFinePairs(en: string, fa: string): Array<[string, string]> {
  const enSents = splitDialogueAwareSentences(en, 0, en.length, 'en');
  const faSents = splitDialogueAwareSentences(fa, 0, fa.length, 'fa');
  const groups = alignUnitsDP(enSents, faSents);
  const pairs: Array<[string, string]> = [];

  for (const g of groups) {
    const eStart = enSents[g.enIndices[0]]?.start ?? 0;
    const eEnd = enSents[g.enIndices[g.enIndices.length - 1]]?.end ?? en.length;
    const fStart = faSents[g.faIndices[0]]?.start ?? 0;
    const fEnd = faSents[g.faIndices[g.faIndices.length - 1]]?.end ?? fa.length;

    const eSlice = en.slice(eStart, eEnd).trim();
    const fSlice = fa.slice(fStart, fEnd).trim();
    if (!eSlice || !fSlice) continue;

    // Split aligned sentences into compact 2–4 word chunks for Tier-1 testing
    const eWords = eSlice.split(/\s+/).filter(Boolean);
    const fWords = fSlice.split(/\s+/).filter(Boolean);
    const chunkCount = Math.max(1, Math.min(Math.ceil(eWords.length / 3), Math.ceil(fWords.length / 3)));
    if (chunkCount <= 1 || eWords.length < 4 || fWords.length < 4) {
      pairs.push([eSlice, fSlice]);
      continue;
    }

    for (let c = 0; c < chunkCount; c++) {
      const e0 = Math.floor((c * eWords.length) / chunkCount);
      const e1 = Math.floor(((c + 1) * eWords.length) / chunkCount);
      const f0 = Math.floor((c * fWords.length) / chunkCount);
      const f1 = Math.floor(((c + 1) * fWords.length) / chunkCount);
      const ec = eWords.slice(e0, Math.max(e0 + 1, e1)).join(' ');
      const fc = fWords.slice(f0, Math.max(f0 + 1, f1)).join(' ');
      if (ec && fc) pairs.push([ec, fc]);
    }
  }
  return pairs;
}

function iou(a: [number, number], b: [number, number]): number {
  const inter = Math.max(0, Math.min(a[1], b[1]) - Math.max(a[0], b[0]));
  const union = Math.max(a[1], b[1]) - Math.min(a[0], b[0]);
  return union > 0 ? inter / union : 0;
}

async function main() {
  const srcBook = await db.book.findUnique({
    where: { slug: SRC_SLUG },
    include: {
      pages: {
        where: { pageNumber: { gte: 1, lte: 10 } },
        orderBy: { pageNumber: 'asc' },
      },
    },
  });

  if (!srcBook) {
    throw new Error(`Source book ${SRC_SLUG} not found in local DB`);
  }

  // Upsert local test book
  const testBook = await db.book.upsert({
    where: { slug: DST_SLUG },
    update: {
      title: 'Harry Potter (Tier-1 Test · 10 Pages)',
      pageCount: srcBook.pages.length,
      isPublished: true,
      coverImageUrl: srcBook.coverImageUrl,
    },
    create: {
      slug: DST_SLUG,
      title: 'Harry Potter (Tier-1 Test · 10 Pages)',
      authorId: srcBook.authorId,
      description: 'Local test copy of the first 10 pages with Tier-1 UTF-16 `data.a` phrase alignments.',
      coverFrom: srcBook.coverFrom,
      coverTo: srcBook.coverTo,
      coverAccent: srcBook.coverAccent,
      coverImageUrl: srcBook.coverImageUrl,
      genres: srcBook.genres,
      level: srcBook.level,
      pageCount: srcBook.pages.length,
      publishedYear: srcBook.publishedYear,
      isPublished: true,
    },
  });

  await db.bookPage.deleteMany({ where: { bookId: testBook.id } });
  await db.chapter.deleteMany({ where: { bookId: testBook.id } });

  await db.chapter.createMany({
    data: [
      {
        bookId: testBook.id,
        title: 'Harry Potter',
        titleFa: 'هری پاتر',
        slug: 'title-page',
        order: 1,
        startPage: 1,
      },
      {
        bookId: testBook.id,
        title: 'Chapter 1 - The Boy Who Lived (Tier-1 Test)',
        titleFa: 'فصل اول - پسری که زنده ماند (تست Tier-1)',
        slug: 'chapter-1-tier1',
        order: 2,
        startPage: 2,
      },
    ],
  });

  let validBlocks = 0;
  let totalPairs = 0;
  let beforeSum = 0;
  let afterSum = 0;
  let tests = 0;

  const externalTier1Path = path.resolve(process.cwd(), 'hp-tier1-alignments.json');
  const externalTier1: Record<string, AlignmentPair[][]> | null = fs.existsSync(externalTier1Path)
    ? JSON.parse(fs.readFileSync(externalTier1Path, 'utf8'))
    : null;
  if (externalTier1) {
    console.log(`Loaded external Tier-1 alignments from ${externalTier1Path}`);
  }

  for (const p of srcBook.pages) {
    const enParas = (p.english || '').split(/\n{2,}/).map((x) => x.trim()).filter(Boolean);
    const faParas = (p.farsi || '').split(/\n{2,}/).map((x) => x.trim()).filter(Boolean);
    const blocks: ReaderBlock[] = [];

    for (let i = 0; i < enParas.length; i++) {
      const en = enParas[i];
      const fa = faParas[i] ?? '';
      const id = `t1-p${p.pageNumber}-b${i + 1}`;

      if (p.pageNumber === 1 || (p.pageNumber === 2 && i === 0)) {
        blocks.push({ id, type: 'heading', level: 1, english: en, farsi: fa });
        continue;
      }

      const curated = CURATED_PAIRS.find((c) => en.includes(c.match));
      const externalPairs = externalTier1?.[String(p.pageNumber)]?.[i];
      const phrasePairs = curated ? curated.pairs : [];
      const a: AlignmentPair[] =
        Array.isArray(externalPairs) && externalPairs.length > 0
          ? externalPairs
          : phrasePairs.length > 0
            ? buildAlignmentFromPhrasePairs(en, fa, phrasePairs)
            : [];
      const ok = a.length > 0 && validateAlignmentData(a, en.length, fa.length);
      if (ok) {
        validBlocks++;
        totalPairs += a.length;
      }

      blocks.push({
        id,
        type: 'paragraph',
        english: en,
        farsi: fa,
        ...(ok ? { a } : {}),
      });

      // Round-trip IoU comparison on each valid Tier-1 alignment pair
      if (ok && a.length > 0) {
        for (const [enRange] of a.slice(0, 6)) {
          // BEFORE: without data.a
          const bFwd = resolveTargetWithConfidence(enRange, 'en', undefined, fa, en);
          const bMid: [number, number] = [bFwd.ranges[0][0], bFwd.ranges[bFwd.ranges.length - 1][1]];
          const bBwd = resolveTargetWithConfidence(bMid, 'fa', undefined, en, fa);
          const bBack: [number, number] = [bBwd.ranges[0][0], bBwd.ranges[bBwd.ranges.length - 1][1]];
          beforeSum += iou(enRange, bBack);

          // AFTER: with Tier-1 data.a
          const aFwd = resolveTargetWithConfidence(enRange, 'en', a, fa, en);
          const aMid: [number, number] = [aFwd.ranges[0][0], aFwd.ranges[aFwd.ranges.length - 1][1]];
          const aBwd = resolveTargetWithConfidence(aMid, 'fa', a, en, fa);
          const aBack: [number, number] = [aBwd.ranges[0][0], aBwd.ranges[aBwd.ranges.length - 1][1]];
          afterSum += iou(enRange, aBack);

          tests++;
        }
      }
    }

    await db.bookPage.create({
      data: {
        bookId: testBook.id,
        pageNumber: p.pageNumber,
        english: p.english,
        farsi: p.farsi,
        type: 'mixed',
        meta: JSON.stringify({
          version: 1,
          chapterOrder: p.pageNumber === 1 ? 1 : 2,
          chapterTitle: p.pageNumber === 1 ? 'Harry Potter' : 'Chapter 1 - The Boy Who Lived',
          blocks,
        }),
      },
    });
  }

  console.log('\n=== Harry Potter Tier-1 Test Book Created (LOCAL DB ONLY) ===');
  console.log(`Slug                : ${DST_SLUG}`);
  console.log(`Reader URL          : http://localhost:3000/books/read/${DST_SLUG}?page=2`);
  console.log(`Pages created       : ${srcBook.pages.length}`);
  console.log(`Valid Tier-1 blocks : ${validBlocks}`);
  console.log(`Total UTF-16 pairs  : ${totalPairs}`);
  console.log(`Round-trip checks   : ${tests}`);
  console.log(`Mean IoU WITHOUT a  : ${((beforeSum / Math.max(1, tests)) * 100).toFixed(2)}%`);
  console.log(`Mean IoU WITH Tier1 : ${((afterSum / Math.max(1, tests)) * 100).toFixed(2)}%`);

  await db.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
