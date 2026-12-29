/**
 * Persistent reward-celebration queue & structured dashboard notification center.
 *
 * Pure storage-injectable helpers live here so both browser components and
 * automated tests can verify behavior deterministically:
 *  - Inside the Reader (`/books/read/...`), celebrations are NEVER popped up
 *    and NEVER prematurely marked as seen; they are queued in `ky_pending_celebrations`
 *    plus logged to `ky_dashboard_notifications`.
 *  - On any non-reader route (or on the next app launch outside the Reader),
 *    pending celebrations drain cleanly and mark themselves seen only after
 *    presentation/dismissal.
 *  - Dashboard notification badge counts stay 100% transparent and dismissible.
 */

export const REWARD_NOTIFICATIONS_EVENT = 'bookzi:reward-notifications-updated'
export const DASHBOARD_BADGE_REFRESH_EVENT = 'bookzi:dashboard-badge-refresh'

export const REWARD_STORAGE_KEYS = {
  srs: 'ky_srs',
  achievementsSeen: 'ky_achievements_seen',
  achievementsUnlockedAt: 'ky_achievements_unlocked_at',
  lastLevel: 'ky_last_level',
  dashboardAlert: 'ky_dashboard_alert',
  pendingCelebrations: 'ky_pending_celebrations',
  dashboardNotifications: 'ky_dashboard_notifications',
  srsBadgeAck: 'ky_srs_badge_ack',
} as const

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export interface AchievementRewardMeta {
  id: string
  title: string
  description: string
  icon: string
  color: string
  xp: number
}

export const ACHIEVEMENT_XP_MAP: Record<string, number> = {
  'first-book': 25,
  'first-finish': 120,
  'streak-3': 40,
  'streak-7': 80,
  'streak-30': 250,
  'reader-10': 100,
  'books-5': 100,
  'books-finish-3': 180,
  'vocab-50': 150,
  'games-5': 80,
  'streak-30-cur': 250,
  'books-10-start': 120,
}

export type PendingCelebration =
  | {
      key: string
      kind: 'achievement'
      achievementId: string
      title: string
      description: string
      icon: string
      color: string
      xp: number
      createdAt: string
    }
  | {
      key: string
      kind: 'level-up'
      level: number
      title: string
      totalXP: number
      createdAt: string
    }

export interface DashboardNotificationItem {
  id: string
  kind: 'achievement' | 'level-up'
  title: string
  description: string
  icon: string
  href: string
  xp?: number
  level?: number
  createdAt: string
  read: boolean
}

export interface SrsBadgeAck {
  dateKey: string
  ackCount: number
}

const MAX_NOTIFICATIONS = 20

function getDefaultStorage(): StorageLike | null {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage
  } catch {
    return null
  }
}

function emitNotificationsUpdated() {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(REWARD_NOTIFICATIONS_EVENT))
  window.dispatchEvent(new CustomEvent(DASHBOARD_BADGE_REFRESH_EVENT))
}

function readJson<T>(storage: StorageLike | null, key: string, fallback: T): T {
  if (!storage) return fallback
  try {
    const raw = storage.getItem(key)
    if (!raw) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function writeJson(storage: StorageLike | null, key: string, value: unknown): void {
  if (!storage) return
  try {
    storage.setItem(key, JSON.stringify(value))
  } catch {
    /* ignore quota / private mode */
  }
}

/** True whenever the user is actively reading a book inside the Reader route. */
export function isReaderPathname(pathname?: string | null): boolean {
  if (!pathname) return false
  return pathname === '/books/read' || pathname.startsWith('/books/read/')
}

/** Routes where global celebration popups must remain completely silent. */
export function isSuppressedCelebrationPathname(pathname?: string | null): boolean {
  if (!pathname) return false
  return (
    isReaderPathname(pathname) ||
    pathname === '/admin' ||
    pathname.startsWith('/admin/') ||
    pathname === '/onboarding'
  )
}

export interface PendingCelebrationSummary {
  mode: 'empty' | 'single-achievement' | 'single-level' | 'bundle'
  highestLevelUp: Extract<PendingCelebration, { kind: 'level-up' }> | null
  achievements: Array<Extract<PendingCelebration, { kind: 'achievement' }>>
  totalAchievementXP: number
  allKeys: string[]
}

/**
 * Collapses pending level-ups & achievements into a single cohesive reward presentation
 * so exiting the Reader after multiple unlocks feels rewarding without popup fatigue.
 */
export function summarizePendingCelebrations(
  items: PendingCelebration[],
): PendingCelebrationSummary {
  if (!Array.isArray(items) || items.length === 0) {
    return {
      mode: 'empty',
      highestLevelUp: null,
      achievements: [],
      totalAchievementXP: 0,
      allKeys: [],
    }
  }

  let highestLevelUp: Extract<PendingCelebration, { kind: 'level-up' }> | null = null
  const achievementMap = new Map<string, Extract<PendingCelebration, { kind: 'achievement' }>>()
  const allKeysSet = new Set<string>()

  for (const item of items) {
    allKeysSet.add(item.key)
    if (item.kind === 'level-up') {
      if (!highestLevelUp || item.level > highestLevelUp.level) {
        highestLevelUp = item
      }
    } else if (item.kind === 'achievement') {
      if (!achievementMap.has(item.achievementId)) {
        achievementMap.set(item.achievementId, item)
      }
    }
  }

  const achievements = Array.from(achievementMap.values())
  const totalAchievementXP = achievements.reduce((sum, a) => sum + (Number(a.xp) || 0), 0)
  const allKeys = Array.from(allKeysSet)

  if (!highestLevelUp && achievements.length === 1) {
    return {
      mode: 'single-achievement',
      highestLevelUp: null,
      achievements,
      totalAchievementXP,
      allKeys,
    }
  }

  if (highestLevelUp && achievements.length === 0) {
    return {
      mode: 'single-level',
      highestLevelUp,
      achievements: [],
      totalAchievementXP: 0,
      allKeys,
    }
  }

  if (!highestLevelUp && achievements.length === 0) {
    return {
      mode: 'empty',
      highestLevelUp: null,
      achievements: [],
      totalAchievementXP: 0,
      allKeys: [],
    }
  }

  return {
    mode: 'bundle',
    highestLevelUp,
    achievements,
    totalAchievementXP,
    allKeys,
  }
}

export function getLocalDateKey(now: Date = new Date()): string {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function readAchievementsSeen(storage: StorageLike | null = getDefaultStorage()): Set<string> {
  const arr = readJson<unknown>(storage, REWARD_STORAGE_KEYS.achievementsSeen, [])
  if (!Array.isArray(arr)) return new Set()
  return new Set(arr.filter((v): v is string => typeof v === 'string'))
}

export function markAchievementSeen(
  achievementId: string,
  storage: StorageLike | null = getDefaultStorage(),
): void {
  if (!storage || !achievementId) return
  const seen = readAchievementsSeen(storage)
  if (!seen.has(achievementId)) {
    seen.add(achievementId)
    writeJson(storage, REWARD_STORAGE_KEYS.achievementsSeen, [...seen])
  }
}

export function recordAchievementsUnlockedTimestamps(
  unlockedIds: string[],
  storage: StorageLike | null = getDefaultStorage(),
  nowIso: string = new Date().toISOString(),
): void {
  if (!storage || unlockedIds.length === 0) return
  const current = readJson<Record<string, string>>(
    storage,
    REWARD_STORAGE_KEYS.achievementsUnlockedAt,
    {},
  )
  let changed = false
  for (const id of unlockedIds) {
    if (!current[id]) {
      current[id] = nowIso
      changed = true
    }
  }
  if (changed) {
    writeJson(storage, REWARD_STORAGE_KEYS.achievementsUnlockedAt, current)
  }
}

export function readPendingCelebrations(
  storage: StorageLike | null = getDefaultStorage(),
): PendingCelebration[] {
  const list = readJson<unknown>(storage, REWARD_STORAGE_KEYS.pendingCelebrations, [])
  if (!Array.isArray(list)) return []
  return list.filter(
    (item): item is PendingCelebration =>
      Boolean(item && typeof item === 'object' && typeof (item as PendingCelebration).key === 'string'),
  )
}

export function readDashboardNotifications(
  storage: StorageLike | null = getDefaultStorage(),
): DashboardNotificationItem[] {
  const list = readJson<unknown>(storage, REWARD_STORAGE_KEYS.dashboardNotifications, [])
  if (!Array.isArray(list)) return []
  return list.filter(
    (item): item is DashboardNotificationItem =>
      Boolean(
        item &&
          typeof item === 'object' &&
          typeof (item as DashboardNotificationItem).id === 'string' &&
          typeof (item as DashboardNotificationItem).title === 'string',
      ),
  )
}

function appendDashboardNotification(
  item: DashboardNotificationItem,
  storage: StorageLike | null,
): boolean {
  if (!storage) return false
  const current = readDashboardNotifications(storage)
  if (current.some((n) => n.id === item.id)) {
    return false
  }
  const next = [item, ...current].slice(0, MAX_NOTIFICATIONS)
  writeJson(storage, REWARD_STORAGE_KEYS.dashboardNotifications, next)
  return true
}

/**
 * Enqueue a newly unlocked achievement so:
 *  - If user is outside Reader, GlobalCelebrations picks it up immediately.
 *  - If user is inside Reader, it waits safely in `ky_pending_celebrations`
 *    until the user exits the Reader or opens the app next time on a non-reader route.
 *  - Also records an explanatory notification entry for `/dashboard`.
 */
export function enqueueAchievementUnlock(
  meta: AchievementRewardMeta,
  storage: StorageLike | null = getDefaultStorage(),
  nowIso: string = new Date().toISOString(),
): boolean {
  if (!storage) return false
  const key = `ach:${meta.id}`
  const seen = readAchievementsSeen(storage)
  const pending = readPendingCelebrations(storage)
  const alreadyQueued = pending.some((p) => p.key === key)

  recordAchievementsUnlockedTimestamps([meta.id], storage, nowIso)

  let changed = false
  if (!seen.has(meta.id) && !alreadyQueued) {
    const entry: PendingCelebration = {
      key,
      kind: 'achievement',
      achievementId: meta.id,
      title: meta.title,
      description: meta.description,
      icon: meta.icon,
      color: meta.color,
      xp: meta.xp,
      createdAt: nowIso,
    }
    writeJson(storage, REWARD_STORAGE_KEYS.pendingCelebrations, [...pending, entry])
    changed = true
  }

  const addedNotif = appendDashboardNotification(
    {
      id: key,
      kind: 'achievement',
      title: `دستاورد «${meta.title}» باز شد`,
      description: meta.description,
      icon: meta.icon,
      href: '/achievements',
      xp: meta.xp,
      createdAt: nowIso,
      read: false,
    },
    storage,
  )

  if (changed || addedNotif) {
    emitNotificationsUpdated()
  }
  return changed || addedNotif
}

/**
 * Enqueue a level-up celebration + dashboard notification entry.
 */
export function enqueueLevelUp(
  detail: { level: number; title: string; totalXP: number },
  storage: StorageLike | null = getDefaultStorage(),
  nowIso: string = new Date().toISOString(),
): boolean {
  if (!storage || !Number.isFinite(detail.level) || detail.level <= 0) return false
  const key = `lvl:${detail.level}`
  const pending = readPendingCelebrations(storage)
  let changed = false

  if (!pending.some((p) => p.key === key)) {
    const entry: PendingCelebration = {
      key,
      kind: 'level-up',
      level: detail.level,
      title: detail.title,
      totalXP: detail.totalXP,
      createdAt: nowIso,
    }
    writeJson(storage, REWARD_STORAGE_KEYS.pendingCelebrations, [...pending, entry])
    changed = true
  }

  const addedNotif = appendDashboardNotification(
    {
      id: key,
      kind: 'level-up',
      title: `ارتقا به سطح ${detail.level}`,
      description: detail.title ? `عنوان جدید شما: ${detail.title}` : 'سطح مطالعه شما افزایش یافت!',
      icon: '⭐',
      href: '/dashboard#xp-section',
      level: detail.level,
      createdAt: nowIso,
      read: false,
    },
    storage,
  )

  if (changed || addedNotif) {
    emitNotificationsUpdated()
  }
  return changed || addedNotif
}

/**
 * Called ONLY after pending celebrations have actually been presented or
 * dismissed on a non-reader route. Marks achievements as seen and marks the
 * corresponding dashboard notifications as read so badges never linger stale.
 */
export function acknowledgePendingCelebrations(
  keys: string[],
  storage: StorageLike | null = getDefaultStorage(),
): void {
  if (!storage || !Array.isArray(keys) || keys.length === 0) return
  const keySet = new Set(keys.filter(Boolean))
  if (keySet.size === 0) return

  const pending = readPendingCelebrations(storage)
  let changed = false

  for (const item of pending) {
    if (keySet.has(item.key) && item.kind === 'achievement') {
      markAchievementSeen(item.achievementId, storage)
    }
  }

  const nextPending = pending.filter((p) => !keySet.has(p.key))
  if (nextPending.length !== pending.length) {
    writeJson(storage, REWARD_STORAGE_KEYS.pendingCelebrations, nextPending)
    changed = true
  }

  const currentNotifs = readDashboardNotifications(storage)
  let notifChanged = false
  const nextNotifs = currentNotifs.map((n) => {
    if (keySet.has(n.id) && !n.read) {
      notifChanged = true
      return { ...n, read: true }
    }
    return n
  })
  if (notifChanged) {
    writeJson(storage, REWARD_STORAGE_KEYS.dashboardNotifications, nextNotifs)
    changed = true
  }

  if (changed) {
    emitNotificationsUpdated()
  }
}

export function acknowledgePendingCelebration(
  key: string,
  storage: StorageLike | null = getDefaultStorage(),
): void {
  if (!key) return
  acknowledgePendingCelebrations([key], storage)
}

export function markDashboardNotificationRead(
  id: string,
  storage: StorageLike | null = getDefaultStorage(),
): void {
  if (!storage || !id) return
  const current = readDashboardNotifications(storage)
  let changed = false
  const next = current.map((item) => {
    if (item.id === id && !item.read) {
      changed = true
      return { ...item, read: true }
    }
    return item
  })
  if (changed) {
    writeJson(storage, REWARD_STORAGE_KEYS.dashboardNotifications, next)
    emitNotificationsUpdated()
  }
}

export function dismissDashboardNotification(
  id: string,
  storage: StorageLike | null = getDefaultStorage(),
): void {
  if (!storage || !id) return
  const current = readDashboardNotifications(storage)
  const next = current.filter((item) => item.id !== id)
  if (next.length !== current.length) {
    writeJson(storage, REWARD_STORAGE_KEYS.dashboardNotifications, next)
    emitNotificationsUpdated()
  }
}

export function markAllDashboardNotificationsRead(
  storage: StorageLike | null = getDefaultStorage(),
): void {
  if (!storage) return
  const current = readDashboardNotifications(storage)
  let changed = false
  const next = current.map((item) => {
    if (!item.read) {
      changed = true
      return { ...item, read: true }
    }
    return item
  })
  if (changed) {
    writeJson(storage, REWARD_STORAGE_KEYS.dashboardNotifications, next)
  }
  try {
    if (storage.getItem(REWARD_STORAGE_KEYS.dashboardAlert)) {
      storage.removeItem(REWARD_STORAGE_KEYS.dashboardAlert)
      changed = true
    }
  } catch {}
  if (changed) {
    emitNotificationsUpdated()
  }
}

export function dismissDueSrsBadgeForToday(
  dueCount: number,
  storage: StorageLike | null = getDefaultStorage(),
  now: Date = new Date(),
): void {
  if (!storage) return
  const payload: SrsBadgeAck = {
    dateKey: getLocalDateKey(now),
    ackCount: Math.max(0, dueCount),
  }
  writeJson(storage, REWARD_STORAGE_KEYS.srsBadgeAck, payload)
  emitNotificationsUpdated()
}

export function readDueSrsCount(
  storage: StorageLike | null = getDefaultStorage(),
  nowMs: number = Date.now(),
): number {
  const map = readJson<Record<string, { nextReview?: number }>>(
    storage,
    REWARD_STORAGE_KEYS.srs,
    {},
  )
  return Object.values(map).filter(
    (value) => typeof value?.nextReview === 'number' && value.nextReview <= nowMs,
  ).length
}

export function isDueSrsBadgeDismissedToday(
  dueCount: number,
  storage: StorageLike | null = getDefaultStorage(),
  now: Date = new Date(),
): boolean {
  if (dueCount <= 0) return true
  const ack = readJson<SrsBadgeAck | null>(storage, REWARD_STORAGE_KEYS.srsBadgeAck, null)
  if (!ack || typeof ack.dateKey !== 'string') return false
  const todayKey = getLocalDateKey(now)
  if (ack.dateKey !== todayKey) return false
  // Stay dismissed today unless NEW words became due beyond what the user dismissed
  return dueCount <= ack.ackCount
}
