'use client';

import {
  addWantedOfflineBook,
  getOfflineBookPages,
  saveOfflineBookPages,
} from '@/lib/offline-cache';
import { parsePageMeta } from '@/lib/reader/page-meta';
import type { BilingualItemType, ReaderBook, ReaderPage } from '@/lib/reader/types';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

const CHUNK_SIZE = 12;
const PRIORITY_WINDOW_BEFORE = 1;
const PRIORITY_WINDOW_AFTER = 3;

interface ApiPageRow {
  pageNumber?: number;
  english?: string;
  farsi?: string;
  type?: string;
  meta?: unknown;
  items?: ReaderPage['items'];
  isPlaceholder?: boolean;
}

function normalizeToReaderPage(raw: ApiPageRow | ReaderPage, fallbackPageNumber: number): ReaderPage | null {
  if (!raw || typeof raw !== 'object') return null;
  if ('isPlaceholder' in raw && raw.isPlaceholder) return null;

  const pageNumber =
    typeof raw.pageNumber === 'number' && raw.pageNumber > 0 ? raw.pageNumber : fallbackPageNumber;

  if (Array.isArray(raw.items) && raw.items.length > 0) {
    const parsedMeta = parsePageMeta(raw.meta);
    return {
      pageNumber,
      meta: parsedMeta,
      items: raw.items,
    };
  }

  const row = raw as ApiPageRow;
  if (typeof row.english !== 'string' && typeof row.farsi !== 'string') return null;
  const parsedMeta = parsePageMeta(row.meta);
  const rawType = String(row.type || 'text').toLowerCase();
  const itemType = (
    rawType === 'heading' ||
    rawType === 'image' ||
    rawType === 'quote' ||
    rawType === 'table' ||
    rawType === 'list' ||
    rawType === 'callout' ||
    rawType === 'code' ||
    rawType === 'footnote' ||
    rawType === 'divider' ||
    rawType === 'mixed'
      ? rawType
      : 'text'
  ) as BilingualItemType;

  return {
    pageNumber,
    meta: parsedMeta,
    items: [
      {
        english: row.english ?? '',
        farsi: row.farsi ?? '',
        type: itemType,
      },
    ],
  };
}

function isConstrainedConnection(): boolean {
  if (typeof navigator === 'undefined') return false;
  const conn = (
    navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    }
  ).connection;
  return Boolean(conn?.saveData || ['slow-2g', '2g'].includes(conn?.effectiveType ?? ''));
}

function makePlaceholderPage(pageNumber: number): ReaderPage {
  return {
    pageNumber,
    items: [],
    isPlaceholder: true,
  };
}

interface UseProgressiveBookPagesResult {
  pages: ReaderPage[];
  loadedCount: number;
  totalCount: number;
  isFullyLoaded: boolean;
  isLoadingAll: boolean;
  ensurePageWindow: (pageIndex: number) => void;
  ensureAllPages: () => Promise<void>;
}

/**
 * Progressive, offline-first page buffer for the bilingual reader.
 * - Initial SSR only sends the first chunk (e.g. 20 pages) even for a 1,000-page book.
 * - Hydrates cached pages from IndexedDB immediately for instant offline / resume support.
 * - Keeps a stable full-length `pages` array (length = total book pages) so the slider,
 *   progress %, chapters, and jump-to-page always reflect the entire book accurately.
 * - Cancels obsolete requests during rapid slider scrubbing so slow networks stay responsive.
 * - Saves merged real pages back into IndexedDB during browser idle time.
 */
export function useProgressiveBookPages(
  initialBook: ReaderBook,
  disabled: boolean,
): UseProgressiveBookPagesResult {
  const startPageNum = useMemo(() => {
    let minPage = Infinity;
    for (let i = 0; i < initialBook.pages.length; i++) {
      const p = initialBook.pages[i];
      if (!p || p.isPlaceholder) continue;
      if (typeof p.pageNumber === 'number' && p.pageNumber > 0 && p.pageNumber < minPage) {
        minPage = p.pageNumber;
      }
    }
    return Number.isFinite(minPage) ? minPage : 1;
  }, [initialBook.pages]);

  const totalCount = useMemo(() => {
    const reported =
      typeof initialBook.pageCount === 'number' && initialBook.pageCount > 0
        ? initialBook.pageCount
        : 0;
    return Math.max(reported, initialBook.pages.length);
  }, [initialBook.pageCount, initialBook.pages.length]);

  const maxPageNum = startPageNum + Math.max(0, totalCount - 1);

  const pageMapRef = useRef<Map<number, ReaderPage>>(new Map());
  const inFlightRef = useRef<Set<string>>(new Set());
  const fetchedChunksRef = useRef<Set<string>>(new Set());
  const activeAbortRef = useRef<AbortController | null>(null);
  const activePriorityRangeRef = useRef<[number, number] | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const initKeyRef = useRef<string>('');
  const [version, setVersion] = useState(0);
  const [isLoadingAll, setIsLoadingAll] = useState(false);

  const initKey = `${initialBook.slug}:${startPageNum}:${totalCount}:${initialBook.pages.length}`;
  if (initKeyRef.current !== initKey) {
    initKeyRef.current = initKey;
    const map = new Map<number, ReaderPage>();
    for (let i = 0; i < initialBook.pages.length; i++) {
      const p = initialBook.pages[i];
      if (!p || p.isPlaceholder) continue;
      const num = p.pageNumber > 0 ? p.pageNumber : startPageNum + i;
      map.set(num, p);
    }
    pageMapRef.current = map;
    inFlightRef.current.clear();
    fetchedChunksRef.current.clear();
  }

  // Opening a book signals interest: remember it so the offline package
  // automatically keeps a complete copy of the user's own books.
  useEffect(() => {
    if (!initialBook.slug) return;
    addWantedOfflineBook(initialBook.slug);
    if (!disabled && initialBook.pages.length > 0) {
      const realPages = initialBook.pages.filter((p) => p && !p.isPlaceholder);
      if (realPages.length > 0) {
        void saveOfflineBookPages(initialBook.slug, realPages);
      }
    }
  }, [disabled, initialBook.slug, initialBook.pages]);

  const schedulePersist = useCallback(() => {
    if (disabled || !initialBook.slug) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null;
      const ordered = Array.from(pageMapRef.current.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([, page]) => page);
      if (ordered.length === 0) return;
      if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
        (
          window as Window & {
            requestIdleCallback: (cb: () => void, opts?: { timeout?: number }) => number;
          }
        ).requestIdleCallback(() => void saveOfflineBookPages(initialBook.slug, ordered), {
          timeout: 4000,
        });
      } else {
        void saveOfflineBookPages(initialBook.slug, ordered);
      }
    }, 1200);
  }, [disabled, initialBook.slug]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      activeAbortRef.current?.abort();
    };
  }, []);

  // Hydrate previously cached pages from IndexedDB (works fully offline!).
  useEffect(() => {
    if (disabled || !initialBook.slug || totalCount <= initialBook.pages.length) return;
    let cancelled = false;
    getOfflineBookPages<ApiPageRow | ReaderPage>(initialBook.slug)
      .then((cached) => {
        if (cancelled || !Array.isArray(cached) || cached.length === 0) return;
        let added = 0;
        for (let i = 0; i < cached.length; i++) {
          const raw = cached[i];
          const normalized = normalizeToReaderPage(raw, startPageNum + i);
          if (!normalized) continue;
          if (!pageMapRef.current.has(normalized.pageNumber)) {
            pageMapRef.current.set(normalized.pageNumber, normalized);
            added++;
          }
        }
        if (added > 0) setVersion((v) => v + 1);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [disabled, initialBook.slug, initialBook.pages.length, startPageNum, totalCount]);

  const fetchChunk = useCallback(
    async (from: number, to: number, opts?: { priority?: boolean }): Promise<void> => {
      if (disabled || !initialBook.slug || totalCount <= 0) return;
      const clampedFrom = Math.max(startPageNum, from);
      const clampedTo = Math.min(maxPageNum, to);
      if (clampedFrom > clampedTo) return;

      const key = `${clampedFrom}-${clampedTo}`;
      if (fetchedChunksRef.current.has(key)) return;

      // Skip network if every page in range is already cached
      let missing = false;
      for (let p = clampedFrom; p <= clampedTo; p++) {
        if (!pageMapRef.current.has(p)) {
          missing = true;
          break;
        }
      }
      if (!missing) {
        fetchedChunksRef.current.add(key);
        return;
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;

      if (inFlightRef.current.has(key)) return;
      inFlightRef.current.add(key);

      let ctrl: AbortController | undefined;
      if (opts?.priority) {
        const curRange = activePriorityRangeRef.current;
        if (curRange && clampedFrom >= curRange[0] && clampedTo <= curRange[1]) {
          inFlightRef.current.delete(key);
          return;
        }
        activeAbortRef.current?.abort();
        ctrl = new AbortController();
        activeAbortRef.current = ctrl;
        activePriorityRangeRef.current = [clampedFrom, clampedTo];
      }

      try {
        const res = await fetch(
          `/api/books/${encodeURIComponent(initialBook.slug)}/pages?from=${clampedFrom}&to=${clampedTo}&minimal=1`,
          { signal: ctrl?.signal, priority: opts?.priority ? 'high' : 'auto' } as RequestInit,
        );
        if (!res.ok) return;
        const data = (await res.json().catch(() => null)) as { pages?: ApiPageRow[] } | ApiPageRow[] | null;
        const rows = Array.isArray(data) ? data : Array.isArray(data?.pages) ? data.pages : [];
        fetchedChunksRef.current.add(key);
        let added = 0;
        for (let i = 0; i < rows.length; i++) {
          const normalized = normalizeToReaderPage(rows[i], clampedFrom + i);
          if (!normalized) continue;
          pageMapRef.current.set(normalized.pageNumber, normalized);
          added++;
        }
        if (added > 0) {
          setVersion((v) => v + 1);
          schedulePersist();
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        // Transient network failures keep placeholders ready for retry on next scroll
      } finally {
        inFlightRef.current.delete(key);
        if (activeAbortRef.current === ctrl) {
          activeAbortRef.current = null;
          activePriorityRangeRef.current = null;
        }
      }
    },
    [disabled, initialBook.slug, startPageNum, maxPageNum, totalCount, schedulePersist],
  );

  const ensurePageWindow = useCallback(
    (pageIndex: number) => {
      if (disabled || totalCount <= 0) return;
      const targetPage = Math.max(startPageNum, Math.min(maxPageNum, startPageNum + pageIndex));

      // 1. Instant priority micro-window (5 pages) when jumping onto an uncached page
      // so the visible page paints dramatically faster than waiting for a full chunk!
      // Skip redundant priority fetch if an in-flight priority request already covers targetPage
      if (!pageMapRef.current.has(targetPage)) {
        const curPri = activePriorityRangeRef.current;
        if (!curPri || targetPage < curPri[0] || targetPage > curPri[1]) {
          const pFrom = Math.max(startPageNum, targetPage - PRIORITY_WINDOW_BEFORE);
          const pTo = Math.min(maxPageNum, targetPage + PRIORITY_WINDOW_AFTER);
          void fetchChunk(pFrom, pTo, { priority: true });
        }
      }

      // 2. Background chunk around targetPage
      const chunkStart =
        startPageNum + Math.floor((targetPage - startPageNum) / CHUNK_SIZE) * CHUNK_SIZE;
      const chunkEnd = Math.min(maxPageNum, chunkStart + CHUNK_SIZE - 1);
      void fetchChunk(chunkStart, chunkEnd);

      // Skip speculative neighbor prefetch on Data Saver / 2G connections
      if (isConstrainedConnection()) return;

      // 3. Prefetch next chunk when user is past halfway through the current chunk
      if (chunkEnd < maxPageNum && chunkEnd - targetPage <= 6) {
        const nextFrom = chunkEnd + 1;
        const nextTo = Math.min(maxPageNum, nextFrom + CHUNK_SIZE - 1);
        void fetchChunk(nextFrom, nextTo);
      }
      // Prefetch previous chunk if user jumped near the start of a chunk
      if (chunkStart > startPageNum && targetPage - chunkStart <= 3) {
        const prevTo = chunkStart - 1;
        const prevFrom = Math.max(startPageNum, prevTo - CHUNK_SIZE + 1);
        void fetchChunk(prevFrom, prevTo);
      }
    },
    [disabled, startPageNum, maxPageNum, totalCount, fetchChunk],
  );

  const ensureAllPages = useCallback(async (): Promise<void> => {
    if (disabled || !initialBook.slug || totalCount <= 0) return;
    if (pageMapRef.current.size >= totalCount) return;
    setIsLoadingAll(true);
    try {
      const totalChunks = Math.ceil(totalCount / CHUNK_SIZE);
      for (let i = 0; i < totalChunks; i++) {
        const from = startPageNum + i * CHUNK_SIZE;
        const to = Math.min(maxPageNum, from + CHUNK_SIZE - 1);
        await fetchChunk(from, to);
        // Yield briefly between chunks so UI stays silky responsive
        await new Promise((r) => setTimeout(r, 25));
      }
    } finally {
      setIsLoadingAll(false);
    }
  }, [disabled, initialBook.slug, startPageNum, maxPageNum, totalCount, fetchChunk]);

  const pages = useMemo<ReaderPage[]>(() => {
    if (disabled) return initialBook.pages;
    if (totalCount <= initialBook.pages.length && pageMapRef.current.size === initialBook.pages.length) {
      return initialBook.pages;
    }
    const list: ReaderPage[] = new Array(totalCount);
    const map = pageMapRef.current;
    for (let i = 0; i < totalCount; i++) {
      const pageNum = startPageNum + i;
      list[i] = map.get(pageNum) ?? makePlaceholderPage(pageNum);
    }
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `version` intentionally drives rebuilds when pageMapRef fills
  }, [disabled, initialBook.pages, startPageNum, totalCount, version]);

  const loadedCount = disabled ? initialBook.pages.length : pageMapRef.current.size;

  return {
    pages,
    loadedCount,
    totalCount,
    isFullyLoaded: loadedCount >= totalCount,
    isLoadingAll,
    ensurePageWindow,
    ensureAllPages,
  };
}
