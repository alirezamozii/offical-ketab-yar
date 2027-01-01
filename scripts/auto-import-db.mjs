import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const sqlPath = path.resolve(process.cwd(), 'prisma', 'books-export.sql');
const jsonPath = path.resolve(process.cwd(), 'prisma', 'books-export.json');
const dbUrl = process.env.DATABASE_URL || '';

if (!fs.existsSync(sqlPath) && !fs.existsSync(jsonPath)) {
  console.log('[auto-db] No catalog export found, skipping.');
  process.exit(0);
}

if (!dbUrl || dbUrl.includes('dummy') || !dbUrl.startsWith('postgres')) {
  console.log('[auto-db] No live PostgreSQL DATABASE_URL set, skipping auto-import.');
  process.exit(0);
}

function hasPsql() {
  try {
    execSync('psql --version', { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

/**
 * Portable catalog sync that only adds what is missing:
 *  - missing authors / books are created
 *  - missing pages for an existing book are inserted
 * Existing rows are never overwritten, so admin edits stay intact.
 * Works on hosts without the `psql` binary (e.g. Vercel).
 */
async function importCatalogFromJson() {
  if (!fs.existsSync(jsonPath)) return;
  const { PrismaClient } = await import('@prisma/client');
  const prisma = new PrismaClient();
  try {
    const payload = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    const authors = payload.authors || [];
    const books = payload.books || [];

    let addedAuthors = 0;
    for (const a of authors) {
      const existing = await prisma.author.findUnique({ where: { slug: a.slug } });
      if (existing) continue;
      const { id: _id, ...data } = a;
      await prisma.author.create({ data });
      addedAuthors++;
    }

    let addedBooks = 0;
    let addedPages = 0;
    for (const b of books) {
      const { id: _id, author, authorId: _authorId, pages = [], ...bookData } = b;
      const authorSlug = author?.slug;
      const existing = await prisma.book.findUnique({
        where: { slug: b.slug },
        include: { pages: { select: { pageNumber: true } } },
      });

      if (!existing) {
        const savedBook = await prisma.book.create({
          data: {
            ...bookData,
            ...(authorSlug ? { author: { connect: { slug: authorSlug } } } : {}),
          },
        });
        for (const p of pages) {
          const { id: _pid, bookId: _bid, ...pageData } = p;
          await prisma.bookPage.create({
            data: { ...pageData, bookId: savedBook.id },
          });
          addedPages++;
        }
        addedBooks++;
        continue;
      }

      const existingPageNumbers = new Set(existing.pages.map((p) => p.pageNumber));
      for (const p of pages) {
        if (existingPageNumbers.has(p.pageNumber)) continue;
        const { id: _pid, bookId: _bid, ...pageData } = p;
        await prisma.bookPage.upsert({
          where: {
            bookId_pageNumber: {
              bookId: existing.id,
              pageNumber: p.pageNumber,
            },
          },
          update: {},
          create: { ...pageData, bookId: existing.id },
        });
        addedPages++;
      }
    }

    console.log(
      `[auto-db] Catalog sync complete: +${addedAuthors} authors, +${addedBooks} books, +${addedPages} pages.`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

async function main() {
  // 1. On an empty database with psql available, restore the full SQL dump
  //    (includes CMS data, achievements, quotes, etc.).
  if (fs.existsSync(sqlPath) && hasPsql()) {
    try {
      const countRaw = execSync(
        `psql "${dbUrl}" -tAc "SELECT COUNT(*) FROM \\"Book\\";"`,
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
      ).trim();
      const count = Number.parseInt(countRaw, 10);
      if (Number.isFinite(count) && count === 0) {
        console.log('[auto-db] Database is empty - importing prisma/books-export.sql...');
        execSync(`psql "${dbUrl}" -v ON_ERROR_STOP=0 -f "${sqlPath}"`, { stdio: 'inherit' });
        console.log('[auto-db] Database import complete.');
        return;
      }
    } catch (err) {
      console.warn('[auto-db] SQL import skipped:', err?.message || err);
    }
  }

  // 2. Always make sure the catalog (including newly added books such as
  //    Hamlet) is present in the target database.
  try {
    await importCatalogFromJson();
  } catch (err) {
    console.warn(
      '[auto-db] JSON catalog sync skipped (DB not reachable or schema not ready):',
      err?.message || err,
    );
  }

  // 3. Mirror the Prisma catalog into Payload CMS tables so books present on
  //    the public site (e.g. newly imported catalog entries) also appear in /admin.
  try {
    const { syncPrismaCatalogToPayload } = await import('./sync-prisma-to-payload-db.mjs');
    await syncPrismaCatalogToPayload();
  } catch (err) {
    console.warn(
      '[auto-db] Prisma -> Payload sync skipped (Payload tables not ready):',
      err?.message || err,
    );
  }
}

main().catch((err) => {
  console.warn('[auto-db] Auto-import failed:', err?.message || err);
});
