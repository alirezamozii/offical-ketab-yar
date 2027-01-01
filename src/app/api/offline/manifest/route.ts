import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { db, isDbOffline, safeQuery } from '@/lib/db';
import { aggregateGenresFromBooks, type GenreInfo } from '@/lib/genres';
import { parseGenres } from '@/lib/books-query';
import { SEED_BOOKS } from '@/lib/data/seed-data';
import { seedToListItem, type BookListItem } from '@/lib/data';
import { slugify } from '@/lib/utils';
import type {
  OfflineManifest,
  OfflineManifestAuthor,
  OfflineManifestBlogPost,
  OfflineManifestBook,
} from '@/lib/offline-manifest';

export const dynamic = 'force-dynamic';

function sha16(value: string): string {
  return createHash('sha1').update(value).digest('hex').slice(0, 16);
}

const BOOK_SELECT = {
  id: true,
  slug: true,
  title: true,
  description: true,
  coverFrom: true,
  coverTo: true,
  coverAccent: true,
  coverImage: true,
  coverImageUrl: true,
  coverBlurhash: true,
  genres: true,
  level: true,
  rating: true,
  reviewCount: true,
  viewCount: true,
  pageCount: true,
  isPremium: true,
  isPublished: true,
  publishedYear: true,
  allowDownload: true,
  updatedAt: true,
  author: {
    select: {
      id: true,
      name: true,
      nameFa: true,
      slug: true,
      photoUrl: true,
    },
  },
} as const;

function buildBookRevision(book: {
  updatedAt: Date;
  pageCount: number;
  coverImageUrl: string;
  coverImage: string | null;
  genres: string;
  author?: { name?: string | null; photoUrl?: string | null } | null;
}): string {
  return sha16(
    [
      book.updatedAt?.toISOString?.() ?? '',
      book.pageCount ?? 0,
      book.coverImageUrl ?? '',
      book.coverImage ?? '',
      book.genres ?? '',
      book.author?.name ?? '',
      book.author?.photoUrl ?? '',
    ].join('|'),
  );
}

function seedManifestBooks(): OfflineManifestBook[] {
  return SEED_BOOKS.map((seed) => {
    const item = seedToListItem(seed);
    const authorSlug = slugify(item.author || 'author');
    return {
      ...item,
      authorSlug,
      authorPhotoUrl: '',
      updatedAt: new Date(0).toISOString(),
      revision: sha16(
        ['seed', item.slug, item.pageCount, item.coverImageUrl ?? '', item.genres.join(',')].join('|'),
      ),
    };
  });
}

/**
 * GET /api/offline/manifest
 *
 * Lightweight machine-readable catalog used by the client-side offline
 * package manager to download and delta-sync every book + image + route.
 * Always dynamic and `no-store` so reconnect syncs see fresh revisions.
 */
export async function GET() {
  try {
    let rows: Awaited<ReturnType<typeof queryBooks>> | null = null;
    try {
      rows = await queryBooks();
    } catch (err) {
      console.warn('[/api/offline/manifest] book query failed, falling back:', err);
      rows = null;
    }

    let books: OfflineManifestBook[];
    if (rows && (rows.length > 0 || !isDbOffline())) {
      books = rows.map((b) => {
        const authorPhotoUrl = b.author?.photoUrl || '';
        const authorSlug = b.author?.slug || slugify(b.author?.name || 'author');
        const item: BookListItem = {
          id: b.id,
          slug: b.slug,
          title: b.title,
          author: b.author?.name ?? '',
          authorId: b.author?.id ?? undefined,
          authorSlug,
          authorNameFa: b.author?.nameFa ?? undefined,
          authorPhotoUrl,
          description: b.description || '',
          coverFrom: b.coverFrom || '#b8956a',
          coverTo: b.coverTo || '#6d523a',
          coverAccent: b.coverAccent || '#f4d35e',
          coverImage: b.coverImage ?? null,
          coverImageUrl: b.coverImageUrl ?? '',
          coverBlurhash: b.coverBlurhash ?? '',
          genres: parseGenres(b.genres),
          level: b.level,
          rating: b.rating ?? 0,
          reviewCount: b.reviewCount ?? 0,
          viewCount: b.viewCount ?? 0,
          pageCount: b.pageCount ?? 0,
          isPremium: !!b.isPremium,
          isPublished: b.isPublished ?? true,
          publishedYear: b.publishedYear ?? 1900,
          allowDownload: b.allowDownload ?? true,
        };
        return {
          ...item,
          authorPhotoUrl,
          authorSlug,
          updatedAt: b.updatedAt?.toISOString?.() ?? new Date(0).toISOString(),
          revision: buildBookRevision({
            updatedAt: b.updatedAt ?? new Date(0),
            pageCount: b.pageCount ?? 0,
            coverImageUrl: b.coverImageUrl ?? '',
            coverImage: b.coverImage ?? null,
            genres: b.genres ?? '',
            author: b.author,
          }),
        };
      });
    } else {
      books = seedManifestBooks();
    }

    // Derive the author directory from the books so every author page linked
    // from the library has a cached route + photo.
    const authorMap = new Map<string, OfflineManifestAuthor>();
    for (const book of books) {
      const slug = book.authorSlug || slugify(book.author || 'author');
      const existing = authorMap.get(slug);
      if (existing) {
        existing.bookCount += 1;
        if (!existing.photoUrl && book.authorPhotoUrl) existing.photoUrl = book.authorPhotoUrl;
        if (!existing.nameFa && book.authorNameFa) existing.nameFa = book.authorNameFa;
      } else {
        authorMap.set(slug, {
          slug,
          name: book.author || slug,
          nameFa: book.authorNameFa || '',
          photoUrl: book.authorPhotoUrl || '',
          bookCount: 1,
        });
      }
    }
    const authors = [...authorMap.values()];

    const genres: GenreInfo[] = aggregateGenresFromBooks(
      books.map((b) => ({ genres: b.genres, viewCount: b.viewCount })),
      'count',
    );

    let blogRows: Array<{
      slug: string;
      title: string;
      coverUrl: string | null;
      updatedAt: Date;
      author?: { image?: string | null; name?: string | null } | null;
    }> = [];
    try {
      const safeBlog = await safeQuery(
        () =>
          db.blogPost.findMany({
            where: { published: true },
            orderBy: { publishedAt: 'desc' },
            take: 200,
            select: {
              slug: true,
              title: true,
              coverUrl: true,
              updatedAt: true,
              author: { select: { image: true, name: true } },
            },
          }),
        [],
        3000,
      );
      blogRows = Array.isArray(safeBlog) ? safeBlog : [];
    } catch {
      blogRows = [];
    }

    const blog: OfflineManifestBlogPost[] = blogRows.map((post) => ({
      slug: post.slug,
      title: post.title,
      updatedAt: post.updatedAt?.toISOString?.() ?? new Date(0).toISOString(),
      coverUrl: post.coverUrl || '',
      authorImage: post.author?.image || '',
    }));

    const images = new Set<string>();
    for (const book of books) {
      images.add(`/api/books/${encodeURIComponent(book.slug)}/cover`);
      if (book.coverImageUrl) images.add(book.coverImageUrl);
      if (book.coverImage) images.add(book.coverImage);
      if (book.authorPhotoUrl) images.add(book.authorPhotoUrl);
    }
    for (const post of blog) {
      if (post.coverUrl) images.add(post.coverUrl);
      if (post.authorImage) images.add(post.authorImage);
    }

    const revision = sha16(
      JSON.stringify({
        books: books.map((b) => [b.slug, b.revision]),
        authors: authors.map((a) => [a.slug, a.name, a.photoUrl]),
        genres: genres.map((g) => [g.name, g.count, g.views]),
        blog: blog.map((p) => [p.slug, p.updatedAt, p.coverUrl, p.authorImage]),
      }),
    );

    const manifest: OfflineManifest = {
      revision,
      generatedAt: new Date().toISOString(),
      books,
      authors,
      genres,
      blog,
      images: [...images],
    };

    return NextResponse.json(manifest, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (err) {
    console.error('[/api/offline/manifest] GET failed:', err);
    return NextResponse.json({ error: 'Failed to build offline manifest' }, { status: 500 });
  }
}

function queryBooks() {
  return db.book.findMany({
    where: { isPublished: true },
    select: BOOK_SELECT,
    orderBy: { createdAt: 'desc' },
    take: 1000,
  });
}
