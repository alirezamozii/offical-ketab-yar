import { Prisma } from '@prisma/client'
import type { BookListItem } from '@/lib/data'

function extractGenreItem(item: unknown): string {
  if (typeof item === 'string') return item.trim()
  if (item && typeof item === 'object') {
    const record = item as Record<string, unknown>
    const candidate = record.value ?? record.text ?? record.name
    if (typeof candidate === 'string') return candidate.trim()
  }
  return typeof item === 'number' ? String(item) : ''
}

function extractGenreItems(items: unknown[]): string[] {
  return Array.from(new Set(items.map(extractGenreItem).filter(Boolean)))
}

export function parseGenres(raw: unknown): string[] {
  if (!raw) return []
  if (Array.isArray(raw)) {
    return extractGenreItems(raw)
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      try {
        const v = JSON.parse(trimmed)
        if (Array.isArray(v)) {
          return extractGenreItems(v)
        }
      } catch {
        // Fall through to comma-delimited parsing
      }
    }
    return Array.from(
      new Set(
        trimmed
          .split(/[,،\n]+/)
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    )
  }
  return []
}

export const BOOK_LIST_SELECT = {
  id: true,
  slug: true,
  title: true,
  author: { select: { id: true, name: true, nameFa: true, slug: true, photoUrl: true } },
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
} satisfies Prisma.BookSelect

export type BookListRow = Prisma.BookGetPayload<{ select: typeof BOOK_LIST_SELECT }>

export function toListItem(b: BookListRow): BookListItem {
  return {
    id: b.id,
    slug: b.slug,
    title: b.title,
    author: b.author?.name ?? '',
    authorId: b.author?.id,
    authorSlug: b.author?.slug,
    authorNameFa: b.author?.nameFa,
    authorPhotoUrl: b.author?.photoUrl || '',
    description: b.description,
    coverFrom: b.coverFrom,
    coverTo: b.coverTo,
    coverAccent: b.coverAccent,
    coverImage: b.coverImage,
    coverImageUrl: b.coverImageUrl,
    coverBlurhash: b.coverBlurhash,
    genres: parseGenres(b.genres),
    level: b.level,
    rating: b.rating,
    reviewCount: b.reviewCount,
    viewCount: b.viewCount,
    pageCount: b.pageCount,
    isPremium: b.isPremium,
    isPublished: b.isPublished,
    publishedYear: b.publishedYear,
    allowDownload: b.allowDownload,
  }
}

export function buildBookWhereClause(opts: {
  q?: string
  level?: string
  genre?: string
  minRating?: number
}): Prisma.BookWhereInput {
  const where: Prisma.BookWhereInput = { isPublished: true }
  if (opts.q) {
    where.OR = [
      { title: { contains: opts.q, mode: 'insensitive' } },
      { description: { contains: opts.q, mode: 'insensitive' } },
      { author: { name: { contains: opts.q, mode: 'insensitive' } } },
      { author: { nameFa: { contains: opts.q, mode: 'insensitive' } } },
    ]
  }
  if (opts.level) where.level = opts.level
  if (opts.genre) where.genres = { contains: opts.genre, mode: 'insensitive' }
  if (typeof opts.minRating === 'number' && opts.minRating > 0) {
    where.rating = { gte: opts.minRating }
  }
  return where
}

export function buildBookOrderBy(
  sort: 'recent' | 'rating' | 'views' | 'title' | 'year'
): Prisma.BookOrderByWithRelationInput[] | Prisma.BookOrderByWithRelationInput {
  switch (sort) {
    case 'rating':
      return { rating: 'desc' }
    case 'views':
      return { viewCount: 'desc' }
    case 'title':
      return { title: 'asc' }
    case 'year':
      return [{ publishedYear: 'desc' as const }, { title: 'asc' as const }]
    case 'recent':
    default:
      return { createdAt: 'desc' }
  }
}

export function paginateBookResults(
  books: BookListRow[],
  genre: string | undefined,
  limit: number,
  cursor: string | undefined,
  paginated: number | undefined,
  totalCount?: number
) {
  const rawOffset = cursor ? Number(cursor) : 0
  const offset = Number.isFinite(rawOffset) && rawOffset >= 0 ? Math.floor(rawOffset) : 0
  const genreNeedle = genre?.trim().toLowerCase()
  const filtered = genreNeedle
    ? books.filter((b) =>
        parseGenres(b.genres).some((g) => g.toLowerCase() === genreNeedle),
      )
    : books

  const paginatedList = genreNeedle
    ? filtered.slice(offset, offset + limit + 1)
    : filtered

  const hasMore = paginatedList.length > limit
  const items = hasMore ? paginatedList.slice(0, limit) : paginatedList
  const nextCursor = hasMore ? String(offset + limit) : null
  const total = genreNeedle ? filtered.length : (totalCount ?? offset + items.length)

  const list = items.map(toListItem)

  if (paginated === 1 || cursor !== undefined) {
    return { items: list, nextCursor, hasMore, total }
  }
  return list
}
