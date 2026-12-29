import { NextRequest, NextResponse } from 'next/server'
import { db, isDbOffline } from '@/lib/db'
import { Prisma } from '@prisma/client'
import { cache, TTL } from '@/lib/cache'
import { getPreferredBilingualText, parseBilingualText } from '@/lib/bilingual-text'
import { SEED_BOOKS } from '@/lib/data/seed-data'

interface Segment {
  text: string
  match: boolean
}

type SearchHitType = 'book' | 'page' | 'author'

interface SearchHit {
  bookSlug: string
  bookTitle: string
  bookAuthor: string
  coverFrom: string
  coverTo: string
  coverAccent: string
  coverImageUrl?: string
  coverImage?: string
  coverBlurhash?: string
  pageNumber: number
  snippetEn: string
  snippetFa: string
  /** Pre-split highlight segments — the client renders these directly. */
  segments: Segment[]
  matchType: 'english' | 'farsi'
  /** Relevance score (exact > word > starts-with > contains). */
  score: number
  /**
   * The matching text snippet with the query wrapped in `<mark>` tags so
   * callers that don't want to walk `segments` can render highlighted text
   * via `dangerouslySetInnerHTML` (or strip the tags for plain text).
   */
  highlight: string
  /** Result type — distinguishes page-text hits from book/author metadata hits. */
  type: SearchHitType
}

interface SearchResponse {
  hits: SearchHit[]
  /** True total number of hits for the active type filter (before offset/limit). */
  total: number
  /** Counts per result type across the full matched set (ignoring active type filter). */
  tabCounts?: Record<'all' | SearchHitType, number>
  /** Number of distinct books that produced at least one hit. */
  bookCount: number
  /** Search execution time in milliseconds (Persian-digit formatted client-side). */
  took: number
  /** Whether the fuzzy fallback was used (true = no exact matches, so we split
   *  the query into words and matched any). */
  fuzzy: boolean
  /** Current page offset (echoed back for the client). */
  offset: number
  /** Page size (echoed back for the client). */
  limit: number
}

type Lang = 'all' | 'en' | 'fa'

const MAX_LIMIT = 100
const DEFAULT_LIMIT = 30
const SNIPPET_LEN = 140

/** Tight projection on the joined `book` — covers gradient triplet + slug/title/author + filterable fields. */
const BOOK_SELECT = {
  slug: true,
  title: true,
  author: { select: { name: true, nameFa: true, slug: true } },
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
} satisfies Prisma.BookSelect

/** Search results are strictly public published books → allow short browser/edge caching. */
const SEARCH_CACHE_CONTROL = 'public, max-age=30, s-maxage=60, stale-while-revalidate=180'

/** Parse a comma-separated list from a query param. Empty → []. */
function parseList(v: string | null): string[] {
  if (!v) return []
  return v
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
}

/** Case-insensitive strict genre-membership check (genres stored as a JSON string array). */
function hasGenre(bookGenres: string, target: string): boolean {
  try {
    const v = JSON.parse(bookGenres)
    const lowerTarget = target.toLowerCase()
    return Array.isArray(v) && v.some((item) => String(item).toLowerCase() === lowerTarget)
  } catch {
    return false
  }
}

/** Parse the JSON string[] genres field; corrupt/empty → []. */
function parseGenres(bookGenres: string): string[] {
  try {
    const v = JSON.parse(bookGenres)
    return Array.isArray(v) ? v.map(String) : []
  } catch {
    return []
  }
}

export async function GET(req: NextRequest) {
  const startedAt =
    typeof performance !== 'undefined' ? performance.now() : Date.now()

  const url = new URL(req.url)
  const q = (url.searchParams.get('q') ?? '').trim()
  const langParam = (url.searchParams.get('lang') ?? 'all') as Lang
  const lang: Lang = langParam === 'en' || langParam === 'fa' ? langParam : 'all'

  // ─── pagination ───────────────────────────────────────────────────────
  const offsetRaw = Math.max(0, Number(url.searchParams.get('offset')) || 0)
  const limitRaw = Number(url.searchParams.get('limit')) || DEFAULT_LIMIT
  const offset = offsetRaw
  const limit = Math.min(Math.max(1, limitRaw), MAX_LIMIT)

  // ─── filters ──────────────────────────────────────────────────────────
  const genres = parseList(url.searchParams.get('genre'))
  const levels = parseList(url.searchParams.get('level'))
  const minRating = Math.max(0, Math.min(5, Number(url.searchParams.get('minRating')) || 0))
  const typeFilter = url.searchParams.get('type') as SearchHitType | null

  // Empty / too-short query → return an empty result set (NOT a 400 error).
  // The search UI uses this to clear the results list without showing an
  // error toast — typing one character shouldn't be treated as user error.
  if (!q || q.length < 2) {
    return NextResponse.json(
      {
        hits: [],
        total: 0,
        tabCounts: { all: 0, book: 0, page: 0, author: 0 },
        bookCount: 0,
        took: 0,
        fuzzy: false,
        offset,
        limit,
      } satisfies SearchResponse,
      { headers: { 'Cache-Control': SEARCH_CACHE_CONTROL } },
    )
  }

  const normalized = q.toLowerCase()
  // Include pagination + filter dimensions in the cache key so different
  // page/filter combos don't collide.
  const cacheKey = [
    'search',
    lang,
    normalized,
    `o${offset}`,
    `l${limit}`,
    genres.length ? `g${genres.join('|')}` : '',
    levels.length ? `lv${levels.join('|')}` : '',
    minRating ? `r${minRating}` : '',
    typeFilter ?? '',
  ].join(':')

  if (isDbOffline()) {
    const payload = searchSeedBooks({
      q,
      normalized,
      lang,
      genres,
      levels,
      minRating,
      typeFilter,
      offset,
      limit,
      startedAt,
    })
    return NextResponse.json(payload, {
      headers: {
        'Cache-Control': SEARCH_CACHE_CONTROL,
        'x-db-fallback': 'true',
      },
    })
  }

  try {
    const payload = await cache.wrap(cacheKey, async () => {
      // ─── 1. Exact-contains query against BookPage ──────────────────────
      // Build the where-clause based on the language filter.
      // `all` matches either field; `en`/`fa` matches only that field.
      const pageWhere: Prisma.BookPageWhereInput = {}
      if (lang === 'en') {
        pageWhere.english = { contains: q, mode: 'insensitive' }
      } else if (lang === 'fa') {
        pageWhere.farsi = { contains: q, mode: 'insensitive' }
      } else {
        pageWhere.OR = [
          { english: { contains: q, mode: 'insensitive' } },
          { farsi: { contains: q, mode: 'insensitive' } },
        ]
      }

      // Apply book-level filters via the `book` relation.
      const bookFilter: Prisma.BookWhereInput = { isPublished: true }
      if (levels.length) bookFilter.level = { in: levels }
      if (minRating > 0) bookFilter.rating = { gte: minRating }
      if (genres.length) {
        // Loose pre-filter at the SQL layer (string contains); strict
        // in-memory check below narrows to true genre membership.
        bookFilter.OR = genres.map((g) => ({ genres: { contains: g } }))
      }
      if (Object.keys(bookFilter).length) {
        pageWhere.book = bookFilter
      }

      let pages = await db.bookPage.findMany({
        where: pageWhere,
        select: { pageNumber: true, english: true, farsi: true, book: { select: BOOK_SELECT } },
        take: 120, // generous pool for scoring & grouping without over-fetching full texts
      })

      // ─── 2. Strict in-memory genre filter (handles JSON edge cases) ────
      if (genres.length) {
        pages = pages.filter((p) =>
          genres.some((g) => hasGenre(p.book.genres, g)),
        )
      }

      let fuzzyUsed = false

      // ─── 3. Fuzzy fallback ────────────────────────────────────────────
      // If no exact-contains matches, split the query into whitespace tokens
      // and match pages where ANY token appears in english/farsi. This catches
      // typos, multi-word queries with word-order differences, and partial
      // phrase matches.
      if (pages.length === 0) {
        const tokens = normalized.split(/\s+/).filter((t) => t.length >= 2)
        if (tokens.length > 1) {
          fuzzyUsed = true
          const fuzzyWhere: Prisma.BookPageWhereInput = {}
          const tokenClausesEn = tokens.map((t) => ({
            english: { contains: t, mode: 'insensitive' as const },
          }))
          const tokenClausesFa = tokens.map((t) => ({
            farsi: { contains: t, mode: 'insensitive' as const },
          }))
          if (lang === 'en') {
            fuzzyWhere.OR = tokenClausesEn
          } else if (lang === 'fa') {
            fuzzyWhere.OR = tokenClausesFa
          } else {
            fuzzyWhere.OR = [...tokenClausesEn, ...tokenClausesFa]
          }
          if (Object.keys(bookFilter).length) {
            fuzzyWhere.book = bookFilter
          }
          pages = await db.bookPage.findMany({
            where: fuzzyWhere,
            select: { pageNumber: true, english: true, farsi: true, book: { select: BOOK_SELECT } },
            take: 120,
          })
          if (genres.length) {
            pages = pages.filter((p) =>
              genres.some((g) => hasGenre(p.book.genres, g)),
            )
          }
        }
      }

      // ─── 4. Score + shape page hits ──────────────────────────────────
      const pageHits: SearchHit[] = pages.map((p) => {
        const enHit = lang !== 'fa' && p.english.toLowerCase().includes(normalized)
        const matchType: 'english' | 'farsi' = enHit ? 'english' : 'farsi'
        const source = matchType === 'english' ? p.english : p.farsi

        const authorName = p.book.author?.name ?? ''
        const authorNameFa = p.book.author?.nameFa ?? ''
        const descParts = parseBilingualText(p.book.description)
        const cleanBookDesc = [descParts.fa, descParts.en].filter(Boolean).join(' ')
        const pageScore = scoreRelevance(source, normalized)
        const bookBoost = bookMatchBoost(
          p.book.title,
          authorName,
          authorNameFa,
          cleanBookDesc,
          p.book.genres,
          normalized,
        )
        const score = pageScore + bookBoost
        const snippet = makeSnippet(source, normalized, SNIPPET_LEN)
        const segments = highlightSegments(snippet, normalized)

        return {
          bookSlug: p.book.slug,
          bookTitle: p.book.title,
          bookAuthor: authorName,
          coverFrom: p.book.coverFrom,
          coverTo: p.book.coverTo,
          coverAccent: p.book.coverAccent,
          coverImageUrl: p.book.coverImageUrl || undefined,
          coverImage: p.book.coverImage || undefined,
          coverBlurhash: p.book.coverBlurhash || undefined,
          pageNumber: p.pageNumber,
          snippetEn: matchType === 'english' ? snippet : '',
          snippetFa: matchType === 'farsi' ? snippet : '',
          segments,
          matchType,
          score,
          highlight: renderHighlighted(segments),
          type: 'page' as const,
        }
      })

      // Dedup by (bookSlug, pageNumber, matchType).
      const seen = new Set<string>()
      const deduped = pageHits.filter((h) => {
        const key = `${h.bookSlug}-${h.pageNumber}-${h.matchType}`
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })

      // ─── 5. Book-level metadata matches (title / author / description) ─
      // Books whose TITLE / AUTHOR / DESCRIPTION matches the query but whose
      // body text doesn't repeat the query.
      const slugsWithPageHits = new Set(deduped.map((h) => h.bookSlug))
      const bookOnlyWhere: Prisma.BookWhereInput = {
        isPublished: true,
        ...(slugsWithPageHits.size > 0 ? { slug: { notIn: [...slugsWithPageHits] } } : {}),
        OR: [
          { title: { contains: q, mode: 'insensitive' } },
          { author: { name: { contains: q, mode: 'insensitive' } } },
          { author: { nameFa: { contains: q, mode: 'insensitive' } } },
          { description: { contains: q, mode: 'insensitive' } },
        ],
      }
      if (levels.length) bookOnlyWhere.level = { in: levels }
      if (minRating > 0) bookOnlyWhere.rating = { gte: minRating }
      if (genres.length) {
        bookOnlyWhere.AND = [{ OR: genres.map((g) => ({ genres: { contains: g } })) }]
      }

      let bookOnlyMatches = await db.book.findMany({
        where: bookOnlyWhere,
        select: BOOK_SELECT,
        take: 40,
      })
      if (genres.length) {
        bookOnlyMatches = bookOnlyMatches.filter((b) =>
          genres.some((g) => hasGenre(b.genres, g)),
        )
      }

      const synthetic: SearchHit[] = bookOnlyMatches.map((b) => {
        const authorName = b.author?.name ?? ''
        const authorNameFa = b.author?.nameFa ?? ''
        const descParts = parseBilingualText(b.description)
        const cleanBookDesc = [descParts.fa, descParts.en].filter(Boolean).join(' ')
        const boost = bookMatchBoost(
          b.title,
          authorName,
          authorNameFa,
          cleanBookDesc,
          b.genres,
          normalized,
        )
        const tLower = b.title.toLowerCase()
        const aLower = authorName.toLowerCase()
        const aFaLower = authorNameFa.toLowerCase()
        const isAuthorHit =
          (aLower.includes(normalized) || aFaLower.includes(normalized)) &&
          !tLower.includes(normalized)
        const matchedFa = descParts.fa && descParts.fa.toLowerCase().includes(normalized)
        const matchedEn = descParts.en && descParts.en.toLowerCase().includes(normalized)
        const source = matchedFa
          ? descParts.fa
          : matchedEn
            ? descParts.en
            : getPreferredBilingualText(b.description, lang === 'en' ? 'en' : 'fa') || b.title
        const isFarsiSource = Boolean(
          matchedFa || (!matchedEn && descParts.fa && source === descParts.fa),
        )
        const snippet = makeSnippet(source, normalized, SNIPPET_LEN)
        const segments = highlightSegments(snippet, normalized)
        return {
          bookSlug: b.slug,
          bookTitle: b.title,
          bookAuthor: authorName,
          coverFrom: b.coverFrom,
          coverTo: b.coverTo,
          coverAccent: b.coverAccent,
          coverImageUrl: b.coverImageUrl || undefined,
          coverImage: b.coverImage || undefined,
          coverBlurhash: b.coverBlurhash || undefined,
          pageNumber: 0,
          snippetEn: isFarsiSource ? '' : snippet,
          snippetFa: isFarsiSource ? snippet : '',
          segments,
          matchType: isFarsiSource ? 'farsi' : 'english',
          score: boost,
          highlight: renderHighlighted(segments),
          type: (isAuthorHit ? 'author' : 'book') as SearchHitType,
        }
      })

      // ─── 6. Compute true tab counts, filter, sort, group, paginate ────
      const merged = [...deduped, ...synthetic]
      const tabCounts: Record<'all' | SearchHitType, number> = {
        all: merged.length,
        book: 0,
        page: 0,
        author: 0,
      }
      for (const h of merged) {
        tabCounts[h.type] += 1
      }

      let all = merged
      // Apply the type filter (book | page | author) if present.
      if (typeFilter) {
        all = merged.filter((h) => h.type === typeFilter)
      }

      all.sort((a, b) => b.score - a.score || a.pageNumber - b.pageNumber)

      // Group by book preserving score order; within each book, hits are
      // already sorted by score.
      const grouped = new Map<string, SearchHit[]>()
      for (const h of all) {
        const arr = grouped.get(h.bookSlug) ?? []
        arr.push(h)
        grouped.set(h.bookSlug, arr)
      }

      // Re-flatten: book groups ordered by their best hit's score.
      const bookOrder = Array.from(grouped.entries()).sort(
        ([, a], [, b]) => (b[0]?.score ?? 0) - (a[0]?.score ?? 0),
      )

      const flat: SearchHit[] = []
      for (const [, bookHits] of bookOrder) {
        for (const h of bookHits) flat.push(h)
      }

      const total = flat.length
      const paged = flat.slice(offset, offset + limit)

      return {
        hits: paged,
        total,
        tabCounts,
        bookCount: bookOrder.length,
        took: Math.round(
          (typeof performance !== 'undefined' ? performance.now() : Date.now()) -
            startedAt,
        ),
        fuzzy: fuzzyUsed,
        offset,
        limit,
      } satisfies SearchResponse
    }, TTL.SEARCH)

    return NextResponse.json(payload, {
      headers: { 'Cache-Control': SEARCH_CACHE_CONTROL },
    })
  } catch (err) {
    console.warn('[/api/search] DB query failed, falling back to seed catalog:', err)
    const payload = searchSeedBooks({
      q,
      normalized,
      lang,
      genres,
      levels,
      minRating,
      typeFilter,
      offset,
      limit,
      startedAt,
    })
    return NextResponse.json(payload, {
      headers: {
        'Cache-Control': SEARCH_CACHE_CONTROL,
        'x-db-fallback': 'true',
      },
    })
  }
}

function searchSeedBooks(params: {
  q: string
  normalized: string
  lang: Lang
  genres: string[]
  levels: string[]
  minRating: number
  typeFilter: SearchHitType | null
  offset: number
  limit: number
  startedAt: number
}): SearchResponse {
  const { normalized, lang, genres, levels, minRating, typeFilter, offset, limit, startedAt } =
    params

  const filteredBooks = SEED_BOOKS.filter((b) => {
    if (levels.length && !levels.includes(b.level)) return false
    if (minRating > 0 && b.rating < minRating) return false
    if (genres.length && !genres.some((g) => b.genres.includes(g))) return false
    return true
  })

  const pageHits: SearchHit[] = []
  let fuzzyUsed = false

  const matchPages = (predicate: (en: string, fa: string) => boolean) => {
    for (const b of filteredBooks) {
      const genresJson = JSON.stringify(b.genres)
      const authorFa = b.authorFa ?? ''
      let hitsForBook = 0
      for (let i = 0; i < b.pages.length; i++) {
        if (hitsForBook >= 20) break
        const p = b.pages[i]
        const en = p.english ?? ''
        const fa = p.farsi ?? ''
        if (!predicate(en.toLowerCase(), fa.toLowerCase())) continue

        const enHit = lang !== 'fa' && en.toLowerCase().includes(normalized)
        const matchType: 'english' | 'farsi' =
          lang === 'fa' ? 'farsi' : enHit || lang === 'en' ? 'english' : 'farsi'
        const source = matchType === 'english' ? en : fa
        const descParts = parseBilingualText(b.description)
        const cleanSeedDesc = [b.descriptionFa, descParts.fa, descParts.en].filter(Boolean).join(' ')
        const pageScore = scoreRelevance(source, normalized)
        const bookBoost = bookMatchBoost(b.title, b.author, authorFa, cleanSeedDesc, genresJson, normalized)
        const snippet = makeSnippet(source, normalized, SNIPPET_LEN)
        const segments = highlightSegments(snippet, normalized)

        pageHits.push({
          bookSlug: b.slug,
          bookTitle: b.title,
          bookAuthor: b.author,
          coverFrom: b.coverFrom,
          coverTo: b.coverTo,
          coverAccent: b.coverAccent,
          coverImageUrl: b.coverImageUrl || undefined,
          coverImage: b.coverImage || undefined,
          coverBlurhash: b.coverBlurhash || undefined,
          pageNumber: i + 1,
          snippetEn: matchType === 'english' ? snippet : '',
          snippetFa: matchType === 'farsi' ? snippet : '',
          segments,
          matchType,
          score: pageScore + bookBoost,
          highlight: renderHighlighted(segments),
          type: 'page',
        })
        hitsForBook++
      }
    }
  }

  matchPages((en, fa) => {
    if (lang === 'en') return en.includes(normalized)
    if (lang === 'fa') return fa.includes(normalized)
    return en.includes(normalized) || fa.includes(normalized)
  })

  if (pageHits.length === 0) {
    const tokens = normalized.split(/\s+/).filter((t) => t.length >= 2)
    if (tokens.length > 1) {
      fuzzyUsed = true
      matchPages((en, fa) => {
        if (lang === 'en') return tokens.some((t) => en.includes(t))
        if (lang === 'fa') return tokens.some((t) => fa.includes(t))
        return tokens.some((t) => en.includes(t) || fa.includes(t))
      })
    }
  }

  const slugsWithPageHits = new Set(pageHits.map((h) => h.bookSlug))
  const synthetic: SearchHit[] = []
  for (const b of filteredBooks) {
    if (slugsWithPageHits.has(b.slug)) continue
    const authorFa = b.authorFa ?? ''
    const titleFa = b.titleFa ?? ''
    const descParts = parseBilingualText(b.description)
    const descriptionFa = b.descriptionFa || descParts.fa
    const descriptionEn = descParts.en
    const cleanSeedDesc = [descriptionFa, descriptionEn].filter(Boolean).join(' ')
    const matchesMeta =
      b.title.toLowerCase().includes(normalized) ||
      titleFa.toLowerCase().includes(normalized) ||
      b.author.toLowerCase().includes(normalized) ||
      authorFa.toLowerCase().includes(normalized) ||
      descriptionEn.toLowerCase().includes(normalized) ||
      descriptionFa.toLowerCase().includes(normalized)
    if (!matchesMeta) continue

    const boost = bookMatchBoost(
      b.title,
      b.author,
      authorFa,
      cleanSeedDesc,
      JSON.stringify(b.genres),
      normalized,
    )
    const isAuthorHit =
      (b.author.toLowerCase().includes(normalized) || authorFa.toLowerCase().includes(normalized)) &&
      !b.title.toLowerCase().includes(normalized)
    const matchedFa = Boolean(descriptionFa && descriptionFa.toLowerCase().includes(normalized))
    const matchedEn = Boolean(descriptionEn && descriptionEn.toLowerCase().includes(normalized))
    const source = matchedFa
      ? descriptionFa
      : matchedEn
        ? descriptionEn
        : (lang === 'fa' ? descriptionFa || descriptionEn : descriptionEn || descriptionFa) || b.title
    const isFarsiSource = Boolean(matchedFa || (!matchedEn && descriptionFa && source === descriptionFa))
    const snippet = makeSnippet(source, normalized, SNIPPET_LEN)
    const segments = highlightSegments(snippet, normalized)
    synthetic.push({
      bookSlug: b.slug,
      bookTitle: b.title,
      bookAuthor: b.author,
      coverFrom: b.coverFrom,
      coverTo: b.coverTo,
      coverAccent: b.coverAccent,
      coverImageUrl: b.coverImageUrl || undefined,
      coverImage: b.coverImage || undefined,
      coverBlurhash: b.coverBlurhash || undefined,
      pageNumber: 0,
      snippetEn: isFarsiSource ? '' : snippet,
      snippetFa: isFarsiSource ? snippet : '',
      segments,
      matchType: isFarsiSource ? 'farsi' : 'english',
      score: boost,
      highlight: renderHighlighted(segments),
      type: isAuthorHit ? 'author' : 'book',
    })
  }

  const merged = [...pageHits, ...synthetic]
  const tabCounts: Record<'all' | SearchHitType, number> = {
    all: merged.length,
    book: 0,
    page: 0,
    author: 0,
  }
  for (const h of merged) {
    tabCounts[h.type] += 1
  }

  let all = merged
  if (typeFilter) {
    all = merged.filter((h) => h.type === typeFilter)
  }
  all.sort((a, b) => b.score - a.score || a.pageNumber - b.pageNumber)

  const grouped = new Map<string, SearchHit[]>()
  for (const h of all) {
    const arr = grouped.get(h.bookSlug) ?? []
    arr.push(h)
    grouped.set(h.bookSlug, arr)
  }
  const bookOrder = Array.from(grouped.entries()).sort(
    ([, a], [, b]) => (b[0]?.score ?? 0) - (a[0]?.score ?? 0),
  )
  const flat: SearchHit[] = []
  for (const [, bookHits] of bookOrder) {
    for (const h of bookHits) flat.push(h)
  }

  return {
    hits: flat.slice(offset, offset + limit),
    total: flat.length,
    tabCounts,
    bookCount: bookOrder.length,
    took: Math.round(
      (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt,
    ),
    fuzzy: fuzzyUsed,
    offset,
    limit,
  }
}

/**
 * Relevance score for a single field against the query.
 *
 * - Whole field equals query                     → 100
 * - A whitespace-tokenized word equals query     → 90
 * - Field starts with query                      → 70
 * - A word starts with query                     → 60
 * - Field contains query                         → 30
 * - fallback                                     → 10
 */
function scoreRelevance(field: string, qLower: string): number {
  const fLower = field.toLowerCase().trim()
  if (!fLower || !qLower) return 10
  if (fLower === qLower) return 100

  const words = fLower.split(/\s+/).filter(Boolean)
  if (words.includes(qLower)) return 90
  if (fLower.startsWith(qLower)) return 70
  if (words.some((w) => w.startsWith(qLower))) return 60
  if (fLower.includes(qLower)) return 30
  return 10
}

/**
 * Book-level relevance boost — applied to EVERY page hit in a book so the
 * book floats to the top of the result list when its metadata matches the
 * query. Boosts are deliberately larger than the 0–100 page-text score so a
 * single title match outranks any number of page-text matches in other books.
 *
 * Ranking priority (what the user "means" first):
 *   exact title match > title starts-with > title contains
 *   > author match (English OR Farsi name) > genre match > description match
 */
function bookMatchBoost(
  title: string,
  author: string,
  authorFa: string,
  description: string,
  genresJson: string,
  qLower: string,
): number {
  const tLower = title.toLowerCase().trim()
  const aLower = author.toLowerCase().trim()
  const aFaLower = authorFa.toLowerCase().trim()
  const dLower = description.toLowerCase().trim()

  if (!qLower) return 0

  if (tLower === qLower) return 10_000
  const titleWords = tLower.split(/\s+/).filter(Boolean)
  if (titleWords.includes(qLower)) return 8_000
  if (tLower.startsWith(qLower)) return 5_000
  if (titleWords.some((w) => w.startsWith(qLower))) return 4_000
  if (tLower.includes(qLower)) return 2_000

  if (aLower === qLower || aFaLower === qLower) return 1_500
  if (aLower.includes(qLower) || aFaLower.includes(qLower)) return 1_000

  if (
    parseGenres(genresJson).some((g) => g.toLowerCase().includes(qLower))
  ) {
    return 700
  }

  if (dLower.includes(qLower)) return 500

  return 0
}

/** Build a snippet centered on the first match, with ellipsis on either side. */
function makeSnippet(text: string, qLower: string, len: number): string {
  const lower = text.toLowerCase()
  const idx = lower.indexOf(qLower)
  if (idx === -1) return text.slice(0, len).trim()
  const start = Math.max(0, idx - Math.floor(len / 3))
  const end = Math.min(text.length, start + len)
  const prefix = start > 0 ? '…' : ''
  const suffix = end < text.length ? '…' : ''
  return prefix + text.slice(start, end).trim() + suffix
}

/**
 * Split a snippet into matched / unmatched segments for the frontend to render
 * directly (no per-render re-splitting needed on the client).
 */
function highlightSegments(snippet: string, qLower: string): Segment[] {
  if (!qLower) return [{ text: snippet, match: false }]
  const lower = snippet.toLowerCase()
  const parts: Segment[] = []
  let lastIdx = 0
  let idx = lower.indexOf(qLower)
  while (idx !== -1) {
    if (idx > lastIdx) parts.push({ text: snippet.slice(lastIdx, idx), match: false })
    parts.push({ text: snippet.slice(idx, idx + qLower.length), match: true })
    lastIdx = idx + qLower.length
    idx = lower.indexOf(qLower, lastIdx)
  }
  if (lastIdx < snippet.length) parts.push({ text: snippet.slice(lastIdx), match: false })
  return parts.length ? parts : [{ text: snippet, match: false }]
}

/**
 * Render highlight segments into an HTML string with `<mark>` tags around
 * matched text. The tags are simple enough that we don't need a sanitizer —
 * the snippet content itself never contains HTML (it comes from plain-text
 * book pages). We do escape `<`, `>`, `&` in the snippet text first so a
 * stray `<` in a book page can't break out of the mark.
 */
function renderHighlighted(segments: Segment[]): string {
  return segments
    .map((s) => {
      const safe = escapeHtml(s.text)
      return s.match ? `<mark>${safe}</mark>` : safe
    })
    .join('')
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}
