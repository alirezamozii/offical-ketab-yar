/**
 * Mirrors Prisma catalog rows (public site data) into the Payload CMS tables
 * (`payload` schema) so every book/author visible on the site is also visible
 * and editable in /admin.
 *
 * - Missing books/authors are created in Payload.
 * - Existing books are compared by actual content (metadata, genres, chapters,
 *   pages). If anything differs, the Payload row is updated from Prisma; if
 *   only stats changed (views/rating), stats are refreshed without touching
 *   pages. This keeps admin edits (which flow into Prisma via Payload hooks)
 *   safe while guaranteeing the admin never shows stale/missing site books.
 *
 * Writes directly with SQL instead of booting Payload's Local API so it can run
 * as part of the build (`scripts/auto-import-db.mjs`) without next/env.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const LEVELS = new Set(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']);
const PAGE_TYPES = new Set([
  'text',
  'heading',
  'image',
  'table',
  'list',
  'callout',
  'quote',
  'code',
  'footnote',
  'divider',
  'mixed',
]);
const ERAS = new Set(['Augustan', 'Romantic', 'Victorian', 'Edwardian', 'Modern', 'Postmodern']);

function resolveDbUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  try {
    const env = fs.readFileSync(path.resolve(process.cwd(), '.env'), 'utf8');
    const match = env.match(/^DATABASE_URL="?([^"\r\n]+)"?/m);
    return match?.[1] || '';
  } catch {
    return '';
  }
}

function parseJsonArray(value) {
  if (Array.isArray(value)) return value;
  if (typeof value !== 'string' || !value.trim()) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function newId() {
  return crypto.randomBytes(12).toString('hex');
}

async function ensurePayloadTables(client) {
  const res = await client.query(
    "SELECT to_regclass('payload.books') AS books, to_regclass('payload.books_pages') AS pages",
  );
  return Boolean(res.rows[0]?.books && res.rows[0]?.pages);
}

const MIME_BY_EXT = {
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
};

/**
 * Ensures the book's Prisma cover URL is backed by a Payload media row so the
 * admin list/form can display the same cover as the public site.
 */
async function ensureMediaForCover(client, book) {
  const raw = typeof book.coverImageUrl === 'string' ? book.coverImageUrl.trim() : '';
  if (!raw) return null;

  const publicDir = path.resolve(process.cwd(), 'public');
  const mediaDir = path.join(publicDir, 'media');
  let sourcePath = '';
  let filename = '';
  let url = '';

  if (raw.startsWith('/api/media/file/')) {
    filename = decodeURIComponent(raw.split('/').pop().split('?')[0]);
    const existing = await client.query(
      'SELECT id FROM payload.media WHERE filename = $1 ORDER BY id LIMIT 1',
      [filename],
    );
    if (existing.rows[0]) return existing.rows[0].id;
    sourcePath = path.join(mediaDir, filename);
    url = `/api/media/file/${encodeURIComponent(filename)}`;
  } else if (raw.startsWith('/')) {
    const cleanPath = raw.split('?')[0];
    sourcePath = path.join(publicDir, cleanPath.replace(/^\/+/, ''));
    if (!fs.existsSync(sourcePath)) return null;
    filename = path.basename(cleanPath);
    const existing = await client.query(
      'SELECT id FROM payload.media WHERE filename = $1 ORDER BY id LIMIT 1',
      [filename],
    );
    if (existing.rows[0]) return existing.rows[0].id;
    const dest = path.join(mediaDir, filename);
    if (!fs.existsSync(dest)) {
      fs.mkdirSync(mediaDir, { recursive: true });
      fs.copyFileSync(sourcePath, dest);
    }
    url = `/api/media/file/${encodeURIComponent(filename)}`;
  } else {
    return null;
  }

  if (!fs.existsSync(sourcePath)) return null;

  const ext = path.extname(filename).toLowerCase();
  let width = null;
  let height = null;
  let mime = MIME_BY_EXT[ext] || 'image/webp';
  try {
    const sharp = (await import('sharp')).default;
    const meta = await sharp(sourcePath).metadata();
    width = meta.width ?? null;
    height = meta.height ?? null;
    if (meta.format) mime = `image/${meta.format}`;
  } catch {
    // dimensions are optional for admin display
  }

  let filesize = null;
  try {
    filesize = fs.statSync(sourcePath).size;
  } catch {
    filesize = null;
  }

  const inserted = await client.query(
    `INSERT INTO payload.media
      (alt, blurhash, updated_at, created_at, url, filename, mime_type, filesize,
       width, height, focal_x, focal_y)
     VALUES ($1,$2,now(),now(),$3,$4,$5,$6,$7,$8,50,50)
     RETURNING id`,
    [
      book.title || filename,
      book.coverBlurhash || '',
      url,
      filename,
      mime,
      filesize,
      width,
      height,
    ],
  );
  return inserted.rows[0].id;
}

async function getPagesSignature(client, sql, id) {
  const res = await client.query(sql, [id]);
  return `${res.rows[0]?.n ?? 0}:${res.rows[0]?.h ?? ''}`;
}

async function getChaptersSignature(client, sql, id) {
  const res = await client.query(sql, [id]);
  return `${res.rows[0]?.n ?? 0}:${res.rows[0]?.h ?? ''}`;
}

const PRISMA_PAGES_SIG = `
  SELECT count(*)::int AS n,
         md5(coalesce(string_agg(
           concat_ws('|', "pageNumber"::text, md5(coalesce(english, '')),
             md5(coalesce(farsi, '')), coalesce(type, ''), md5(coalesce(meta, ''))),
           E'\n' ORDER BY "pageNumber"), '')) AS h
  FROM public."BookPage" WHERE "bookId" = $1`;

const PAYLOAD_PAGES_SIG = `
  SELECT count(*)::int AS n,
         md5(coalesce(string_agg(
           concat_ws('|', page_number::text, md5(coalesce(english, '')),
             md5(coalesce(farsi, '')), coalesce(type::text, ''), md5(coalesce(meta, ''))),
           E'\n' ORDER BY page_number), '')) AS h
  FROM payload.books_pages WHERE _parent_id = $1`;

const PRISMA_CHAPTERS_SIG = `
  SELECT count(*)::int AS n,
         md5(coalesce(string_agg(
           concat_ws('|', coalesce(title, ''), coalesce("titleFa", ''),
             coalesce(slug, ''), coalesce("order"::text, ''), coalesce("startPage"::text, '')),
           E'\n' ORDER BY "order", slug), '')) AS h
  FROM public."Chapter" WHERE "bookId" = $1`;

const PAYLOAD_CHAPTERS_SIG = `
  SELECT count(*)::int AS n,
         md5(coalesce(string_agg(
           concat_ws('|', coalesce(title, ''), coalesce(title_fa, ''),
             coalesce(slug, ''), coalesce("order"::text, ''), coalesce(start_page::text, '')),
           E'\n' ORDER BY "order", slug), '')) AS h
  FROM payload.books_chapters WHERE _parent_id = $1`;

export async function syncPrismaCatalogToPayload(options = {}) {
  const connectionString = options.connectionString || resolveDbUrl();
  if (!connectionString || connectionString.includes('dummy')) {
    console.log('[prisma->payload] No live DATABASE_URL set, skipping.');
    return { skipped: true, authorsCreated: 0, booksCreated: 0, booksUpdated: 0 };
  }

  const client = new pg.Client({ connectionString });
  await client.connect();
  const stats = { skipped: false, authorsCreated: 0, booksCreated: 0, booksUpdated: 0 };

  try {
    if (!(await ensurePayloadTables(client))) {
      console.log('[prisma->payload] Payload tables not found yet, skipping.');
      stats.skipped = true;
      return stats;
    }

    const payloadAuthors = await client.query('SELECT id, slug, name FROM payload.authors');
    const authorIdBySlug = new Map();
    const authorIdByName = new Map();
    for (const row of payloadAuthors.rows) {
      if (row.slug) authorIdBySlug.set(row.slug, row.id);
      if (row.name) authorIdByName.set(row.name, row.id);
    }

    const prismaAuthors = await client.query('SELECT * FROM public."Author" ORDER BY slug ASC');
    for (const author of prismaAuthors.rows) {
      const slug = author.slug || author.name;
      if (authorIdBySlug.has(slug) || authorIdByName.has(author.name)) continue;
      const era = ERAS.has(author.era || '') ? author.era : 'Modern';
      const inserted = await client.query(
        `INSERT INTO payload.authors
          (name, name_fa, slug, bio, bio_fa, birth_year, death_year, nationality, nationality_fa,
           era, era_fa, featured, biography, biography_fa, website, wikipedia, updated_at, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::payload.enum_authors_era,$11,$12,$13,$14,$15,$16,now(),now())
         RETURNING id`,
        [
          author.name || 'Unknown Author',
          author.nameFa || '',
          slug,
          author.bio || '',
          author.bioFa || '',
          author.birthYear ?? null,
          author.deathYear ?? null,
          author.nationality || '',
          author.nationalityFa || '',
          era,
          author.eraFa || '',
          Boolean(author.featured),
          author.biography || '',
          author.biographyFa || '',
          author.website || '',
          author.wikipedia || '',
        ],
      );
      const id = inserted.rows[0].id;
      authorIdBySlug.set(slug, id);
      authorIdByName.set(author.name, id);
      stats.authorsCreated++;

      const authorTexts = [
        ...parseJsonArray(author.notableWorks).map((text) => ({ path: 'notableWorks', text })),
        ...parseJsonArray(author.tags).map((text) => ({ path: 'tags', text })),
      ].filter((t) => typeof t.text === 'string' && t.text);
      for (let i = 0; i < authorTexts.length; i++) {
        await client.query(
          'INSERT INTO payload.authors_texts ("order", parent_id, path, text) VALUES ($1,$2,$3,$4)',
          [i + 1, id, authorTexts[i].path, authorTexts[i].text],
        );
      }
    }

    const prismaBooks = await client.query(
      `SELECT b.*, a.slug AS author_slug, a.name AS author_name
       FROM public."Book" b
       LEFT JOIN public."Author" a ON a.id = b."authorId"
       ORDER BY b."createdAt" ASC`,
    );

    for (const book of prismaBooks.rows) {
      const existing = await client.query(
        'SELECT * FROM payload.books WHERE slug = $1 LIMIT 1',
        [book.slug],
      );
      const existingRow = existing.rows[0] || null;
      const prismaUpdatedAt = book.updatedAt ? new Date(book.updatedAt) : new Date();
      const level = LEVELS.has(book.level) ? book.level : 'B1';
      const genres = parseJsonArray(book.genres).filter((g) => typeof g === 'string' && g);
      const coverId = await ensureMediaForCover(client, book);

      let contentSame = false;
      if (existingRow) {
        const prismaGenres = genres;
        const payloadGenresRes = await client.query(
          'SELECT text FROM payload.books_texts WHERE parent_id = $1 AND path = $2 ORDER BY "order"',
          [existingRow.id, 'genres'],
        );
        const payloadGenres = payloadGenresRes.rows.map((r) => r.text);
        const metaSame =
          (existingRow.title || '') === (book.title || '') &&
          (existingRow.description || '') === (book.description || '') &&
          existingRow.level === level &&
          Number(existingRow.page_count) === (Number(book.pageCount) || 0) &&
          Number(existingRow.published_year ?? 1900) === Number(book.publishedYear ?? 1900) &&
          (existingRow.cover_from || '') === (book.coverFrom || '') &&
          (existingRow.cover_to || '') === (book.coverTo || '') &&
          (existingRow.cover_accent || '') === (book.coverAccent || '') &&
          Boolean(existingRow.is_published) === (book.isPublished !== false) &&
          Boolean(existingRow.is_premium) === Boolean(book.isPremium) &&
          Boolean(existingRow.allow_download) === (book.allowDownload !== false) &&
          JSON.stringify(payloadGenres) === JSON.stringify(prismaGenres);

        if (metaSame) {
          const pPages = await getPagesSignature(client, PRISMA_PAGES_SIG, book.id);
          const yPages = await getPagesSignature(client, PAYLOAD_PAGES_SIG, existingRow.id);
          const pChapters = await getChaptersSignature(client, PRISMA_CHAPTERS_SIG, book.id);
          const yChapters = await getChaptersSignature(client, PAYLOAD_CHAPTERS_SIG, existingRow.id);
          contentSame = pPages === yPages && pChapters === yChapters;
        }
      }

      if (existingRow && contentSame) {
        // Keep cover + read-only stats fresh without rewriting pages/content.
        const existingCoverId = existingRow.cover_image_id ?? null;
        const nextCoverId = coverId ?? existingCoverId;
        await client.query(
          `UPDATE payload.books
           SET cover_image_id = $1, view_count = $2, rating = $3, review_count = $4
           WHERE id = $5`,
          [
            nextCoverId,
            Number(book.viewCount) || 0,
            Number(book.rating) || 0,
            Number(book.reviewCount) || 0,
            existingRow.id,
          ],
        );
        continue;
      }

      // Never overwrite newer admin edits in Payload with older Prisma data.
      if (existingRow && existingRow.updated_at) {
        const payloadUpdatedAt = new Date(existingRow.updated_at);
        if (payloadUpdatedAt.getTime() > prismaUpdatedAt.getTime()) {
          console.log(
            `[prisma->payload] Skipping ${book.slug}: Payload row (${payloadUpdatedAt.toISOString()}) is newer than Prisma (${prismaUpdatedAt.toISOString()}).`,
          );
          continue;
        }
      }

      let authorId =
        authorIdBySlug.get(book.author_slug || '') || authorIdByName.get(book.author_name || '');
      if (!authorId) {
        const anyAuthor = await client.query('SELECT id FROM payload.authors ORDER BY id LIMIT 1');
        authorId = anyAuthor.rows[0]?.id;
      }
      if (!authorId) {
        console.warn(`[prisma->payload] No Payload author for book ${book.slug}, skipping.`);
        continue;
      }

      const params = [
        book.title || 'Untitled',
        book.slug,
        authorId,
        book.description || '',
        level,
        Number(book.pageCount) || 0,
        book.publishedYear ?? 1900,
        book.coverFrom || '#b8956a',
        book.coverTo || '#6d523a',
        book.coverAccent || '#f4d35e',
        book.isPublished !== false,
        Boolean(book.isPremium),
        book.allowDownload !== false,
        Number(book.viewCount) || 0,
        Number(book.rating) || 0,
        Number(book.reviewCount) || 0,
        prismaUpdatedAt,
      ];

      let bookId;
      if (existingRow) {
        await client.query(
          `UPDATE payload.books SET
             title=$1, slug=$2, author_id=$3, description=$4, level=$5::payload.enum_books_level,
             page_count=$6, published_year=$7, cover_from=$8, cover_to=$9, cover_accent=$10,
             is_published=$11, is_premium=$12, allow_download=$13, view_count=$14,
             rating=$15, review_count=$16, updated_at=$17, cover_image_id=$19
           WHERE id=$18`,
          [...params, existingRow.id, coverId ?? existingRow.cover_image_id ?? null],
        );
        bookId = existingRow.id;
        stats.booksUpdated++;
      } else {
        const createdAt = book.createdAt ? new Date(book.createdAt) : prismaUpdatedAt;
        const inserted = await client.query(
          `INSERT INTO payload.books
            (title, slug, author_id, description, level, page_count, published_year,
             cover_from, cover_to, cover_accent, is_published, is_premium, allow_download,
             view_count, rating, review_count, updated_at, created_at, cover_image_id)
           VALUES ($1,$2,$3,$4,$5::payload.enum_books_level,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
           RETURNING id`,
          [...params, createdAt, coverId ?? null],
        );
        bookId = inserted.rows[0].id;
        stats.booksCreated++;
      }

      // Replace array fields for this book.
      await client.query('DELETE FROM payload.books_pages WHERE _parent_id = $1', [bookId]);
      await client.query('DELETE FROM payload.books_chapters WHERE _parent_id = $1', [bookId]);
      await client.query('DELETE FROM payload.books_texts WHERE parent_id = $1 AND path = $2', [
        bookId,
        'genres',
      ]);

      for (let i = 0; i < genres.length; i++) {
        await client.query(
          'INSERT INTO payload.books_texts ("order", parent_id, path, text) VALUES ($1,$2,$3,$4)',
          [i + 1, bookId, 'genres', genres[i]],
        );
      }

      const chapters = await client.query(
        'SELECT * FROM public."Chapter" WHERE "bookId" = $1 ORDER BY "order" ASC',
        [book.id],
      );
      for (let i = 0; i < chapters.rows.length; i++) {
        const c = chapters.rows[i];
        await client.query(
          `INSERT INTO payload.books_chapters
            (_order, _parent_id, id, title, title_fa, slug, "order", start_page)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [
            i + 1,
            bookId,
            newId(),
            c.title || '',
            c.titleFa || '',
            c.slug || `chapter-${i + 1}`,
            c.order ?? i + 1,
            c.startPage ?? 1,
          ],
        );
      }

      const pages = await client.query(
        'SELECT * FROM public."BookPage" WHERE "bookId" = $1 ORDER BY "pageNumber" ASC',
        [book.id],
      );
      for (let i = 0; i < pages.rows.length; i++) {
        const p = pages.rows[i];
        const pageType = PAGE_TYPES.has(p.type || '') ? p.type : 'text';
        await client.query(
          `INSERT INTO payload.books_pages
            (_order, _parent_id, id, page_number, english, farsi, type, meta)
           VALUES ($1,$2,$3,$4,$5,$6,$7::payload.enum_books_pages_type,$8)`,
          [
            i + 1,
            bookId,
            newId(),
            p.pageNumber ?? i + 1,
            p.english || '',
            p.farsi || '',
            pageType,
            typeof p.meta === 'string' ? p.meta : JSON.stringify(p.meta || {}),
          ],
        );
      }
    }

    console.log(
      `[prisma->payload] Sync complete: +${stats.authorsCreated} authors, +${stats.booksCreated} books, ${stats.booksUpdated} books updated.`,
    );
    return stats;
  } finally {
    await client.end();
  }
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) ===
    path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
if (isMain) {
  syncPrismaCatalogToPayload().catch((err) => {
    console.error('[prisma->payload] Sync failed:', err?.message || err);
    process.exit(1);
  });
}
