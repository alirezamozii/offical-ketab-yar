'use client';

import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Search, X, Sparkles, History, List, ChevronLeft, Trash2 } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import {
  Drawer,
  DrawerContent,
  DrawerTitle,
  DrawerDescription,
  DrawerHandle,
} from '@/components/ui/drawer';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import {
  THEME_STYLES,
  toPersianDigits,
  type ReaderBook,
  type ReaderTheme,
} from '@/lib/reader/types';
import { chapterSegments } from '@/components/reader/chapter-utils';
import { useOptionalReaderBuffer } from '@/components/reader/reader-context';

export interface BookSearchDialogProps {
  book: ReaderBook;
  theme: ReaderTheme;
  isMobile: boolean;
  open: boolean;
  onClose: () => void;
  onJumpToPage: (pageIndex: number, matchedQuery?: string) => void;
  initialQuery?: string;
}

interface SearchSegment {
  text: string;
  match: boolean;
}

export interface BookSearchHit {
  pageIndex: number;
  pageNumber: number;
  chapterTitle?: string;
  chapterTitleFa?: string;
  matchType: 'english' | 'farsi' | 'both';
  englishSnippet: string;
  farsiSnippet: string;
  englishSegments: SearchSegment[];
  farsiSegments: SearchSegment[];
  isHeading: boolean;
}

type SearchFilter = 'all' | 'english' | 'farsi';

/**
 * Normalizes Persian characters for search parity (Arabic yeh/kaf -> Persian).
 */
export function normalizeForSearch(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '') // remove arabic tashkeel/diacritics
    .replace(/\u200C/g, ' ') // half-space -> space
    .replace(/[يی]/g, 'ی')
    .replace(/[كک]/g, 'ک')
    .replace(/[ۀه]/g, 'ه')
    .replace(/[آا]/g, 'ا');
}

function buildNormalizedWithMap(text: string): { norm: string; indexMap: number[] } {
  let norm = '';
  const indexMap: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (/[\u064B-\u065F\u0670]/.test(ch)) {
      continue;
    }
    const mapped = normalizeForSearch(ch);
    for (let j = 0; j < mapped.length; j++) {
      norm += mapped[j];
      indexMap.push(i);
    }
  }
  return { norm, indexMap };
}

/**
 * Extracts a snippet around a matched substring with highlighted segments.
 */
export function extractSnippetAndSegments(
  originalText: string,
  rawQuery: string,
  maxLength = 110,
): { snippet: string; segments: SearchSegment[] } {
  if (!originalText || !rawQuery) {
    return {
      snippet: originalText.slice(0, maxLength),
      segments: [{ text: originalText.slice(0, maxLength), match: false }],
    };
  }

  const { norm: normText, indexMap } = buildNormalizedWithMap(originalText);
  const normQuery = normalizeForSearch(rawQuery);
  if (!normQuery) {
    const truncated =
      originalText.length > maxLength ? `${originalText.slice(0, maxLength)}…` : originalText;
    return {
      snippet: truncated,
      segments: [{ text: truncated, match: false }],
    };
  }

  const normMatchIdx = normText.indexOf(normQuery);

  if (normMatchIdx === -1) {
    const truncated =
      originalText.length > maxLength ? `${originalText.slice(0, maxLength)}…` : originalText;
    return {
      snippet: truncated,
      segments: [{ text: truncated, match: false }],
    };
  }

  const origMatchStart = indexMap[normMatchIdx] ?? 0;
  const lastNormIdx = normMatchIdx + normQuery.length - 1;
  let origMatchEnd = (indexMap[lastNormIdx] ?? origMatchStart) + 1;
  // Include any trailing diacritics attached to the last matched character
  while (origMatchEnd < originalText.length && /[\u064B-\u065F\u0670]/.test(originalText[origMatchEnd])) {
    origMatchEnd++;
  }

  const matchLen = origMatchEnd - origMatchStart;
  const halfWindow = Math.floor(Math.max(0, maxLength - matchLen) / 2);
  let start = Math.max(0, origMatchStart - halfWindow);
  let end = Math.min(originalText.length, origMatchEnd + halfWindow);

  // Adjust to nearest whitespace boundary if possible
  if (start > 0) {
    const spaceBefore = originalText.indexOf(' ', start);
    if (spaceBefore !== -1 && spaceBefore < origMatchStart) {
      start = spaceBefore + 1;
    }
  }
  if (end < originalText.length) {
    const spaceAfter = originalText.lastIndexOf(' ', end);
    if (spaceAfter !== -1 && spaceAfter > origMatchEnd) {
      end = spaceAfter;
    }
  }

  const prefix = start > 0 ? '…' : '';
  const suffix = end < originalText.length ? '…' : '';

  const beforeText = prefix + originalText.slice(start, origMatchStart);
  const matchedText = originalText.slice(origMatchStart, origMatchEnd);
  const afterText = originalText.slice(origMatchEnd, end) + suffix;

  const segments: SearchSegment[] = [];
  if (beforeText) segments.push({ text: beforeText, match: false });
  segments.push({ text: matchedText, match: true });
  if (afterText) segments.push({ text: afterText, match: false });

  return {
    snippet: beforeText + matchedText + afterText,
    segments,
  };
}

export function BookSearchDialog({
  book,
  theme,
  isMobile,
  open,
  onClose,
  onJumpToPage,
  initialQuery = '',
}: BookSearchDialogProps) {
  const s = THEME_STYLES[theme];
  const isDarkTheme = theme === 'dark' || theme === 'high-contrast';
  const statusColors = isDarkTheme
    ? {
        emerald: '#6ee7b7',
        emeraldBg: 'rgba(16, 185, 129, 0.16)',
        emeraldBorder: 'rgba(52, 211, 153, 0.4)',
        amber: '#fcd34d',
        sky: '#7dd3fc',
        skyBg: 'rgba(14, 165, 233, 0.16)',
        skyBorder: 'rgba(56, 189, 248, 0.4)',
        purple: '#d8b4fe',
        purpleBg: 'rgba(168, 85, 247, 0.16)',
        purpleBorder: 'rgba(192, 132, 252, 0.4)',
      }
    : {
        emerald: '#065f46',
        emeraldBg: 'rgba(16, 185, 129, 0.12)',
        emeraldBorder: 'rgba(5, 150, 105, 0.35)',
        amber: '#92400e',
        sky: '#075985',
        skyBg: 'rgba(14, 165, 233, 0.12)',
        skyBorder: 'rgba(2, 132, 199, 0.35)',
        purple: '#5b21b6',
        purpleBg: 'rgba(147, 51, 234, 0.1)',
        purpleBorder: 'rgba(126, 34, 206, 0.32)',
      };
  const [query, setQuery] = useState(initialQuery);
  const [filter, setFilter] = useState<SearchFilter>('all');
  const [selectedChapters, setSelectedChapters] = useState<Set<string>>(() => new Set());
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);

  const inputRef = useRef<HTMLInputElement>(null);
  const resultsContainerRef = useRef<HTMLDivElement>(null);

  // Persistent search history key per book
  const storageKey = `ky_book_search_${book.slug}`;

  // Load recent searches on mount / open + sync initialQuery
  useEffect(() => {
    if (!open) return;
    if (initialQuery) setQuery(initialQuery);
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setRecentSearches(parsed.slice(0, 6));
      }
    } catch {
      /* ignore */
    }
    const timer = window.setTimeout(() => inputRef.current?.focus(), 80);
    return () => window.clearTimeout(timer);
  }, [open, storageKey, initialQuery]);

  // Save to recent searches
  const saveRecentSearch = useCallback(
    (term: string) => {
      const clean = term.trim();
      if (!clean || clean.length < 2) return;
      try {
        const next = [clean, ...recentSearches.filter((q) => q !== clean)].slice(0, 6);
        setRecentSearches(next);
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        /* ignore */
      }
    },
    [recentSearches, storageKey],
  );

  const clearRecentSearches = useCallback(() => {
    try {
      localStorage.removeItem(storageKey);
      setRecentSearches([]);
    } catch {
      /* ignore */
    }
  }, [storageKey]);

  const buffer = useOptionalReaderBuffer();

  // Pre-index loaded pages with chapter metadata (skipping unloaded progressive placeholders)
  const indexedPages = useMemo(() => {
    const chapters = book.chapters || [];
    const indexed: Array<{
      pageIndex: number;
      pageNumber: number;
      chapterKey?: string;
      chapterTitle?: string;
      chapterTitleFa?: string;
      english: string;
      farsi: string;
      isHeading: boolean;
    }> = [];
    for (let pageIndex = 0; pageIndex < book.pages.length; pageIndex++) {
      const p = book.pages[pageIndex];
      if (!p || p.isPlaceholder) continue;
      const pageNum = p.pageNumber || pageIndex + 1;
      const ch = [...chapters].reverse().find((c) => (c.startPage ?? 1) <= pageNum);
      indexed.push({
        pageIndex,
        pageNumber: pageNum,
        chapterKey: ch ? ch.slug || ch.title : undefined,
        chapterTitle: ch?.title,
        chapterTitleFa: ch?.titleFa,
        english: p.items.map((i) => i.english).join('\n'),
        farsi: p.items.map((i) => i.farsi || '').join('\n'),
        isHeading: p.items.some((i) => i.type === 'heading'),
      });
    }
    return indexed;
  }, [book]);

  const toggleChapterFilter = (key: string) => {
    setSelectedChapters((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  // Execute instant client-side search across this book's text
  const searchResults = useMemo<BookSearchHit[]>(() => {
    const trimmed = query.trim();
    if (!trimmed || trimmed.length < 2) return [];

    const normQ = normalizeForSearch(trimmed);
    const hits: BookSearchHit[] = [];

    for (const item of indexedPages) {
      if (selectedChapters.size > 0 && (!item.chapterKey || !selectedChapters.has(item.chapterKey))) {
        continue;
      }
      const normEn = normalizeForSearch(item.english);
      const normFa = normalizeForSearch(item.farsi);

      const matchEn = normEn.includes(normQ);
      const matchFa = normFa.includes(normQ);

      if (!matchEn && !matchFa) continue;

      if (filter === 'english' && !matchEn) continue;
      if (filter === 'farsi' && !matchFa) continue;

      const matchType: 'english' | 'farsi' | 'both' =
        matchEn && matchFa ? 'both' : matchEn ? 'english' : 'farsi';

      const enData = extractSnippetAndSegments(item.english, trimmed);
      const faData = extractSnippetAndSegments(item.farsi, trimmed);

      hits.push({
        pageIndex: item.pageIndex,
        pageNumber: item.pageNumber,
        chapterTitle: item.chapterTitle,
        chapterTitleFa: item.chapterTitleFa,
        matchType,
        englishSnippet: enData.snippet,
        farsiSnippet: faData.snippet,
        englishSegments: enData.segments,
        farsiSegments: faData.segments,
        isHeading: item.isHeading,
      });
    }

    // Rank: headings first, then sequential by page
    return hits.sort((a, b) => {
      if (a.isHeading && !b.isHeading) return -1;
      if (!a.isHeading && b.isHeading) return 1;
      return a.pageIndex - b.pageIndex;
    });
  }, [query, filter, indexedPages, selectedChapters]);

  // Reset selected index on results change
  useEffect(() => {
    setSelectedIndex(0);
  }, [searchResults]);

  // Handle jump
  const handleSelectHit = useCallback(
    (hit: BookSearchHit) => {
      saveRecentSearch(query);
      onJumpToPage(hit.pageIndex, query.trim());
      onClose();
    },
    [onJumpToPage, onClose, query, saveRecentSearch],
  );

  // Keyboard navigation inside search results
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) =>
        searchResults.length > 0 ? (prev + 1) % searchResults.length : 0,
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) =>
        searchResults.length > 0 ? (prev - 1 + searchResults.length) % searchResults.length : 0,
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (searchResults[selectedIndex]) {
        handleSelectHit(searchResults[selectedIndex]);
      }
    } else if (e.key === 'Escape') {
      onClose();
    }
  };

  const chapters = useMemo(() => chapterSegments(book), [book]);

  // Suggested keywords based on chapters / book metadata
  const suggestedChips = useMemo(() => {
    const list: string[] = [];
    if (book.chapters && book.chapters.length > 0) {
      for (const ch of book.chapters.slice(0, 4)) {
        if (ch.titleFa) list.push(ch.titleFa);
        else if (ch.title) list.push(ch.title);
      }
    }
    // Extract title words
    const titleWords = book.title.split(/\s+/).filter((w) => w.length > 3);
    list.push(...titleWords.slice(0, 2));
    return Array.from(new Set(list)).slice(0, 6);
  }, [book]);

  // Render Highlighted Segment
  const renderSegments = (segments: SearchSegment[]) => {
    return segments.map((seg, idx) =>
      seg.match ? (
        <mark
          key={idx}
          className="rounded px-1 font-bold"
          style={{
            background: `${s.accent}40`,
            color: s.text,
            boxShadow: `inset 0 0 0 1px ${s.accent}66`,
          }}
        >
          {seg.text}
        </mark>
      ) : (
        <span key={idx}>{seg.text}</span>
      ),
    );
  };

  // Inner Content for both Dialog (Desktop) and Drawer (Mobile)
  const searchContent = (
    <div
      className="flex flex-col h-full max-h-[85vh] sm:max-h-[78vh] overflow-hidden"
      onKeyDown={handleKeyDown}
      style={{ color: s.text }}
    >
      {/* Top Search Input Bar */}
      <div
        className="relative flex items-center border-b px-4 py-3 shrink-0"
        style={{ borderColor: s.border }}
      >
        <Search
          className="h-5 w-5 shrink-0 opacity-60 me-3"
          style={{ color: s.accent }}
          aria-hidden="true"
        />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`جستجو در متن «${book.title}» (انگلیسی یا فارسی)...`}
          aria-label="جستجو در متن این کتاب"
          dir="auto"
          className="flex-1 bg-transparent text-sm sm:text-base outline-none placeholder:opacity-65 placeholder:text-xs sm:placeholder:text-sm font-medium"
          style={{ color: s.text }}
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              inputRef.current?.focus();
            }}
            className="p-1 rounded-full opacity-60 hover:opacity-100 transition-opacity me-2"
            aria-label="پاک کردن متن جستجو"
          >
            <X className="h-4 w-4" />
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          className="rounded-full p-1.5 opacity-70 hover:opacity-100 transition-opacity hover:bg-black/5 dark:hover:bg-white/5"
          aria-label="بستن"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Filter Chips + Status Row */}
      <div
        className="flex items-center justify-between border-b px-4 py-2 shrink-0 text-xs gap-2 overflow-x-auto"
        style={{ borderColor: s.border, background: `${s.bg}ee` }}
      >
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-[11px] opacity-60 font-medium">فیلتر:</span>
          {(
            [
              { id: 'all', label: 'همه' },
              { id: 'english', label: 'فقط انگلیسی' },
              { id: 'farsi', label: 'فقط ترجمه فارسی' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={cn(
                'rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors border',
                filter === item.id
                  ? 'border-transparent font-bold'
                  : 'border-transparent opacity-70 hover:opacity-100',
              )}
              style={
                filter === item.id
                  ? { background: `${s.accent}22`, color: s.accent }
                  : { background: `${s.text}0a`, borderColor: `${s.border}` }
              }
            >
              {item.label}
            </button>
          ))}
        </div>
        {buffer && !buffer.isFullyLoaded && (
          <button
            type="button"
            disabled={buffer.isLoadingAll}
            onClick={() => void buffer.ensureAllPages()}
            className="shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-bold transition-colors hover:opacity-90 disabled:opacity-60"
            style={{
              borderColor: `${s.accent}55`,
              background: `${s.accent}14`,
              color: s.accent,
            }}
          >
            {buffer.isLoadingAll
              ? `در حال بارگذاری... (${toPersianDigits(buffer.loadedCount)}/${toPersianDigits(buffer.totalCount)})`
              : `جستجو در کل کتاب (${toPersianDigits(buffer.loadedCount)} از ${toPersianDigits(buffer.totalCount)})`}
          </button>
        )}

        {query.trim().length >= 2 && (
          <div className="shrink-0 text-[11px] font-semibold">
            {searchResults.length > 0 ? (
              <span className="font-bold" style={{ color: statusColors.emerald }}>
                {toPersianDigits(searchResults.length)} نتیجه یافت شد
              </span>
            ) : (
              <span className="font-bold" style={{ color: statusColors.amber }}>
                موردی یافت نشد
              </span>
            )}
          </div>
        )}
      </div>

      {/* Multi-select Chapter Filter Row (optional, compact scrollable chips) */}
      {(book.chapters?.length ?? 0) > 1 && (
        <div
          className="flex items-center gap-1.5 overflow-x-auto border-b px-4 py-2 shrink-0 text-[11px]"
          style={{ borderColor: s.border, background: `${s.bg}e8` }}
        >
          <span className="shrink-0 font-medium opacity-60">فصل:</span>
          <button
            type="button"
            onClick={() => setSelectedChapters(new Set())}
            className={cn(
              'shrink-0 rounded-full border px-2.5 py-0.5 font-medium transition-colors',
              selectedChapters.size === 0 ? 'font-bold' : 'opacity-70 hover:opacity-100',
            )}
            style={
              selectedChapters.size === 0
                ? { background: `${s.accent}22`, color: s.accent, borderColor: 'transparent' }
                : { background: `${s.text}08`, borderColor: s.border, color: s.text }
            }
          >
            همه
          </button>
          {(book.chapters || []).map((ch, idx) => {
            const key = ch.slug || ch.title;
            const active = selectedChapters.has(key);
            return (
              <button
                key={key || idx}
                type="button"
                onClick={() => toggleChapterFilter(key)}
                className={cn(
                  'shrink-0 rounded-full border px-2.5 py-0.5 transition-colors',
                  active ? 'font-bold' : 'font-medium opacity-75 hover:opacity-100',
                )}
                style={
                  active
                    ? { background: `${s.accent}24`, color: s.accent, borderColor: `${s.accent}66` }
                    : { background: `${s.text}06`, borderColor: s.border, color: s.text }
                }
                dir="auto"
              >
                {ch.titleFa && ch.titleFa !== ch.title ? ch.titleFa : ch.title}
              </button>
            );
          })}
        </div>
      )}

      {/* Main Body: Minimal Empty/Recent State or Results List */}
      <div
        ref={resultsContainerRef}
        className="flex-1 overflow-y-auto scroll-brand p-3 sm:p-4 space-y-2.5"
      >
        {/* State A: Query is empty — ultra-clean! Only show recent searches if any */}
        {query.trim().length < 2 && (
          <div className="py-2">
            {recentSearches.length > 0 ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs px-1" style={{ color: s.muted }}>
                  <span className="flex items-center gap-1.5 font-bold">
                    <History className="h-3.5 w-3.5" style={{ color: s.accent }} />
                    جستجوهای اخیر
                  </span>
                  <button
                    type="button"
                    onClick={clearRecentSearches}
                    className="inline-flex items-center gap-1 text-[11px] opacity-80 hover:opacity-100 transition-opacity"
                    style={{ color: isDarkTheme ? '#fca5a5' : '#b91c1c' }}
                  >
                    <Trash2 className="h-3 w-3" />
                    پاک کردن
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {recentSearches.map((term) => (
                    <button
                      key={term}
                      type="button"
                      onClick={() => {
                        setQuery(term);
                        inputRef.current?.focus();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors"
                      style={{
                        borderColor: s.border,
                        background: `${s.accent}0d`,
                        color: s.text,
                      }}
                    >
                      <History className="h-3 w-3 opacity-60" />
                      <span dir="auto">{term}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="py-8 text-center text-xs opacity-60" style={{ color: s.muted }}>
                عبارت مورد نظرتان را وارد کنید…
              </div>
            )}
          </div>
        )}

        {/* State B: Results list */}
        {query.trim().length >= 2 && searchResults.length > 0 && (
          <div className="space-y-2">
            {searchResults.map((hit, index) => {
              const isSelected = index === selectedIndex;
              return (
                <div
                  key={`${hit.pageIndex}-${index}`}
                  onClick={() => handleSelectHit(hit)}
                  onMouseEnter={() => setSelectedIndex(index)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSelectHit(hit);
                  }}
                  className={cn(
                    'group relative rounded-2xl border p-3 sm:p-4 text-start cursor-pointer transition-all duration-200 outline-none',
                    isSelected
                      ? 'shadow-md -translate-y-0.5'
                      : 'hover:border-gold-500/50 hover:bg-black/5 dark:hover:bg-white/5',
                  )}
                  style={{
                    borderColor: isSelected ? s.accent : s.border,
                    background: isSelected ? `${s.accent}12` : `${s.text}03`,
                  }}
                >
                  {/* Result Header: Chapter & Page badge */}
                  <div className="flex items-center justify-between text-xs mb-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                        style={{
                          background: `${s.accent}20`,
                          color: s.accent,
                        }}
                      >
                        صفحه {toPersianDigits(hit.pageNumber)}
                      </span>
                      {(hit.chapterTitleFa || hit.chapterTitle) && (
                        <span
                          className="text-[11px] font-medium truncate max-w-[180px] sm:max-w-xs"
                          style={{ color: s.muted }}
                        >
                          {hit.chapterTitleFa || hit.chapterTitle}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      {hit.matchType === 'both' ? (
                        <Badge
                          variant="outline"
                          className="text-[10px] font-semibold"
                          style={{
                            background: statusColors.purpleBg,
                            color: statusColors.purple,
                            borderColor: statusColors.purpleBorder,
                          }}
                        >
                          انگلیسی و فارسی
                        </Badge>
                      ) : hit.matchType === 'english' ? (
                        <Badge
                          variant="outline"
                          className="text-[10px] font-semibold"
                          style={{
                            background: statusColors.skyBg,
                            color: statusColors.sky,
                            borderColor: statusColors.skyBorder,
                          }}
                        >
                          متن انگلیسی
                        </Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          className="text-[10px] font-semibold"
                          style={{
                            background: statusColors.emeraldBg,
                            color: statusColors.emerald,
                            borderColor: statusColors.emeraldBorder,
                          }}
                        >
                          ترجمه فارسی
                        </Badge>
                      )}
                      <ChevronLeft className="h-4 w-4 opacity-40 group-hover:opacity-100 group-hover:-translate-x-0.5 transition-all" />
                    </div>
                  </div>

                  {/* Snippets View */}
                  <div className="space-y-1.5 text-xs sm:text-sm">
                    {/* English excerpt */}
                    <p
                      className="font-serif leading-relaxed"
                      style={{ color: s.text }}
                      dir="ltr"
                    >
                      {renderSegments(hit.englishSegments)}
                    </p>

                    {/* Farsi counterpart */}
                    <p
                      className="text-[11px] sm:text-xs leading-relaxed font-sans pt-1 border-t border-dashed"
                      style={{ borderColor: `${s.border}88`, color: s.muted }}
                      dir="rtl"
                    >
                      {renderSegments(hit.farsiSegments)}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* State C: No results found */}
        {query.trim().length >= 2 && searchResults.length === 0 && (
          <div className="py-12 text-center space-y-3">
            <div
              className="mx-auto flex h-14 w-14 items-center justify-center rounded-full"
              style={{ background: `${s.accent}15`, color: s.accent }}
            >
              <Search className="h-7 w-7 opacity-75" />
            </div>
            <div className="space-y-1">
              <h3 className="font-bold text-sm sm:text-base">
                عبارت «{query}» در متن این کتاب یافت نشد
              </h3>
              <p className="text-xs max-w-xs mx-auto" style={{ color: s.muted }}>
                املای کلمه را بررسی کنید یا عبارت خلاصه‌تری را به زبان انگلیسی یا فارسی جستجو
                فرمایید.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Footer / Shortcuts Help */}
      <div
        className="hidden sm:flex items-center justify-between border-t px-4 py-2.5 text-[11px] shrink-0"
        style={{ borderColor: s.border, background: `${s.bg}f5`, color: s.muted }}
      >
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1">
            <kbd className="rounded border px-1.5 py-0.5 text-[10px] font-mono">↑↓</kbd>
            جابه‌جایی
          </span>
          <span className="flex items-center gap-1">
            <kbd className="rounded border px-1.5 py-0.5 text-[10px] font-mono">Enter</kbd>
            پرش به پاراگراف
          </span>
          <span className="flex items-center gap-1">
            <kbd className="rounded border px-1.5 py-0.5 text-[10px] font-mono">Esc</kbd>
            بستن
          </span>
        </div>
        <div className="font-bold" style={{ color: s.accent }}>
          {book.title}
        </div>
      </div>
    </div>
  );

  // Mobile: Render as Vaul Bottom Drawer for natural thumb gesture UX
  if (isMobile) {
    return (
      <Drawer
        open={open}
        onOpenChange={(o) => {
          if (!o) onClose();
        }}
      >
        <DrawerContent
          className="gap-0 rounded-t-3xl border-t pb-safe overflow-hidden"
          style={
            {
              background: s.bg,
              color: s.text,
              borderColor: s.border,
              '--background': s.bg,
              '--foreground': s.text,
              '--primary': s.accent,
              '--primary-foreground': s.accentFg,
              '--border': s.border,
              '--muted-foreground': s.muted,
              '--ring': s.accent,
            } as React.CSSProperties
          }
        >
          <DrawerHandle className="opacity-40" style={{ background: s.accent }} />
          <DrawerTitle className="sr-only">جستجو در متن کتاب {book.title}</DrawerTitle>
          <DrawerDescription className="sr-only">
            جستجوی فوری کلمات و عبارات انگلیسی و ترجمه فارسی در تمامی صفحات این کتاب.
          </DrawerDescription>
          {searchContent}
        </DrawerContent>
      </Drawer>
    );
  }

  // Desktop: Render as Spotlight Command Dialog
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent
        className="gap-0 p-0 sm:max-w-2xl rounded-3xl overflow-hidden border-2 shadow-2xl backdrop-blur-sm"
        showCloseButton={false}
        style={
          {
            background: s.bg,
            color: s.text,
            borderColor: s.border,
            '--background': s.bg,
            '--foreground': s.text,
            '--primary': s.accent,
            '--primary-foreground': s.accentFg,
            '--border': s.border,
            '--muted-foreground': s.muted,
            '--ring': s.accent,
          } as React.CSSProperties
        }
      >
        <DialogTitle className="sr-only">جستجو در متن کتاب {book.title}</DialogTitle>
        <DialogDescription className="sr-only">
          جستجوی فوری کلمات و عبارات انگلیسی و ترجمه فارسی در تمامی صفحات این کتاب.
        </DialogDescription>
        {searchContent}
      </DialogContent>
    </Dialog>
  );
}
