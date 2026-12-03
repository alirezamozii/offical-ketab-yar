import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  computeGoalProgress,
  computeMilestones,
  computeVelocity,
  DEFAULT_GOALS,
  emptyByHour,
  readReadingHistory,
  recordReadingDay,
  weekdayShortLabel,
  type MilestoneDef,
} from '@/lib/goals'

const localStorageMock = (() => {
  let store: Record<string, string> = {}
  return {
    getItem: vi.fn((key: string) => store[key] ?? null),
    setItem: vi.fn((key: string, value: string) => {
      store[key] = value
    }),
    removeItem: vi.fn((key: string) => {
      delete store[key]
    }),
    clear: vi.fn(() => {
      store = {}
    }),
  }
})()

Object.defineProperty(globalThis, 'window', {
  value: globalThis,
  writable: true,
})
Object.defineProperty(globalThis, 'localStorage', {
  value: localStorageMock,
  writable: true,
})

describe('goals pure helpers', () => {
  beforeEach(() => {
    localStorageMock.clear()
  })

  it('maps JavaScript weekdays accurately to Persian weekday initials', () => {
    // 2026-11-28 is Saturday (getDay() === 6)
    expect(weekdayShortLabel(new Date('2026-11-28T12:00:00Z'))).toBe('ش')
    // Sunday .. Friday
    expect(weekdayShortLabel(new Date('2026-11-29T12:00:00Z'))).toBe('ی')
    expect(weekdayShortLabel(new Date('2026-11-30T12:00:00Z'))).toBe('د')
    expect(weekdayShortLabel(new Date('2026-12-01T12:00:00Z'))).toBe('س')
    expect(weekdayShortLabel(new Date('2026-12-02T12:00:00Z'))).toBe('چ')
    expect(weekdayShortLabel(new Date('2026-12-03T12:00:00Z'))).toBe('پ')
    expect(weekdayShortLabel(new Date('2026-12-04T12:00:00Z'))).toBe('ج')
  })

  it('normalizes short byHour arrays when recording a reading day', () => {
    localStorageMock.setItem(
      'ky_reading_history',
      JSON.stringify([{ date: '2026-12-01', pages: 2, seconds: 60, byHour: [10] }]),
    )
    recordReadingDay({ date: '2026-12-01', pagesDelta: 3, secondsDelta: 120, hour: 15 })
    const history = readReadingHistory()
    expect(history).toHaveLength(1)
    expect(history[0].pages).toBe(5)
    expect(history[0].seconds).toBe(180)
    expect(history[0].byHour).toHaveLength(24)
    expect(history[0].byHour[0]).toBe(10)
    expect(history[0].byHour[15]).toBe(120)
  })

  it('computes goal progress, velocity, and milestone states cleanly', () => {
    const today = new Date().toISOString().slice(0, 10)
    const history = [{ date: today, pages: 12, seconds: 600, byHour: emptyByHour() }]
    const progress = computeGoalProgress(DEFAULT_GOALS, history)
    expect(progress.daily.reached).toBe(true)
    expect(progress.daily.pct).toBe(100)
    expect(progress.weekly.current).toBe(12)

    const velocity = computeVelocity(history, 7)
    expect(velocity).toHaveLength(7)
    expect(velocity[velocity.length - 1].isToday).toBe(true)
    expect(velocity[velocity.length - 1].pages).toBe(12)

    const defs: MilestoneDef[] = [
      { id: 'm1', title: '10 pages', description: '', icon: '📖', kind: 'pages', target: 10 },
      { id: 'm2', title: '100 pages', description: '', icon: '🏆', kind: 'pages', target: 100 },
    ]
    const milestones = computeMilestones(defs, {
      pagesRead: 12,
      booksCompleted: 0,
      streakDays: 1,
      longestStreak: 1,
      readingDays: 1,
      vocabCount: 0,
      level: 1,
      unlockedAtMap: { m1: '2026-12-01' },
    })
    expect(milestones[0].unlocked).toBe(true)
    expect(milestones[0].unlockedAt).toBe('2026-12-01')
    expect(milestones[1].unlocked).toBe(false)
    expect(milestones[1].pct).toBe(12)
  })
})
