'use client'

import { useCallback, useEffect, useState } from 'react'
import {
  DEFAULT_PREFERENCES,
  type ReadingPreferences,
  type ReaderTheme,
  type ReaderLanguage,
} from '@/lib/reader/types'
import { STORAGE_KEYS } from '@/lib/storage-keys'

const KEY = STORAGE_KEYS.readerPrefs

/**
 * Merge stored prefs over the current defaults. Legacy saved prefs written
 * before English defaulted to Vazirmatn carry `fontFamilyEn: 'georgia'`
 * even when the user never touched the font picker — reset those to the new
 * default while preserving any font the user explicitly chose.
 */
function normalizePrefs(raw: unknown): ReadingPreferences {
  const parsed = (
    raw && typeof raw === 'object' ? raw : {}
  ) as Partial<ReadingPreferences>
  const next = { ...DEFAULT_PREFERENCES, ...parsed }
  if (!parsed.fontFamilyEnCustom && parsed.fontFamilyEn === 'georgia') {
    next.fontFamilyEn = DEFAULT_PREFERENCES.fontFamilyEn
  }
  if (!parsed.fontFamilyFaCustom && parsed.fontFamilyFa === undefined) {
    next.fontFamilyFa = DEFAULT_PREFERENCES.fontFamilyFa
  }
  return next
}

export function useReadingPreferences() {
  const [prefs, setPrefs] = useState<ReadingPreferences>(DEFAULT_PREFERENCES)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY)
      if (raw) {
        const normalized = normalizePrefs(JSON.parse(raw))
        setPrefs(normalized)
        // Persist the migrated prefs so we don't re-evaluate on every load.
        try {
          localStorage.setItem(KEY, JSON.stringify(normalized))
        } catch {}
      }
    } catch {
    } finally {
      setLoaded(true)
    }
    // Cross-tab sync: when another tab updates reader prefs, re-read so the
    // user's theme/font choices stay consistent across open tabs.
    const onStorage = (e: StorageEvent) => {
      if (e.key !== KEY) return
      try {
        const raw = e.newValue
        setPrefs(raw ? normalizePrefs(JSON.parse(raw)) : DEFAULT_PREFERENCES)
      } catch {
        /* ignore corrupt writes */
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const update = useCallback(
    <K extends keyof ReadingPreferences>(key: K, value: ReadingPreferences[K]) => {
      setPrefs((prev) => {
        const next = { ...prev, [key]: value }
        if (key === 'fontFamilyEn') next.fontFamilyEnCustom = true
        if (key === 'fontFamilyFa') next.fontFamilyFaCustom = true
        try {
          localStorage.setItem(KEY, JSON.stringify(next))
        } catch {}
        return next
      })
    },
    [],
  )

  const setTheme = useCallback(
    (t: ReaderTheme) => update('theme', t),
    [update],
  )
  const setLanguage = useCallback(
    (l: ReaderLanguage) => update('language', l),
    [update],
  )

  return { prefs, update, setTheme, setLanguage, loaded }
}
