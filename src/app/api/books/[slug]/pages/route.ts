/**
 * /api/books/[slug]/pages — public, chunked page fetcher for the reader
 *
 * Query params:
 *   from  — 1-indexed start page (default 1)
 *   to    — 1-indexed end page (default from + 19, i.e. 20-page chunks)
 *
 * Returns:
 *   { ok, pages: [{pageNumber, english, farsi, type, meta}], total, book: {title, author, ...} }
 *
 * This enables "YouTube-style" progressive loading: the reader fetches the
 * first 20 pages immediately, then fetches the next 20 as the user
 * approaches the end of the buffer.
 */

import { NextRequest, NextResponse } from 'next/server';
import { db, isDbOffline } from '@/lib/db';
import { SEED_BOOKS } from '@/lib/data/seed-data';
import { parsePageMeta } from '@/lib/reader/page-meta';
import { slugify } from '@/lib/utils';

const CHUNK_SIZE = 20;
// H-12: hard upper cap on a single chunk so a malicious or buggy client
// can't blow up memory / dump the entire book via `?from=1&to=999999`.
const MAX_CHUNK = 100;

// Short-lived in-process cache for fast repeated jumps & adjacent prefetching
const MINIMAL_CACHE_TTL_MS = 1000 * 60 * 5;
const MINIMAL_CACHE_MAX = 200;
const minimalChunkCache = new Map<
  string,
  { at: number; pages: Array<{ pageNumber: number; english: string; farsi: string; type: string; meta: ReturnType<typeof parsePageMeta> | null }> }
>();

export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const url = new URL(req.url);
    const parsedFrom = Number(url.searchParams.get('from') || '1');
    const parsedTo = Number(url.searchParams.get('to') || '0');
    const minimal = url.searchParams.get('minimal') === '1';
    const from = Number.isFinite(parsedFrom) ? Math.max(1, Math.floor(parsedFrom)) : 1;
    const rawTo = Number.isFinite(parsedTo) && parsedTo > 0 ? Math.floor(parsedTo) : 0;
    const baseTo = rawTo > 0 ? rawTo : from + CHUNK_SIZE - 1;
    const to = Math.min(baseTo, from + MAX_CHUNK - 1);

    if (isDbOffline()) {
      return getSeedPagesResponse(slug, from, to);
    }

    // Ultra-fast reader paging path (`?minimal=1`): skips author/chapters/count queries!
    if (minimal) {
      const mKey = `${slug}:${from}:${to}`;
      const hit = minimalChunkCache.get(mKey);
      if (hit && Date.now() - hit.at < MINIMAL_CACHE_TTL_MS) {
        return NextResponse.json(
          { ok: true, pages: hit.pages, from, to },
          {
            headers: {
              'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800',
            },
          },
        );
      }

      const pages = await db.bookPage.findMany({
        where: {
          book: { slug, isPublished: true },
          pageNumber: { gte: from, lte: to },
        },
        orderBy: { pageNumber: 'asc' },
        select: {
          pageNumber: true,
          english: true,
          farsi: true,
          type: true,
          meta: true,
        },
      });
      const formatted = pages.map((p) => ({
        pageNumber: p.pageNumber,
        english: p.english,
        farsi: p.farsi,
        type: p.type,
        meta: parsePageMeta(p.meta) ?? null,
      }));
      if (minimalChunkCache.size >= MINIMAL_CACHE_MAX) {
        const oldest = minimalChunkCache.keys().next().value;
        if (oldest !== undefined) minimalChunkCache.delete(oldest);
      }
      if (formatted.length > 0) {
        minimalChunkCache.set(mKey, { at: Date.now(), pages: formatted });
      }
      return NextResponse.json(
        { ok: true, pages: formatted, from, to },
        {
          headers: {
            'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800',
          },
        },
      );
    }

    const book = await db.book.findUnique({
      where: { slug },
      select: {
        id: true,
        slug: true,
        title: true,
        level: true,
        pageCount: true,
        coverImageUrl: true,
        coverBlurhash: true,
        isPublished: true,
        allowDownload: true,
        author: { select: { name: true, nameFa: true, slug: true } },
        chapters: {
          orderBy: { order: 'asc' },
          select: {
            id: true,
            title: true,
            titleFa: true,
            slug: true,
            order: true,
            startPage: true,
          },
        },
      },
    });

    if (!book || !book.isPublished) {
      return NextResponse.json({ error: 'Book not found' }, { status: 404 });
    }

    const [pages, total] = await Promise.all([
      db.bookPage.findMany({
        where: { bookId: book.id, pageNumber: { gte: from, lte: to } },
        orderBy: { pageNumber: 'asc' },
        select: {
          pageNumber: true,
          english: true,
          farsi: true,
          type: true,
          meta: true,
        },
      }),
      db.bookPage.count({ where: { bookId: book.id } }),
    ]);

    return NextResponse.json(
      {
        ok: true,
        book: {
          slug: book.slug,
          title: book.title,
          author: book.author.name,
          authorNameFa: book.author.nameFa,
          authorSlug: book.author.slug,
          level: book.level,
          pageCount: book.pageCount || total,
          coverImageUrl: book.coverImageUrl,
          coverBlurhash: book.coverBlurhash,
          allowDownload: book.allowDownload,
          chapters: book.chapters,
        },
        pages: pages.map((p) => ({
          pageNumber: p.pageNumber,
          english: p.english,
          farsi: p.farsi,
          type: p.type,
          meta: parsePageMeta(p.meta) ?? null,
        })),
        total,
        from,
        to,
        hasMore: to < total,
      },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
        },
      },
    );
  } catch (err) {
    console.warn('[/api/books/[slug]/pages] DB query failed, trying seed fallback:', err);
    const { slug } = await params;
    const url = new URL(req.url);
    const parsedFrom = Number(url.searchParams.get('from') || '1');
    const parsedTo = Number(url.searchParams.get('to') || '0');
    const from = Number.isFinite(parsedFrom) ? Math.max(1, Math.floor(parsedFrom)) : 1;
    const rawTo = Number.isFinite(parsedTo) && parsedTo > 0 ? Math.floor(parsedTo) : 0;
    const baseTo = rawTo > 0 ? rawTo : from + CHUNK_SIZE - 1;
    const to = Math.min(baseTo, from + MAX_CHUNK - 1);
    return getSeedPagesResponse(slug, from, to);
  }
}

function getSeedPagesResponse(slug: string, from: number, to: number) {
  const seed = SEED_BOOKS.find((b) => b.slug === slug);
  if (!seed) {
    return NextResponse.json({ error: 'Book not found' }, { status: 404 });
  }
  const total = seed.pages.length;
  const slice = seed.pages.slice(from - 1, to);
  return NextResponse.json(
    {
      ok: true,
      book: {
        slug: seed.slug,
        title: seed.title,
        author: seed.author,
        authorNameFa: seed.authorFa ?? '',
        authorSlug: slugify(seed.author),
        level: seed.level,
        pageCount: total,
        coverImageUrl: seed.coverImageUrl ?? '',
        coverBlurhash: seed.coverBlurhash ?? '',
        allowDownload: true,
        chapters: (seed.chapters ?? []).map((ch, idx) => ({
          id: `${seed.slug}-ch-${ch.order}`,
          title: ch.title,
          titleFa: ch.titleFa,
          slug: `chapter-${ch.order}`,
          order: ch.order,
          startPage: Math.min(total, idx * 10 + 1),
        })),
      },
      pages: slice.map((p, idx) => ({
        pageNumber: from + idx,
        english: p.english,
        farsi: p.farsi,
        type: p.type ?? 'text',
        meta: null,
      })),
      total,
      from,
      to,
      hasMore: to < total,
    },
    { headers: { 'x-db-fallback': 'true' } },
  );
}
