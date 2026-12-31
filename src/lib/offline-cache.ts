'use client';

/**
 * src/lib/offline-cache.ts
 * ---------------------------------------------------------------
 * Unified IndexedDB-backed offline store for Bookzi (via `idb-keyval`).
 *
 * Why this exists alongside the Service Worker (`src/app/sw.ts`):
 *   • The SW Cache API cannot reliably cache POST responses (such as
 *     `POST /api/tts` audio streams or `POST /api/dictionary` lookups)
 *     across all browsers.
 *   • Saving the library catalog snapshot (`BookListItem[]` + genres)
 *     in IndexedDB ensures `/library` always renders previously seen
 *     books even if the browser evicts the HTML/RSC cache offline.
 *   • Storing downloaded book pages and played TTS audio clips in
 *     IndexedDB gives true, deterministic offline reading & listening.
 * ---------------------------------------------------------------
 */

import { get, set, del, keys } from 'idb-keyval';
import type { BookListItem } from '@/lib/data';
import type { GenreInfo } from '@/lib/genres';

const LIBRARY_SNAPSHOT_KEY = 'bz:offline:library:v1';
const BOOK_PAGES_PREFIX = 'bz:offline:book-pages:';
const TTS_AUDIO_PREFIX = 'bz:offline:tts:';
const TTS_INDEX_KEY = 'bz:offline:tts:index';
const MAX_OFFLINE_TTS_CLIPS = 120;

export interface OfflineLibrarySnapshot {
  books: BookListItem[];
  genres: GenreInfo[];
  updatedAt: number;
}

export interface OfflineTtsClip {
  blob: Blob;
  wordBoundaries: Array<{ part: string; start: number; end: number }>;
  createdAt: number;
}

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof indexedDB !== 'undefined';
}

// ── Library Snapshot ───────────────────────────────────────────────────────

export async function saveOfflineLibrarySnapshot(
  books: BookListItem[],
  genres: GenreInfo[] = [],
): Promise<void> {
  if (!isBrowser() || books.length === 0) return;
  try {
    const snapshot: OfflineLibrarySnapshot = {
      books,
      genres,
      updatedAt: Date.now(),
    };
    await set(LIBRARY_SNAPSHOT_KEY, snapshot);
  } catch {
    // IndexedDB unavailable (private mode / quota) — fail silently
  }
}

export async function getOfflineLibrarySnapshot(): Promise<OfflineLibrarySnapshot | null> {
  if (!isBrowser()) return null;
  try {
    const snap = await get<OfflineLibrarySnapshot>(LIBRARY_SNAPSHOT_KEY);
    if (!snap || !Array.isArray(snap.books)) return null;
    return snap;
  } catch {
    return null;
  }
}

// ── Downloaded Book Pages ──────────────────────────────────────────────────

export async function saveOfflineBookPages<T = unknown>(slug: string, pages: T[]): Promise<void> {
  await saveOfflineBookPagesStrict(slug, pages);
}

/** Like `saveOfflineBookPages`, but reports whether the IndexedDB write succeeded. */
export async function saveOfflineBookPagesStrict<T = unknown>(
  slug: string,
  pages: T[],
): Promise<boolean> {
  if (!isBrowser() || !slug || pages.length === 0) return false;
  try {
    await set(`${BOOK_PAGES_PREFIX}${slug}`, {
      slug,
      pages,
      updatedAt: Date.now(),
    });
    return true;
  } catch {
    // Best-effort offline cache (quota exceeded / private mode)
    return false;
  }
}

export async function getOfflineBookPages<T = unknown>(slug: string): Promise<T[] | null> {
  if (!isBrowser() || !slug) return null;
  try {
    const data = await get<{ slug: string; pages: T[]; updatedAt: number }>(
      `${BOOK_PAGES_PREFIX}${slug}`,
    );
    return data?.pages ?? null;
  } catch {
    return null;
  }
}

export async function removeOfflineBookPages(slug: string): Promise<void> {
  if (!isBrowser() || !slug) return;
  try {
    await del(`${BOOK_PAGES_PREFIX}${slug}`);
  } catch {
    // ignore
  }
}

export async function listOfflineBookSlugs(): Promise<string[]> {
  if (!isBrowser()) return [];
  try {
    const allKeys = await keys();
    return allKeys
      .map((k) => String(k))
      .filter((k) => k.startsWith(BOOK_PAGES_PREFIX))
      .map((k) => k.slice(BOOK_PAGES_PREFIX.length));
  } catch {
    return [];
  }
}

// ── Offline TTS Audio Clips (works for POST /api/tts!) ─────────────────────

export async function saveOfflineTtsAudio(
  cacheKey: string,
  blob: Blob,
  wordBoundaries: Array<{ part: string; start: number; end: number }>,
): Promise<void> {
  if (!isBrowser() || !cacheKey || blob.size === 0) return;
  try {
    const entry: OfflineTtsClip = {
      blob,
      wordBoundaries,
      createdAt: Date.now(),
    };
    await set(`${TTS_AUDIO_PREFIX}${cacheKey}`, entry);

    const idx = (await get<string[]>(TTS_INDEX_KEY)) ?? [];
    const nextIdx = [...idx.filter((k) => k !== cacheKey), cacheKey];
    while (nextIdx.length > MAX_OFFLINE_TTS_CLIPS) {
      const oldest = nextIdx.shift();
      if (oldest) await del(`${TTS_AUDIO_PREFIX}${oldest}`).catch(() => {});
    }
    await set(TTS_INDEX_KEY, nextIdx);
  } catch {
    // Quota full or private mode — best-effort
  }
}

export async function getOfflineTtsAudio(cacheKey: string): Promise<OfflineTtsClip | null> {
  if (!isBrowser() || !cacheKey) return null;
  try {
    const clip = await get<OfflineTtsClip>(`${TTS_AUDIO_PREFIX}${cacheKey}`);
    return clip?.blob ? clip : null;
  } catch {
    return null;
  }
}
