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
const WANTED_BOOKS_KEY = 'bz:offline:wanted-books:v1';
const EXCLUDED_BOOKS_KEY = 'bz:offline:excluded-books:v1';

export const OFFLINE_BOOK_WANTED_EVENT = 'bookzi:offline-book-wanted';

function readSlugList(key: string): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return Array.from(
      new Set(
        parsed
          .filter((v): v is string => typeof v === 'string')
          .map((v) => v.trim())
          .filter(Boolean),
      ),
    );
  } catch {
    return [];
  }
}

function writeSlugList(key: string, slugs: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(Array.from(new Set(slugs)).filter(Boolean)));
  } catch {
    // ignore quota / private mode
  }
}

/**
 * Mark a book as one the user is reading/opened — it will be included in the
 * automatic offline download for the user's own books.
 */
export function addWantedOfflineBook(slug: string): void {
  if (typeof window === 'undefined' || !slug) return;
  const clean = slug.trim();
  if (!clean) return;
  const wanted = readSlugList(WANTED_BOOKS_KEY);
  let changed = false;
  if (!wanted.includes(clean)) {
    wanted.push(clean);
    writeSlugList(WANTED_BOOKS_KEY, wanted);
    changed = true;
  }
  const excluded = readSlugList(EXCLUDED_BOOKS_KEY);
  if (excluded.includes(clean)) {
    writeSlugList(
      EXCLUDED_BOOKS_KEY,
      excluded.filter((s) => s !== clean),
    );
  }
  if (changed) {
    try {
      window.dispatchEvent(
        new CustomEvent(OFFLINE_BOOK_WANTED_EVENT, { detail: { slug: clean } }),
      );
    } catch {
      // ignore
    }
  }
}

export function getWantedOfflineBooks(): string[] {
  return readSlugList(WANTED_BOOKS_KEY);
}

export function excludeOfflineBook(slug: string): void {
  if (typeof window === 'undefined' || !slug) return;
  const clean = slug.trim();
  if (!clean) return;
  const excluded = readSlugList(EXCLUDED_BOOKS_KEY);
  if (!excluded.includes(clean)) {
    excluded.push(clean);
    writeSlugList(EXCLUDED_BOOKS_KEY, excluded);
  }
  const wanted = readSlugList(WANTED_BOOKS_KEY);
  if (wanted.includes(clean)) {
    writeSlugList(
      WANTED_BOOKS_KEY,
      wanted.filter((s) => s !== clean),
    );
  }
}

export function getExcludedOfflineBooks(): string[] {
  return readSlugList(EXCLUDED_BOOKS_KEY);
}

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

/**
 * Merge incoming pages with any already-cached pages by `pageNumber`.
 * The reader writes only the pages it has fetched so far while the offline
 * package writes the whole book; merging prevents a partial reader save from
 * shrinking a complete offline download (and vice versa).
 */
function mergePagesByNumber<T>(existing: T[], incoming: T[]): T[] {
  const pageNumberOf = (value: unknown): number | null => {
    if (!value || typeof value !== 'object') return null;
    const n = (value as { pageNumber?: unknown }).pageNumber;
    return typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : null;
  };
  const map = new Map<number, T>();
  for (const page of existing) {
    const n = pageNumberOf(page);
    if (n !== null) map.set(n, page);
  }
  if (map.size === 0) {
    // Existing data has no usable page numbers — keep whichever set is larger.
    return incoming.length >= existing.length ? incoming : existing;
  }
  for (const page of incoming) {
    const n = pageNumberOf(page);
    if (n !== null) map.set(n, page);
  }
  if (incoming.some((page) => pageNumberOf(page) === null)) {
    // Non-numbered entries: fall back to incoming if it is a complete rewrite.
    if (incoming.length > map.size) return incoming;
  }
  return [...map.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, page]) => page);
}

/** Like `saveOfflineBookPages`, but reports whether the IndexedDB write succeeded. */
export async function saveOfflineBookPagesStrict<T = unknown>(
  slug: string,
  pages: T[],
): Promise<boolean> {
  if (!isBrowser() || !slug || pages.length === 0) return false;
  try {
    const key = `${BOOK_PAGES_PREFIX}${slug}`;
    let nextPages: T[] = pages;
    try {
      const existing = await get<{ pages?: T[] }>(key);
      if (Array.isArray(existing?.pages) && existing.pages.length > 0) {
        nextPages = mergePagesByNumber(existing.pages, pages);
      }
    } catch {
      // ignore read errors — write incoming directly
    }
    await set(key, {
      slug,
      pages: nextPages,
      updatedAt: Date.now(),
    });
    return true;
  } catch {
    // Best-effort offline cache (quota exceeded / private mode)
    return false;
  }
}

/**
 * Atomically replace all cached pages for a book with a freshly downloaded
 * full snapshot. Unlike `saveOfflineBookPagesStrict`, this drops stale
 * trailing pages when an edited book shrinks or has pages removed.
 */
export async function replaceOfflineBookPages<T = unknown>(
  slug: string,
  pages: T[],
): Promise<boolean> {
  if (!isBrowser() || !slug || pages.length === 0) return false;
  try {
    const key = `${BOOK_PAGES_PREFIX}${slug}`;
    await set(key, {
      slug,
      pages,
      updatedAt: Date.now(),
    });
    return true;
  } catch {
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
