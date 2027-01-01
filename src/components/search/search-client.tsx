'use client';

/**
 * SearchClient — Fast, open-canvas bilingual search for desktop & mobile.
 *
 * Highlights:
 *  - Zero framer-motion & zero SSR skeleton stall (real UI renders immediately).
 *  - 180ms debounced instant search + AbortController + bounded client LRU cache (0ms repeat queries).
 *  - Server-side `initialGenres` prop (zero extra /api/genres waterfall on mount).
 *  - True full-set `tabCounts` + server-side `type` filtering for accurate pagination.
 *  - Complete mobile filter sheet (Language, Level, Rating, Searchable Genres) — full parity with desktop.
 *  - Open-canvas hairline-separated layout (zero nested card boxes).
 *  - Scoped keyboard navigation (ArrowDown/Up + Enter + Escape + `/` focus shortcut).
 */

import { BookCover } from '@/components/books/book-cover';
import { GenrePickerPopover } from '@/components/library/genre-picker-popover';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { getGenreLabelFa, type GenreInfo } from '@/lib/genres';
import { navigateOfflineSafe } from '@/lib/offline-nav';
import { STORAGE_KEYS } from '@/lib/storage-keys';
import { toPersianDigits } from '@/lib/typography';
import { cn } from '@/lib/utils';
import {
  ArrowLeft,
  BookOpen,
  ChevronDown,
  CornerDownLeft,
  FileText,
  Filter,
  Flame,
  History,
  Lightbulb,
  Loader2,
  RotateCw,
  Search,
  SearchX,
  SlidersHorizontal,
  Trash2,
  User,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

interface Segment {
  text: string;
  match: boolean;
}

type SearchHitType = 'book' | 'page' | 'author';
type Lang = 'all' | 'en' | 'fa';
type ResultTab = 'all' | SearchHitType;

interface SearchHit {
  bookSlug: string;
  bookTitle: string;
  bookAuthor: string;
  coverFrom: string;
  coverTo: string;
  coverAccent: string;
  coverImageUrl?: string;
  coverImage?: string;
  coverBlurhash?: string;
  pageNumber: number;
  snippetEn: string;
  snippetFa: string;
  segments: Segment[];
  matchType: 'english' | 'farsi';
  score: number;
  highlight: string;
  type: SearchHitType;
}

interface SearchResponse {
  hits: SearchHit[];
  total: number;
  tabCounts?: Record<ResultTab, number>;
  bookCount: number;
  took: number;
  fuzzy: boolean;
  offset: number;
  limit: number;
}

interface SearchFilters {
  lang: Lang;
  genre: string;
  level: string;
  minRating: number;
}

const RECENT_KEY = STORAGE_KEYS.recentSearches;
const MAX_RECENT = 8;
const DEBOUNCE_MS = 180;
const PAGE_SIZE = 20;
const AUTOCOMPLETE_COUNT = 5;
const CLIENT_CACHE_TTL_MS = 60_000;
const CLIENT_CACHE_MAX = 60;

interface PopularChip {
  label: string;
  query: string;
  type: 'book' | 'author' | 'genre';
  dir: 'rtl' | 'ltr';
}

const LANG_OPTIONS: { value: Lang; label: string }[] = [
  { value: 'all', label: 'همه زبان‌ها' },
  { value: 'en', label: 'انگلیسی' },
  { value: 'fa', label: 'فارسی' },
];

const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;

const RATING_OPTIONS: { value: number; label: string }[] = [
  { value: 0, label: 'همه امتیازها' },
  { value: 3, label: '۳ به بالا' },
  { value: 3.5, label: '۳٫۵ به بالا' },
  { value: 4, label: '۴ به بالا' },
  { value: 4.5, label: '۴٫۵ به بالا' },
];

const TAB_DEFS: { value: ResultTab; label: string }[] = [
  { value: 'all', label: 'همه' },
  { value: 'book', label: 'کتاب‌ها' },
  { value: 'page', label: 'صفحات' },
  { value: 'author', label: 'نویسندگان' },
];

const EMPTY_TAB_COUNTS: Record<ResultTab, number> = {
  all: 0,
  book: 0,
  page: 0,
  author: 0,
};

// Bounded module-level client cache for instant repeat / backspace / tab switching
const responseCache = new Map<string, { data: SearchResponse; expiresAt: number }>();

function getCached(key: string): SearchResponse | null {
  const entry = responseCache.get(key);
  if (!entry) return null;
  if (Date.now() >= entry.expiresAt) {
    responseCache.delete(key);
    return null;
  }
  responseCache.delete(key);
  responseCache.set(key, entry);
  return entry.data;
}

function setCached(key: string, data: SearchResponse): void {
  responseCache.delete(key);
  responseCache.set(key, { data, expiresAt: Date.now() + CLIENT_CACHE_TTL_MS });
  if (responseCache.size > CLIENT_CACHE_MAX) {
    const oldest = responseCache.keys().next().value;
    if (oldest !== undefined) responseCache.delete(oldest);
  }
}

export function SearchClient({
  initialGenres = [],
}: {
  initialGenres?: GenreInfo[];
}) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [q, setQ] = useState(() => searchParams.get('q') ?? '');
  const [filters, setFilters] = useState<SearchFilters>(() => {
    const rawLang = searchParams.get('lang');
    const lang: Lang = rawLang === 'en' || rawLang === 'fa' ? rawLang : 'all';
    const rawGenre = (searchParams.get('genre') ?? '').split(',')[0]?.trim() ?? '';
    const rawLevel = (searchParams.get('level') ?? '').split(',')[0]?.trim() ?? '';
    const rawRating = Number(searchParams.get('minRating') ?? '0');
    return {
      lang,
      genre: rawGenre,
      level: rawLevel,
      minRating: Number.isFinite(rawRating) && rawRating > 0 ? Math.min(5, rawRating) : 0,
    };
  });
  const [tab, setTab] = useState<ResultTab>(() => {
    const t = searchParams.get('type');
    return t === 'book' || t === 'page' || t === 'author' ? t : 'all';
  });

  const [hits, setHits] = useState<SearchHit[]>([]);
  const [total, setTotal] = useState(0);
  const [tabCounts, setTabCounts] = useState<Record<ResultTab, number>>(EMPTY_TAB_COUNTS);
  const [bookCount, setBookCount] = useState(0);
  const [took, setTook] = useState(0);
  const [fuzzy, setFuzzy] = useState(false);
  const [hasMore, setHasMore] = useState(false);

  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [recent, setRecent] = useState<string[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(-1);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const blurTimerRef = useRef<number | null>(null);
  const reqIdRef = useRef(0);
  const didMountRef = useRef(false);

  // Hydrate recent searches after mount (avoids any SSR mismatch)
  useEffect(() => {
    try {
      const raw = localStorage.getItem(RECENT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setRecent(parsed.filter((x): x is string => typeof x === 'string').slice(0, MAX_RECENT));
        }
      }
    } catch {
      // private browsing / corrupted value
    }
  }, []);

  // Desktop keyboard shortcut: `/` focuses search immediately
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
      inputRef.current?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Sync URL cleanly via history.replaceState (shareable links, zero router churn)
  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    if (filters.lang !== 'all') params.set('lang', filters.lang);
    if (filters.genre) params.set('genre', filters.genre);
    if (filters.level) params.set('level', filters.level);
    if (filters.minRating > 0) params.set('minRating', String(filters.minRating));
    if (tab !== 'all') params.set('type', tab);
    const qs = params.toString();
    window.history.replaceState(null, '', qs ? `/search?${qs}` : '/search');
  }, [q, filters, tab]);

  const saveRecent = useCallback((term: string) => {
    setRecent((prev) => {
      const next = [term, ...prev.filter((x) => x !== term)].slice(0, MAX_RECENT);
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  const clearRecent = useCallback(() => {
    setRecent([]);
    try {
      localStorage.removeItem(RECENT_KEY);
    } catch {
      // ignore
    }
  }, []);

  const applyResponse = useCallback(
    (data: SearchResponse, offset: number, append: boolean, trimmed: string) => {
      const nextHits = data.hits || [];
      setHits((prev) => {
        if (!append) return nextHits;
        const seen = new Set(prev.map((h) => `${h.bookSlug}:${h.pageNumber}:${h.matchType}:${h.type}`));
        const unique = nextHits.filter(
          (h) => !seen.has(`${h.bookSlug}:${h.pageNumber}:${h.matchType}:${h.type}`),
        );
        return [...prev, ...unique];
      });
      setTotal(data.total ?? 0);
      if (data.tabCounts) {
        setTabCounts(data.tabCounts);
      } else if (!append) {
        setTabCounts({
          all: nextHits.length,
          book: nextHits.filter((h) => h.type === 'book').length,
          page: nextHits.filter((h) => h.type === 'page').length,
          author: nextHits.filter((h) => h.type === 'author').length,
        });
      }
      setBookCount(data.bookCount ?? 0);
      setTook(data.took ?? 0);
      setFuzzy(Boolean(data.fuzzy));
      setHasMore(offset + nextHits.length < (data.total ?? 0));
      setSearched(true);
      setError(null);
      if (!append && nextHits.length > 0) saveRecent(trimmed);
    },
    [saveRecent],
  );

  const runSearch = useCallback(
    async (
      query: string,
      f: SearchFilters,
      activeTab: ResultTab,
      offset: number,
      append: boolean,
    ) => {
      const trimmed = query.trim();
      if (trimmed.length < 2) {
        abortRef.current?.abort();
        setHits([]);
        setTotal(0);
        setTabCounts(EMPTY_TAB_COUNTS);
        setBookCount(0);
        setTook(0);
        setFuzzy(false);
        setSearched(false);
        setSelectedIdx(-1);
        setHasMore(false);
        setLoading(false);
        setError(null);
        return;
      }

      const params = new URLSearchParams();
      params.set('q', trimmed);
      params.set('lang', f.lang);
      params.set('offset', String(offset));
      params.set('limit', String(PAGE_SIZE));
      if (f.genre) params.set('genre', f.genre);
      if (f.level) params.set('level', f.level);
      if (f.minRating > 0) params.set('minRating', String(f.minRating));
      if (activeTab !== 'all') params.set('type', activeTab);

      const cacheKey = params.toString();
      const cached = getCached(cacheKey);
      if (cached) {
        abortRef.current?.abort();
        if (!append) setSelectedIdx(-1);
        applyResponse(cached, offset, append, trimmed);
        setLoading(false);
        setLoadingMore(false);
        return;
      }

      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      const myReqId = ++reqIdRef.current;

      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
        setSelectedIdx(-1);
      }
      setError(null);

      try {
        const res = await fetch(`/api/search?${cacheKey}`, { signal: ctrl.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as SearchResponse;
        if (ctrl.signal.aborted || myReqId !== reqIdRef.current) return;
        setCached(cacheKey, data);
        applyResponse(data, offset, append, trimmed);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (myReqId === reqIdRef.current && !append) {
          setError(
            typeof navigator !== 'undefined' && !navigator.onLine
              ? 'اتصال اینترنت برقرار نیست. لطفاً اتصال خود را بررسی کنید.'
              : 'خطا در دریافت نتایج جستجو. لطفاً دوباره تلاش کنید.',
          );
          setSearched(true);
        }
      } finally {
        if (myReqId === reqIdRef.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [applyResponse],
  );

  useEffect(() => {
    const trimmed = q.trim();
    if (trimmed.length < 2) {
      abortRef.current?.abort();
      setHits([]);
      setTotal(0);
      setTabCounts(EMPTY_TAB_COUNTS);
      setBookCount(0);
      setTook(0);
      setFuzzy(false);
      setSearched(false);
      setSelectedIdx(-1);
      setHasMore(false);
      setLoading(false);
      setError(null);
      return;
    }

    const timer = window.setTimeout(() => {
      void runSearch(trimmed, filters, tab, 0, false);
    }, DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [q, filters, tab, runSearch]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (blurTimerRef.current !== null) window.clearTimeout(blurTimerRef.current);
    };
  }, []);

  // Close autocomplete on outside pointer down
  useEffect(() => {
    if (!dropdownOpen) return;
    const onDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [dropdownOpen]);

  const inputEmpty = q.trim().length === 0;
  const autocompleteHits = useMemo(() => hits.slice(0, AUTOCOMPLETE_COUNT), [hits]);
  const showDropdown =
    dropdownOpen && q.trim().length >= 2 && autocompleteHits.length > 0 && !loading;

  const grouped = useMemo(() => {
    const map = new Map<string, SearchHit[]>();
    for (const h of hits) {
      const arr = map.get(h.bookSlug) ?? [];
      arr.push(h);
      map.set(h.bookSlug, arr);
    }
    return Array.from(map.entries());
  }, [hits]);

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const navList = showDropdown ? autocompleteHits : hits;
    if (e.key === 'ArrowDown') {
      if (navList.length === 0) return;
      e.preventDefault();
      setSelectedIdx((i) => (i + 1) % navList.length);
    } else if (e.key === 'ArrowUp') {
      if (navList.length === 0) return;
      e.preventDefault();
      setSelectedIdx((i) => (i - 1 + navList.length) % navList.length);
    } else if (e.key === 'Enter' && selectedIdx >= 0) {
      const hit = navList[selectedIdx];
      if (hit) {
        e.preventDefault();
        setDropdownOpen(false);
        navigateOfflineSafe(router, `/books/read/${hit.bookSlug}`);
      }
    } else if (e.key === 'Escape') {
      setSelectedIdx(-1);
      setDropdownOpen(false);
      (e.target as HTMLInputElement).blur();
    }
  };

  const runChip = useCallback((term: string) => {
    setQ(term);
    setDropdownOpen(false);
    setSelectedIdx(-1);
    inputRef.current?.focus();
  }, []);

  const clearAllFilters = useCallback(() => {
    setFilters({ lang: 'all', genre: '', level: '', minRating: 0 });
    setTab('all');
  }, []);

  const activeFilters = useMemo(() => {
    const items: { key: string; label: string; onRemove: () => void }[] = [];
    if (filters.lang !== 'all') {
      items.push({
        key: 'lang',
        label: filters.lang === 'en' ? 'زبان: انگلیسی' : 'زبان: فارسی',
        onRemove: () => setFilters((f) => ({ ...f, lang: 'all' })),
      });
    }
    if (filters.genre) {
      items.push({
        key: 'genre',
        label: `ژانر: ${getGenreLabelFa(filters.genre)}`,
        onRemove: () => setFilters((f) => ({ ...f, genre: '' })),
      });
    }
    if (filters.level) {
      items.push({
        key: 'level',
        label: `سطح: ${filters.level}`,
        onRemove: () => setFilters((f) => ({ ...f, level: '' })),
      });
    }
    if (filters.minRating > 0) {
      items.push({
        key: 'rating',
        label: `امتیاز: ${toPersianDigits(filters.minRating)}+`,
        onRemove: () => setFilters((f) => ({ ...f, minRating: 0 })),
      });
    }
    return items;
  }, [filters]);

  const loadMore = () => {
    if (loadingMore || !hasMore) return;
    void runSearch(q.trim(), filters, tab, hits.length, true);
  };

  const retry = () => {
    setError(null);
    void runSearch(q.trim(), filters, tab, 0, false);
  };

  return (
    <div className="space-y-6">
      {/* ─── Prominent Search Input + Autocomplete ─── */}
      <div ref={containerRef} className="relative">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const navList = showDropdown ? autocompleteHits : hits;
            const target = selectedIdx >= 0 ? navList[selectedIdx] : hits[0];
            if (target) {
              setDropdownOpen(false);
              navigateOfflineSafe(router, `/books/read/${target.bookSlug}`);
            }
          }}
          role="search"
          className="relative"
        >
          {loading ? (
            <Loader2
              className="pointer-events-none absolute start-4 top-1/2 h-5 w-5 -translate-y-1/2 animate-spin text-primary"
              aria-hidden="true"
            />
          ) : (
            <Search
              className="pointer-events-none absolute start-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
          )}
          <Input
            ref={inputRef}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setDropdownOpen(true);
              setSelectedIdx(-1);
            }}
            onKeyDown={onKeyDown}
            onFocus={() => setDropdownOpen(true)}
            onBlur={() => {
              if (blurTimerRef.current !== null) window.clearTimeout(blurTimerRef.current);
              blurTimerRef.current = window.setTimeout(() => setDropdownOpen(false), 160);
            }}
            placeholder="عنوان کتاب، نویسنده یا عبارتی از متن را بنویسید..."
            className="h-12 rounded-2xl border-border/80 bg-background pe-14 ps-12 text-base shadow-none transition-colors focus-visible:border-primary sm:h-14 sm:text-[17px]"
            aria-label="جستجو در کتاب‌ها"
            aria-expanded={showDropdown}
            aria-controls="search-autocomplete"
            aria-autocomplete="list"
            role="combobox"
            aria-activedescendant={
              showDropdown && selectedIdx >= 0 ? `search-opt-${selectedIdx}` : undefined
            }
          />
          <div className="absolute end-3 top-1/2 flex -translate-y-1/2 items-center gap-1.5">
            {q ? (
              <button
                type="button"
                onClick={() => {
                  setQ('');
                  setDropdownOpen(false);
                  inputRef.current?.focus();
                }}
                aria-label="پاک کردن عبارت جستجو"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : (
              <kbd
                className="pointer-events-none hidden rounded border border-border/70 px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground lg:inline-block"
                aria-hidden="true"
              >
                /
              </kbd>
            )}
          </div>
        </form>

        {/* Crisp Autocomplete Dropdown (zero framer-motion) */}
        {showDropdown && (
          <div
            id="search-autocomplete"
            role="listbox"
            aria-label="پیشنهادهای جستجو"
            className="absolute inset-x-0 z-30 mt-2 overflow-hidden rounded-2xl border border-border/80 bg-popover shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-border/50 px-3.5 py-2 text-[11px] text-muted-foreground">
              <span className="tabular-nums">
                {toPersianDigits(autocompleteHits.length)} پیشنهاد برتر
              </span>
              <span className="hidden items-center gap-1 sm:inline-flex">
                <CornerDownLeft className="h-3 w-3" aria-hidden="true" />
                Enter برای باز کردن
              </span>
            </div>
            <ul className="max-h-80 divide-y divide-border/40 overflow-y-auto overscroll-contain">
              {autocompleteHits.map((h, i) => {
                const isActive = i === selectedIdx;
                return (
                  <li key={`${h.bookSlug}-${h.pageNumber}-${h.matchType}-${i}`} role="none">
                    <Link
                      id={`search-opt-${i}`}
                      href={`/books/read/${h.bookSlug}`}
                      role="option"
                      aria-selected={isActive}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => setDropdownOpen(false)}
                      className={cn(
                        'flex items-center gap-3 px-3.5 py-2.5 transition-colors',
                        isActive ? 'bg-primary/10' : 'hover:bg-muted/60',
                      )}
                    >
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-muted/60 text-muted-foreground">
                        {h.type === 'author' ? (
                          <User className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : h.type === 'book' ? (
                          <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-foreground" dir="ltr">
                          {h.bookTitle}
                        </span>
                        <span className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                          <span className="truncate">{h.bookAuthor}</span>
                          {h.pageNumber > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="shrink-0 tabular-nums">
                                صفحه {toPersianDigits(h.pageNumber)}
                              </span>
                            </>
                          )}
                        </span>
                      </span>
                      <span className="shrink-0 text-[10px] font-semibold text-muted-foreground">
                        {h.matchType === 'english' ? 'EN' : 'FA'}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>

      {/* ─── Open-Canvas Controls Row: Underline Type Tabs + Compact Filters ─── */}
      <div className="space-y-3">
        <div className="flex items-end justify-between gap-3 border-b border-border/60">
          <nav
            aria-label="نوع نتیجه"
            className="-mb-px flex items-center gap-5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {TAB_DEFS.map((t) => {
              const isActive = tab === t.value;
              const count = tabCounts[t.value];
              return (
                <button
                  key={t.value}
                  type="button"
                  onClick={() => setTab(t.value)}
                  aria-pressed={isActive}
                  className={cn(
                    'relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap pb-3 text-sm transition-colors',
                    isActive
                      ? 'font-bold text-foreground'
                      : 'font-medium text-muted-foreground hover:text-foreground',
                  )}
                >
                  <span>{t.label}</span>
                  {searched && count > 0 && (
                    <span className="text-[11px] font-medium text-muted-foreground tabular-nums">
                      {toPersianDigits(count)}
                    </span>
                  )}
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

          {/* Desktop inline compact filters */}
          <div className="hidden items-center gap-2 pb-2 lg:flex lg:shrink-0">
            <div className="relative">
              <select
                value={filters.lang}
                onChange={(e) => setFilters((f) => ({ ...f, lang: e.target.value as Lang }))}
                aria-label="زبان نتایج"
                className="h-8 cursor-pointer appearance-none rounded-lg border border-border/70 bg-background pe-7 ps-2.5 text-xs font-medium text-foreground transition-colors hover:border-foreground/40 focus:border-primary focus:outline-none"
              >
                {LANG_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value} className="bg-background text-foreground">
                    {o.label}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
            </div>

            <div className="relative">
              <select
                value={filters.level || 'all'}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, level: e.target.value === 'all' ? '' : e.target.value }))
                }
                aria-label="سطح کتاب"
                className="h-8 cursor-pointer appearance-none rounded-lg border border-border/70 bg-background pe-7 ps-2.5 text-xs font-medium text-foreground transition-colors hover:border-foreground/40 focus:border-primary focus:outline-none"
              >
                <option value="all" className="bg-background text-foreground">
                  همه سطوح
                </option>
                {LEVELS.map((lv) => (
                  <option key={lv} value={lv} className="bg-background text-foreground">
                    سطح {lv}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
            </div>

            <div className="relative">
              <select
                value={String(filters.minRating)}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, minRating: Number(e.target.value) || 0 }))
                }
                aria-label="حداقل امتیاز"
                className="h-8 cursor-pointer appearance-none rounded-lg border border-border/70 bg-background pe-7 ps-2.5 text-xs font-medium text-foreground transition-colors hover:border-foreground/40 focus:border-primary focus:outline-none"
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
                className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
            </div>

            {initialGenres.length > 0 && (
              <GenrePickerPopover
                genres={initialGenres}
                selected={filters.genre}
                onSelect={(genre) => setFilters((f) => ({ ...f, genre }))}
              />
            )}
          </div>

          {/* Mobile & Tablet filter sheet trigger */}
          <div className="pb-2 lg:hidden">
            <MobileSearchFiltersSheet
              open={mobileFiltersOpen}
              onOpenChange={setMobileFiltersOpen}
              filters={filters}
              setFilters={setFilters}
              genres={initialGenres}
              activeCount={activeFilters.length}
              onClear={clearAllFilters}
            />
          </div>
        </div>

        {/* Active filter chips */}
        {activeFilters.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {activeFilters.map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={f.onRemove}
                className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-border/70 bg-muted/40 px-2.5 text-xs font-medium text-foreground transition-colors hover:border-foreground/40"
              >
                <span>{f.label}</span>
                <X className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
              </button>
            ))}
            {activeFilters.length > 1 && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="px-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                پاک کردن همه
              </button>
            )}
          </div>
        )}
      </div>

      {/* ─── Result Summary / Live Status ─── */}
      {!inputEmpty && q.trim().length >= 2 && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground" aria-live="polite">
          {loading ? (
            <span className="inline-flex items-center gap-1.5">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" aria-hidden="true" />
              در حال جستجو...
            </span>
          ) : error ? (
            <span>خطا در دریافت نتایج</span>
          ) : searched && total > 0 ? (
            <p className="tabular-nums">
              <span className="font-bold text-foreground">{toPersianDigits(total)}</span> نتیجه در{' '}
              <span className="font-bold text-foreground">{toPersianDigits(bookCount)}</span> کتاب
              <span className="mx-1.5 opacity-50" aria-hidden="true">·</span>
              {took < 1000
                ? `${toPersianDigits(took)} میلی‌ثانیه`
                : `${toPersianDigits((took / 1000).toFixed(1))} ثانیه`}
            </p>
          ) : searched ? (
            <span>نتیجه‌ای یافت نشد</span>
          ) : null}
        </div>
      )}

      {/* ─── Main Body ─── */}
      {inputEmpty || q.trim().length < 2 ? (
        <DiscoveryPanel
          recent={recent}
          onRunChip={runChip}
          onClearRecent={clearRecent}
          minCharHint={q.trim().length === 1}
        />
      ) : error ? (
        <div className="flex flex-col items-center gap-3 border-t border-border/50 py-14 text-center">
          <SearchX className="h-10 w-10 text-destructive/70" aria-hidden="true" />
          <p className="text-base font-bold text-foreground">جستجو انجام نشد</p>
          <p className="max-w-md text-sm text-muted-foreground">{error}</p>
          <Button onClick={retry} size="sm" variant="outline" className="mt-2 h-9 gap-1.5 rounded-lg">
            <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
            تلاش مجدد
          </Button>
        </div>
      ) : loading ? (
        <SearchResultSkeletons />
      ) : hits.length === 0 ? (
        <NoResults query={q.trim()} onRunChip={runChip} onClearFilters={activeFilters.length > 0 ? clearAllFilters : undefined} />
      ) : (
        <div className="space-y-6">
          {fuzzy && (
            <div className="flex items-start gap-2 border-s-2 border-gold-500 ps-3 text-xs leading-relaxed text-muted-foreground">
              <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-gold-600 dark:text-gold-400" aria-hidden="true" />
              <p>تطبیق دقیق پیدا نشد؛ نتایج زیر بر اساس کلمات عبارت شما نمایش داده شده‌اند.</p>
            </div>
          )}

          {/* Open-canvas grouped book results — zero nested card boxes */}
          <div className="divide-y divide-border/60 border-t border-border/60">
            {grouped.map(([slug, bookHits]) => {
              const first = bookHits[0];
              return (
                <section key={slug} className="py-6">
                  {/* Book header */}
                  <div className="flex items-center gap-3.5">
                    <Link
                      href={`/books/${slug}`}
                      className="block aspect-[2/3] w-12 shrink-0 overflow-hidden rounded-md shadow-xs sm:w-14"
                      aria-label={`مشاهده کتاب ${first.bookTitle}`}
                    >
                      <BookCover
                        title={first.bookTitle}
                        author={first.bookAuthor}
                        from={first.coverFrom}
                        to={first.coverTo}
                        accent={first.coverAccent}
                        imageUrl={first.coverImageUrl || first.coverImage || undefined}
                        blurhash={first.coverBlurhash || undefined}
                        size="sm"
                      />
                    </Link>

                    <div className="min-w-0 flex-1 space-y-0.5">
                      <Link
                        href={`/books/${slug}`}
                        dir="ltr"
                        className="line-clamp-1 block text-start text-base font-extrabold text-foreground transition-colors hover:text-primary"
                      >
                        <HighlightedMeta text={first.bookTitle} q={q.trim()} />
                      </Link>
                      <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                        <span className="truncate" dir="ltr">
                          <HighlightedMeta text={first.bookAuthor} q={q.trim()} />
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="shrink-0 tabular-nums">
                          {toPersianDigits(bookHits.length)} تطابق
                        </span>
                      </p>
                    </div>

                    <Button
                      asChild
                      size="sm"
                      variant="outline"
                      className="h-9 shrink-0 gap-1.5 rounded-lg border-border/80 bg-background px-3 text-xs font-semibold shadow-none"
                    >
                      <Link href={`/books/read/${slug}`}>
                        <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className="hidden sm:inline">مطالعه</span>
                      </Link>
                    </Button>
                  </div>

                  {/* Clean snippet list underneath */}
                  <div className="mt-3.5 divide-y divide-border/35 sm:ps-[70px]">
                    {bookHits.map((h, idx) => (
                      <Link
                        key={`${h.pageNumber}-${h.matchType}-${h.type}-${idx}`}
                        href={`/books/read/${slug}`}
                        className="block rounded-lg px-2 py-2.5 transition-colors hover:bg-muted/50 sm:px-3"
                      >
                        <div className="mb-1 flex items-center gap-2 text-[11px] text-muted-foreground tabular-nums">
                          <span className="font-medium text-foreground/80">
                            {h.type === 'page' && h.pageNumber > 0
                              ? `صفحه ${toPersianDigits(h.pageNumber)}`
                              : h.type === 'author'
                                ? 'نویسنده'
                                : 'معرفی کتاب'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{h.matchType === 'english' ? 'EN' : 'FA'}</span>
                        </div>
                        {h.segments.length > 0 && (
                          <p
                            className="text-sm leading-relaxed text-foreground/90"
                            dir={h.matchType === 'english' ? 'ltr' : 'rtl'}
                          >
                            <Segments segments={h.segments} />
                          </p>
                        )}
                      </Link>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>

          {/* Load more */}
          {hasMore && (
            <div className="flex justify-center pt-4">
              <Button
                variant="outline"
                size="lg"
                onClick={loadMore}
                disabled={loadingMore}
                className="min-w-[200px] gap-2 rounded-xl"
              >
                {loadingMore ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                )}
                {loadingMore ? 'در حال بارگذاری...' : 'نمایش نتایج بیشتر'}
              </Button>
            </div>
          )}

          {!hasMore && total > PAGE_SIZE && (
            <p className="text-center text-xs text-muted-foreground tabular-nums">
              نمایش همه {toPersianDigits(total)} نتیجه
            </p>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function Segments({ segments }: { segments: Segment[] }) {
  return (
    <>
      {segments.map((s, i) =>
        s.match ? (
          <mark
            key={i}
            className="rounded bg-gold-400/35 px-0.5 font-semibold text-foreground dark:bg-gold-500/30"
          >
            {s.text}
          </mark>
        ) : (
          <span key={i}>{s.text}</span>
        ),
      )}
    </>
  );
}

function splitHighlight(text: string, q: string): Segment[] {
  if (!q) return [{ text, match: false }];
  const lower = text.toLowerCase();
  const lq = q.toLowerCase();
  const parts: Segment[] = [];
  let last = 0;
  let idx = lower.indexOf(lq);
  while (idx !== -1) {
    if (idx > last) parts.push({ text: text.slice(last, idx), match: false });
    parts.push({ text: text.slice(idx, idx + lq.length), match: true });
    last = idx + lq.length;
    idx = lower.indexOf(lq, last);
  }
  if (last < text.length) parts.push({ text: text.slice(last), match: false });
  return parts.length ? parts : [{ text, match: false }];
}

function HighlightedMeta({ text, q }: { text: string; q: string }) {
  return <Segments segments={splitHighlight(text, q)} />;
}

function MobileSearchFiltersSheet({
  open,
  onOpenChange,
  filters,
  setFilters,
  genres,
  activeCount,
  onClear,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  filters: SearchFilters;
  setFilters: React.Dispatch<React.SetStateAction<SearchFilters>>;
  genres: GenreInfo[];
  activeCount: number;
  onClear: () => void;
}) {
  const [genreQuery, setGenreQuery] = useState('');
  const visibleGenres = useMemo(() => {
    const term = genreQuery.trim().toLowerCase();
    if (!term) return genres;
    return genres.filter(
      (g) => g.name.toLowerCase().includes(term) || getGenreLabelFa(g.name).toLowerCase().includes(term),
    );
  }, [genres, genreQuery]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetTrigger asChild>
        <button
          type="button"
          className={cn(
            'inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-xs font-medium transition-colors',
            activeCount > 0
              ? 'border-primary/50 bg-primary/10 text-primary'
              : 'border-border/70 bg-background text-foreground',
          )}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
          <span>فیلترها</span>
          {activeCount > 0 && (
            <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground tabular-nums">
              {toPersianDigits(activeCount)}
            </span>
          )}
        </button>
      </SheetTrigger>
      <SheetContent
        side="bottom"
        dir="rtl"
        aria-describedby={undefined}
        className="inset-x-0 flex max-h-[85dvh] w-full max-w-full flex-col gap-0 overflow-hidden rounded-t-2xl p-0"
      >
        <SheetHeader className="shrink-0 border-b border-border/60 px-5 py-4 text-start">
          <SheetTitle className="flex items-center gap-2 text-base font-bold">
            <Filter className="h-4 w-4 text-primary" aria-hidden="true" />
            فیلترهای جستجو
          </SheetTitle>
        </SheetHeader>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5 overscroll-contain">
          {/* Language */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-muted-foreground">زبان</p>
            <div className="flex flex-wrap gap-2">
              {LANG_OPTIONS.map((o) => {
                const active = filters.lang === o.value;
                return (
                  <button
                    key={o.value}
                    type="button"
                    onClick={() => setFilters((f) => ({ ...f, lang: o.value }))}
                    className={cn(
                      'h-9 rounded-lg border px-3 text-xs font-medium transition-colors',
                      active
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border/70 bg-background text-foreground',
                    )}
                  >
                    {o.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Level */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-muted-foreground">سطح (CEFR)</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setFilters((f) => ({ ...f, level: '' }))}
                className={cn(
                  'h-9 rounded-lg border px-3 text-xs font-medium transition-colors',
                  !filters.level
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border/70 bg-background text-foreground',
                )}
              >
                همه سطوح
              </button>
              {LEVELS.map((lv) => {
                const active = filters.level === lv;
                return (
                  <button
                    key={lv}
                    type="button"
                    onClick={() => setFilters((f) => ({ ...f, level: active ? '' : lv }))}
                    className={cn(
                      'h-9 min-w-[48px] rounded-lg border px-3 text-xs font-medium transition-colors',
                      active
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border/70 bg-background text-foreground',
                    )}
                  >
                    {lv}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Min rating */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-muted-foreground">حداقل امتیاز</p>
            <div className="flex flex-wrap gap-2">
              {RATING_OPTIONS.map((r) => {
                const active = filters.minRating === r.value;
                return (
                  <button
                    key={r.value}
                    type="button"
                    onClick={() => setFilters((f) => ({ ...f, minRating: r.value }))}
                    className={cn(
                      'h-9 rounded-lg border px-3 text-xs font-medium transition-colors',
                      active
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border/70 bg-background text-foreground',
                    )}
                  >
                    {r.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Searchable Genres */}
          {genres.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-muted-foreground">ژانر</p>
                <span className="text-[11px] text-muted-foreground tabular-nums">
                  {toPersianDigits(visibleGenres.length)} مورد
                </span>
              </div>
              {genres.length > 8 && (
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    value={genreQuery}
                    onChange={(e) => setGenreQuery(e.target.value)}
                    placeholder="جستجوی ژانر..."
                    aria-label="جستجوی ژانر"
                    className="h-9 rounded-lg border-border/70 bg-background ps-8 pe-8 text-xs shadow-none"
                  />
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                {!genreQuery.trim() && (
                  <button
                    type="button"
                    onClick={() => setFilters((f) => ({ ...f, genre: '' }))}
                    className={cn(
                      'h-9 rounded-lg border px-3 text-xs font-medium transition-colors',
                      !filters.genre
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border/70 bg-background text-foreground',
                    )}
                  >
                    همه ژانرها
                  </button>
                )}
                {visibleGenres.map((g) => {
                  const active = filters.genre === g.name;
                  return (
                    <button
                      key={g.name}
                      type="button"
                      onClick={() => setFilters((f) => ({ ...f, genre: active ? '' : g.name }))}
                      className={cn(
                        'inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors',
                        active
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border/70 bg-background text-foreground',
                      )}
                    >
                      <span>{getGenreLabelFa(g.name)}</span>
                      <span className="text-[10px] opacity-70 tabular-nums">
                        {toPersianDigits(g.count)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border/60 bg-background px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setGenreQuery('');
              onClear();
            }}
            disabled={activeCount === 0}
            className="gap-1.5"
          >
            <X className="h-4 w-4" aria-hidden="true" />
            پاک کردن
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="h-9 min-w-[140px] rounded-lg bg-primary text-xs font-semibold text-primary-foreground"
          >
            اعمال فیلترها
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function DiscoveryPanel({
  recent,
  onRunChip,
  onClearRecent,
  minCharHint,
}: {
  recent: string[];
  onRunChip: (term: string) => void;
  onClearRecent: () => void;
  minCharHint: boolean;
}) {
  const [popular, setPopular] = useState<PopularChip[]>([]);

  useEffect(() => {
    let alive = true;
    fetch('/api/search/popular')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { items?: PopularChip[] } | null) => {
        if (alive && Array.isArray(data?.items)) {
          setPopular(data.items);
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div className="space-y-8 pt-2">
      {minCharHint && (
        <p className="text-xs text-muted-foreground">
          برای شروع جستجو حداقل ۲ حرف تایپ کنید.
        </p>
      )}

      {recent.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-xs font-bold text-muted-foreground">
              <History className="h-3.5 w-3.5" aria-hidden="true" />
              جستجوهای اخیر
            </h2>
            <button
              type="button"
              onClick={onClearRecent}
              className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-destructive"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              پاک کردن
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {recent.map((term) => (
              <button
                key={term}
                type="button"
                onClick={() => onRunChip(term)}
                dir={/[\u0600-\u06FF]/.test(term) ? 'rtl' : 'ltr'}
                className="h-9 rounded-lg border border-border/70 bg-background px-3 text-sm font-medium text-foreground transition-colors hover:border-foreground/40 hover:bg-muted/50"
              >
                {term}
              </button>
            ))}
          </div>
        </section>
      )}

      {popular.length > 0 && (
        <section className="space-y-3">
          <h2 className="flex items-center gap-2 text-xs font-bold text-muted-foreground">
            <Flame className="h-3.5 w-3.5 text-gold-600 dark:text-gold-400" aria-hidden="true" />
            پیشنهادهای محبوب
          </h2>
          <div className="flex flex-wrap gap-2">
            {popular.map((p) => (
              <button
                key={`${p.type}:${p.label}`}
                type="button"
                onClick={() => onRunChip(p.query)}
                dir={p.dir}
                className="h-9 rounded-lg border border-border/70 bg-background px-3 text-sm font-medium text-foreground transition-colors hover:border-primary/50 hover:text-primary"
              >
                {p.label}
              </button>
            ))}
          </div>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-border/50 pt-5 text-xs text-muted-foreground">
        <span>میانبرها:</span>
        <span className="inline-flex items-center gap-1.5">
          <kbd className="rounded border border-border/70 px-1.5 py-0.5 font-mono text-[10px]">/</kbd>
          فوکوس سریع روی جستجو
        </span>
        <span className="inline-flex items-center gap-1.5">
          <kbd className="rounded border border-border/70 px-1.5 py-0.5 font-mono text-[10px]">↑↓</kbd>
          جابه‌جایی بین پیشنهادها
        </span>
        <span className="inline-flex items-center gap-1.5">
          <kbd className="rounded border border-border/70 px-1.5 py-0.5 font-mono text-[10px]">Enter</kbd>
          باز کردن نتیجه
        </span>
      </div>
    </div>
  );
}

function SearchResultSkeletons() {
  return (
    <div className="divide-y divide-border/50 border-t border-border/60">
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i} className="space-y-3 py-6">
          <div className="flex items-center gap-3.5">
            <Skeleton className="aspect-[2/3] w-12 shrink-0 rounded-md sm:w-14" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-3 w-1/3" />
            </div>
            <Skeleton className="h-9 w-20 rounded-lg" />
          </div>
          <div className="space-y-1.5 sm:ps-[70px]">
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3.5 w-4/5" />
          </div>
        </div>
      ))}
    </div>
  );
}

function NoResults({
  query,
  onRunChip,
  onClearFilters,
}: {
  query: string;
  onRunChip: (term: string) => void;
  onClearFilters?: () => void;
}) {
  const suggestions = useMemo(() => {
    const trimmed = query.trim();
    if (!trimmed) return [] as string[];
    const seen = new Set<string>();
    const out: string[] = [];
    const push = (s: string) => {
      const lower = s.toLowerCase();
      if (lower && lower !== trimmed.toLowerCase() && !seen.has(lower)) {
        seen.add(lower);
        out.push(s);
      }
    };
    push(trimmed.replace(/[^\p{L}\p{N}\s]/gu, '').trim());
    const words = trimmed.split(/\s+/).filter(Boolean);
    if (words.length >= 2) {
      push(words.slice(0, Math.ceil(words.length / 2)).join(' '));
      push(words[0]);
      push(words[words.length - 1]);
    }
    return out.slice(0, 4);
  }, [query]);

  return (
    <div className="space-y-6 border-t border-border/50 py-12 text-center">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-muted/60 text-muted-foreground">
        <SearchX className="h-6 w-6" aria-hidden="true" />
      </div>
      <div className="space-y-1.5">
        <p className="text-base font-bold text-foreground">نتیجه‌ای یافت نشد</p>
        <p className="mx-auto max-w-md text-sm text-muted-foreground">
          برای «<span className="font-semibold text-foreground">{query}</span>» موردی پیدا نشد.
          عبارت دیگری را امتحان کنید یا فیلترها را باز کنید.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2">
        {onClearFilters && (
          <Button type="button" size="sm" variant="outline" onClick={onClearFilters} className="h-9 rounded-lg">
            پاک کردن فیلترها
          </Button>
        )}
        <Button asChild size="sm" className="h-9 gap-1.5 rounded-lg bg-primary text-primary-foreground">
          <Link href="/library">
            <BookOpen className="h-4 w-4" aria-hidden="true" />
            مرور کتابخانه
          </Link>
        </Button>
      </div>

      {suggestions.length > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
          <span className="text-xs text-muted-foreground">پیشنهاد مشابه:</span>
          {suggestions.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => onRunChip(s)}
              dir="auto"
              className="h-8 rounded-lg border border-border/70 px-2.5 text-xs font-medium text-foreground transition-colors hover:border-primary/50 hover:text-primary"
            >
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
