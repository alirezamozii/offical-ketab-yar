/**
 * src/lib/cms.ts — DB-backed fetchers for the dynamic CMS models.
 *
 * Replaces the hardcoded `src/lib/*-data.ts` arrays with Prisma queries.
 * The legacy data files have been DELETED — types + UI constants live in
 * `src/lib/<name>.ts` (e.g. `src/lib/quotes.ts`, `src/lib/achievements.ts`)
 * and the actual content rows live in the DB (seeded via
 * `prisma/seed-content.ts`, editable via the admin CMS).
 *
 * Each fetcher:
 *   • Orders by `displayOrder` ASC so the admin's curated order is respected.
 *   • Filters `isActive: true` by default (admins can soft-hide a row).
 *   • Returns the same shape the legacy arrays had, so consumers can swap
 *     `import { CURATED_QUOTES } from '@/lib/quotes'` (types-only) for
 *     `import { getActiveQuotes } from '@/lib/cms'` (DB rows) with minimal
 *     churn.
 */

import { cache } from 'react'
import { db, safeQuery } from '@/lib/db'
import type {
  CuratedQuote,
  QuoteTheme,
  QuoteLength,
} from '@/lib/quotes'
import type {
  AchievementDef,
  AchievementRarity,
  AchievementCategory,
} from '@/lib/achievements'
import type {
  GoalsConfig,
  MilestoneDef,
  GoalUnit,
} from '@/lib/goals'
import type { AuthorBio, AuthorEra } from '@/lib/authors'

// ─────────────────────────────────────────────────────────────────────────────
// Quotes
// ─────────────────────────────────────────────────────────────────────────────

/** Parse a JSON-encoded string array (or already-parsed array) safely. */
function parseStringArray(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map(String)
  if (typeof raw === 'string' && raw.length > 0) {
    try {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) return parsed.map(String)
    } catch {
      /* ignore malformed JSON */
    }
  }
  return []
}

/** Parse a Quote row's `themes` JSON string into a typed array. */
function parseThemes(raw: string): QuoteTheme[] {
  return parseStringArray(raw) as QuoteTheme[]
}

/** Convert a DB `Quote` row into the legacy `CuratedQuote` shape. */
function normalizeQuoteLength(rawLength: string | undefined, text: string): QuoteLength {
  if (rawLength === 'کوتاه' || rawLength === 'متوسط' || rawLength === 'بلند') {
    return rawLength
  }
  const words = text.trim().split(/\s+/).filter(Boolean).length
  if (words < 15) return 'کوتاه'
  if (words <= 40) return 'متوسط'
  return 'بلند'
}

export function dbQuoteToLegacy(
  q: {
    slug: string
    text: string
    textFa: string
    bookSlug: string
    bookTitle: string
    bookAuthor: string
    pageNumber: number
    themes: string
    length: string
  },
  reactions?: { likes?: number; dislikes?: number },
): CuratedQuote {
  return {
    id: q.slug,
    text: q.text,
    textFa: q.textFa,
    bookSlug: q.bookSlug,
    bookTitle: q.bookTitle,
    bookAuthor: q.bookAuthor,
    pageNumber: q.pageNumber,
    theme: parseThemes(q.themes),
    length: normalizeQuoteLength(q.length, q.text),
    likes: reactions?.likes ?? 0,
    dislikes: reactions?.dislikes ?? 0,
  }
}


/** Fetch all active quotes, ordered by `displayOrder`. */
export const getActiveQuotes = cache(async function getActiveQuotes(): Promise<CuratedQuote[]> {
  try {
    const [rows, reactionsRow] = await Promise.all([
      safeQuery(
        () =>
          db.quote.findMany({
            where: { isActive: true },
            orderBy: [{ displayOrder: 'asc' }, { createdAt: 'asc' }],
          }),
        [],
        250,
      ),
      safeQuery(
        () => db.settingDef.findUnique({ where: { key: 'quotes.reactions' } }),
        null,
        250,
      ),
    ])
    let reactionMap: Record<string, { likes?: number; dislikes?: number }> = {}
    if (reactionsRow?.value) {
      try {
        const parsed = JSON.parse(reactionsRow.value)
        if (parsed && typeof parsed === 'object') {
          reactionMap = parsed as Record<string, { likes?: number; dislikes?: number }>
        }
      } catch {
        /* ignore malformed reaction JSON */
      }
    }
    if (rows && rows.length > 0) {
      return rows.map((row) => dbQuoteToLegacy(row, reactionMap[row.slug]))
    }
  } catch {
    console.warn('[getActiveQuotes] DB offline or query skipped.')
  }
  return []
})

/** Fetch all quotes (including inactive) — admin panel use. */
export async function getAllQuotes() {
  return safeQuery(
    () =>
      db.quote.findMany({
        orderBy: [{ displayOrder: 'asc' }, { createdAt: 'asc' }],
      }),
    [],
  )
}

/** Fetch a single quote by slug. */
export async function getQuoteBySlug(slug: string) {
  return safeQuery(() => db.quote.findUnique({ where: { slug } }), null)
}

/** Quote-of-the-day — deterministic by local date. */
export async function getQuoteOfTheDayFromDB(date: Date = new Date()): Promise<CuratedQuote | null> {
  try {
    const all = await getActiveQuotes()
    if (all.length === 0) return null
    const s = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`
    let h = 2166136261
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i)
      h = Math.imul(h, 16777619)
    }
    return all[Math.abs(h) % all.length]
  } catch {
    console.warn('[getQuoteOfTheDayFromDB] DB offline or query skipped.')
    return null
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Achievements
// ─────────────────────────────────────────────────────────────────────────────

/** Convert a DB `AchievementDef` row into the legacy shape. */
export function dbAchievementToLegacy(a: {
  slug: string
  title: string
  description: string
  icon: string
  color: string
  rarity: string
  category: string
  xpReward: number
  maxProgress: number
  unit: string
}): AchievementDef {
  return {
    id: a.slug,
    title: a.title,
    description: a.description,
    icon: a.icon,
    color: a.color,
    rarity: a.rarity as AchievementRarity,
    category: a.category as AchievementCategory,
    xpReward: a.xpReward,
    maxProgress: a.maxProgress,
    unit: a.unit,
  }
}

/** Fetch all active achievement defs. */
export async function getActiveAchievementDefs(): Promise<AchievementDef[]> {
  const rows = await safeQuery(
    () =>
      db.achievementDef.findMany({
        where: { isActive: true },
        orderBy: [{ displayOrder: 'asc' }, { createdAt: 'asc' }],
      }),
    [],
  )
  return rows.map(dbAchievementToLegacy)
}

// ─────────────────────────────────────────────────────────────────────────────
// Goals + Milestones
// ─────────────────────────────────────────────────────────────────────────────

/** Fetch the periodic goals (daily/weekly/monthly) as a `GoalsConfig`. */
export async function getGoalsConfigFromDB(): Promise<GoalsConfig> {
  const rows = await safeQuery(
    () =>
      db.goalDef.findMany({
        where: { period: { in: ['daily', 'weekly', 'monthly'] }, isActive: true },
      }),
    [],
  )
  const out: GoalsConfig = {
    daily: { target: 10, unit: 'pages' },
    weekly: { target: 70, unit: 'pages' },
    monthly: { target: 300, unit: 'pages' },
  }
  for (const r of rows) {
    if (r.period === 'daily' || r.period === 'weekly' || r.period === 'monthly') {
      out[r.period] = {
        target: r.target,
        unit: (r.unit as GoalUnit) || 'pages',
      }
    }
  }
  return out
}

/** Convert a DB `GoalDef` row (milestone kind) into the legacy `MilestoneDef` shape. */
export function dbMilestoneToLegacy(g: {
  slug: string
  title: string
  description: string
  icon: string
  target: number
  kind: string
}): MilestoneDef {
  return {
    id: g.slug,
    title: g.title,
    description: g.description,
    icon: g.icon,
    kind: g.kind as MilestoneDef['kind'],
    target: g.target,
  }
}

/** Fetch all active milestone defs (GoalDef rows with non-empty `kind`). */
export async function getActiveMilestoneDefs(): Promise<MilestoneDef[]> {
  const rows = await safeQuery(
    () =>
      db.goalDef.findMany({
        where: { kind: { not: '' }, isActive: true },
        orderBy: [{ displayOrder: 'asc' }, { createdAt: 'asc' }],
      }),
    [],
  )
  return rows.map(dbMilestoneToLegacy)
}

// ─────────────────────────────────────────────────────────────────────────────
// Settings
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Fetch a single setting's JSON value, or `null` if the key doesn't exist.
 * Caller is responsible for typing the return (the DB stores opaque JSON).
 */
export async function getSetting<T = unknown>(key: string): Promise<T | null> {
  const row = await safeQuery(() => db.settingDef.findUnique({ where: { key } }), null)
  if (!row) return null
  try {
    return JSON.parse(row.value) as T
  } catch {
    return null
  }
}

/** Fetch every setting in a category. */
export async function getSettingsByCategory(category: string): Promise<Record<string, unknown>> {
  const rows = await safeQuery(() => db.settingDef.findMany({ where: { category } }), [])
  const out: Record<string, unknown> = {}
  for (const r of rows) {
    try {
      out[r.key] = JSON.parse(r.value)
    } catch {
      out[r.key] = null
    }
  }
  return out
}

/** Upsert a setting (admin write path). */
export async function upsertSetting(opts: {
  key: string
  value: unknown
  category?: string
  description?: string
}) {
  return db.settingDef.upsert({
    where: { key: opts.key },
    update: {
      value: JSON.stringify(opts.value),
      ...(opts.description ? { description: opts.description } : {}),
    },
    create: {
      key: opts.key,
      value: JSON.stringify(opts.value),
      category: opts.category || 'general',
      description: opts.description || '',
    },
  })
}

// ─────────────────────────────────────────────────────────────────────────────
// Authors (bio directory)
// ─────────────────────────────────────────────────────────────────────────────
//
// `getAuthors()` in `src/lib/data/index.ts` already joins the CMS-managed
// bio fields onto each `AuthorSummary` via `Object.assign`. The helper below
// builds a typed `AuthorBio` from those attached fields, returning `null`
// when the row has no bio data (so the UI can render a graceful fallback
// card with name + books only).
//
// This replaces the legacy `getAuthorBio(name)` helper in
// `src/lib/the legacy authors module` which read from a hardcoded `AUTHOR_BIOS` map.
// The DB is now the single source of truth.

/**
 * Build a typed `AuthorBio` from the bio fields attached to an `AuthorSummary`
 * (or any Author-like row). Returns `null` when the row has no bio data.
 */
export function buildAuthorBio(author: {
  name: string
  nameFa?: string | null
  bio?: string | null
  bioFa?: string | null
  birthYear?: number | null
  deathYear?: number | null
  nationality?: string | null
  nationalityFa?: string | null
  flagEmoji?: string | null
  notableWorks?: string[] | string | null
  era?: string | null
  eraFa?: string | null
  biography?: string | null
  biographyFa?: string | null
  tags?: string[] | string | null
  website?: string | null
  wikipedia?: string | null
}): AuthorBio | null {
  // No bio data → signal the caller to render a fallback card.
  if (!author.bio && !author.bioFa && !author.nameFa) return null

  const notableWorks = parseStringArray(author.notableWorks)
  const tags = parseStringArray(author.tags)

  return {
    name: author.name,
    nameFa: author.nameFa || '',
    bio: author.bio || '',
    bioFa: author.bioFa || '',
    birthYear: author.birthYear ?? 0,
    deathYear: author.deathYear ?? null,
    nationality: author.nationality || '',
    nationalityFa: author.nationalityFa || '',
    flagEmoji: author.flagEmoji || '',
    notableWorks,
    era: (author.era || 'Modern') as AuthorEra,
    eraFa: author.eraFa || '',
    biography: author.biography || '',
    biographyFa: author.biographyFa || '',
    tags,
    website: author.website || '',
    wikipedia: author.wikipedia || '',
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Blog Posts
// ─────────────────────────────────────────────────────────────────────────────

export type BlogPostListItem = {
  id: string
  slug: string
  title: string
  excerpt: string
  coverUrl?: string
  coverBlurhash?: string
  tags: string[]
  publishedAt: string | null
  viewCount: number
  readingMinutes: number
  author: {
    id: string
    name?: string | null
    username?: string | null
    image?: string | null
  }
}

export const getPublishedBlogPosts = cache(async (page = 1, limit = 10) => {
  const safePage = Number.isFinite(page) && page >= 1 ? Math.floor(page) : 1
  const safeLimit = Number.isFinite(limit) && limit >= 1 ? Math.min(100, Math.floor(limit)) : 10
  const now = new Date()
  const where = {
    published: true,
    publishedAt: { lte: now },
  }
  const [total, rows] = await Promise.all([
    safeQuery(() => db.blogPost.count({ where }), 0),
    safeQuery(
      () =>
        db.blogPost.findMany({
          where,
          orderBy: { publishedAt: 'desc' },
          skip: (safePage - 1) * safeLimit,
          take: safeLimit,
          select: {
            id: true,
            slug: true,
            title: true,
            excerpt: true,
            coverUrl: true,
            coverBlurhash: true,
            tags: true,
            publishedAt: true,
            viewCount: true,
            content: true,
            author: {
              select: { id: true, name: true, username: true, image: true },
            },
          },
        }),
      [],
    ),
  ])

  const posts: BlogPostListItem[] = rows.map((r) => {
    const tags = parseStringArray(r.tags)
    const words = (r.content || '').trim().split(/\s+/).filter(Boolean).length
    const readingMinutes = words === 0 ? 1 : Math.max(1, Math.round(words / 250))
    return {
      id: r.id,
      slug: r.slug,
      title: r.title,
      excerpt: r.excerpt,
      coverUrl: r.coverUrl ?? undefined,
      coverBlurhash: r.coverBlurhash ?? undefined,
      tags,
      publishedAt: r.publishedAt ? new Date(r.publishedAt).toISOString() : null,
      viewCount: r.viewCount ?? 0,
      readingMinutes,
      author: r.author,
    }
  })

  return {
    posts,
    total,
    totalPages: Math.max(1, Math.ceil(total / safeLimit)),
  }
})
