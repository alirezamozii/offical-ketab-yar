import { get, set, del } from 'idb-keyval'
import { StateStorage } from 'zustand/middleware'

/**
 * Custom storage for Zustand that uses IndexedDB via idb-keyval.
 * This bypasses the 5MB size limit of standard localStorage and is
 * essential for storing large data like downloaded books and images
 * offline, enabling a true local-first architecture.
 */
function getBrowserLocalStorage(): Storage | null {
  if (typeof window === 'undefined') return null
  try {
    return typeof window.localStorage !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

function fallbackGet(name: string): string | null {
  try {
    return getBrowserLocalStorage()?.getItem(name) ?? null
  } catch {
    return null
  }
}

function fallbackSet(name: string, value: string): void {
  try {
    getBrowserLocalStorage()?.setItem(name, value)
  } catch {
    /* ignore storage quota / private mode errors */
  }
}

function fallbackRemove(name: string): void {
  try {
    getBrowserLocalStorage()?.removeItem(name)
  } catch {
    /* ignore */
  }
}

export const idbStorage: StateStorage = {
  getItem: async (name: string): Promise<string | null> => {
    if (typeof indexedDB === 'undefined') return fallbackGet(name)
    try {
      const value = await get<string>(name)
      return value ?? fallbackGet(name)
    } catch {
      return fallbackGet(name)
    }
  },
  setItem: async (name: string, value: string): Promise<void> => {
    if (typeof indexedDB === 'undefined') {
      fallbackSet(name, value)
      return
    }
    try {
      await set(name, value)
    } catch {
      fallbackSet(name, value)
    }
  },
  removeItem: async (name: string): Promise<void> => {
    if (typeof indexedDB === 'undefined') {
      fallbackRemove(name)
      return
    }
    try {
      await del(name)
    } catch {
      fallbackRemove(name)
    }
  },
}
