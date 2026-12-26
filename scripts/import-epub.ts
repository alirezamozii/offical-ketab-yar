/**
 * scripts/import-epub.ts
 * -----------------------------------------------------------------------------
 * Reusable CLI importer for any EPUB file -> Bookzi assets + bundle JSON + DB.
 *
 * Usage:
 *   npx tsx scripts/import-epub.ts "<path-to-epub>" [--dry-run] [--pages=320]
 * -----------------------------------------------------------------------------
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { parseEpubRichBuffer } from '../src/lib/epub-parser';
import { deriveDiagramLabels, runAutoOcrBatch } from '../src/lib/ocr-extract';
import { db } from '../src/lib/db';
import type { ReaderBlock } from '../src/lib/reader/types';

async function main() {
  const args = process.argv.slice(2);
  const epubPath = args.find((a) => !a.startsWith('--'));
  const dryRun = args.includes('--dry-run');
  const pagesArg = args.find((a) => a.startsWith('--pages='));
  const targetPageCount = pagesArg ? Number(pagesArg.split('=')[1]) : undefined;

  if (!epubPath) {
    console.error('Usage: npx tsx scripts/import-epub.ts "<path.epub>" [--dry-run] [--pages=N]');
    process.exit(1);
  }

  console.log(`[import-epub] Reading: ${epubPath}`);
  const buffer = await fs.readFile(epubPath);
  const parsed = await parseEpubRichBuffer(buffer, {
    targetPageCount:
      Number.isFinite(targetPageCount) && (targetPageCount as number) > 0
        ? targetPageCount
        : undefined,
  });

  const safeSlug = parsed.slug.replace(/[^a-z0-9_-]/gi, '').slice(0, 80) || 'book';
  const mediaDir = path.join(process.cwd(), 'public', 'uploads', 'books', safeSlug);
  const coversDir = path.join(process.cwd(), 'public', 'covers');
  const bundleDir = path.join(process.cwd(), 'artifacts', 'imports');

  await fs.mkdir(mediaDir, { recursive: true });
  await fs.mkdir(coversDir, { recursive: true });
  await fs.mkdir(bundleDir, { recursive: true });

  // 1. Write all processed images (cover + transparent diagrams + photos)
  for (const asset of parsed.assets || []) {
    const outPath = path.join(mediaDir, path.basename(asset.filename));
    await fs.writeFile(outPath, asset.processed.data);
  }

  let coverMirrorUrl = parsed.cover?.url || '';
  if (parsed.cover && parsed.assets) {
    const coverAsset = parsed.assets.find((a) => a.url === parsed.cover?.url);
    if (coverAsset) {
      await fs.writeFile(path.join(coversDir, `${safeSlug}.webp`), coverAsset.processed.data);
      coverMirrorUrl = `/covers/${safeSlug}.webp`;
    }
  }

  // 1b. Automatically run precomputed OCR on all non-logo/divider diagrams & photos
  //     so EVERY word inside charts becomes zero-lag selectable Live Text on all devices!
  const ocrUrls = new Map<string, string>();
  for (const asset of parsed.assets || []) {
    if (
      asset.processed.presentation !== 'cover' &&
      asset.processed.presentation !== 'logo' &&
      asset.processed.presentation !== 'divider'
    ) {
      ocrUrls.set(asset.url, path.join(mediaDir, path.basename(asset.filename)));
    }
  }
  if (ocrUrls.size > 0 && !args.includes('--no-ocr')) {
    console.log(`[import-epub] Running precomputed OCR on ${ocrUrls.size} images...`);
    try {
      const ocrMap = await runAutoOcrBatch(Array.from(ocrUrls.values()));
      let ocrImgCount = 0;
      for (const p of parsed.pages) {
        if (!p.meta?.blocks) continue;
        p.meta.blocks = p.meta.blocks.map((blk: ReaderBlock) => {
          if (blk.type !== 'image') return blk;
          const disk = ocrUrls.get(blk.url);
          if (!disk) return blk;
          const lines = ocrMap.get(disk) || [];
          if (lines.length === 0) return blk;
          ocrImgCount++;
          return {
            ...blk,
            ocrLines: lines,
            labels: blk.labels && blk.labels.length > 0 ? blk.labels : deriveDiagramLabels(lines),
          };
        });
      }
      console.log(`[import-epub] Added Live Text OCR layer to ${ocrImgCount} diagrams.`);
    } catch (err) {
      console.warn('[import-epub] OCR skipped:', err instanceof Error ? err.message : String(err));
    }
  }
  const bundle = {
    title: parsed.title,
    titleFa: parsed.titleFa,
    slug: safeSlug,
    subtitle: parsed.subtitle,
    description: parsed.description,
    language: parsed.language,
    publisher: parsed.publisher,
    publishedYear: parsed.publishedYear,
    isbn: parsed.isbn,
    genres: parsed.genres,
    level: parsed.level || 'B2',
    pageCount: parsed.totalPages,
    coverFrom: parsed.cover?.colors.from || '#3b2d1f',
    coverTo: parsed.cover?.colors.to || '#1a140e',
    coverAccent: parsed.cover?.colors.accent || '#f4d35e',
    coverImageUrl: coverMirrorUrl || parsed.cover?.url || '',
    coverBlurhash: parsed.cover?.blurhash || '',
    author: parsed.author,
    chapters: parsed.chapters,
    stats: parsed.stats,
    pages: parsed.pages.map((p) => ({
      pageNumber: p.pageNumber,
      english: p.english,
      farsi: p.farsi || '',
      type: p.type,
      meta: p.meta ? JSON.stringify(p.meta) : '{}',
    })),
  };

  const bundlePath = path.join(bundleDir, `${safeSlug}.bundle.json`);
  await fs.writeFile(bundlePath, JSON.stringify(bundle, null, 2), 'utf8');

  console.log('\n=== EXTRACTION SUMMARY ===');
  console.log(`Title        : ${parsed.title}${parsed.subtitle ? ` — ${parsed.subtitle}` : ''}`);
  console.log(`Author       : ${parsed.author.name}`);
  console.log(`Slug         : ${safeSlug}`);
  console.log(`Year / Lang  : ${parsed.publishedYear} / ${parsed.language}`);
  console.log(`Genres       : ${parsed.genres.join(', ')}`);
  console.log(`ISBN         : ${parsed.isbn || '-'}`);
  console.log(
    `Cover        : ${bundle.coverImageUrl || 'none'} (${parsed.cover?.width}x${parsed.cover?.height})`,
  );
  console.log(
    `Palette      : from=${bundle.coverFrom} to=${bundle.coverTo} accent=${bundle.coverAccent}`,
  );
  console.log(`Chapters     : ${parsed.chapters.length}`);
  console.log(`Pages        : ${parsed.totalPages} (${parsed.totalWords.toLocaleString()} words)`);
  console.log(`Stats        :`, parsed.stats);
  console.log(`Assets saved : ${(parsed.assets || []).length} files -> ${mediaDir}`);
  console.log(`Bundle saved : ${bundlePath}`);

  if (dryRun) {
    console.log('\n[import-epub] Dry-run complete (skipped DB write).');
    return;
  }

  // 3. Upsert into PostgreSQL directly via Prisma (stable upsert-by-key)
  try {
    await db.$connect();
  } catch (err) {
    console.warn(
      '\n[import-epub] PostgreSQL is not reachable right now — assets & bundle JSON are saved and ready for DB import as soon as DB starts.',
    );
    console.warn('Reason:', err instanceof Error ? err.message : String(err));
    process.exitCode = 2;
    return;
  }

  const authorSlug = parsed.author.slug || 'unknown-author';
  const authorRow = await db.author.upsert({
    where: { slug: authorSlug },
    update: { name: parsed.author.name },
    create: {
      slug: authorSlug,
      name: parsed.author.name,
      nameFa: parsed.author.nameFa || parsed.author.name,
      era: 'Modern',
      eraFa: 'معاصر',
    },
  });

  const bookRow = await db.$transaction(async (tx) => {
    const book = await tx.book.upsert({
      where: { slug: safeSlug },
      update: {
        title: parsed.title,
        authorId: authorRow.id,
        description: parsed.description,
        coverFrom: bundle.coverFrom,
        coverTo: bundle.coverTo,
        coverAccent: bundle.coverAccent,
        coverImageUrl: bundle.coverImageUrl,
        coverBlurhash: bundle.coverBlurhash,
        genres: JSON.stringify(bundle.genres),
        level: bundle.level,
        language: bundle.language,
        pageCount: bundle.pageCount,
        publishedYear: bundle.publishedYear,
        isPublished: true,
        allowDownload: true,
      },
      create: {
        slug: safeSlug,
        title: parsed.title,
        authorId: authorRow.id,
        description: parsed.description,
        coverFrom: bundle.coverFrom,
        coverTo: bundle.coverTo,
        coverAccent: bundle.coverAccent,
        coverImageUrl: bundle.coverImageUrl,
        coverBlurhash: bundle.coverBlurhash,
        genres: JSON.stringify(bundle.genres),
        level: bundle.level,
        language: bundle.language,
        pageCount: bundle.pageCount,
        publishedYear: bundle.publishedYear,
        isPublished: true,
        allowDownload: true,
      },
    });

    const chapterSlugs = parsed.chapters.map((c) => c.slug);
    await tx.chapter.deleteMany({
      where: { bookId: book.id, ...(chapterSlugs.length ? { slug: { notIn: chapterSlugs } } : {}) },
    });
    for (const ch of parsed.chapters) {
      await tx.chapter.upsert({
        where: { bookId_slug: { bookId: book.id, slug: ch.slug } },
        update: { title: ch.title, titleFa: ch.titleFa, order: ch.order, startPage: ch.startPage },
        create: {
          bookId: book.id,
          slug: ch.slug,
          title: ch.title,
          titleFa: ch.titleFa,
          order: ch.order,
          startPage: ch.startPage,
        },
      });
    }

    const pageNumbers = bundle.pages.map((p) => p.pageNumber);
    await tx.bookPage.deleteMany({
      where: {
        bookId: book.id,
        ...(pageNumbers.length ? { pageNumber: { notIn: pageNumbers } } : {}),
      },
    });
    for (const p of bundle.pages) {
      await tx.bookPage.upsert({
        where: { bookId_pageNumber: { bookId: book.id, pageNumber: p.pageNumber } },
        update: { english: p.english, farsi: p.farsi, type: p.type, meta: p.meta },
        create: {
          bookId: book.id,
          pageNumber: p.pageNumber,
          english: p.english,
          farsi: p.farsi,
          type: p.type,
          meta: p.meta,
        },
      });
    }
    return book;
  });

  console.log(
    `\n[import-epub] ✅ Saved book "${bookRow.title}" (id=${bookRow.id}, slug=${bookRow.slug}) into PostgreSQL!`,
  );
  console.log(`[import-epub] Reader URL: http://localhost:3000/books/read/${bookRow.slug}`);
  await db.$disconnect();
}

main().catch((err) => {
  console.error('[import-epub] FAILED:', err);
  process.exit(1);
});
