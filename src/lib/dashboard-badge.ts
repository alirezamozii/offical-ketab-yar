import { toPersianDigits } from '@/lib/typography'
import {
  DASHBOARD_BADGE_REFRESH_EVENT,
  dismissDueSrsBadgeForToday,
  isDueSrsBadgeDismissedToday,
  markAllDashboardNotificationsRead,
  readDashboardNotifications,
  readDueSrsCount,
  REWARD_STORAGE_KEYS,
  type DashboardNotificationItem,
  type StorageLike,
} from '@/lib/reward-notifications'

export const DASHBOARD_BADGE_EVENT = DASHBOARD_BADGE_REFRESH_EVENT

export interface DashboardBadgeState {
  dueCount: number
  visibleDueCount: number
  unreadRewardsCount: number
  unreadItems: DashboardNotificationItem[]
  hasCelebration: boolean
  totalCount: number
  label: string
}

export function markDashboardAlert(kind: 'achievement' | 'level-up'): void {
  if (typeof window === 'undefined') return
  try {
    const raw = localStorage.getItem(REWARD_STORAGE_KEYS.dashboardAlert)
    const parsed = raw ? (JSON.parse(raw) as Record<string, number>) : {}
    parsed[kind] = Date.now()
    localStorage.setItem(REWARD_STORAGE_KEYS.dashboardAlert, JSON.stringify(parsed))
    window.dispatchEvent(new CustomEvent(DASHBOARD_BADGE_EVENT))
  } catch {}
}

export function clearDashboardAlert(): void {
  if (typeof window === 'undefined') return
  try {
    if (localStorage.getItem(REWARD_STORAGE_KEYS.dashboardAlert)) {
      localStorage.removeItem(REWARD_STORAGE_KEYS.dashboardAlert)
      window.dispatchEvent(new CustomEvent(DASHBOARD_BADGE_EVENT))
    }
  } catch {}
}

export function dismissAllDashboardBadgeItems(
  storage?: StorageLike | null,
  now: Date = new Date(),
): void {
  const due = readDueSrsCount(storage, now.getTime())
  markAllDashboardNotificationsRead(storage)
  if (due > 0) {
    dismissDueSrsBadgeForToday(due, storage, now)
  }
}

export function readDashboardBadgeState(
  storage?: StorageLike | null,
  now: Date = new Date(),
): DashboardBadgeState {
  if (typeof window === 'undefined' && !storage) {
    return {
      dueCount: 0,
      visibleDueCount: 0,
      unreadRewardsCount: 0,
      unreadItems: [],
      hasCelebration: false,
      totalCount: 0,
      label: 'داشبورد',
    }
  }
  const activeStorage =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.localStorage
        : null

  const dueCount = readDueSrsCount(activeStorage, now.getTime())
  const srsDismissed = isDueSrsBadgeDismissedToday(dueCount, activeStorage, now)
  const visibleDueCount = srsDismissed ? 0 : dueCount

  const unreadItems = readDashboardNotifications(activeStorage).filter((n) => !n.read)

  let legacyAlert = false
  try {
    const alertRaw = activeStorage?.getItem(REWARD_STORAGE_KEYS.dashboardAlert)
    if (alertRaw && unreadItems.length === 0) {
      const parsed = JSON.parse(alertRaw) as Record<string, number>
      legacyAlert = Boolean(parsed.achievement || parsed['level-up'])
    }
  } catch {}

  const unreadRewardsCount = unreadItems.length + (legacyAlert ? 1 : 0)
  const hasCelebration = unreadRewardsCount > 0
  const totalCount = visibleDueCount + unreadRewardsCount

  const parts: string[] = []
  if (unreadRewardsCount > 0) {
    parts.push(`${toPersianDigits(unreadRewardsCount)} دستاورد یا ارتقای سطح جدید`)
  }
  if (visibleDueCount > 0) {
    parts.push(`${toPersianDigits(visibleDueCount)} واژه آماده مرور`)
  }

  return {
    dueCount,
    visibleDueCount,
    unreadRewardsCount,
    unreadItems,
    hasCelebration,
    totalCount,
    label: parts.length > 0 ? `داشبورد، ${parts.join(' و ')}` : 'داشبورد',
  }
}

export function syncDashboardBadgesInDom(): void {
  if (typeof document === 'undefined') return
  const state = readDashboardBadgeState()

  // 1. Dashboard badges: strictly achievements, level-ups & reward alerts (never due vocab)
  const dashboardBadges = document.querySelectorAll<HTMLElement>('[data-dashboard-badge]')
  dashboardBadges.forEach((badge) => {
    if (state.unreadRewardsCount > 0) {
      badge.hidden = false
      badge.textContent = toPersianDigits(Math.min(99, state.unreadRewardsCount))
      const label = `داشبورد، ${toPersianDigits(state.unreadRewardsCount)} دستاورد یا ارتقای سطح جدید`
      const link = badge.closest('a')
      link?.setAttribute('aria-label', label)
      link?.setAttribute('title', label)
    } else {
      badge.hidden = true
      badge.textContent = ''
      const link = badge.closest('a')
      link?.setAttribute('aria-label', 'داشبورد')
      link?.removeAttribute('title')
    }
  })

  // 2. Vocabulary badges: due SRS words ready for review
  const vocabBadges = document.querySelectorAll<HTMLElement>('[data-vocab-badge]')
  vocabBadges.forEach((badge) => {
    if (state.visibleDueCount > 0) {
      badge.hidden = false
      badge.textContent = toPersianDigits(Math.min(99, state.visibleDueCount))
      const label = `واژگان، ${toPersianDigits(state.visibleDueCount)} واژه آماده مرور`
      const link = badge.closest('a')
      link?.setAttribute('aria-label', label)
      link?.setAttribute('title', label)
    } else {
      badge.hidden = true
      badge.textContent = ''
      const link = badge.closest('a')
      link?.setAttribute('aria-label', 'واژگان')
      link?.removeAttribute('title')
    }
  })
}
