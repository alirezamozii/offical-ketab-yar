import { STORAGE_KEYS } from '@/lib/storage-keys'
import { toPersianDigits } from '@/lib/typography'

const DASHBOARD_ALERT_KEY = 'ky_dashboard_alert'
export const DASHBOARD_BADGE_EVENT = 'bookzi:dashboard-badge-refresh'

export interface DashboardBadgeState {
  dueCount: number
  hasCelebration: boolean
  totalCount: number
  label: string
}

export function markDashboardAlert(kind: 'achievement' | 'level-up'): void {
  if (typeof window === 'undefined') return
  try {
    const raw = localStorage.getItem(DASHBOARD_ALERT_KEY)
    const parsed = raw ? (JSON.parse(raw) as Record<string, number>) : {}
    parsed[kind] = Date.now()
    localStorage.setItem(DASHBOARD_ALERT_KEY, JSON.stringify(parsed))
    window.dispatchEvent(new CustomEvent(DASHBOARD_BADGE_EVENT))
  } catch {}
}

export function clearDashboardAlert(): void {
  if (typeof window === 'undefined') return
  try {
    if (localStorage.getItem(DASHBOARD_ALERT_KEY)) {
      localStorage.removeItem(DASHBOARD_ALERT_KEY)
      window.dispatchEvent(new CustomEvent(DASHBOARD_BADGE_EVENT))
    }
  } catch {}
}

export function readDashboardBadgeState(): DashboardBadgeState {
  if (typeof window === 'undefined') {
    return { dueCount: 0, hasCelebration: false, totalCount: 0, label: 'داشبورد' }
  }
  let dueCount = 0
  let hasCelebration = false
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.srs)
    const values = raw
      ? Object.values(JSON.parse(raw) as Record<string, { nextReview?: number }>)
      : []
    const now = Date.now()
    dueCount = values.filter(
      (value) => typeof value?.nextReview === 'number' && value.nextReview <= now,
    ).length
  } catch {}
  try {
    const alertRaw = localStorage.getItem(DASHBOARD_ALERT_KEY)
    if (alertRaw) {
      const parsed = JSON.parse(alertRaw) as Record<string, number>
      hasCelebration = Boolean(parsed.achievement || parsed['level-up'])
    }
  } catch {}

  const totalCount = dueCount + (hasCelebration ? 1 : 0)
  const parts: string[] = []
  if (dueCount > 0) parts.push(`${toPersianDigits(dueCount)} مرور سررسید`)
  if (hasCelebration) parts.push('دستاورد یا ارتقای سطح جدید')

  return {
    dueCount,
    hasCelebration,
    totalCount,
    label: parts.length > 0 ? `داشبورد، ${parts.join(' و ')}` : 'داشبورد',
  }
}

export function syncDashboardBadgesInDom(): void {
  if (typeof document === 'undefined') return
  const state = readDashboardBadgeState()
  const badges = document.querySelectorAll<HTMLElement>('[data-dashboard-badge]')
  badges.forEach((badge) => {
    if (state.totalCount > 0) {
      badge.hidden = false
      badge.textContent =
        state.dueCount > 0 ? toPersianDigits(Math.min(99, state.dueCount)) : '•'
      const link = badge.closest('a')
      link?.setAttribute('aria-label', state.label)
    } else {
      badge.hidden = true
      badge.textContent = ''
      const link = badge.closest('a')
      link?.setAttribute('aria-label', 'داشبورد')
    }
  })
}
