import { describe, expect, it } from 'vitest'
import {
  acknowledgePendingCelebrations,
  dismissDueSrsBadgeForToday,
  enqueueAchievementUnlock,
  enqueueLevelUp,
  isReaderPathname,
  isSuppressedCelebrationPathname,
  readAchievementsSeen,
  readDashboardNotifications,
  readPendingCelebrations,
  summarizePendingCelebrations,
  type StorageLike,
} from '@/lib/reward-notifications'
import { dismissAllDashboardBadgeItems, readDashboardBadgeState } from '@/lib/dashboard-badge'

function createMemoryStorage(): StorageLike {
  const data = new Map<string, string>()
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value)
    },
    removeItem: (key) => {
      data.delete(key)
    },
  }
}

describe('reward-notifications & dashboard-badge', () => {
  it('identifies Reader & Admin/Onboarding suppression routes accurately', () => {
    expect(isReaderPathname('/books/read')).toBe(true)
    expect(isReaderPathname('/books/read/atomic-habits')).toBe(true)
    expect(isReaderPathname('/books/atomic-habits')).toBe(false)
    expect(isReaderPathname('/dashboard')).toBe(false)

    expect(isSuppressedCelebrationPathname('/books/read/atomic-habits')).toBe(true)
    expect(isSuppressedCelebrationPathname('/admin/collections/books')).toBe(true)
    expect(isSuppressedCelebrationPathname('/onboarding')).toBe(true)
    expect(isSuppressedCelebrationPathname('/library')).toBe(false)
    expect(isSuppressedCelebrationPathname('/')).toBe(false)
  })

  it('queues rewards earned inside Reader without marking seen early, collapses multi-unlocks cleanly, and syncs badge state on acknowledgment', () => {
    const storage = createMemoryStorage()
    const now = new Date('2026-12-29T10:00:00.000Z')

    // User unlocks 2 achievements and jumps 2 levels while reading inside Reader
    enqueueAchievementUnlock(
      {
        id: 'first-book',
        title: 'آغاز سفر',
        description: 'اولین کتاب را شروع کن',
        icon: '📖',
        color: 'from-amber-400 to-orange-500',
        xp: 25,
      },
      storage,
      now.toISOString(),
    )
    enqueueAchievementUnlock(
      {
        id: 'first-finish',
        title: 'پایان اولین کتاب',
        description: 'یک کتاب را تا انتها بخوان',
        icon: '🏆',
        color: 'from-emerald-400 to-teal-500',
        xp: 120,
      },
      storage,
      now.toISOString(),
    )
    enqueueLevelUp({ level: 2, title: 'علاقه‌مند', totalXP: 180 }, storage, now.toISOString())
    enqueueLevelUp({ level: 3, title: 'کتاب‌خوان', totalXP: 320 }, storage, now.toISOString())

    // Nothing is marked seen yet so next session / exit from Reader still replays it!
    expect(readAchievementsSeen(storage).size).toBe(0)
    const pending = readPendingCelebrations(storage)
    expect(pending).toHaveLength(4)

    // Summary collapses 4 pending unlocks into 1 cohesive showcase focusing on highest level + achievements
    const summary = summarizePendingCelebrations(pending)
    expect(summary.mode).toBe('bundle')
    expect(summary.highestLevelUp?.level).toBe(3)
    expect(summary.achievements).toHaveLength(2)
    expect(summary.totalAchievementXP).toBe(145)
    expect(summary.allKeys).toHaveLength(4)

    // Dashboard badge clearly explains all unread items
    const badgeBefore = readDashboardBadgeState(storage, now)
    expect(badgeBefore.unreadRewardsCount).toBe(4)
    expect(badgeBefore.totalCount).toBe(4)
    expect(badgeBefore.unreadItems[0]?.title).toContain('ارتقا به سطح')

    // User acknowledges the single bundle showcase outside the Reader
    acknowledgePendingCelebrations(summary.allKeys, storage)

    expect(readPendingCelebrations(storage)).toHaveLength(0)
    expect(readAchievementsSeen(storage).has('first-book')).toBe(true)
    expect(readAchievementsSeen(storage).has('first-finish')).toBe(true)

    // Corresponding dashboard notifications are marked read so the nav badge clears immediately
    expect(readDashboardNotifications(storage).every((n) => n.read)).toBe(true)
    expect(readDashboardBadgeState(storage, now).totalCount).toBe(0)
  })

  it('tracks overdue SRS vocab count transparently and supports today dismissal until new words become due', () => {
    const storage = createMemoryStorage()
    const now = new Date('2026-12-29T10:00:00.000Z')
    const pastTs = now.getTime() - 60_000

    storage.setItem(
      'ky_srs',
      JSON.stringify({
        w1: { nextReview: pastTs },
        w2: { nextReview: pastTs },
        w3: { nextReview: now.getTime() + 86_400_000 },
      }),
    )

    const initial = readDashboardBadgeState(storage, now)
    expect(initial.dueCount).toBe(2)
    expect(initial.visibleDueCount).toBe(2)
    expect(initial.totalCount).toBe(2)
    expect(initial.label).toContain('واژه آماده مرور')

    dismissDueSrsBadgeForToday(2, storage, now)
    expect(readDashboardBadgeState(storage, now).visibleDueCount).toBe(0)
    expect(readDashboardBadgeState(storage, now).totalCount).toBe(0)

    // If a 3rd word becomes due later today, badge surfaces again
    storage.setItem(
      'ky_srs',
      JSON.stringify({
        w1: { nextReview: pastTs },
        w2: { nextReview: pastTs },
        w3: { nextReview: pastTs },
      }),
    )
    expect(readDashboardBadgeState(storage, now).visibleDueCount).toBe(3)

    dismissAllDashboardBadgeItems(storage, now)
    expect(readDashboardBadgeState(storage, now).totalCount).toBe(0)
  })
})
