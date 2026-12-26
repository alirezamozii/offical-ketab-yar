/**
 * scripts/run-book-ocr.ts
 * -----------------------------------------------------------------------------
 * Runs zero-server-load precomputed OCR on all diagram/image blocks in a
 * Bookzi bundle JSON (`artifacts/imports/<slug>.bundle.json`), writes exact
 * percentage word/line bounding boxes (`ocrLines`) + `labels` directly into
 * `BookPage.meta.blocks`, and updates PostgreSQL if reachable.
 *
 * Usage:
 *   npx tsx scripts/run-book-ocr.ts <slug>
 * -----------------------------------------------------------------------------
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { deriveDiagramLabels, runAutoOcrBatch } from '../src/lib/ocr-extract';
import { db } from '../src/lib/db';
import type { ReaderBlock, ReaderPageMeta } from '../src/lib/reader/types';

async function main() {
  const slug = process.argv[2];
  if (!slug) {
    console.error('Usage: npx tsx scripts/run-book-ocr.ts <book-slug>');
    process.exit(1);
  }

  const bundlePath = path.join(process.cwd(), 'artifacts', 'imports', `${slug}.bundle.json`);
  const bundleRaw = await fs.readFile(bundlePath, 'utf8');
  const bundle = JSON.parse(bundleRaw);

  // Collect unique local image file paths referenced by non-logo/divider blocks
  const urlToDisk = new Map<string, string>();
  for (const p of bundle.pages || []) {
    const meta: ReaderPageMeta =
      typeof p.meta === 'string' ? JSON.parse(p.meta || '{}') : p.meta || {};
    for (const blk of meta.blocks || []) {
      if (blk.type === 'image' && blk.presentation !== 'logo' && blk.presentation !== 'divider') {
        if (blk.url.startsWith('/')) {
          const diskPath = path.join(process.cwd(), 'public', blk.url.replace(/^\/+/, ''));
          urlToDisk.set(blk.url, diskPath);
        }
      }
    }
  }

  const diskPaths = Array.from(urlToDisk.values());
  console.log(
    `[run-book-ocr] Running cross-platform OCR on ${diskPaths.length} images for "${slug}"...`,
  );
  const started = Date.now();
  const ocrResults = await runAutoOcrBatch(diskPaths);
  const elapsed = Date.now() - started;

  let totalLines = 0;
  let totalWords = 0;
  let imagesWithText = 0;

  for (const p of bundle.pages || []) {
    const meta: ReaderPageMeta =
      typeof p.meta === 'string' ? JSON.parse(p.meta || '{}') : p.meta || {};
    let touched = false;
    if (Array.isArray(meta.blocks)) {
      meta.blocks = meta.blocks.map((blk: ReaderBlock) => {
        if (blk.type !== 'image') return blk;
        const diskPath = urlToDisk.get(blk.url);
        if (!diskPath) return blk;
        const lines = ocrResults.get(diskPath) || [];
        if (lines.length === 0) return blk;
        touched = true;
        imagesWithText++;
        totalLines += lines.length;
        totalWords += lines.reduce((acc, l) => acc + l.words.length, 0);
        return {
          ...blk,
          ocrLines: lines,
          labels: blk.labels && blk.labels.length > 0 ? blk.labels : deriveDiagramLabels(lines),
        };
      });
    }
    if (touched) {
      p.meta = JSON.stringify(meta);
    }
  }

  await fs.writeFile(bundlePath, JSON.stringify(bundle, null, 2), 'utf8');
  const jsonBytes = Buffer.byteLength(JSON.stringify(Array.from(ocrResults.values())), 'utf8');

  console.log(`\n=== OCR SUMMARY ===`);
  console.log(
    `Elapsed         : ${elapsed} ms (${Math.round(elapsed / Math.max(1, diskPaths.length))} ms/image)`,
  );
  console.log(`Images w/ text  : ${imagesWithText} / ${diskPaths.length}`);
  console.log(`Total lines     : ${totalLines}`);
  console.log(`Total words     : ${totalWords}`);
  console.log(`OCR payload     : ${(jsonBytes / 1024).toFixed(1)} KB total across whole book`);
  console.log(`Updated bundle  : ${bundlePath}`);

  // Optional live DB update when Postgres is up
  try {
    await db.$connect();
    const book = await db.book.findUnique({ where: { slug }, select: { id: true } });
    if (book) {
      for (const p of bundle.pages || []) {
        await db.bookPage.updateMany({
          where: { bookId: book.id, pageNumber: p.pageNumber },
          data: { meta: typeof p.meta === 'string' ? p.meta : JSON.stringify(p.meta || {}) },
        });
      }
      console.log(`[run-book-ocr] ✅ Synced OCR text layers into PostgreSQL for "${slug}".`);
    }
    await db.$disconnect();
  } catch {
    console.log(
      `[run-book-ocr] DB offline — OCR layers are saved inside ${bundlePath} and will be imported automatically when DB starts.`,
    );
  }
}

main().catch((err) => {
  console.error('[run-book-ocr] FAILED:', err);
  process.exit(1);
});
