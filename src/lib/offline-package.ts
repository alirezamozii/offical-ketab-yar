'use client';

/**
 * src/lib/offline-package.ts
 * ---------------------------------------------------------------------------
 * Offline app package manager for Bookzi.
 *
 * Downloading the package stores:
 *   • Catalog snapshot (all books metadata + genres) in IndexedDB
 *   • Full book pages (bilingual text + metadata) in IndexedDB ONLY for the
 *     user's own books: read / in-progress / favorited / collected / opened
 *     (`collectUserRelevantBookSlugs`), never the entire site catalog
 *   • Covers / author photos / embedded illustrations in Cache Storage
 *     (`bookzi-images`)
 *   • Core route HTML shells + author/blog/book pages for the user's books
 *     in `bookzi-nav`
 *   • Public catalog JSON endpoints + private user dashboard endpoints
 *
 * Reconnect sync checks `/api/offline/manifest` silently and downloads only
 * new relevant books / changed books (delta) — no reloads, no wipes, no
 * user-facing errors. Newly opened/read books are added automatically.
 */

import { useEffect, useState } from 'react';
import { del, get, keys, set } from 'idb-keyval';
import {
  excludeOfflineBook,
  getExcludedOfflineBooks,
  getWantedOfflineBooks,
  removeOfflineBookPages,
  replaceOfflineBookPages,
  saveOfflineLibrarySnapshot,
} from '@/lib/offline-cache';
import { setBookFullyCached } from '@/lib/book-prefetcher';
import {
  BYPASS_CACHE_HEADER,
  OFFLINE_CORE_ROUTES,
  PREFETCH_HEADER,
  type OfflineManifest,
  type OfflineManifestBook,
} from '@/lib/offline-manifest';

const PACKAGE_STORAGE_KEY = 'bz:offline:package:v1';
const BOOK_PAGES_PREFIX = 'bz:offline:book-pages:';
const FULLY_CACHED_KEY = 'ky_fully_cached_books';

const NAV_CACHE = 'bookzi-nav';
const PUBLIC_API_CACHE = 'bookzi-public-api';
const USER_API_CACHE = 'bookzi-user-api';
const IMAGE_CACHE = 'bookzi-images';

const PAGE_CHUNK_SIZE = 50;
const IMAGE_CONCURRENCY = 4;
const ROUTE_CONCURRENCY = 4;

/**
 * LocalStorage keys (direct, without importing the React-heavy registry) that
 * tell us which books belong to this user: reading progress, favorites,
 * collections, onboarding pick, recent pages/sessions, highlights/bookmarks
 * and the explicit "wanted" list written when a reader is opened.
 */
const USER_BOOK_STORAGE_KEYS = {
  progress: 'ky_progress',
  favorites: 'ky_favorites',
  collections: 'ky_collections',
  onboarding: 'ky_onboarding',
  recentPages: 'ky_recent_pages',
  sessionHistory: 'ky_reader_session_history',
} as const;

const PER_BOOK_KEY_PREFIXES = ['ky_hl_', 'ky_bm_', 'ky_chat_', 'ky_complete_'];

function parseStored(raw: string | null): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function addSlugValue(target: Set<string>, value: unknown): void {
  if (typeof value === 'string') {
    const clean = value.trim();
    if (clean) target.add(clean);
    return;
  }
  if (value && typeof value === 'object') {
    const slug = (value as { slug?: unknown }).slug;
    if (typeof slug === 'string' && slug.trim()) target.add(slug.trim());
  }
}

function addSlugCollection(target: Set<string>, value: unknown): void {
  if (Array.isArray(value)) {
    for (const item of value) addSlugValue(target, item);
    return;
  }
  if (value && typeof value === 'object') {
    // Favorites/progress can be a map keyed by slug (`{ [slug]: {...} }`)
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (key.trim()) target.add(key.trim());
      addSlugValue(target, entry);
    }
  }
}

/**
 * Slugs of the books that belong to this user and should be downloadable for
 * offline reading: previously read / in-progress books, favorites,
 * collections, onboarding pick, recent pages and annotated books. Books the
 * whole site happens to host are NOT included — only the user's own shelf.
 */
export function collectUserRelevantBookSlugs(): string[] {
  if (typeof window === 'undefined') return [];
  const slugs = new Set<string>();
  try {
    const progress = parseStored(localStorage.getItem(USER_BOOK_STORAGE_KEYS.progress));
    if (progress && typeof progress === 'object') {
      for (const key of Object.keys(progress as Record<string, unknown>)) {
        if (key.trim()) slugs.add(key.trim());
      }
    }

    addSlugCollection(
      slugs,
      parseStored(localStorage.getItem(USER_BOOK_STORAGE_KEYS.favorites)),
    );

    const collections = parseStored(localStorage.getItem(USER_BOOK_STORAGE_KEYS.collections));
    if (Array.isArray(collections)) {
      for (const collection of collections) {
        const list = (collection as { bookSlugs?: unknown } | null)?.bookSlugs;
        if (Array.isArray(list)) {
          for (const item of list) addSlugValue(slugs, item);
        }
      }
    }

    const onboarding = parseStored(localStorage.getItem(USER_BOOK_STORAGE_KEYS.onboarding));
    if (onboarding && typeof onboarding === 'object') {
      addSlugValue(slugs, (onboarding as { firstBookSlug?: unknown }).firstBookSlug);
    }

    addSlugCollection(
      slugs,
      parseStored(localStorage.getItem(USER_BOOK_STORAGE_KEYS.recentPages)),
    );
    addSlugCollection(
      slugs,
      parseStored(localStorage.getItem(USER_BOOK_STORAGE_KEYS.sessionHistory)),
    );

    for (const slug of getWantedOfflineBooks()) addSlugValue(slugs, slug);

    // Per-book keys: highlights, bookmarks, chat, completion flags.
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key) continue;
      for (const prefix of PER_BOOK_KEY_PREFIXES) {
        if (key.startsWith(prefix) && key.length > prefix.length) {
          addSlugValue(slugs, key.slice(prefix.length));
          break;
        }
      }
    }
  } catch {
    // localStorage unavailable — no user books to add.
  }

  for (const excluded of getExcludedOfflineBooks()) slugs.delete(excluded);
  return [...slugs];
}

/** Must stay in sync with PRIVATE_API_PREFIXES in `src/app/sw.ts`. */
const PRIVATE_API_PREFIXES = [
  '/api/xp',
  '/api/achievements',
  '/api/stats',
  '/api/goals',
  '/api/activity',
  '/api/leaderboard',
  '/api/vocabulary',
  '/api/reading',
  '/api/collections',
  '/api/notifications',
  '/api/settings',
];

function isPrivateApiUrl(rawUrl: string): boolean {
  try {
    const pathname = new URL(rawUrl, 'http://localhost').pathname;
    return PRIVATE_API_PREFIXES.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
    );
  } catch {
    return false;
  }
}

const CATALOG_WARM_URLS = [
  '/api/genres',
  '/api/authors',
  '/api/quotes',
  '/api/search/popular',
  '/api/books?paginated=1&limit=100',
  '/api/books?limit=100',
  '/api/books?sort=rating&limit=100',
  '/api/blog?limit=50',
];

/**
 * Personal read-only dashboard/sync endpoints warmed so stats, achievements,
 * goals, vocabulary games and dashboard widgets all work offline even if the
 * user never visited those pages online before going offline.
 */
const USER_DATA_WARM_URLS = [
  '/api/xp',
  '/api/achievements',
  '/api/stats',
  '/api/goals',
  '/api/activity',
  '/api/challenges',
  '/api/leaderboard?period=week',
  '/api/leaderboard?period=month',
  '/api/leaderboard?period=all',
  '/api/vocabulary',
  '/api/vocabulary/daily-words',
  '/api/reading/progress',
  '/api/reading/history/sync',
  '/api/collections/sync',
  '/api/settings',
  '/api/notifications',
  '/api/bookshelf.json',
];

export interface OfflineBookRecord {
  revision: string;
  downloadedAt: number;
  pages: number;
}

export interface OfflinePackageState {
  version: 1;
  installed: boolean;
  installedAt: number | null;
  updatedAt: number | null;
  lastCheckedAt: number | null;
  bundleRevision: string | null;
  books: Record<string, OfflineBookRecord>;
  failed: Record<string, string>;
  autoUpdate: boolean;
  totalBooks: number;
  totalPages: number;
}

export interface OfflinePackageProgress {
  mode: 'download' | 'update';
  phase: 'manifest' | 'catalog' | 'routes' | 'books' | 'images' | 'done';
  current: number;
  total: number;
  percent: number;
  message: string;
  bookSlug?: string;
  bookTitle?: string;
}

export interface OfflinePackageSyncResult {
  updated: boolean;
  downloadedBooks: number;
  failedBooks?: number;
  skipped?: boolean;
}

export interface OfflinePackageSyncOptions {
  silent?: boolean;
  force?: boolean;
  minIntervalMs?: number;
}

const DEFAULT_STATE: OfflinePackageState = {
  version: 1,
  installed: false,
  installedAt: null,
  updatedAt: null,
  lastCheckedAt: null,
  bundleRevision: null,
  books: {},
  failed: {},
  autoUpdate: true,
  totalBooks: 0,
  totalPages: 0,
};

function cloneDefault(): OfflinePackageState {
  return {
    ...DEFAULT_STATE,
    books: {},
    failed: {},
  };
}

function normalizeState(raw: Partial<OfflinePackageState> | null | undefined): OfflinePackageState {
  if (!raw || typeof raw !== 'object') return cloneDefault();
  const books: Record<string, OfflineBookRecord> = {};
  if (raw.books && typeof raw.books === 'object') {
    for (const [slug, record] of Object.entries(raw.books)) {
      if (!slug || !record || typeof record !== 'object') continue;
      const rec = record as Partial<OfflineBookRecord>;
      books[slug] = {
        revision: String(rec.revision ?? ''),
        downloadedAt: Number.isFinite(rec.downloadedAt) ? Number(rec.downloadedAt) : 0,
        pages: Number.isFinite(rec.pages) ? Number(rec.pages) : 0,
      };
    }
  }
  const failed: Record<string, string> = {};
  if (raw.failed && typeof raw.failed === 'object') {
    for (const [slug, msg] of Object.entries(raw.failed)) {
      if (slug) failed[slug] = String(msg ?? '');
    }
  }
  return {
    version: 1,
    installed: Boolean(raw.installed),
    installedAt: typeof raw.installedAt === 'number' ? raw.installedAt : null,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : null,
    lastCheckedAt: typeof raw.lastCheckedAt === 'number' ? raw.lastCheckedAt : null,
    bundleRevision: typeof raw.bundleRevision === 'string' ? raw.bundleRevision : null,
    books,
    failed,
    autoUpdate: raw.autoUpdate !== false,
    totalBooks: typeof raw.totalBooks === 'number' ? raw.totalBooks : 0,
    totalPages: typeof raw.totalPages === 'number' ? raw.totalPages : 0,
  };
}

// ── In-memory store + subscriptions ─────────────────────────────────────────

let memoryState: OfflinePackageState | null = null;
let loadedFromIdb = false;
let loadPromise: Promise<OfflinePackageState> | null = null;
let currentProgress: OfflinePackageProgress | null = null;
let activeMode: 'download' | 'update' | null = null;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      // ignore listener errors
    }
  }
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent('bookzi:offline-package-state'));
    } catch {
      // ignore
    }
  }
}

function setProgress(progress: OfflinePackageProgress | null): void {
  currentProgress = progress;
  notify();
}

async function commitState(next: OfflinePackageState): Promise<void> {
  memoryState = next;
  notify();
  if (typeof window === 'undefined') return;
  try {
    await set(PACKAGE_STORAGE_KEY, next);
  } catch {
    // IndexedDB quota/unavailable — in-memory state still works.
  }
}

export async function loadOfflinePackageState(): Promise<OfflinePackageState> {
  if (typeof window === 'undefined') return cloneDefault();
  if (loadedFromIdb && memoryState) return memoryState;
  if (!loadPromise) {
    loadPromise = (async () => {
      try {
        const stored = await get<Partial<OfflinePackageState>>(PACKAGE_STORAGE_KEY);
        memoryState = normalizeState(stored);
      } catch {
        memoryState = cloneDefault();
      }
      loadedFromIdb = true;
      notify();
      return memoryState;
    })();
  }
  await loadPromise;
  return memoryState ?? cloneDefault();
}

/** Synchronous snapshot (default state before load completes). */
export function getOfflinePackageSnapshot(): OfflinePackageState {
  return memoryState ?? cloneDefault();
}

export function getCurrentOfflineProgress(): OfflinePackageProgress | null {
  return currentProgress;
}

export function isOfflinePackageBusy(): boolean {
  return activeMode !== null;
}

export function subscribeOfflinePackage(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useOfflinePackage(): {
  state: OfflinePackageState;
  progress: OfflinePackageProgress | null;
  busy: boolean;
} {
  const [state, setState] = useState<OfflinePackageState>(() =>
    memoryState ? { ...memoryState } : cloneDefault(),
  );
  const [progress, setProgressState] = useState<OfflinePackageProgress | null>(() =>
    currentProgress ? { ...currentProgress } : null,
  );
  const [busy, setBusy] = useState<boolean>(() => activeMode !== null);

  useEffect(() => {
    let active = true;
    const sync = () => {
      if (!active) return;
      setState(memoryState ? { ...memoryState } : cloneDefault());
      setProgressState(currentProgress ? { ...currentProgress } : null);
      setBusy(activeMode !== null);
    };
    const unsubscribe = subscribeOfflinePackage(sync);
    void loadOfflinePackageState().then(sync);
    sync();
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  return { state, progress, busy };
}

// ── Cache helpers ───────────────────────────────────────────────────────────

function absoluteUrl(url: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return new URL(url, window.location.origin).toString();
  } catch {
    return null;
  }
}

async function putCacheResponse(cacheName: string, url: string, response: Response): Promise<void> {
  if (typeof caches === 'undefined') return;
  const abs = absoluteUrl(url);
  if (!abs) return;
  try {
    const cache = await caches.open(cacheName);
    const key = new Request(abs, { method: 'GET' });
    if (response.type === 'opaque') {
      await cache.put(key, response);
      return;
    }
    const buffer = await response.arrayBuffer();
    const headers = new Headers(response.headers);
    headers.delete('vary');
    headers.delete('content-length');
    headers.delete('content-encoding');
    await cache.put(
      key,
      new Response(buffer, {
        status: response.status,
        statusText: response.statusText,
        headers,
      }),
    );
  } catch {
    // Cache Storage quota/unavailable — best effort.
  }
}

async function cacheRouteHtml(path: string): Promise<boolean> {
  try {
    const response = await fetch(path, {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'follow',
      headers: {
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        [PREFETCH_HEADER]: '1',
      },
    });
    if (!response.ok) return false;
    await putCacheResponse(NAV_CACHE, path, response);
    return true;
  } catch {
    return false;
  }
}

async function warmPublicApi(url: string): Promise<void> {
  try {
    const response = await fetch(url, {
      method: 'GET',
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        [PREFETCH_HEADER]: '1',
      },
    });
    if (!response.ok) return;
    const cacheName = isPrivateApiUrl(url) ? USER_API_CACHE : PUBLIC_API_CACHE;
    await putCacheResponse(cacheName, url, response);
  } catch {
    // ignore offline/network failures for individual warm endpoints
  }
}

async function cacheImageUrl(rawUrl: string, opts?: { force?: boolean }): Promise<void> {
  if (!rawUrl || typeof window === 'undefined' || typeof caches === 'undefined') return;
  let url: URL;
  try {
    url = new URL(rawUrl, window.location.origin);
  } catch {
    return;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  if (
    url.origin === window.location.origin &&
    (url.pathname.startsWith('/_next/') || url.pathname.startsWith('/icons/'))
  ) {
    return;
  }
  let cache: Cache;
  try {
    cache = await caches.open(IMAGE_CACHE);
  } catch {
    return;
  }
  const key = new Request(url.toString(), { method: 'GET' });
  if (!opts?.force) {
    try {
      if (await cache.match(key)) return;
    } catch {
      // ignore
    }
  }
  try {
    const sameOrigin = url.origin === window.location.origin;
    const response = await fetch(
      url.toString(),
      sameOrigin
        ? {
            method: 'GET',
            credentials: 'same-origin',
            headers: { [BYPASS_CACHE_HEADER]: '1' },
          }
        : {
            method: 'GET',
            mode: 'no-cors',
            credentials: 'omit',
          },
    );
    if (sameOrigin && !response.ok) return;
    await putCacheResponse(IMAGE_CACHE, url.toString(), response);
  } catch {
    // ignore individual image failures
  }
}

async function fetchManifest(): Promise<OfflineManifest> {
  const response = await fetch('/api/offline/manifest', {
    method: 'GET',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: {
      Accept: 'application/json',
      [BYPASS_CACHE_HEADER]: '1',
    },
  });
  if (!response.ok) {
    throw new Error(`Manifest request failed (${response.status})`);
  }
  const data = (await response.json()) as OfflineManifest;
  if (!data || !Array.isArray(data.books)) {
    throw new Error('Invalid offline manifest');
  }
  return data;
}

// ── Image URL collection from pages ─────────────────────────────────────────

const IMAGE_EXT_RE = /\.(?:avif|webp|png|jpe?g|gif|svg)(?:[?#].*)?$/i;

function looksLikeImageUrl(value: string): boolean {
  if (!value || value.startsWith('data:')) return false;
  if (!value.startsWith('/') && !/^https?:\/\//i.test(value)) return false;
  if (IMAGE_EXT_RE.test(value)) return true;
  if (/\/(?:uploads|media|covers|images)\//i.test(value)) return true;
  if (/\/api\/books\/[^/]+\/cover(?:[?#]|$)/.test(value)) return true;
  return false;
}

function collectPageImageUrls(pages: unknown[]): string[] {
  const out = new Set<string>();
  const visit = (value: unknown, depth: number): void => {
    if (depth > 8 || value == null) return;
    if (typeof value === 'string') {
      if (looksLikeImageUrl(value)) out.add(value);
      return;
    }
    if (Array.isArray(value)) {
      for (const item of value) visit(item, depth + 1);
      return;
    }
    if (typeof value === 'object') {
      for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
        if (typeof child === 'string') {
          if (/image|cover|photo|avatar|illustration|src|url/i.test(key) && looksLikeImageUrl(child)) {
            out.add(child);
          }
        } else if (child && typeof child === 'object') {
          visit(child, depth + 1);
        }
      }
    }
  };
  for (const page of pages) {
    if (!page || typeof page !== 'object') continue;
    const rec = page as { meta?: unknown; items?: unknown };
    let meta = rec.meta;
    if (typeof meta === 'string') {
      try {
        meta = JSON.parse(meta);
      } catch {
        meta = null;
      }
    }
    if (meta) visit(meta, 0);
    if (rec.items) visit(rec.items, 0);
  }
  return [...out];
}

// ── Generic bounded-concurrency helper ──────────────────────────────────────

async function runLimited<T>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<void>,
): Promise<void> {
  if (items.length === 0) return;
  let nextIndex = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (nextIndex < items.length) {
      const current = nextIndex++;
      await worker(items[current], current);
    }
  });
  await Promise.all(workers);
}

// ── Book download ───────────────────────────────────────────────────────────

interface PagesChunkResponse {
  pages?: unknown[];
  total?: number;
  book?: { pageCount?: number };
}

async function fetchPagesChunk(
  slug: string,
  from: number,
  to: number,
): Promise<PagesChunkResponse | unknown[] | null> {
  try {
    const response = await fetch(
      `/api/books/${encodeURIComponent(slug)}/pages?from=${from}&to=${to}`,
      {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: {
          Accept: 'application/json',
          [BYPASS_CACHE_HEADER]: '1',
        },
      },
    );
    if (!response.ok) return null;
    return (await response.json()) as PagesChunkResponse | unknown[];
  } catch {
    return null;
  }
}

async function downloadBookPages(
  book: OfflineManifestBook,
  onProgress: (percent: number) => void,
): Promise<number> {
  const slug = book.slug;
  let pageCount =
    Number.isFinite(book.pageCount) && book.pageCount > 0 ? Math.floor(book.pageCount) : 0;

  if (pageCount <= 0) {
    const probe = await fetchPagesChunk(slug, 1, 20);
    if (probe && !Array.isArray(probe)) {
      const probed =
        Number(probe.total) || Number(probe.book?.pageCount) || 0;
      if (Number.isFinite(probed) && probed > 0) pageCount = Math.floor(probed);
    }
  }

  if (pageCount <= 0) {
    setBookFullyCached(slug, book.title);
    onProgress(100);
    return 0;
  }

  const totalChunks = Math.ceil(pageCount / PAGE_CHUNK_SIZE);
  const collected: unknown[] = [];
  for (let i = 0; i < totalChunks; i++) {
    const from = i * PAGE_CHUNK_SIZE + 1;
    const to = Math.min((i + 1) * PAGE_CHUNK_SIZE, pageCount);
    const data = await fetchPagesChunk(slug, from, to);
    if (!data) throw new Error(`Failed to fetch pages ${from}-${to}`);
    if (Array.isArray(data)) {
      collected.push(...data);
    } else if (Array.isArray(data.pages)) {
      collected.push(...data.pages);
    }
    onProgress(4 + Math.round(((i + 1) / totalChunks) * 86));
  }

  if (collected.length === 0) {
    throw new Error('No pages returned for offline download');
  }

  const saved = await replaceOfflineBookPages(slug, collected);
  if (!saved) {
    throw new Error('Offline storage is full; could not save book pages');
  }

  const imageUrls = collectPageImageUrls(collected);
  if (imageUrls.length > 0) {
    let done = 0;
    await runLimited(imageUrls, IMAGE_CONCURRENCY, async (imageUrl) => {
      await cacheImageUrl(imageUrl);
      done++;
      onProgress(90 + Math.round((done / imageUrls.length) * 9));
    });
  }

  setBookFullyCached(slug, book.title);
  onProgress(100);
  return collected.length;
}

// ── Route helpers ───────────────────────────────────────────────────────────

function bookRoutePaths(slug: string): string[] {
  const encoded = encodeURIComponent(slug);
  return [`/books/${encoded}`, `/books/read/${encoded}`];
}

function authorRoutePath(slug: string): string {
  return `/authors/${encodeURIComponent(slug)}`;
}

function blogRoutePath(slug: string): string {
  return `/blog/${encodeURIComponent(slug)}`;
}

/**
 * Remove stale Service Worker Cache Storage entries for a single book across
 * pages, detail/reader HTML, RSC payloads, public API, and cover JSON caches.
 * Called whenever a book is deleted/unpublished or replaced by a newer revision.
 */
async function evictBookCaches(slug: string): Promise<void> {
  if (typeof caches === 'undefined' || !slug) return;
  const encoded = encodeURIComponent(slug);
  const apiPrefix = `/api/books/${encoded}`;
  const detailPath = `/books/${encoded}`;
  const readerPath = `/books/read/${encoded}`;
  const matchers: Array<[string, (pathname: string) => boolean]> = [
    ['bookzi-book-content', (p) => p === `${apiPrefix}/pages` || p.startsWith(`${apiPrefix}/pages/`)],
    [
      PUBLIC_API_CACHE,
      (p) =>
        p === apiPrefix ||
        p === `${apiPrefix}/cover` ||
        p === `${apiPrefix}/pages` ||
        p.startsWith(`${apiPrefix}/pages/`),
    ],
    [IMAGE_CACHE, (p) => p === `${apiPrefix}/cover`],
    [NAV_CACHE, (p) => p === detailPath || p === readerPath],
    ['bookzi-rsc', (p) => p === detailPath || p === readerPath],
  ];

  await Promise.all(
    matchers.map(async ([cacheName, shouldDelete]) => {
      try {
        const cache = await caches.open(cacheName);
        const reqs = await cache.keys();
        await Promise.all(
          reqs
            .filter((req) => {
              try {
                return shouldDelete(new URL(req.url).pathname);
              } catch {
                return false;
              }
            })
            .map((req) => cache.delete(req)),
        );
      } catch {
        // Cache Storage unavailable — best effort.
      }
    }),
  );
}

function unmarkFullyCachedBook(slug: string): void {
  try {
    const raw = localStorage.getItem(FULLY_CACHED_KEY);
    if (!raw) return;
    const list = JSON.parse(raw);
    if (Array.isArray(list)) {
      localStorage.setItem(
        FULLY_CACHED_KEY,
        JSON.stringify(list.filter((item: unknown) => item !== slug)),
      );
    }
  } catch {
    // ignore
  }
}

// ── Core download / delta-sync engine ───────────────────────────────────────

async function requestPersistentStorage(): Promise<void> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      const already = await navigator.storage.persisted?.();
      if (!already) await navigator.storage.persist();
    }
  } catch {
    // best effort
  }
}

async function runPackageOperation(
  mode: 'download' | 'update',
  opts?: { silent?: boolean },
): Promise<OfflinePackageSyncResult> {
  if (typeof window === 'undefined') return { updated: false, downloadedBooks: 0 };
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    if (opts?.silent) return { updated: false, downloadedBooks: 0 };
    throw new Error('برای همگام‌سازی بسته آفلاین، اتصال به اینترنت لازم است.');
  }
  if (activeMode) return { updated: false, downloadedBooks: 0, skipped: true };

  activeMode = mode;
  notify();
  const startedAt = Date.now();
  let state = await loadOfflinePackageState();
  try {
    setProgress({
      mode,
      phase: 'manifest',
      current: 0,
      total: 1,
      percent: 1,
      message: 'بررسی فهرست کتاب‌ها...',
    });

    let manifest: OfflineManifest;
    try {
      manifest = await fetchManifest();
    } catch (err) {
      if (opts?.silent) {
        return { updated: false, downloadedBooks: 0 };
      }
      throw err;
    }

    const prevRevision = state.bundleRevision;
    const isFull = mode === 'download' || !state.installed || !prevRevision;
    const revisionChanged = prevRevision !== manifest.revision;

    // Only the user's own books (read/in-progress/favorited/collected/opened)
    // get their full pages downloaded — never the entire site catalog.
    const relevantSlugs = new Set<string>([
      ...collectUserRelevantBookSlugs(),
      ...Object.keys(state.books),
    ]);
    const manifestBySlug = new Map(manifest.books.map((b) => [b.slug, b]));
    const relevantBooks = manifest.books.filter((b) => relevantSlugs.has(b.slug));

    const nextBooks: Record<string, OfflineBookRecord> = { ...state.books };
    const nextFailed: Record<string, string> = {};
    for (const [slug, msg] of Object.entries(state.failed)) {
      if (relevantSlugs.has(slug)) nextFailed[slug] = msg;
    }

    // Prune books deleted or unpublished on the server ONLY when the manifest
    // comes from the live database (never during seed fallback).
    let prunedAny = false;
    if (manifest.source === 'db') {
      for (const slug of Object.keys(nextBooks)) {
        if (!manifestBySlug.has(slug)) {
          delete nextBooks[slug];
          delete nextFailed[slug];
          unmarkFullyCachedBook(slug);
          await removeOfflineBookPages(slug);
          await evictBookCaches(slug);
          prunedAny = true;
        }
      }
    }

    const pendingBooks = relevantBooks.filter((book) => {
      const existing = nextBooks[book.slug];
      return !existing || existing.revision !== book.revision;
    });
    const needsWork = isFull || revisionChanged || pendingBooks.length > 0 || prunedAny;

    const totalPages = relevantBooks.reduce(
      (sum, b) => sum + (Number.isFinite(b.pageCount) && b.pageCount > 0 ? b.pageCount : 0),
      0,
    );

    if (!needsWork) {
      const checked: OfflinePackageState = {
        ...state,
        installed: true,
        lastCheckedAt: Date.now(),
        totalBooks: Object.keys(nextBooks).length,
        totalPages,
        failed: nextFailed,
      };
      await commitState(checked);
      setProgress({
        mode,
        phase: 'done',
        current: 1,
        total: 1,
        percent: 100,
        message: 'بسته آفلاین به‌روز است.',
      });
      return { updated: false, downloadedBooks: 0 };
    }

    await requestPersistentStorage();

    let updated = false;
    let downloadedBooks = 0;

    // 1) Catalog snapshot + public + user-dashboard JSON endpoints
    const warmUrls = [...CATALOG_WARM_URLS, ...USER_DATA_WARM_URLS];
    setProgress({
      mode,
      phase: 'catalog',
      current: 0,
      total: warmUrls.length,
      percent: 3,
      message: 'ذخیره فهرست کتاب‌ها، نویسندگان و ژانرها...',
    });
    if (isFull || revisionChanged) {
      await saveOfflineLibrarySnapshot(manifest.books, manifest.genres);
    }
    let catalogDone = 0;
    await runLimited(warmUrls, 2, async (url) => {
      await warmPublicApi(url);
      catalogDone++;
      setProgress({
        mode,
        phase: 'catalog',
        current: catalogDone,
        total: warmUrls.length,
        percent: 3 + Math.round((catalogDone / warmUrls.length) * 5),
        message: 'ذخیره فهرست کتاب‌ها، نویسندگان و ژانرها...',
      });
    });
    updated = true;

    // 2) Route HTML shells (core pages + author/blog pages)
    if (isFull || revisionChanged) {
      const routeSet = new Set<string>(OFFLINE_CORE_ROUTES);
      for (const author of manifest.authors) {
        if (author.slug) routeSet.add(authorRoutePath(author.slug));
      }
      for (const post of manifest.blog) {
        if (post.slug) routeSet.add(blogRoutePath(post.slug));
      }
      const routes = [...routeSet];
      let routesDone = 0;
      const startedRoutes = Date.now();
      setProgress({
        mode,
        phase: 'routes',
        current: 0,
        total: routes.length,
        percent: 8,
        message: 'ذخیره صفحات برنامه برای استفاده آفلاین...',
      });
      await runLimited(routes, ROUTE_CONCURRENCY, async (route) => {
        await cacheRouteHtml(route);
        routesDone++;
        setProgress({
          mode,
          phase: 'routes',
          current: routesDone,
          total: routes.length,
          percent: 8 + Math.round((routesDone / routes.length) * 24),
          message: 'ذخیره صفحات برنامه برای استفاده آفلاین...',
        });
      });
      // Route caching may have taken a while; make sure timestamps in
      // state still reflect actual work after the loop.
      void startedRoutes;
    }

    // 3) Books: pages → IndexedDB, cover/author/embedded images → SW image cache
    const booksToDownload = pendingBooks;
    if (booksToDownload.length > 0) {
      for (let i = 0; i < booksToDownload.length; i++) {
        const book = booksToDownload[i];
        const basePercent = 32 + (i / booksToDownload.length) * 53;
        const spanPercent = 53 / booksToDownload.length;

        setProgress({
          mode,
          phase: 'books',
          current: i,
          total: booksToDownload.length,
          percent: Math.round(basePercent),
          message: `در حال دانلود «${book.title}»...`,
          bookSlug: book.slug,
          bookTitle: book.title,
        });

        try {
          // If this book existed previously with an older revision, purge stale
          // SW caches before writing the fresh copy.
          if (state.books[book.slug] && state.books[book.slug].revision !== book.revision) {
            await evictBookCaches(book.slug);
          }

          // Book detail HTML shell
          await cacheRouteHtml(bookRoutePaths(book.slug)[0]);

          const pagesCount = await downloadBookPages(book, (bookPercent) => {
            setProgress({
              mode,
              phase: 'books',
              current: i,
              total: booksToDownload.length,
              percent: Math.min(
                85,
                Math.round(basePercent + (bookPercent / 100) * spanPercent),
              ),
              message: `در حال دانلود «${book.title}»... (${bookPercent}٪)`,
              bookSlug: book.slug,
              bookTitle: book.title,
            });
          });

          // Reader HTML shell
          await cacheRouteHtml(bookRoutePaths(book.slug)[1]);

          // Cover + author photo (force refresh for changed books)
          const coverUrls = new Set<string>([`/api/books/${encodeURIComponent(book.slug)}/cover`]);
          if (book.coverImageUrl) coverUrls.add(book.coverImageUrl);
          if (book.coverImage) coverUrls.add(book.coverImage);
          await runLimited([...coverUrls], IMAGE_CONCURRENCY, async (url) => {
            await cacheImageUrl(url, { force: true });
          });
          if (book.authorPhotoUrl) {
            await cacheImageUrl(book.authorPhotoUrl, { force: true });
          }

          nextBooks[book.slug] = {
            revision: book.revision,
            downloadedAt: Date.now(),
            pages: book.pageCount > 0 ? book.pageCount : pagesCount,
          };
          delete nextFailed[book.slug];
          downloadedBooks++;
          updated = true;

          // Persist incremental progress so a closed tab can resume later.
          state = {
            ...state,
            installed: true,
            installedAt: state.installedAt ?? startedAt,
            books: { ...nextBooks },
            failed: { ...nextFailed },
            bundleRevision: manifest.revision,
            lastCheckedAt: Date.now(),
            updatedAt: Date.now(),
            totalBooks: Object.keys(nextBooks).length,
            totalPages,
          };
          await commitState(state);
        } catch (err) {
          nextFailed[book.slug] =
            err instanceof Error && err.message ? err.message : 'خطا در دانلود کتاب';
          state = { ...state, failed: { ...nextFailed } };
          await commitState(state);
        }
      }
    }

    // 4) Remaining catalog images (all covers/author photos/blog images)
    const imageSet = new Set<string>(manifest.images || []);
    for (const book of manifest.books) {
      imageSet.add(`/api/books/${encodeURIComponent(book.slug)}/cover`);
      if (book.coverImageUrl) imageSet.add(book.coverImageUrl);
      if (book.coverImage) imageSet.add(book.coverImage);
      if (book.authorPhotoUrl) imageSet.add(book.authorPhotoUrl);
    }
    for (const post of manifest.blog) {
      if (post.coverUrl) imageSet.add(post.coverUrl);
      if (post.authorImage) imageSet.add(post.authorImage);
    }
    if (isFull || revisionChanged || downloadedBooks > 0) {
      const imageUrls = [...imageSet];
      let imagesDone = 0;
      setProgress({
        mode,
        phase: 'images',
        current: 0,
        total: imageUrls.length,
        percent: 86,
        message: 'ذخیره تصاویر جلدها و نویسندگان...',
      });
      await runLimited(imageUrls, IMAGE_CONCURRENCY, async (url) => {
        await cacheImageUrl(url);
        imagesDone++;
        setProgress({
          mode,
          phase: 'images',
          current: imagesDone,
          total: imageUrls.length,
          percent: 86 + Math.round((imagesDone / Math.max(1, imageUrls.length)) * 13),
          message: 'ذخیره تصاویر جلدها و نویسندگان...',
        });
      });
    }

    const finalState: OfflinePackageState = {
      ...state,
      version: 1,
      installed: true,
      installedAt: state.installedAt ?? startedAt,
      updatedAt:
        isFull || revisionChanged || downloadedBooks > 0 || state.updatedAt == null
          ? Date.now()
          : state.updatedAt,
      lastCheckedAt: Date.now(),
      bundleRevision: manifest.revision,
      books: { ...nextBooks },
      failed: { ...nextFailed },
      totalBooks: Object.keys(nextBooks).length,
      totalPages,
    };
    await commitState(finalState);
    setProgress({
      mode,
      phase: 'done',
      current: 1,
      total: 1,
      percent: 100,
      message: 'بسته آفلاین آماده است.',
    });

    return {
      updated,
      downloadedBooks,
      failedBooks: Object.keys(nextFailed).length,
    };
  } finally {
    activeMode = null;
    currentProgress = null;
    notify();
  }
}

// ── Public API ──────────────────────────────────────────────────────────────

/**
 * Download/install the offline app package (explicit user action).
 * App shell, catalog and images are cached; full page content is downloaded
 * only for the user's own books (read/in-progress/favorited/collected/opened).
 */
export async function downloadOfflinePackage(): Promise<OfflinePackageSyncResult> {
  return runPackageOperation('download', { silent: false });
}

/** Silently check the manifest and delta-update installed packages. */
export async function syncOfflinePackage(
  options: OfflinePackageSyncOptions = {},
): Promise<OfflinePackageSyncResult> {
  const { silent = true, force = false, minIntervalMs = 15_000 } = options;
  if (typeof window === 'undefined' || typeof navigator === 'undefined' || !navigator.onLine) {
    return { updated: false, downloadedBooks: 0 };
  }
  const state = await loadOfflinePackageState();
  if (!state.installed) return { updated: false, downloadedBooks: 0 };
  if (!state.autoUpdate && !force) return { updated: false, downloadedBooks: 0 };
  if (!force && state.lastCheckedAt && Date.now() - state.lastCheckedAt < minIntervalMs) {
    return { updated: false, downloadedBooks: 0 };
  }
  try {
    return await runPackageOperation('update', { silent });
  } catch (err) {
    if (silent) return { updated: false, downloadedBooks: 0 };
    throw err;
  }
}

export async function setOfflinePackageAutoUpdate(enabled: boolean): Promise<void> {
  const state = await loadOfflinePackageState();
  await commitState({ ...state, autoUpdate: Boolean(enabled) });
}

/**
 * Remove the offline package and its downloaded book pages/caches. Reading
 * progress, highlights and vocabulary stored locally are left untouched.
 */
export async function removeOfflinePackage(): Promise<void> {
  if (typeof window === 'undefined') return;
  if (activeMode) throw new Error('عملیات بسته آفلاین در حال اجراست.');
  const state = await loadOfflinePackageState();
  try {
    const allKeys = await keys();
    const pageKeys = allKeys.filter(
      (key): key is string => typeof key === 'string' && key.startsWith(BOOK_PAGES_PREFIX),
    );
    await Promise.all(pageKeys.map((key) => del(key).catch(() => {})));
  } catch {
    // ignore
  }
  try {
    localStorage.removeItem(FULLY_CACHED_KEY);
  } catch {
    // ignore
  }
  if (typeof caches !== 'undefined') {
    const cacheNames = [
      NAV_CACHE,
      PUBLIC_API_CACHE,
      USER_API_CACHE,
      'bookzi-rsc',
      'bookzi-book-content',
      IMAGE_CACHE,
    ];
    await Promise.all(
      cacheNames.map(async (name) => {
        try {
          await caches.delete(name);
        } catch {
          // ignore
        }
      }),
    );
  }
  await commitState({ ...cloneDefault(), autoUpdate: state.autoUpdate });
  currentProgress = null;
  notify();
}

/** Remove a single downloaded book from the offline package. */
export async function removeOfflineBook(slug: string): Promise<void> {
  if (typeof window === 'undefined' || !slug) return;
  const state = await loadOfflinePackageState();
  excludeOfflineBook(slug);
  await removeOfflineBookPages(slug);
  await evictBookCaches(slug);
  unmarkFullyCachedBook(slug);
  const books = { ...state.books };
  delete books[slug];
  const failed = { ...state.failed };
  delete failed[slug];
  const totalBooks = Object.keys(books).length;
  const totalPages = Object.values(books).reduce(
    (sum, rec) => sum + (Number.isFinite(rec.pages) && rec.pages > 0 ? rec.pages : 0),
    0,
  );
  await commitState({ ...state, books, failed, totalBooks, totalPages });
}

export async function getOfflineStorageInfo(): Promise<{
  usage: number;
  quota: number;
  persisted: boolean;
} | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return null;
  try {
    const estimate = await navigator.storage.estimate();
    const persisted = (await navigator.storage.persisted?.()) ?? false;
    return {
      usage: estimate.usage ?? 0,
      quota: estimate.quota ?? 0,
      persisted,
    };
  } catch {
    return null;
  }
}
