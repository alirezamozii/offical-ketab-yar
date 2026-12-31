import { NextResponse } from 'next/server'
import { db, isDbOffline } from '@/lib/db'
import { cache } from '@/lib/cache'
import { getGenreLabelFa } from '@/lib/genres'
import { parseGenres } from '@/lib/books-query'

export interface PopularSearchItem {
  label: string
  query: string
  type: 'book' | 'author' | 'genre'
  dir: 'rtl' | 'ltr'
}

const PERSIAN_RE = /[\u0600-\u06FF]/
const CACHE_KEY = 'search:popular:v1'
const CACHE_TTL_MS = 5 * 60 * 1000

/** Trim verbose parenthetical suffixes like "(Tier-1 Test · 10 Pages)" so chips stay crisp. */
function cleanChipTitle(raw: string): string {
  return raw.replace(/\s*\([^)]*\)\s*$/g, '').trim()
}

export async function GET() {
  const cached = cache.get<PopularSearchItem[]>(CACHE_KEY)
  if (cached) {
    return NextResponse.json(
      { items: cached },
      { headers: { 'Cache-Control': 'public, max-age=120, s-maxage=300, stale-while-revalidate=600' } },
    )
  }

  if (isDbOffline()) {
    return NextResponse.json(
      { items: [] },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  }

  try {
    const books = await db.book.findMany({
      where: { isPublished: true },
      orderBy: [{ viewCount: 'desc' }, { rating: 'desc' }],
      take: 30,
      select: {
        title: true,
        viewCount: true,
        genres: true,
        author: {
          select: { name: true, nameFa: true },
        },
      },
    })

    const items: PopularSearchItem[] = []
    const seen = new Set<string>()
    const pushUnique = (item: PopularSearchItem) => {
      const key = `${item.type}:${item.label.toLowerCase()}`
      const queryKey = `q:${item.query.toLowerCase()}`
      if (!item.label || !item.query || seen.has(key) || seen.has(queryKey)) return
      seen.add(key)
      seen.add(queryKey)
      items.push(item)
    }

    // 1. Top published books (by real viewCount)
    for (const book of books.slice(0, 4)) {
      const clean = cleanChipTitle(book.title)
      if (!clean) continue
      pushUnique({
        label: clean,
        query: clean,
        type: 'book',
        dir: PERSIAN_RE.test(clean) ? 'rtl' : 'ltr',
      })
    }

    // 2. Top authors (aggregated by real viewCount)
    const authorScore = new Map<string, { label: string; query: string; views: number }>()
    for (const book of books) {
      const author = book.author
      if (!author) continue
      const query = author.name.trim()
      const label = author.nameFa?.trim() || query
      if (!query) continue
      const prev = authorScore.get(query.toLowerCase())
      if (prev) {
        prev.views += book.viewCount ?? 0
      } else {
        authorScore.set(query.toLowerCase(), { label, query, views: book.viewCount ?? 0 })
      }
    }
    const topAuthors = [...authorScore.values()].sort((a, b) => b.views - a.views).slice(0, 3)
    for (const a of topAuthors) {
      pushUnique({
        label: a.label,
        query: a.query,
        type: 'author',
        dir: PERSIAN_RE.test(a.label) ? 'rtl' : 'ltr',
      })
    }

    // 3. Top real genres (weighted by book count + views)
    const genreScore = new Map<string, { raw: string; label: string; score: number }>()
    for (const book of books) {
      for (const raw of parseGenres(book.genres)) {
        const clean = raw.trim()
        if (!clean) continue
        const key = clean.toLowerCase()
        const prev = genreScore.get(key)
        const add = 1 + Math.min(5, (book.viewCount ?? 0) / 50)
        if (prev) {
          prev.score += add
        } else {
          genreScore.set(key, {
            raw: clean,
            label: getGenreLabelFa(clean),
            score: add,
          })
        }
      }
    }
    const topGenres = [...genreScore.values()].sort((a, b) => b.score - a.score).slice(0, 3)
    for (const g of topGenres) {
      pushUnique({
        label: g.label,
        query: g.raw,
        type: 'genre',
        dir: PERSIAN_RE.test(g.label) ? 'rtl' : 'ltr',
      })
    }

    const result = items.slice(0, 8)
    cache.set(CACHE_KEY, result, CACHE_TTL_MS)

    return NextResponse.json(
      { items: result },
      { headers: { 'Cache-Control': 'public, max-age=120, s-maxage=300, stale-while-revalidate=600' } },
    )
  } catch (err) {
    console.error('[GET /api/search/popular] failed:', err)
    return NextResponse.json(
      { items: [] },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
