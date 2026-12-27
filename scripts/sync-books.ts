/**
 * scripts/sync-books.ts — Export / Import Bookzi catalog (Authors, Books, Pages)
 *
 * Usage:
 *   npm run db:export                       # Export local DB -> prisma/books-export.json
 *   npm run db:import                       # Import prisma/books-export.json -> DATABASE_URL
 *   DATABASE_URL="postgres://..." npm run db:import   # Import into Vercel / remote DB
 */

import fs from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const EXPORT_PATH = path.resolve(process.cwd(), 'prisma', 'books-export.json');
const mode = process.argv[2] || 'export';

async function exportCatalog() {
  console.log('📦 Exporting catalog from DATABASE_URL...');
  const authors = await prisma.author.findMany({ orderBy: { slug: 'asc' } });
  const books = await prisma.book.findMany({
    orderBy: { slug: 'asc' },
    include: {
      author: { select: { slug: true } },
      pages: { orderBy: { pageNumber: 'asc' } },
    },
  });

  const payload = {
    exportedAt: new Date().toISOString(),
    authors,
    books,
  };

  fs.mkdirSync(path.dirname(EXPORT_PATH), { recursive: true });
  fs.writeFileSync(EXPORT_PATH, JSON.stringify(payload, null, 2), 'utf8');
  console.log(`✅ Exported ${authors.length} authors and ${books.length} books -> ${EXPORT_PATH}`);
}

async function importCatalog() {
  if (!fs.existsSync(EXPORT_PATH)) {
    throw new Error(`Export file not found: ${EXPORT_PATH}. Run "npm run db:export" first.`);
  }
  console.log(`📥 Importing catalog from ${EXPORT_PATH}...`);
  const payload = JSON.parse(fs.readFileSync(EXPORT_PATH, 'utf8'));
  const authors = payload.authors || [];
  const books = payload.books || [];

  for (const a of authors) {
    const { id: _id, ...data } = a;
    await prisma.author.upsert({
      where: { slug: a.slug },
      update: data,
      create: data,
    });
  }
  console.log(`  ✓ Upserted ${authors.length} authors`);

  let pagesCount = 0;
  for (const b of books) {
    const { id: _id, author, authorId: _authorId, pages = [], ...bookData } = b;
    const authorSlug = author?.slug;
    const savedBook = await prisma.book.upsert({
      where: { slug: b.slug },
      update: {
        ...bookData,
        ...(authorSlug ? { author: { connect: { slug: authorSlug } } } : {}),
      },
      create: {
        ...bookData,
        ...(authorSlug ? { author: { connect: { slug: authorSlug } } } : {}),
      },
    });

    for (const p of pages) {
      const { id: _pid, bookId: _bid, ...pageData } = p;
      await prisma.bookPage.upsert({
        where: {
          bookId_pageNumber: {
            bookId: savedBook.id,
            pageNumber: p.pageNumber,
          },
        },
        update: pageData,
        create: {
          ...pageData,
          bookId: savedBook.id,
        },
      });
      pagesCount++;
    }
  }
  console.log(`✅ Imported ${books.length} books and ${pagesCount} pages.`);
}

async function main() {
  if (mode === 'export') {
    await exportCatalog();
  } else if (mode === 'import') {
    await importCatalog();
  } else {
    throw new Error(`Unknown mode "${mode}". Use "export" or "import".`);
  }
}

main()
  .catch((err) => {
    console.error('❌ Sync failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
