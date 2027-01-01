import { cache } from 'react';
import { db, isDbOffline, safeQuery } from '@/lib/db';
import { parseGenres } from '@/lib/books-query';
import { aggregateGenresFromBooks, type GenreInfo } from '@/lib/genres';
import { normalizeItemType, parsePageMeta } from '@/lib/reader/page-meta';
import { slugify } from '@/lib/utils';
import { SEED_BOOKS, SEED_REVIEWS, type SeedBook } from './seed-data';

export function seedToListItem(s: SeedBook): BookListItem {
  return {
    id: s.slug,
    slug: s.slug,
    title: s.title,
    author: s.author,
    description: s.description,
    coverFrom: s.coverFrom,
    coverTo: s.coverTo,
    coverAccent: s.coverAccent,
    coverImage: s.coverImage ?? null,
    coverImageUrl: s.coverImageUrl ?? '',
    coverBlurhash: s.coverBlurhash ?? '',
    genres: s.genres,
    level: s.level,
    rating: s.rating,
    reviewCount: s.reviewCount,
    viewCount: s.viewCount,
    pageCount: s.pages.length,
    isPremium: s.isPremium,
    isPublished: true,
    publishedYear: s.publishedYear,
    allowDownload: true,
  };
}

// Re-export the canonical reader types so callers can import them from a
// single module (`@/lib/data`). The definitions live in `@/lib/reader/types`
export type {
  ReaderPage,
  ReaderBook,
  BilingualItem,
} from '@/lib/reader/types';

export type PaginatedResult<T> = {
  items: T[];
  nextCursor: string | null;
  hasMore: boolean;
};

import type { ReaderBook } from '@/lib/reader/types';

/**
 * Lightweight author profile — derived entirely from the books collection and author data.
 */
export type AuthorSummary = {
  /** Original English author name (from the Author collection). */
  name: string;
  /** URL-safe slug — stored on the Author row. */
  slug: string;
  /** Number of books in the catalog by this author. */
  bookCount: number;
  /** All books by this author (lightweight `BookListItem` shape). */
  books: BookListItem[];
  /** Sum of every book's `pageCount` — useful for the directory stats. */
  totalPages: number;
  /** Distinct genres covered by this author's books (sorted, unique). */
  genres: string[];
  /** Mean of `rating` across this author's books (0 if no rated books). */
  averageRating: number;
  /** Earliest and latest `publishedYear` among this author's books. */
  yearsActive: { min: number; max: number };
  /** Optional CMS-managed biography fields attached from Author records. */
  bio?: string;
  bioFa?: string;
  nameFa?: string;
  photoUrl?: string;
  photoBlurhash?: string;
  birthYear?: number | null;
  deathYear?: number | null;
  nationality?: string;
  nationalityFa?: string;
  flagEmoji?: string;
  era?: string;
  eraFa?: string;
  notableWorks?: string | string[];
  biography?: string;
  biographyFa?: string;
  tags?: string | string[];
  website?: string;
  wikipedia?: string;
};

export type BookListItem = {
  id: string;
  slug: string;
  title: string;
  author: string;
  authorId?: string;
  authorSlug?: string;
  authorNameFa?: string;
  authorPhotoUrl?: string;
  description: string;
  coverFrom: string;
  coverTo: string;
  coverAccent: string;
  coverImage?: string | null;
  coverImageUrl?: string;
  coverBlurhash?: string;
  genres: string[];
  level: string;
  rating: number;
  reviewCount: number;
  viewCount: number;
  pageCount: number;
  isPremium: boolean;
  isPublished?: boolean;
  publishedYear: number;
  allowDownload?: boolean;
  chapterCount?: number;
};

export type BookDetail = BookListItem & {
  reviews: ReviewItem[];
  chapters?: Array<{
    id: string;
    title: string;
    titleFa: string;
    slug: string;
    order: number;
    startPage: number;
  }>;
};

export type ReviewItem = {
  id: string;
  userName: string;
  userAvatar: string;
  rating: number;
  comment: string;
  createdAt: string;
};

function parseSafeOffset(cursor?: string): number {
  const raw = cursor ? Number(cursor) : 0;
  return Number.isFinite(raw) && raw >= 0 ? Math.floor(raw) : 0;
}

/** Convert a Prisma Book record (with optional Author relation) to BookListItem */
function toListItem(b: any): BookListItem {
  const author = b.author && typeof b.author === 'object' ? b.author : null;
  const realReviews = Array.isArray(b.reviews) ? b.reviews : null;
  const reviewCount = realReviews ? realReviews.length : (b.reviewCount ?? 0);
  const rating = realReviews
    ? realReviews.length > 0
      ? Number(
          (
            realReviews.reduce((sum: number, r: { rating?: number }) => sum + (Number(r.rating) || 0), 0) /
            realReviews.length
          ).toFixed(2),
        )
      : 0
    : reviewCount > 0
      ? (b.rating ?? 0)
      : 0;
  return {
    id: b.id,
    slug: b.slug,
    title: b.title,
    author: author?.name ?? '',
    authorId: author?.id ?? b.authorId,
    authorSlug: author?.slug,
    authorNameFa: author?.nameFa,
    authorPhotoUrl: author?.photoUrl || '',
    description: b.description || '',
    coverFrom: b.coverFrom || '#b8956a',
    coverTo: b.coverTo || '#6d523a',
    coverAccent: b.coverAccent || '#f4d35e',
    coverImage: b.coverImage ?? null,
    coverImageUrl: b.coverImageUrl ?? '',
    coverBlurhash: b.coverBlurhash ?? '',
    genres: parseGenres(b.genres),
    level: b.level,
    rating,
    reviewCount,
    viewCount: b.viewCount ?? 0,
    pageCount: b.pageCount ?? 0,
    isPremium: !!b.isPremium,
    isPublished: b.isPublished ?? true,
    publishedYear: b.publishedYear ?? 1900,
    allowDownload: b.allowDownload ?? true,
  };
}

// Optimized select object for book lists — excludes long-form markdown fields (e.g. author.biography, bioFa)
const bookSelect = {
  id: true,
  slug: true,
  title: true,
  authorId: true,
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
  author: {
    select: {
      id: true,
      name: true,
      nameFa: true,
      slug: true,
      photoUrl: true,
    },
  },
  reviews: {
    select: {
      rating: true,
    },
  },
} as const;

export const getBooks = cache(async function getBooks(): Promise<BookListItem[]> {
  try {
    const books = await safeQuery(
      () =>
        db.book.findMany({
          where: { isPublished: true },
          select: bookSelect,
          orderBy: { createdAt: 'desc' },
          take: 100,
        }),
      [],
      2500,
    );
    if (books.length > 0) return books.map(toListItem);
    if (!isDbOffline()) return [];
    return SEED_BOOKS.map(seedToListItem);
  } catch {
    console.warn('[getBooks] DB offline, using seed catalog.');
    return SEED_BOOKS.map(seedToListItem);
  }
});

export const getRecentlyAddedBooks = cache(async function getRecentlyAddedBooks(
  limit = 12,
): Promise<BookListItem[]> {
  try {
    const books = await safeQuery(
      () =>
        db.book.findMany({
          where: { isPublished: true },
          select: bookSelect,
          orderBy: { createdAt: 'desc' },
          take: limit,
        }),
      [],
      2500,
    );
    if (books.length > 0) return books.map(toListItem);
    if (!isDbOffline()) return [];
    return SEED_BOOKS.slice(0, limit).map(seedToListItem);
  } catch {
    console.warn('[getRecentlyAddedBooks] DB offline, using seed catalog.');
    return SEED_BOOKS.slice(0, limit).map(seedToListItem);
  }
});

export const getHighestRatedBooks = cache(async function getHighestRatedBooks(
  limit = 12,
): Promise<BookListItem[]> {
  try {
    const books = await safeQuery(
      () =>
        db.book.findMany({
          where: { isPublished: true },
          select: bookSelect,
          orderBy: { rating: 'desc' },
          take: limit,
        }),
      [],
      2500,
    );
    if (books.length > 0) return books.map(toListItem);
    if (!isDbOffline()) return [];
    return [...SEED_BOOKS]
      .sort((a, b) => b.rating - a.rating)
      .slice(0, limit)
      .map(seedToListItem);
  } catch {
    console.warn('[getHighestRatedBooks] DB offline, using seed catalog.');
    return [...SEED_BOOKS]
      .sort((a, b) => b.rating - a.rating)
      .slice(0, limit)
      .map(seedToListItem);
  }
});

export const getMostReadBooks = cache(async function getMostReadBooks(
  limit = 12,
): Promise<BookListItem[]> {
  try {
    const books = await safeQuery(
      () =>
        db.book.findMany({
          where: { isPublished: true },
          select: bookSelect,
          orderBy: { viewCount: 'desc' },
          take: limit,
        }),
      [],
      2500,
    );
    if (books.length > 0) return books.map(toListItem);
    if (!isDbOffline()) return [];
    return [...SEED_BOOKS]
      .sort((a, b) => b.viewCount - a.viewCount)
      .slice(0, limit)
      .map(seedToListItem);
  } catch {
    console.warn('[getMostReadBooks] DB offline, using seed catalog.');
    return [...SEED_BOOKS]
      .sort((a, b) => b.viewCount - a.viewCount)
      .slice(0, limit)
      .map(seedToListItem);
  }
});

/**
 * Deterministic "Book of the Day" — picks a different book each day based on
 * the current date, favoring higher-rated books. Stable for the whole day.
 */
export async function getBookOfTheDay(): Promise<BookListItem | null> {
  const books = await getHighestRatedBooks(10);
  if (books.length === 0) return null;
  const now = new Date();
  const dayOfYear = Math.floor(
    (now.getTime() - new Date(now.getFullYear(), 0, 0).getTime()) / 86400000,
  );
  const idx = dayOfYear % books.length;
  return books[idx];
}

export const getBookBySlug = cache(async function getBookBySlug(
  slug: string,
): Promise<BookDetail | null> {
  try {
    const book = await safeQuery(
      () =>
        db.book.findUnique({
          where: { slug },
          include: {
            author: true,
            chapters: { orderBy: { order: 'asc' } },
            reviews: { orderBy: { createdAt: 'desc' }, take: 20 },
          },
        }),
      null,
      4000,
    );
    if (book) {
      if (!book.isPublished) return null;
      const base = toListItem(book);
      return {
        ...base,
        chapters: (book.chapters || []).map((c) => ({
          id: c.id,
          title: c.title,
          titleFa: c.titleFa || '',
          slug: c.slug,
          order: c.order ?? 0,
          startPage: c.startPage ?? 1,
        })),
        reviews: (book.reviews || []).map((r) => ({
          id: r.id,
          userName: r.userName,
          userAvatar: r.userAvatar,
          rating: r.rating,
          comment: r.comment,
          createdAt: r.createdAt.toISOString(),
        })),
      };
    }
  } catch {
    console.warn('[getBookBySlug] DB offline, using seed book.');
  }

  const seed = SEED_BOOKS.find((b) => b.slug === slug);
  if (!seed) return null;

  const seedReviews = SEED_REVIEWS.filter((r) => r.bookSlug === slug).map((r, i) => ({
    id: `rev-${slug}-${i}`,
    userName: r.userName,
    userAvatar: r.userAvatar,
    rating: r.rating,
    comment: r.comment,
    createdAt: new Date().toISOString(),
  }));

  const base = seedToListItem(seed);
  const seedChapters =
    seed.chapters && seed.chapters.length > 0
      ? seed.chapters.map((c, idx, arr) => ({
          id: `ch-${c.order}-${slug}`,
          title: c.title,
          titleFa: c.titleFa || '',
          slug: slugify(c.title) || `chapter-${c.order}`,
          order: c.order,
          startPage:
            idx === 0
              ? 1
              : Math.min(seed.pages.length, Math.floor((idx * seed.pages.length) / arr.length) + 1),
        }))
      : [
          {
            id: `ch-1-${slug}`,
            title: 'Chapter 1',
            titleFa: 'فصل اول',
            slug: 'chapter-1',
            order: 1,
            startPage: 1,
          },
        ];
  const realCount = seedReviews.length;
  const realAvg =
    realCount > 0
      ? Number((seedReviews.reduce((s, r) => s + r.rating, 0) / realCount).toFixed(2))
      : 0;

  return {
    ...base,
    rating: realAvg,
    reviewCount: realCount,
    chapters: seedChapters,
    reviews: seedReviews,
  };
});

export const getReaderBook = cache(async function getReaderBook(
  slug: string,
  from?: number,
  to?: number,
): Promise<ReaderBook | null> {
  try {
    const book = await safeQuery(
      () =>
        db.book.findUnique({
          where: { slug },
          include: {
            author: true,
            chapters: { orderBy: { order: 'asc' } },
            pages: {
              where:
                from !== undefined && to !== undefined
                  ? { pageNumber: { gte: from, lte: to } }
                  : undefined,
              orderBy: { pageNumber: 'asc' },
            },
          },
        }),
      null,
      4000,
    );
    if (book) {
      if (!book.isPublished) return null;
      return {
        slug: book.slug,
        title: book.title,
        author: book.author?.name ?? '',
        authorNameFa: book.author?.nameFa ?? '',
        authorSlug: book.author?.slug ?? '',
        authorPhotoUrl: book.author?.photoUrl ?? '',
        level: book.level,
        coverImageUrl: book.coverImageUrl ?? '',
        coverBlurhash: book.coverBlurhash ?? '',
        pageCount: book.pageCount,
        chapters: (book.chapters || []).map((c) => ({
          id: c.id,
          title: c.title,
          titleFa: c.titleFa || '',
          slug: c.slug,
          order: c.order ?? 0,
          startPage: c.startPage ?? 1,
        })),
        pages: (book.pages || []).map((p) => {
          const parsedMeta = parsePageMeta(p.meta);
          const itemType = normalizeItemType(p.type);
          return {
            pageNumber: p.pageNumber,
            meta: parsedMeta,
            items: [
              {
                english: p.english,
                farsi: p.farsi || '',
                type: itemType,
              },
            ],
          };
        }),
      };
    }
  } catch {
    console.warn('[getReaderBook] DB offline, using seed reader book.');
  }

  const seed = SEED_BOOKS.find((b) => b.slug === slug);
  if (!seed) return null;

  let pages = seed.pages;
  if (from !== undefined && to !== undefined) {
    pages = pages.slice(Math.max(0, from - 1), to);
  }

  const seedChapters =
    seed.chapters && seed.chapters.length > 0
      ? seed.chapters.map((c, idx, arr) => ({
          id: `ch-${c.order}-${seed.slug}`,
          title: c.title,
          titleFa: c.titleFa || '',
          slug: slugify(c.title) || `chapter-${c.order}`,
          order: c.order,
          startPage:
            idx === 0
              ? 1
              : Math.min(seed.pages.length, Math.floor((idx * seed.pages.length) / arr.length) + 1),
        }))
      : [
          {
            id: `ch-1-${seed.slug}`,
            title: 'Chapter 1',
            titleFa: 'فصل اول',
            slug: 'chapter-1',
            order: 1,
            startPage: 1,
          },
        ];

  return {
    slug: seed.slug,
    title: seed.title,
    author: seed.author,
    authorNameFa: seed.authorFa ?? '',
    authorSlug: slugify(seed.author),
    level: seed.level,
    coverImageUrl: seed.coverImageUrl ?? '',
    coverBlurhash: '',
    pageCount: seed.pages.length,
    chapters: seedChapters,
    pages: pages.map((p, i) => ({
      pageNumber: (from ?? 1) + i,
      items: [
        {
          english: p.english,
          farsi: p.farsi || '',
          type: (p.type === 'heading' ? 'heading' : 'text') as 'text' | 'heading',
        },
      ],
    })),
  };
});

export async function getRelatedBooks(
  slug: string,
  genres: string[],
  limit = 4,
): Promise<BookListItem[]> {
  try {
    const all = await getBooks();
    const others = all.filter((b) => b.slug !== slug);
    if (!genres || genres.length === 0) return others.slice(0, limit);
    const scored = others
      .map((b) => ({
        b,
        score: b.genres.filter((g) => genres.includes(g)).length,
      }))
      .sort((a, z) => z.score - a.score)
      .slice(0, limit);
    return scored.map((s) => s.b);
  } catch {
    return [];
  }
}

export async function getPublishedGenres(sort: 'count' | 'views' = 'count'): Promise<GenreInfo[]> {
  try {
    let books = await safeQuery(
      () =>
        db.book.findMany({
          where: { isPublished: true },
          select: { genres: true, viewCount: true },
        }),
      [],
      2500,
    );

    if (!isDbOffline() && books.length === 0) {
      try {
        const { getPayloadClient } = await import('@/lib/payload');
        const payload = await getPayloadClient();
        const payloadBooks = await payload.find({
          collection: 'books',
          where: { isPublished: { equals: true } },
          limit: 500,
        });
        if (payloadBooks?.docs?.length > 0) {
          books = payloadBooks.docs.map((doc) => {
            const b = doc as Record<string, unknown>;
            return {
              genres: JSON.stringify(parseGenres(b.genres)),
              viewCount: Number(b.viewCount) || 0,
            };
          });
        }
      } catch {
        // payload fallback optional
      }
    }

    if (books.length > 0) {
      return aggregateGenresFromBooks(books, sort);
    }
    if (!isDbOffline()) {
      return [];
    }
    return aggregateGenresFromBooks(SEED_BOOKS, sort);
  } catch {
    return isDbOffline() ? aggregateGenresFromBooks(SEED_BOOKS, sort) : [];
  }
}

export async function getAllGenres(): Promise<string[]> {
  try {
    const genres = await getPublishedGenres('count');
    return genres.map((g) => g.name);
  } catch {
    return [];
  }
}

export async function incrementViewCount(slug: string): Promise<void> {
  try {
    await safeQuery(
      () =>
        db.book.update({
          where: { slug },
          data: { viewCount: { increment: 1 } },
        }),
      null,
      2500,
    );
  } catch {
    // silent
  }
}

export async function getBookById(id: string): Promise<BookListItem | null> {
  try {
    const book = await safeQuery(
      () =>
        db.book.findUnique({
          where: { id },
          select: bookSelect,
        }),
      null,
      2500,
    );
    if (!book) return null;
    return toListItem(book);
  } catch {
    return null;
  }
}

export async function getBooksByGenre(
  genre: string,
  limit = 12,
  cursor?: string,
): Promise<PaginatedResult<BookListItem>> {
  if (!genre) return { items: [], nextCursor: null, hasMore: false };
  const offset = parseSafeOffset(cursor);
  try {
    // Fetch candidate pool (bounded to 200 to protect RAM)
    const allBooks = await safeQuery(
      () =>
        db.book.findMany({
          where: { isPublished: true },
          select: bookSelect,
          orderBy: { rating: 'desc' },
          take: 200,
        }),
      [],
      3000,
    );

    if (allBooks.length > 0) {
      const filtered = allBooks.filter((b) => parseGenres(b.genres).includes(genre));
      const paginated = filtered.slice(offset, offset + limit + 1);
      const hasMore = paginated.length > limit;
      const items = hasMore ? paginated.slice(0, limit) : paginated;
      const nextCursor = hasMore ? String(offset + limit) : null;

      return {
        items: items.map(toListItem),
        nextCursor,
        hasMore,
      };
    }
    if (!isDbOffline()) {
      return { items: [], nextCursor: null, hasMore: false };
    }
  } catch (err) {
    console.error('[getBooksByGenre] DB error:', err);
  }

  const seedFiltered = SEED_BOOKS.filter((b) => b.genres.includes(genre)).map(seedToListItem);
  const paginated = seedFiltered.slice(offset, offset + limit + 1);
  const hasMore = paginated.length > limit;
  const items = hasMore ? paginated.slice(0, limit) : paginated;
  return {
    items,
    nextCursor: hasMore ? String(offset + limit) : null,
    hasMore,
  };
}

export interface CatalogStats {
  booksCount: number;
  pagesCount: number;
  totalReads: number;
  totalMinutes: number;
}

export const getCatalogStats = cache(async function getCatalogStats(): Promise<CatalogStats> {
  try {
    const aggregate = await safeQuery(
      () =>
        db.book.aggregate({
          where: { isPublished: true },
          _count: { id: true },
          _sum: { pageCount: true, viewCount: true },
        }),
      null,
      2500,
    );
    if (aggregate && aggregate._count.id && aggregate._count.id > 0) {
      const booksCount = aggregate._count.id;
      const pagesCount = aggregate._sum.pageCount || 0;
      const totalReads = aggregate._sum.viewCount || 0;
      const totalMinutes = Math.round((totalReads * 12) / 60);
      return { booksCount, pagesCount, totalReads, totalMinutes };
    }
  } catch {
    console.warn('[getCatalogStats] DB offline, using seed catalog stats.');
  }
  const booksCount = SEED_BOOKS.length;
  const pagesCount = SEED_BOOKS.reduce((s, b) => s + b.pages.length, 0);
  const totalReads = SEED_BOOKS.reduce((s, b) => s + (b.viewCount || 0), 0);
  const totalMinutes = Math.round((totalReads * 12) / 60);
  return { booksCount, pagesCount, totalReads, totalMinutes };
});

export async function getBooksCount(): Promise<number> {
  try {
    const count = await safeQuery(() => db.book.count({ where: { isPublished: true } }), 0, 2500);
    if (count > 0 || !isDbOffline()) return count;
  } catch {
    // fallback
  }
  return SEED_BOOKS.length;
}

export async function searchBooks(
  query: string,
  limit = 20,
  cursor?: string,
): Promise<PaginatedResult<BookListItem>> {
  const q = query.trim();
  if (!q) return { items: [], nextCursor: null, hasMore: false };

  const offset = parseSafeOffset(cursor);
  const ql = q.toLowerCase();

  try {
    const books = await safeQuery(
      () =>
        db.book.findMany({
          where: {
            isPublished: true,
            OR: [
              { title: { contains: q, mode: 'insensitive' } },
              { description: { contains: q, mode: 'insensitive' } },
              { author: { name: { contains: q, mode: 'insensitive' } } },
              { author: { nameFa: { contains: q, mode: 'insensitive' } } },
            ],
          },
          select: bookSelect,
          take: 100,
        }),
      [],
      3500,
    );

    if (books.length > 0) {
      const rank = (b: (typeof books)[number]): number => {
        let score = 0;
        if (b.title.toLowerCase().includes(ql)) score += 3;
        if (b.author?.name?.toLowerCase().includes(ql)) score += 2;
        if (b.author?.nameFa?.includes(q)) score += 2;
        if (b.description?.toLowerCase().includes(ql)) score += 1;
        return score;
      };

      const sorted = [...books].sort((a, z) => {
        const ra = rank(a);
        const rz = rank(z);
        if (rz !== ra) return rz - ra;
        return (z.rating ?? 0) - (a.rating ?? 0);
      });

      const paginated = sorted.slice(offset, offset + limit + 1);
      const hasMore = paginated.length > limit;
      const items = hasMore ? paginated.slice(0, limit) : paginated;
      const nextCursor = hasMore ? String(offset + limit) : null;

      return {
        items: items.map(toListItem),
        nextCursor,
        hasMore,
      };
    }
  } catch {
    console.warn('[searchBooks] DB offline, searching seed catalog.');
  }

  const seedMatches = SEED_BOOKS.filter(
    (b) =>
      b.title.toLowerCase().includes(ql) ||
      b.author.toLowerCase().includes(ql) ||
      b.description.toLowerCase().includes(ql),
  ).map(seedToListItem);

  const paginated = seedMatches.slice(offset, offset + limit + 1);
  const hasMore = paginated.length > limit;
  const items = hasMore ? paginated.slice(0, limit) : paginated;
  const nextCursor = hasMore ? String(offset + limit) : null;

  return {
    items,
    nextCursor,
    hasMore,
  };
}

export async function getRandomBook(): Promise<BookListItem | null> {
  try {
    const count = await safeQuery(() => db.book.count({ where: { isPublished: true } }), 0, 2500);
    if (count > 0) {
      const skip = Math.floor(Math.random() * count);
      const books = await safeQuery(
        () =>
          db.book.findMany({
            where: { isPublished: true },
            select: bookSelect,
            skip,
            take: 1,
          }),
        [],
        2500,
      );
      if (books.length > 0) return toListItem(books[0]);
    }
  } catch {
    // fallback
  }
  const random = SEED_BOOKS[Math.floor(Math.random() * SEED_BOOKS.length)];
  return random ? seedToListItem(random) : null;
}

export const getAuthors = cache(async function getAuthors(): Promise<AuthorSummary[]> {
  try {
    const authors = await safeQuery(
      () =>
        db.author.findMany({
          orderBy: [{ featured: 'desc' }, { name: 'asc' }],
          take: 100,
          include: {
            books: {
              where: { isPublished: true },
              select: bookSelect,
              orderBy: { createdAt: 'desc' },
              take: 100,
            },
          },
        }),
      [],
      4000,
    );

    if (authors.length > 0) {
      return authors.map((a) => {
        const items = a.books.map(toListItem);
        const genres = Array.from(new Set(items.flatMap((b) => b.genres))).sort();
        const totalPages = items.reduce((sum, b) => sum + b.pageCount, 0);
        const rated = items.filter((b) => b.rating > 0);
        const averageRating =
          rated.length > 0 ? rated.reduce((s, b) => s + b.rating, 0) / rated.length : 0;
        const years = items.map((b) => b.publishedYear).filter((y) => y > 0);
        const yearsActive =
          years.length > 0
            ? { min: Math.min(...years), max: Math.max(...years) }
            : { min: 0, max: 0 };

        return {
          name: a.name,
          slug: a.slug,
          bookCount: items.length,
          books: items,
          totalPages,
          genres,
          averageRating: Math.round(averageRating * 10) / 10,
          yearsActive,
          bio: a.bio || '',
          bioFa: a.bioFa || '',
          nameFa: a.nameFa || '',
          photoUrl: a.photoUrl || '',
          photoBlurhash: a.photoBlurhash || '',
          birthYear: a.birthYear || null,
          deathYear: a.deathYear || null,
          nationality: a.nationality || '',
          nationalityFa: a.nationalityFa || '',
          flagEmoji: a.flagEmoji || '',
          era: a.era || '',
          eraFa: a.eraFa || '',
          notableWorks: a.notableWorks || '[]',
          biography: a.biography || '',
          biographyFa: a.biographyFa || '',
          tags: a.tags || '[]',
          website: a.website || '',
          wikipedia: a.wikipedia || '',
        };
      });
    }
  } catch {
    console.warn('[getAuthors] DB offline, using seed authors.');
  }

  const authorMap = new Map<string, SeedBook[]>();
  for (const b of SEED_BOOKS) {
    const list = authorMap.get(b.author) || [];
    list.push(b);
    authorMap.set(b.author, list);
  }

  return Array.from(authorMap.entries()).map(([name, books]) => {
    const items = books.map(seedToListItem);
    const genres = Array.from(new Set(items.flatMap((b) => b.genres))).sort();
    const totalPages = items.reduce((sum, b) => sum + b.pageCount, 0);
    const rated = items.filter((b) => b.rating > 0);
    const averageRating =
      rated.length > 0 ? rated.reduce((s, b) => s + b.rating, 0) / rated.length : 0;
    const years = items.map((b) => b.publishedYear).filter((y) => y > 0);
    const yearsActive =
      years.length > 0
        ? { min: Math.min(...years), max: Math.max(...years) }
        : { min: 1850, max: 1920 };

    return {
      name,
      slug: slugify(name),
      bookCount: items.length,
      books: items,
      totalPages,
      genres,
      averageRating: Math.round(averageRating * 10) / 10,
      yearsActive,
    };
  });
});
