'use client';

import { BookCardWithPreview } from '@/components/library/book-card-preview';
import { BookListItemRow } from '@/components/library/book-list-item';
import { LibraryEmptyState } from '@/components/library/empty-state';
import { ActiveFilterChips, type ActiveFilter } from '@/components/library/active-filter-chips';
import { GenrePickerPopover } from '@/components/library/genre-picker-popover';
import { LibrarySkeleton } from '@/components/library/library-skeleton';
import { TopTrending } from '@/components/library/top-trending';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import dynamic from 'next/dynamic';
import {
  BookOpen,
  ChevronDown,
  LayoutGrid,
  LayoutList,
  Loader2,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BookListItem } from '@/lib/data';
import { aggregateGenresFromBooks, getGenreLabelFa, type GenreInfo } from '@/lib/genres';
import { getOfflineLibrarySnapshot, saveOfflineLibrarySnapshot } from '@/lib/offline-cache';
import { getLocalProgress, type ProgressMap } from '@/hooks/reader/use-local-progress';
import { cn } from '@/lib/utils';
import { STORAGE_KEYS } from '@/lib/storage-keys';
import { toPersianDigits } from '@/lib/typography';

const MobileFiltersDrawer = dynamic(
  () => import('@/components/library/mobile-filters-drawer').then((mod) => mod.MobileFiltersDrawer),
  { ssr: false },
);

const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;
const SORTS = [
  { value: 'recent', label: 'جدیدترین' },
  { value: 'views', label: 'پرخواننده‌ترین' },
  { value: 'rating', label: 'بالاترین امتیاز' },
  { value: 'title', label: 'عنوان (الفبا)' },
  { value: 'year', label: 'سال نشر' },
] as const;
const STATUS_OPTIONS = [
  { value: 'all', label: 'همه' },
  { value: 'unread', label: 'شروع‌نشده' },
  { value: 'reading', label: 'در حال مطالعه' },
  { value: 'finished', label: 'تمام‌شده' },
] as const;

const RATING_OPTIONS: { value: number; label: string }[] = [
  { value: 0, label: 'همه امتیازها' },
  { value: 3, label: '۳ به بالا' },
  { value: 3.5, label: '۳٫۵ به بالا' },
  { value: 4, label: '۴ به بالا' },
  { value: 4.5, label: '۴٫۵ به بالا' },
];

type StatusValue = (typeof STATUS_OPTIONS)[number]['value'];
type ViewMode = 'grid' | 'list';

const SERVER_PAGE_SIZE = 24;
const INITIAL_VISIBLE_MOBILE = 12;
const INITIAL_VISIBLE_DESKTOP = 24;

const VIEW_KEY = STORAGE_KEYS.libraryView;
const STATUS_KEY = STORAGE_KEYS.libraryStatus;

const STATUS_LABELS: Record<StatusValue, string> = {
  all: 'همه',
  unread: 'شروع‌نشده',
  reading: 'در حال مطالعه',
  finished: 'تمام‌شده',
};

function statusOf(slug: string, progress: ProgressMap): StatusValue {
  const e = progress[slug];
  if (!e || e.percent <= 0) return 'unread';
  if (e.percent >= 100) return 'finished';
  return 'reading';
}

function dedupeById(list: BookListItem[]): BookListItem[] {
  const seen = new Set<string>();
  const out: BookListItem[] = [];
  for (const item of list) {
    if (!item || seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

interface PaginatedBooksResponse {
  items?: BookListItem[];
  nextCursor?: string | null;
  hasMore?: boolean;
  total?: number;
}

export function useLibraryFilters(
  initial: BookListItem[],
  initialGenres?: GenreInfo[],
  initialTotal?: number,
) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [q, setQ] = useState(searchParams.get('q') || searchParams.get('author') || '');
  const [debouncedQ, setDebouncedQ] = useState(q);

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedQ(q);
    }, 220);
    return () => clearTimeout(handler);
  }, [q]);

  const [genre, setGenre] = useState<string>(searchParams.get('genre') || '');
  const [level, setLevel] = useState<string>(searchParams.get('level') || '');
  const [sort, setSort] = useState<string>(searchParams.get('sort') || 'recent');
  const [minRating, setMinRating] = useState<number>(() => {
    const raw = Number(searchParams.get('minRating') || '0');
    return Number.isFinite(raw) && raw > 0 ? raw : 0;
  });

  const [view, setViewState] = useState<ViewMode>('grid');
  const [status, setStatusState] = useState<StatusValue>('all');
  const setView = useCallback((next: ViewMode) => {
    setViewState(next);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {}
  }, []);
  const setStatus = useCallback((next: StatusValue) => {
    setStatusState(next);
    try {
      localStorage.setItem(STATUS_KEY, next);
    } catch {}
  }, []);

  const [progressMap, setProgressMap] = useState<ProgressMap>({});
  const [visible, setVisible] = useState(INITIAL_VISIBLE_DESKTOP);
  const [filtersOpenMobile, setFiltersOpenMobile] = useState(false);

  const safeInitialTotal =
    typeof initialTotal === 'number' && initialTotal >= initial.length
      ? initialTotal
      : initial.length;

  const [books, setBooks] = useState<BookListItem[]>(initial);
  const [serverTotal, setServerTotal] = useState<number>(safeInitialTotal);
  const [nextCursor, setNextCursor] = useState<string | null>(
    safeInitialTotal > initial.length ? String(initial.length) : null,
  );
  const [serverHasMore, setServerHasMore] = useState<boolean>(safeInitialTotal > initial.length);
  const [cachedCatalog, setCachedCatalog] = useState<BookListItem[]>(initial);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const queryAbortRef = useRef<AbortController | null>(null);
  const loadMoreAbortRef = useRef<AbortController | null>(null);

  // Persist initial catalog snapshot to IndexedDB for offline browsing
  useEffect(() => {
    if (initial.length > 0) {
      setCachedCatalog(initial);
      void saveOfflineLibrarySnapshot(initial, initialGenres ?? []);
      return;
    }
    let active = true;
    void getOfflineLibrarySnapshot().then((snap) => {
      if (active && snap && snap.books.length > 0) {
        setCachedCatalog(snap.books);
        setBooks((prev) => (prev.length === 0 ? snap.books : prev));
        setServerTotal((prev) => (prev === 0 ? snap.books.length : prev));
      }
    });
    return () => {
      active = false;
    };
  }, [initial, initialGenres]);

  const filterCatalogLocally = useCallback(
    (source: BookListItem[]) => {
      const term = debouncedQ.trim().toLowerCase();
      let result = source.filter((b) => {
        if (genre && !(b.genres || []).some((g) => g.toLowerCase() === genre.toLowerCase())) {
          return false;
        }
        if (level && (b.level || '').toUpperCase() !== level.toUpperCase()) {
          return false;
        }
        if (minRating > 0 && (b.rating || 0) < minRating) {
          return false;
        }
        if (term) {
          const hay = `${b.title} ${b.author} ${b.description || ''}`.toLowerCase();
          if (!hay.includes(term)) return false;
        }
        return true;
      });
      if (sort === 'rating') result = [...result].sort((a, b) => (b.rating || 0) - (a.rating || 0));
      else if (sort === 'views')
        result = [...result].sort((a, b) => (b.viewCount || 0) - (a.viewCount || 0));
      else if (sort === 'title')
        result = [...result].sort((a, b) => a.title.localeCompare(b.title));
      else if (sort === 'year')
        result = [...result].sort((a, b) => (b.publishedYear || 0) - (a.publishedYear || 0));
      return result;
    },
    [debouncedQ, genre, level, minRating, sort],
  );

  const hasServerQuery = Boolean(
    debouncedQ.trim() || genre || level || minRating > 0 || (sort && sort !== 'recent'),
  );

  // Server-driven search, filter & sort with AbortController cancellation
  useEffect(() => {
    const baseSource = initial.length > 0 ? initial : cachedCatalog;
    if (!hasServerQuery) {
      queryAbortRef.current?.abort();
      setBooks(baseSource);
      setServerTotal(safeInitialTotal > baseSource.length ? safeInitialTotal : baseSource.length);
      setServerHasMore(safeInitialTotal > baseSource.length);
      setNextCursor(safeInitialTotal > baseSource.length ? String(baseSource.length) : null);
      setLoading(false);
      return;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const local = filterCatalogLocally(baseSource);
      setBooks(local);
      setServerTotal(local.length);
      setServerHasMore(false);
      setNextCursor(null);
      setLoading(false);
      return;
    }

    queryAbortRef.current?.abort();
    const ctrl = new AbortController();
    queryAbortRef.current = ctrl;
    setLoading(true);

    const params = new URLSearchParams();
    params.set('paginated', '1');
    params.set('limit', String(SERVER_PAGE_SIZE));
    if (debouncedQ.trim()) params.set('q', debouncedQ.trim());
    if (genre) params.set('genre', genre);
    if (level) params.set('level', level);
    if (minRating > 0) params.set('minRating', String(minRating));
    if (sort) params.set('sort', sort);

    fetch(`/api/books?${params.toString()}`, { signal: ctrl.signal })
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((payload: PaginatedBooksResponse | BookListItem[]) => {
        if (ctrl.signal.aborted) return;
        if (Array.isArray(payload)) {
          setBooks(payload);
          setServerTotal(payload.length);
          setServerHasMore(false);
          setNextCursor(null);
        } else if (payload && Array.isArray(payload.items)) {
          setBooks(payload.items);
          setServerTotal(
            typeof payload.total === 'number' ? payload.total : payload.items.length,
          );
          setServerHasMore(Boolean(payload.hasMore));
          setNextCursor(payload.nextCursor ?? null);
        }
        setLoading(false);
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (!ctrl.signal.aborted) {
          const local = filterCatalogLocally(baseSource);
          setBooks(local);
          setServerTotal(local.length);
          setServerHasMore(false);
          setNextCursor(null);
          setLoading(false);
        }
      });

    return () => {
      ctrl.abort();
    };
  }, [
    hasServerQuery,
    debouncedQ,
    genre,
    level,
    minRating,
    sort,
    initial,
    cachedCatalog,
    safeInitialTotal,
    filterCatalogLocally,
  ]);

  useEffect(() => {
    return () => {
      queryAbortRef.current?.abort();
      loadMoreAbortRef.current?.abort();
    };
  }, []);

  // Silent background refresh when connectivity returns
  useEffect(() => {
    const onReconnect = () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      fetch(`/api/books?paginated=1&limit=${SERVER_PAGE_SIZE}`)
        .then((res) => (res.ok ? res.json() : Promise.reject()))
        .then((payload: PaginatedBooksResponse | BookListItem[]) => {
          const items = Array.isArray(payload) ? payload : payload?.items;
          if (!Array.isArray(items) || items.length === 0) return;
          setCachedCatalog(items);
          void saveOfflineLibrarySnapshot(items, initialGenres ?? []);
          if (!hasServerQuery) {
            setBooks(items);
            if (!Array.isArray(payload)) {
              setServerTotal(typeof payload.total === 'number' ? payload.total : items.length);
              setServerHasMore(Boolean(payload.hasMore));
              setNextCursor(payload.nextCursor ?? null);
            }
          }
        })
        .catch(() => {});
    };
    window.addEventListener('bookzi:reconnected', onReconnect);
    return () => window.removeEventListener('bookzi:reconnected', onReconnect);
  }, [hasServerQuery, initialGenres]);

  useEffect(() => {
    try {
      const v = localStorage.getItem(VIEW_KEY) as ViewMode | null;
      if (v && (v === 'grid' || v === 'list')) setViewState(v);
    } catch {}
    try {
      const urlStatus = searchParams.get('status') as StatusValue | null;
      if (urlStatus && STATUS_OPTIONS.some((o) => o.value === urlStatus)) {
        setStatusState(urlStatus);
        localStorage.setItem(STATUS_KEY, urlStatus);
      } else {
        const s = localStorage.getItem(STATUS_KEY) as StatusValue | null;
        if (s && STATUS_OPTIONS.some((o) => o.value === s)) setStatusState(s);
      }
    } catch {}
    const p = getLocalProgress();
    if (Object.keys(p).length > 0) {
      setProgressMap(p);
    }
    if (typeof window !== 'undefined' && window.innerWidth < 640) {
      setVisible(INITIAL_VISIBLE_MOBILE);
    }
  }, []);

  // Sync URL query parameters (shareable / bookmarkable filtered library URLs)
  const isInitialMount = useRef(true);
  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }
    const params = new URLSearchParams();
    if (debouncedQ.trim()) params.set('q', debouncedQ.trim());
    if (genre) params.set('genre', genre);
    if (level) params.set('level', level);
    if (minRating > 0) params.set('minRating', String(minRating));
    if (sort && sort !== 'recent') params.set('sort', sort);
    const qs = params.toString();
    const next = qs ? `/library?${qs}` : '/library';
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      try {
        window.history.replaceState(window.history.state, '', next);
      } catch {
        // ignore
      }
    } else {
      router.replace(next, { scroll: false });
    }
  }, [debouncedQ, genre, level, minRating, sort, router]);

  useEffect(() => {
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 640;
    setVisible(isMobile ? INITIAL_VISIBLE_MOBILE : INITIAL_VISIBLE_DESKTOP);
  }, [q, genre, level, sort, status, minRating]);

  // Genres derive strictly from actual published books (no hardcoded list)
  const dynamicGenres = useMemo(() => {
    if (initialGenres && initialGenres.length > 0) {
      return initialGenres;
    }
    return aggregateGenresFromBooks(initial, 'count');
  }, [initialGenres, initial]);

  const filteredBooks = useMemo(() => {
    if (status === 'all') return books;
    return books.filter((b) => statusOf(b.slug, progressMap) === status);
  }, [books, status, progressMap]);

  const visibleBooks = filteredBooks.slice(0, visible);
  const canShowMoreLocal = visible < filteredBooks.length;
  const hasMore = canShowMoreLocal || serverHasMore;
  const displayTotal = status === 'all' ? Math.max(serverTotal, filteredBooks.length) : filteredBooks.length;
  const remainingCount = Math.max(0, displayTotal - visibleBooks.length);

  const loadMore = useCallback(async () => {
    const step =
      typeof window !== 'undefined' && window.innerWidth < 640
        ? INITIAL_VISIBLE_MOBILE
        : INITIAL_VISIBLE_DESKTOP;

    // First expand already-loaded items in memory with zero network wait
    if (visible + step <= filteredBooks.length || !serverHasMore || !nextCursor) {
      setVisible((v) => v + step);
      return;
    }

    // Fetch next server cursor chunk seamlessly
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setVisible((v) => v + step);
      return;
    }

    loadMoreAbortRef.current?.abort();
    const ctrl = new AbortController();
    loadMoreAbortRef.current = ctrl;
    setLoadingMore(true);

    try {
      const params = new URLSearchParams();
      params.set('paginated', '1');
      params.set('limit', String(SERVER_PAGE_SIZE));
      params.set('cursor', nextCursor);
      if (debouncedQ.trim()) params.set('q', debouncedQ.trim());
      if (genre) params.set('genre', genre);
      if (level) params.set('level', level);
      if (minRating > 0) params.set('minRating', String(minRating));
      if (sort) params.set('sort', sort);

      const res = await fetch(`/api/books?${params.toString()}`, { signal: ctrl.signal });
      if (!res.ok) return;
      const payload = (await res.json()) as PaginatedBooksResponse | BookListItem[];
      if (ctrl.signal.aborted) return;
      const nextItems = Array.isArray(payload) ? payload : payload.items ?? [];
      setBooks((prev) => dedupeById([...prev, ...nextItems]));
      if (!Array.isArray(payload)) {
        if (typeof payload.total === 'number') setServerTotal(payload.total);
        setServerHasMore(Boolean(payload.hasMore));
        setNextCursor(payload.nextCursor ?? null);
      } else {
        setServerHasMore(false);
        setNextCursor(null);
      }
      setVisible((v) => v + step);
    } catch {
      // Transient failures keep current loaded items intact
    } finally {
      if (!ctrl.signal.aborted) setLoadingMore(false);
    }
  }, [
    visible,
    filteredBooks.length,
    serverHasMore,
    nextCursor,
    debouncedQ,
    genre,
    level,
    minRating,
    sort,
  ]);

  const clearAll = useCallback(() => {
    setQ('');
    setGenre('');
    setLevel('');
    setStatus('all');
    setSort('recent');
    setMinRating(0);
  }, [setStatus]);

  const activeFilters: ActiveFilter[] = useMemo(() => {
    const arr: ActiveFilter[] = [];
    if (q.trim()) {
      arr.push({
        key: 'q',
        label: `جستجو: «${q.trim()}»`,
        onRemove: () => setQ(''),
      });
    }
    if (genre) {
      arr.push({
        key: 'genre',
        label: `ژانر: ${getGenreLabelFa(genre)}`,
        onRemove: () => setGenre(''),
      });
    }
    if (level) {
      arr.push({
        key: 'level',
        label: `سطح: ${level}`,
        onRemove: () => setLevel(''),
      });
    }
    if (status !== 'all') {
      arr.push({
        key: 'status',
        label: `وضعیت: ${STATUS_LABELS[status]}`,
        onRemove: () => setStatus('all'),
      });
    }
    if (minRating > 0) {
      arr.push({
        key: 'rating',
        label: `امتیاز: ${toPersianDigits(minRating)}+`,
        onRemove: () => setMinRating(0),
      });
    }
    if (sort !== 'recent') {
      const label = SORTS.find((s) => s.value === sort)?.label;
      if (label) {
        arr.push({
          key: 'sort',
          label: `مرتب‌سازی: ${label}`,
          onRemove: () => setSort('recent'),
        });
      }
    }
    return arr;
  }, [q, genre, level, status, sort, minRating, setStatus]);

  const showSkeleton = loading && filteredBooks.length === 0;
  const showEmpty = !loading && filteredBooks.length === 0;

  return {
    q,
    setQ,
    genre,
    setGenre,
    level,
    setLevel,
    sort,
    setSort,
    minRating,
    setMinRating,
    view,
    setView,
    status,
    setStatus,
    progressMap,
    visible,
    setVisible,
    filtersOpenMobile,
    setFiltersOpenMobile,
    dynamicGenres,
    loading,
    loadingMore,
    filteredBooks,
    visibleBooks,
    displayTotal,
    remainingCount,
    hasMore,
    loadMore,
    clearAll,
    activeFilters,
    showSkeleton,
    showEmpty,
  };
}

export function LibraryClient({
  initial,
  initialGenres,
  totalCount,
  trending = [],
  header,
}: {
  initial: BookListItem[];
  initialGenres?: GenreInfo[];
  totalCount?: number;
  trending?: BookListItem[];
  header?: React.ReactNode;
}) {
  const searchInputRef = useRef<HTMLInputElement>(null);
  const catalogRef = useRef<HTMLDivElement>(null);

  const {
    q,
    setQ,
    genre,
    setGenre,
    level,
    setLevel,
    sort,
    setSort,
    minRating,
    setMinRating,
    view,
    setView,
    status,
    setStatus,
    progressMap,
    filtersOpenMobile,
    setFiltersOpenMobile,
    dynamicGenres,
    loading,
    loadingMore,
    visibleBooks,
    displayTotal,
    remainingCount,
    hasMore,
    loadMore,
    clearAll,
    activeFilters,
    showSkeleton,
    showEmpty,
  } = useLibraryFilters(initial, initialGenres, totalCount);

  // Keyboard shortcut `/` focuses search immediately (desktop power-user UX)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const showTrending =
    trending.length > 0 && activeFilters.length === 0 && !loading && !q.trim();

  const handleViewPopular = useCallback(() => {
    setSort('views');
    catalogRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [setSort]);

  return (
    <div className="min-w-0">
      {/* ─── Library editorial header ─── */}
      {header}

      {/* ─── Top Trending below the Library header ─── */}
      {showTrending && (
        <div className="mb-8">
          <TopTrending books={trending} onViewAll={handleViewPopular} />
        </div>
      )}

      {/* ─── Open-Canvas Controls (zero outer card box, strict uniform h-11 row) ─── */}
      <div className="space-y-4">
        {/* Row 1: Search + Aligned Select Controls + View Toggle */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          {/* Search input */}
          <div className="relative min-w-0 flex-1">
            {loading ? (
              <Loader2
                className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-primary"
                aria-hidden="true"
              />
            ) : (
              <Search
                className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
            )}
            <Input
              ref={searchInputRef}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="جستجوی عنوان کتاب، نویسنده یا موضوع..."
              className="h-11 rounded-xl border-border/70 bg-background pe-10 ps-10 text-sm shadow-none transition-colors focus-visible:border-primary"
              aria-label="جستجو"
            />
            {q ? (
              <button
                type="button"
                onClick={() => {
                  setQ('');
                  searchInputRef.current?.focus();
                }}
                aria-label="پاک کردن جستجو"
                className="absolute end-2.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : (
              <kbd
                className="pointer-events-none absolute end-3 top-1/2 hidden -translate-y-1/2 rounded border border-border/70 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground lg:inline-block"
                aria-hidden="true"
              >
                /
              </kbd>
            )}
          </div>

          {/* Right control strip — mobile shows ONLY [Filter] + [View toggle], desktop shows full strip */}
          <div className="flex items-center justify-between gap-2 sm:flex-wrap lg:flex-nowrap lg:shrink-0">
            {/* Sort (desktop only — included inside MobileFiltersDrawer on mobile) */}
            <div className="relative hidden shrink-0 sm:block">
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value)}
                aria-label="مرتب‌سازی"
                className="h-11 cursor-pointer appearance-none rounded-xl border border-border/70 bg-background pe-8 ps-3.5 text-xs font-medium text-foreground transition-colors hover:border-foreground/35 focus:border-primary focus:outline-none"
              >
                {SORTS.map((s) => (
                  <option key={s.value} value={s.value} className="bg-background text-foreground">
                    {s.label}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
            </div>

            {/* Level (desktop only — included inside MobileFiltersDrawer on mobile) */}
            <div className="relative hidden shrink-0 sm:block">
              <select
                value={level || 'all'}
                onChange={(e) => setLevel(e.target.value === 'all' ? '' : e.target.value)}
                aria-label="سطح"
                className="h-11 cursor-pointer appearance-none rounded-xl border border-border/70 bg-background pe-8 ps-3.5 text-xs font-medium text-foreground transition-colors hover:border-foreground/35 focus:border-primary focus:outline-none"
              >
                <option value="all" className="bg-background text-foreground">
                  همه سطوح
                </option>
                {LEVELS.map((l) => (
                  <option key={l} value={l} className="bg-background text-foreground">
                    سطح {l}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
            </div>

            {/* Genre dropdown (desktop only — included inside MobileFiltersDrawer on mobile) */}
            {dynamicGenres.length > 0 && (
              <div className="hidden sm:block">
                <GenrePickerPopover
                  genres={dynamicGenres}
                  selected={genre}
                  onSelect={setGenre}
                />
              </div>
            )}

            {/* Min rating (desktop quick select) */}
            <div className="relative hidden sm:block">
              <select
                value={String(minRating)}
                onChange={(e) => setMinRating(Number(e.target.value) || 0)}
                aria-label="حداقل امتیاز"
                className="h-11 cursor-pointer appearance-none rounded-xl border border-border/70 bg-background pe-8 ps-3.5 text-xs font-medium text-foreground transition-colors hover:border-foreground/35 focus:border-primary focus:outline-none"
              >
                {RATING_OPTIONS.map((r) => (
                  <option
                    key={r.value}
                    value={String(r.value)}
                    className="bg-background text-foreground"
                  >
                    {r.label}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
            </div>

            {/* Mobile filter drawer trigger */}
            <MobileFiltersDrawer
              open={filtersOpenMobile}
              onOpenChange={setFiltersOpenMobile}
              activeFiltersCount={activeFilters.length}
              status={status}
              setStatus={(next) => setStatus(next as StatusValue)}
              minRating={minRating}
              setMinRating={setMinRating}
              genre={genre}
              setGenre={setGenre}
              genres={dynamicGenres}
              statusOptions={STATUS_OPTIONS}
              ratingOptions={RATING_OPTIONS}
              activeFilters={activeFilters}
              clearAll={clearAll}
              filteredCount={displayTotal}
              level={level}
              setLevel={setLevel}
              levels={LEVELS}
              sort={sort}
              setSort={setSort}
              sortOptions={SORTS}
            />

            {/* View toggle */}
            <div
              className="relative z-10 ms-auto flex h-10 shrink-0 items-center gap-0.5 rounded-xl border border-border/70 bg-background p-1 sm:ms-0 sm:h-11"
              role="group"
              aria-label="نوع نمایش"
            >
              <button
                type="button"
                onClick={() => setView('grid')}
                aria-label="نمایش شبکه‌ای"
                aria-pressed={view === 'grid'}
                className={cn(
                  'flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg transition-colors sm:h-9 sm:w-9',
                  view === 'grid'
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                )}
              >
                <LayoutGrid className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setView('list')}
                aria-label="نمایش لیستی"
                aria-pressed={view === 'list'}
                className={cn(
                  'flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg transition-colors sm:h-9 sm:w-9',
                  view === 'list'
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                )}
              >
                <LayoutList className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        {/* Row 2: Full-width underline Status tabs */}
        <div className="border-b border-border/60">
          <nav
            className="-mb-px flex items-center gap-5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            aria-label="وضعیت مطالعه"
          >
            {STATUS_OPTIONS.map((opt) => {
              const isActive = status === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setStatus(opt.value)}
                  aria-pressed={isActive}
                  className={cn(
                    'relative shrink-0 whitespace-nowrap pb-3 text-sm font-medium transition-colors',
                    isActive
                      ? 'font-bold text-foreground'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {opt.label}
                  {isActive && (
                    <span
                      className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-primary"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Active removable filter chips */}
        {activeFilters.length > 0 && (
          <div className="pt-1">
            <ActiveFilterChips
              filters={activeFilters}
              onClearAll={activeFilters.length > 1 ? clearAll : undefined}
            />
          </div>
        )}
      </div>

      {/* ─── Catalog Header / Result Summary (Home-consistent solid gold icon chip) ─── */}
      <div
        ref={catalogRef}
        className="flex scroll-mt-20 items-center justify-between gap-3 pb-5 pt-7"
      >
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <div className="relative flex h-9 w-9 shrink-0 items-center justify-center sm:h-11 sm:w-11">
            <span
              aria-hidden="true"
              className="absolute inset-0 rounded-xl bg-gradient-to-br from-gold-400 to-gold-600 opacity-30 blur-md"
            />
            <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-gold-500 via-gold-600 to-gold-700 text-white shadow-md sm:h-11 sm:w-11">
              {loading ? (
                <Loader2 className="h-4.5 w-4.5 animate-spin sm:h-5 sm:w-5" aria-hidden="true" />
              ) : showTrending ? (
                <BookOpen className="h-4.5 w-4.5 sm:h-5 sm:w-5" aria-hidden="true" />
              ) : (
                <Search className="h-4.5 w-4.5 sm:h-5 sm:w-5" aria-hidden="true" />
              )}
            </div>
          </div>

          {loading ? (
            <div className="min-w-0 space-y-0.5">
              <h2 className="text-base font-extrabold tracking-tight text-foreground sm:text-2xl">
                در حال جستجو...
              </h2>
              <p className="text-xs text-muted-foreground sm:text-sm">
                به‌روزرسانی فهرست کتاب‌ها
              </p>
            </div>
          ) : (
            <div className="min-w-0 space-y-0.5">
              <h2 className="truncate text-base font-extrabold tracking-tight text-foreground sm:text-2xl">
                {showTrending ? 'همه کتاب‌ها' : 'نتایج'}
              </h2>
              <p className="text-xs font-medium text-muted-foreground tabular-nums sm:text-sm">
                {displayTotal.toLocaleString('fa-IR')} کتاب
                {visibleBooks.length < displayTotal && (
                  <>
                    <span className="mx-1.5 opacity-50" aria-hidden="true">
                      ·
                    </span>
                    نمایش {visibleBooks.length.toLocaleString('fa-IR')}
                  </>
                )}
              </p>
            </div>
          )}
        </div>

        {activeFilters.length > 0 && (
          <button
            type="button"
            onClick={clearAll}
            className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            پاک کردن همه
          </button>
        )}
      </div>

      {/* ─── Body: skeleton / empty / grid / list ─── */}
      {showSkeleton ? (
        <LibrarySkeleton count={INITIAL_VISIBLE_MOBILE} view={view} />
      ) : showEmpty ? (
        <LibraryEmptyState
          hasFilters={activeFilters.length > 0}
          popularGenres={dynamicGenres.map((g) => g.name)}
          onClearFilters={clearAll}
          onPickGenre={(g) => {
            setGenre(g);
            setStatus('all');
            setQ('');
            setLevel('');
            setMinRating(0);
          }}
        />
      ) : view === 'list' ? (
        <div className="space-y-3">
          {visibleBooks.map((b, i) => (
            <BookListItemRow
              key={b.id}
              book={b}
              index={i}
              priority={!showTrending && i < 2}
              progress={progressMap[b.slug]?.percent}
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 sm:gap-x-5 sm:gap-y-8 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {visibleBooks.map((b, i) => (
            <BookCardWithPreview
              key={b.id}
              book={b}
              priority={!showTrending && i < 2}
              progress={progressMap[b.slug]?.percent}
            />
          ))}
        </div>
      )}

      {/* ─── Updating indicator (while keeping existing cards interactive) ─── */}
      {loading && !showSkeleton && (
        <div className="flex items-center justify-center gap-2 py-2 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" aria-hidden="true" />
          در حال به‌روزرسانی...
        </div>
      )}

      {/* ─── Scalable Server-Side Load More ─── */}
      {hasMore && !showSkeleton && !showEmpty && (
        <div className="flex flex-col items-center gap-2 pt-10">
          <Button
            variant="outline"
            size="lg"
            onClick={() => void loadMore()}
            disabled={loadingMore}
            className="min-w-[220px] gap-2 rounded-xl"
          >
            {loadingMore ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Plus className="h-4 w-4" aria-hidden="true" />
            )}
            {loadingMore ? 'در حال بارگذاری...' : 'نمایش کتاب‌های بیشتر'}
            {!loadingMore && remainingCount > 0 && (
              <span className="text-xs text-muted-foreground tabular-nums">
                ({remainingCount.toLocaleString('fa-IR')})
              </span>
            )}
          </Button>
        </div>
      )}

    </div>
  );
}
