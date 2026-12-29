import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { db, isDbOffline } from '@/lib/db'
import { cache, TTL } from '@/lib/cache'
import { parseQuery } from '@/lib/api-validate'
import { seedToListItem } from '@/lib/data'
import { SEED_BOOKS } from '@/lib/data/seed-data'
import {
  BOOK_LIST_SELECT,
  type BookListRow,
  buildBookOrderBy,
  buildBookWhereClause,
  paginateBookResults,
  toListItem,
} from '@/lib/books-query'
import { REST_DELETE, REST_GET, REST_OPTIONS, REST_PATCH, REST_POST } from '@payloadcms/next/routes'
import config from '@/payload.config'

export const dynamic = 'force-dynamic'

const payloadGet = REST_GET(config)
const payloadPost = REST_POST(config)
const payloadOptions = REST_OPTIONS(config)
const payloadPatch = REST_PATCH(config)
const payloadDelete = REST_DELETE(config)

const QuerySchema = z.object({
  slugs: z.string().max(2000).optional(),
  sort: z
    .enum(['recent', 'rating', 'views', 'title', 'year'])
    .catch('recent')
    .default('recent'),
  q: z.string().trim().max(200).optional(),
  genre: z.string().trim().max(80).optional(),
  level: z.string().trim().max(20).optional(),
  minRating: z.coerce.number().min(0).max(5).optional(),
  limit: z.coerce.number().int().min(1).max(100).catch(50).default(50),
  cursor: z.string().optional(),
  paginated: z.coerce.number().int().optional(),
})

const BOOKS_CACHE_CONTROL =
  'public, max-age=60, s-maxage=300, stale-while-revalidate=600'

function getOfflineBooks(opts: {
  slugs?: string
  sort: 'recent' | 'rating' | 'views' | 'title' | 'year'
  q?: string
  genre?: string
  level?: string
  minRating?: number
  limit: number
  cursor?: string
  paginated?: number
}) {
  const allItems = SEED_BOOKS.map(seedToListItem)
  if (opts.slugs) {
    const list = opts.slugs
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    const map = new Map(allItems.map((b) => [b.slug, b]))
    return list.map((s) => map.get(s)).filter(Boolean)
  }

  let filtered = allItems
  if (opts.q) {
    const needle = opts.q.toLowerCase()
    filtered = filtered.filter(
      (b) =>
        b.title.toLowerCase().includes(needle) ||
        b.description.toLowerCase().includes(needle) ||
        b.author.toLowerCase().includes(needle),
    )
  }
  if (opts.level) filtered = filtered.filter((b) => b.level === opts.level)
  if (opts.genre) {
    const gNeedle = opts.genre.toLowerCase()
    filtered = filtered.filter((b) => b.genres.some((g) => g.toLowerCase() === gNeedle))
  }
  if (typeof opts.minRating === 'number' && opts.minRating > 0) {
    filtered = filtered.filter((b) => (b.rating || 0) >= opts.minRating!)
  }

  const sorted = [...filtered].sort((a, b) => {
    switch (opts.sort) {
      case 'rating':
        return b.rating - a.rating
      case 'views':
        return b.viewCount - a.viewCount
      case 'title':
        return a.title.localeCompare(b.title)
      case 'year':
        return b.publishedYear - a.publishedYear || a.title.localeCompare(b.title)
      case 'recent':
      default:
        return 0
    }
  })

  const rawOffset = opts.cursor ? Number(opts.cursor) : 0
  const offset = Number.isFinite(rawOffset) && rawOffset >= 0 ? Math.floor(rawOffset) : 0
  const slice = sorted.slice(offset, offset + opts.limit + 1)
  const hasMore = slice.length > opts.limit
  const items = hasMore ? slice.slice(0, opts.limit) : slice
  const nextCursor = hasMore ? String(offset + opts.limit) : null

  if (opts.paginated === 1 || opts.cursor !== undefined) {
    return { items, nextCursor, hasMore, total: sorted.length }
  }
  return items
}

export async function GET(req: NextRequest) {
  try {
    const url = new URL(req.url)
    const hasWhere = [...url.searchParams.keys()].some((k) => k === 'where' || k.startsWith('where['))
    if (
      hasWhere ||
      url.searchParams.has('depth') ||
      url.searchParams.has('page') ||
      url.searchParams.has('draft')
    ) {
      return (payloadGet as any)(req, {
        params: Promise.resolve({ slug: ['books'] }),
      })
    }

    const query = parseQuery(req, QuerySchema, 'پارامترهای جست‌وجو نامعتبر است.')
    if (!query.ok) return query.response
    const { slugs, sort, q, genre, level, minRating, limit, cursor, paginated } = query.data

    if (isDbOffline()) {
      const fallback = getOfflineBooks({ slugs, sort, q, genre, level, minRating, limit, cursor, paginated })
      return NextResponse.json(fallback, {
        status: 200,
        headers: { 'x-db-fallback': 'true', 'Cache-Control': 'no-store' },
      })
    }

    if (slugs) {
      const list = slugs
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
      const cacheKey = `books:slugs:${list.join('|')}`
      const ordered = await cache.wrap(cacheKey, async () => {
        const books = await db.book.findMany({
          where: { slug: { in: list }, isPublished: true },
          select: BOOK_LIST_SELECT,
        })
        const map = new Map(books.map((b) => [b.slug, b]))
        return list
          .map((s) => map.get(s))
          .filter(Boolean) as BookListRow[]
      }, TTL.BOOKS_LIST)

      return NextResponse.json(ordered.map(toListItem), {
        headers: { 'Cache-Control': BOOKS_CACHE_CONTROL },
      })
    }

    const where = buildBookWhereClause({ q, level, genre, minRating })
    const orderBy = buildBookOrderBy(sort)
    const cacheKey = `books:list:${sort}:${q || ''}:${genre || ''}:${level || ''}:${minRating || ''}:${limit}:${cursor || ''}:${paginated || ''}`

    const result = await cache.wrap(cacheKey, async () => {
      const offset = cursor ? Number(cursor) : 0
      const needTotal = paginated === 1 || cursor !== undefined
      const take = genre ? 1000 : limit + 1
      const skip = genre ? undefined : offset
      const [books, totalCount] = await Promise.all([
        db.book.findMany({
          where,
          select: BOOK_LIST_SELECT,
          take,
          skip,
          orderBy,
        }),
        !genre && needTotal ? db.book.count({ where }) : Promise.resolve(undefined),
      ])

      return paginateBookResults(books, genre, limit, cursor, paginated, totalCount)
    }, TTL.BOOKS_LIST)

    return NextResponse.json(result, {
      headers: { 'Cache-Control': BOOKS_CACHE_CONTROL },
    })
  } catch (err) {
    console.warn('[/api/books] DB offline or query error, returning fallback:', err)
    return NextResponse.json([], {
      status: 200,
      headers: { 'x-db-fallback': 'true' },
    })
  }
}

export async function POST(req: NextRequest) {
  return (payloadPost as any)(req, {
    params: Promise.resolve({ slug: ['books'] }),
  })
}

export async function PATCH(req: NextRequest) {
  return (payloadPatch as any)(req, {
    params: Promise.resolve({ slug: ['books'] }),
  })
}

export async function DELETE(req: NextRequest) {
  return (payloadDelete as any)(req, {
    params: Promise.resolve({ slug: ['books'] }),
  })
}

export async function OPTIONS(req: NextRequest) {
  return (payloadOptions as any)(req, {
    params: Promise.resolve({ slug: ['books'] }),
  })
}
