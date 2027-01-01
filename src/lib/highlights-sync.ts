/**
 * src/lib/highlights-sync.ts
 * ---------------------------------------------------------------------------
 * Client-side bidirectional sync for reader highlights + bookmarks.
 *
 * Local storage remains the offline source of truth:
 *   • `ky_hl_<slug>` → Highlight[]
 *   • `ky_bm_<slug>` → ReaderBookmark[]
 *   • `ky_sync_meta_annotations` → Record<slug, ISO timestamp> (per-book LWW)
 *
 * `syncHighlightsAnnotations()` POSTs the local per-book snapshot to
 * `/api/highlights/sync` and applies the merged result back locally. The
 * server keeps the newest `updatedAt` per book, so additions, edits, and
 * deletions made offline on one device converge cleanly on other devices.
 */

import type { Highlight, ReaderBookmark } from '@/lib/reader/types';
import { STORAGE_KEYS } from '@/lib/storage-keys';

export interface SyncedBookAnnotations {
  highlights: Highlight[];
  bookmarks: ReaderBookmark[];
  updatedAt: string;
}

export type SyncedAnnotationsMap = Record<string, SyncedBookAnnotations>;

export const ANNOTATIONS_SYNC_EVENT = 'ky:annotations-synced';

const HIGHLIGHT_KEY_PREFIX = 'ky_hl_';
const BOOKMARK_KEY_PREFIX = 'ky_bm_';
const EPOCH_ISO = '1970-01-01T00:00:00.000Z';

function safeParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return parsed == null ? fallback : (parsed as T);
  } catch {
    return fallback;
  }
}

function readSyncMeta(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  const raw = safeParse<unknown>(localStorage.getItem(STORAGE_KEYS.annotationsSyncMeta), {});
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [slug, value] of Object.entries(raw as Record<string, unknown>)) {
    if (slug && typeof value === 'string' && Number.isFinite(Date.parse(value))) {
      out[slug] = value;
    }
  }
  return out;
}

function writeSyncMeta(meta: Record<string, string>): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEYS.annotationsSyncMeta, JSON.stringify(meta));
  } catch {
    // ignore quota / private mode
  }
}

/** Mark a book's annotations as locally modified (now). Called after every local write. */
export function recordAnnotationChange(slug: string, at?: string): void {
  if (typeof window === 'undefined' || !slug) return;
  const meta = readSyncMeta();
  meta[slug] = at ?? new Date().toISOString();
  writeSyncMeta(meta);
}

export function getLocalAnnotationsUpdatedAt(slug: string): string {
  return readSyncMeta()[slug] ?? EPOCH_ISO;
}

function parseHighlights(raw: string | null): Highlight[] {
  const parsed = safeParse<unknown>(raw, []);
  return Array.isArray(parsed)
    ? (parsed.filter(
        (h): h is Highlight =>
          Boolean(h) &&
          typeof h === 'object' &&
          typeof (h as { id?: unknown }).id === 'string' &&
          typeof (h as { text?: unknown }).text === 'string',
      ) as Highlight[])
    : [];
}

function parseBookmarks(raw: string | null): ReaderBookmark[] {
  const parsed = safeParse<unknown>(raw, []);
  return Array.isArray(parsed)
    ? (parsed.filter(
        (b): b is ReaderBookmark =>
          Boolean(b) &&
          typeof b === 'object' &&
          typeof (b as { id?: unknown }).id === 'string' &&
          typeof (b as { page?: unknown }).page === 'number',
      ) as ReaderBookmark[])
    : [];
}

function fallbackUpdatedAt(highlights: Highlight[], bookmarks: ReaderBookmark[]): string {
  let latest = 0;
  for (const h of highlights) {
    const ts = Number(h.timestamp);
    if (Number.isFinite(ts) && ts > latest) latest = ts;
  }
  for (const b of bookmarks) {
    const ts = Number(b.timestamp);
    if (Number.isFinite(ts) && ts > latest) latest = ts;
  }
  return latest > 0 ? new Date(latest).toISOString() : EPOCH_ISO;
}

/** Snapshot every book's local highlights + bookmarks with its LWW timestamp. */
export function readLocalAnnotations(): SyncedAnnotationsMap {
  if (typeof window === 'undefined') return {};
  const meta = readSyncMeta();
  const slugs = new Set<string>();
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key) continue;
    if (key.startsWith(HIGHLIGHT_KEY_PREFIX)) {
      const slug = key.slice(HIGHLIGHT_KEY_PREFIX.length);
      if (slug) slugs.add(slug);
    } else if (key.startsWith(BOOKMARK_KEY_PREFIX)) {
      const slug = key.slice(BOOKMARK_KEY_PREFIX.length);
      if (slug) slugs.add(slug);
    }
  }
  for (const slug of Object.keys(meta)) {
    if (slug) slugs.add(slug);
  }

  const out: SyncedAnnotationsMap = {};
  for (const slug of slugs) {
    const highlights = parseHighlights(
      localStorage.getItem(`${HIGHLIGHT_KEY_PREFIX}${slug}`),
    );
    const bookmarks = parseBookmarks(localStorage.getItem(`${BOOKMARK_KEY_PREFIX}${slug}`));
    const updatedAt = meta[slug] ?? fallbackUpdatedAt(highlights, bookmarks);
    out[slug] = { highlights, bookmarks, updatedAt };
  }
  return out;
}

/** Apply a merged server entry for one book to localStorage without re-bumping the timestamp. */
export function applyServerAnnotations(slug: string, entry: SyncedBookAnnotations): void {
  if (typeof window === 'undefined' || !slug) return;
  const highlights = Array.isArray(entry.highlights) ? entry.highlights : [];
  const bookmarks = Array.isArray(entry.bookmarks) ? entry.bookmarks : [];
  const updatedAt =
    typeof entry.updatedAt === 'string' && Number.isFinite(Date.parse(entry.updatedAt))
      ? entry.updatedAt
      : EPOCH_ISO;

  try {
    // Only create keys when there is data OR the book already had a local key
    // (an empty array is meaningful: it records a cross-device deletion).
    const hlKey = `${HIGHLIGHT_KEY_PREFIX}${slug}`;
    const bmKey = `${BOOKMARK_KEY_PREFIX}${slug}`;
    if (highlights.length > 0 || localStorage.getItem(hlKey) !== null) {
      localStorage.setItem(hlKey, JSON.stringify(highlights));
      window.dispatchEvent(new CustomEvent('ky:storage', { detail: { key: hlKey, value: highlights } }));
    }
    if (bookmarks.length > 0 || localStorage.getItem(bmKey) !== null) {
      localStorage.setItem(bmKey, JSON.stringify(bookmarks));
      window.dispatchEvent(new CustomEvent('ky:storage', { detail: { key: bmKey, value: bookmarks } }));
    }
  } catch {
    // ignore quota
  }
  recordAnnotationChange(slug, updatedAt);
  try {
    window.dispatchEvent(new CustomEvent(ANNOTATIONS_SYNC_EVENT, { detail: { slug } }));
  } catch {
    // ignore
  }
}

export interface HighlightsSyncResult {
  synced: boolean;
  changed: boolean;
}

/**
 * Push local annotations and apply newer server books. Safe to call on every
 * reconnect: no-ops offline, never throws.
 */
export async function syncHighlightsAnnotations(): Promise<HighlightsSyncResult> {
  if (typeof window === 'undefined') return { synced: false, changed: false };
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { synced: false, changed: false };
  }
  const local = readLocalAnnotations();
  try {
    const res = await fetch('/api/highlights/sync', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ books: local }),
    });
    if (!res.ok) return { synced: false, changed: false };
    const json = (await res.json().catch(() => null)) as { books?: unknown } | null;
    const merged =
      json && json.books && typeof json.books === 'object'
        ? (json.books as Record<string, SyncedBookAnnotations>)
        : null;
    if (!merged) return { synced: false, changed: false };

    let changed = false;
    for (const [slug, rawEntry] of Object.entries(merged)) {
      if (!slug || !rawEntry || typeof rawEntry !== 'object') continue;
      const serverTs = Number.isFinite(Date.parse(rawEntry.updatedAt))
        ? Date.parse(rawEntry.updatedAt)
        : 0;
      const localEntry = local[slug];
      const localTs = localEntry ? Date.parse(localEntry.updatedAt) || 0 : -1;
      if (localEntry && localTs >= serverTs) continue;
      applyServerAnnotations(slug, rawEntry);
      changed = true;
    }
    return { synced: true, changed };
  } catch {
    return { synced: false, changed: false };
  }
}
