'use client'

import { useEffect } from 'react'
import { useSession } from 'next-auth/react'
import { getLocalProgress, replaceLocalProgress } from '@/hooks/reader/use-local-progress'
import { readCollections, writeCollections, DEFAULT_COLLECTIONS, type Collection } from '@/lib/collections'
import { readReadingHistory, type GoalsConfig, type ReadingHistoryDay } from '@/lib/goals'
import { STORAGE_KEYS } from '@/lib/storage-keys'
import { mergeServerProgress, parseStoredArray, type ServerProgress } from '@/lib/sync-data'
import { getQueryClient } from '@/components/providers/query-provider'
import { queryKeys } from '@/lib/api/queries'
import { getOfflineVocab, mergeVocabLists } from '@/lib/offline-vocab'
import { reconcileOfflineData, recordGoalsSyncSnapshot } from '@/lib/offline-reconcile'

interface SyncPayload {
  settings: Record<string, unknown> | string | null
  collections: (Omit<Collection, 'bookSlugs'> & { bookSlugs: string })[]
  goals: Record<string, { target: number; unit: string }>
  history: (Omit<ReadingHistoryDay, 'byHour'> & { byHour: string })[]
  progress: ServerProgress[]
  vocabulary: unknown[]
}

function persist(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
    window.dispatchEvent(new CustomEvent('ky:storage', { detail: { key, value } }))
  } catch {
    /* ignore quota / private mode */
  }
}

/** Hydrate the actual storage used by each feature; cancel stale account fetches. */
export function useSyncOnAuth() {
  const { data: session, status } = useSession()
  const userId = session?.user?.id

  useEffect(() => {
    if (status !== 'authenticated' || !userId) return
    const controller = new AbortController()
    async function sync() {
      // Offline: nothing to fetch — reconcile runs on the next reconnect.
      if (typeof navigator !== 'undefined' && !navigator.onLine) return
      try {
        // Push local offline changes first so the full snapshot we pull below
        // already contains them (and server-side LWW merges are respected).
        try {
          await reconcileOfflineData()
        } catch {
          /* best-effort — never block the pull */
        }
        if (controller.signal.aborted) return

        const response = await fetch('/api/sync/full', {
          cache: 'no-store',
          signal: controller.signal,
        })
        if (!response.ok) throw new Error('Sync failed: ' + response.status)
        const data: SyncPayload = await response.json()
        if (controller.signal.aborted) return

        const collections = new Map(readCollections().map(c => [c.name, c]))
        for (const row of data.collections) {
          const existing = collections.get(row.name)
          if (existing && Date.parse(existing.updatedAt) > Date.parse(row.updatedAt)) continue
          const defaultCollection = DEFAULT_COLLECTIONS.find(c => c.name === row.name)
          collections.set(row.name, {
            ...row,
            id: defaultCollection?.id ?? row.id,
            isDefault: Boolean(defaultCollection),
            bookSlugs: parseStoredArray<string>(row.bookSlugs),
          })
        }
        writeCollections([...collections.values()])
        let localGoals: Record<string, { target: number; unit: string }> = {}
        try {
          const rawLocalGoals = localStorage.getItem(STORAGE_KEYS.goals)
          if (rawLocalGoals) {
            const parsed = JSON.parse(rawLocalGoals)
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
              localGoals = parsed
            }
          }
        } catch {
          localGoals = {}
        }
        const mergedGoals = { ...localGoals, ...(data.goals || {}) }
        persist(STORAGE_KEYS.goals, mergedGoals)
        if (
          mergedGoals.daily &&
          mergedGoals.weekly &&
          mergedGoals.monthly
        ) {
          recordGoalsSyncSnapshot(mergedGoals as unknown as GoalsConfig)
        }

        const history = new Map(readReadingHistory().map(day => [day.date, day]))
        for (const row of data.history) {
          const local = history.get(row.date)
          const hours = parseStoredArray<number>(row.byHour)
          history.set(row.date, {
            date: row.date,
            pages: Math.max(local?.pages ?? 0, row.pages),
            seconds: Math.max(local?.seconds ?? 0, row.seconds),
            byHour: Array.from({ length: 24 }, (_, hour) => Math.max(local?.byHour?.[hour] ?? 0, Number(hours[hour]) || 0)),
          })
        }
        persist(STORAGE_KEYS.readingHistory, [...history.values()].sort((a, b) => a.date.localeCompare(b.date)))
        if (data.settings) {
          try {
            const parsedSettings =
              typeof data.settings === 'string' ? JSON.parse(data.settings) : data.settings
            if (parsedSettings && typeof parsedSettings === 'object' && !Array.isArray(parsedSettings)) {
              persist(STORAGE_KEYS.settings, parsedSettings)
            }
          } catch {
            /* retain valid local settings */
          }
        }
        // Use replaceLocalProgress so the module-level progress cache is
        // invalidated + same-tab listeners are notified (mergeServerProgress
        // converts API 1-based pages to the reader's 0-based index).
        replaceLocalProgress(mergeServerProgress(getLocalProgress(), data.progress))
        const localOfflineWords = getOfflineVocab() as unknown as Array<{ word: string; id?: string }>
        const mergedVocabulary = mergeVocabLists(
          Array.isArray(data.vocabulary) ? (data.vocabulary as Array<{ word: string; id?: string }>) : [],
          localOfflineWords,
        )
        try {
          getQueryClient().setQueryData(queryKeys.vocabulary, mergedVocabulary)
        } catch {
          /* QueryClient not ready */
        }
      } catch (error) {
        if (
          !controller.signal.aborted &&
          (typeof navigator === 'undefined' || navigator.onLine)
        ) {
          console.warn('[Sync] Failed; local data retained.', error)
        }
      }
    }
    void sync()
    window.addEventListener('online', sync)
    return () => {
      controller.abort()
      window.removeEventListener('online', sync)
    }
  }, [status, userId])
}
