'use client'

import { getQueryClient } from '@/components/providers/query-provider'

const PRIVATE_SW_CACHES = ['bookzi-api', 'bookzi-rsc', 'bookzi-nav', 'bookzi-user-api']

/**
 * Purges per-account client caches (React Query + SW HTML/RSC/legacy API
 * caches) on sign-out while preserving offline-downloaded books, dictionary,
 * and TTS audio clips.
 */
export async function clearPrivateClientCaches(): Promise<void> {
  try {
    getQueryClient().clear()
  } catch {
    // ignore if query client is unavailable
  }

  if (typeof window !== 'undefined' && 'caches' in window) {
    try {
      await Promise.all(PRIVATE_SW_CACHES.map((name) => window.caches.delete(name)))
    } catch {
      // ignore Cache Storage errors (e.g. private browsing restrictions)
    }
  }
}
