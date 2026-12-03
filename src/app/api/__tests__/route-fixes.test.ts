import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { cache } from '@/lib/cache'

const mocks = vi.hoisted(() => ({
  readingProgressFindMany: vi.fn(),
  bookFindMany: vi.fn(),
  bookPageFindMany: vi.fn(),
  userStatsFindMany: vi.fn(),
  userStatsFindFirst: vi.fn(),
  readingSessionFindMany: vi.fn(),
}))

vi.mock('@/lib/db', () => ({
  db: {
    readingProgress: { findMany: mocks.readingProgressFindMany },
    book: { findMany: mocks.bookFindMany },
    bookPage: { findMany: mocks.bookPageFindMany },
    userStats: {
      findMany: mocks.userStatsFindMany,
      findFirst: mocks.userStatsFindFirst,
    },
    readingSession: { findMany: mocks.readingSessionFindMany },
  },
  isDbOffline: () => false,
  safeQuery: async <T>(fn: () => Promise<T>, fallback: T) => {
    try {
      return await fn()
    } catch {
      return fallback
    }
  },
  tripDbOffline: vi.fn(),
}))

vi.mock('@/lib/session', () => ({
  getEffectiveOwner: async () => ({ userId: 'user_1', guestId: null }),
  getOrCreateGuestId: async () => ({ id: 'g_cookie123', isNew: false }),
}))

vi.mock('@/lib/auth-session', () => ({
  getCurrentUser: async () => ({ id: 'user_1', name: 'سارا', username: 'sara' }),
}))

import { GET as getRecommendations } from '../recommendations/route'
import { GET as getDailyWords } from '../vocabulary/daily-words/route'
import { GET as getLeaderboard } from '../leaderboard/route'

describe('API route regression fixes', () => {
  beforeEach(() => {
    cache.clear()
    vi.clearAllMocks()
  })

  it('defaults recommendations limit to 6 when query param is omitted', async () => {
    mocks.readingProgressFindMany.mockResolvedValue([])
    mocks.bookFindMany.mockResolvedValue([])

    const res = await getRecommendations(new NextRequest('http://localhost/api/recommendations'))
    expect(res.status).toBe(200)
    expect(mocks.bookFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 6 }),
    )
  })

  it('extracts punctuated words cleanly in daily-words and scopes progress to signed-in userId', async () => {
    mocks.readingProgressFindMany.mockResolvedValue([{ bookSlug: 'alice' }])
    mocks.bookPageFindMany
      .mockResolvedValueOnce([
        {
          english: 'She whispered "curiosity," wondering quietly! [amazing]',
          book: { slug: 'alice', title: 'Alice', author: { name: 'Lewis Carroll' } },
        },
      ])
      .mockResolvedValueOnce([])

    const res = await getDailyWords(new NextRequest('http://localhost/api/vocabulary/daily-words?date=2026-12-01'))
    const body = await res.json()
    expect(mocks.readingProgressFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'user_1' } }),
    )
    expect(Array.isArray(body)).toBe(true)
    expect(body.length).toBe(1)
    expect(['whispered', 'curiosity', 'wondering', 'quietly', 'amazing']).toContain(body[0].word)
  })

  it('displays signed-in user name (not guest fallback) and private no-store cache headers on leaderboard', async () => {
    mocks.readingSessionFindMany.mockResolvedValue([])
    mocks.userStatsFindFirst.mockResolvedValue({ name: 'سارا', totalXP: 250, pagesRead: 5 })

    const res = await getLeaderboard(new NextRequest('http://localhost/api/leaderboard?period=weekly'))
    const body = await res.json()

    expect(res.headers.get('cache-control')).toBe('private, no-store')
    expect(body.entries[0].isCurrentUser).toBe(true)
    expect(body.entries[0].name).toBe('سارا (شما)')
  })
})
