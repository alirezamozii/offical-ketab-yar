'use client';

import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHandle,
  DrawerTitle,
} from '@/components/ui/drawer';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { useIsMobile } from '@/hooks/use-mobile';
import { BookOpen, Bookmark, BookmarkCheck, Check, ChevronDown, List, X } from 'lucide-react';
import type { ReaderBook, ReaderBookmark, ReaderTheme } from '@/lib/reader/types';
import { THEME_STYLES, toPersianDigits } from '@/lib/reader/types';
import { chapterSegments } from '@/components/reader/chapter-utils';
import { calculateReadingPercent } from '@/lib/reader/progress';
import { cn } from '@/lib/utils';

interface ChaptersPanelProps {
  book: ReaderBook;
  currentPage: number;
  /** Per-book paragraph bookmarks (so the list can badge bookmarked pages). */
  bookmarks?: ReaderBookmark[];
  theme: ReaderTheme;
  /** Controlled open state — when false the sheet is hidden. */
  open: boolean;
  onClose: () => void;
  onJumpToPage: (page: number) => void;
  /** Optional: toggle the bookmark on a paragraph from inside the panel. */
  onToggleBookmark?: (page: number) => void;
}

function pageLabel(book: ReaderBook, pageIndex: number): string {
  const page = book.pages[pageIndex];
  if (!page || page.isPlaceholder) {
    return `صفحه ${toPersianDigits(page?.pageNumber ?? pageIndex + 1)}`;
  }
  const heading = page.items.find((i) => i.type === 'heading');
  if (heading) return heading.english;
  // first ~6 words of the first text item
  const first = page.items.find((i) => i.type === 'text');
  if (first) {
    const words = first.english.split(/\s+/).slice(0, 8).join(' ');
    return `${words}…`;
  }
  return `صفحه ${toPersianDigits(page.pageNumber ?? pageIndex + 1)}`;
}

export function ChaptersPanel({
  book,
  currentPage,
  bookmarks = [],
  theme,
  open,
  onClose,
  onJumpToPage,
  onToggleBookmark,
}: ChaptersPanelProps) {
  const s = THEME_STYLES[theme];
  const isMobile = useIsMobile();
  const bookmarkedPages = useMemo(() => new Set(bookmarks.map((b) => b.page)), [bookmarks]);
  const chapters = useMemo(() => chapterSegments(book), [book]);
  const readingPercent = calculateReadingPercent({
    currentPage,
    totalPages: book.pages.length,
  });

  // Chapters start collapsed every time the drawer opens so long books don't dump 100+ rows at once.
  const [expandedChapters, setExpandedChapters] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    setExpandedChapters((prev) => (prev.size === 0 ? prev : new Set()));
  }, [open, book.slug]);

  const toggleChapter = (chapterKey: string) => {
    setExpandedChapters((prev) => {
      const next = new Set(prev);
      if (next.has(chapterKey)) {
        next.delete(chapterKey);
      } else {
        next.add(chapterKey);
      }
      return next;
    });
  };

  /** One row per printed page — used both in the flat list and inside chapters. */
  const renderPageRow = (i: number) => {
    const page = book.pages[i];
    if (!page) return null;
    const active = i === currentPage;
    const label = pageLabel(book, i);
    const isHeading = page.items.some((it) => it.type === 'heading');
    const isBookmarked = bookmarkedPages.has(i);
    const rowHoverVars = {
      '--toc-hover-bg': s.accent + '1c',
      '--toc-hover-border': s.accent + '66',
      '--toc-active-bg': s.accent + '29',
    } as React.CSSProperties;

    return (
      <div
        key={i}
        className={cn(
          'group/row flex items-center gap-2 rounded-xl border px-2 py-2 text-start text-sm transition-[transform,colors,border-color,background-color,box-shadow] duration-150 active:scale-[0.985]',
          active
            ? 'shadow-sm'
            : 'border-transparent hover:border-[var(--toc-hover-border)] hover:bg-[var(--toc-hover-bg)] hover:shadow-sm focus-within:border-[var(--toc-hover-border)] focus-within:bg-[var(--toc-hover-bg)] active:bg-[var(--toc-active-bg)]',
        )}
        style={
          active
            ? { ...rowHoverVars, borderColor: s.accent, background: s.accent + '1f' }
            : rowHoverVars
        }
      >
        <button
          type="button"
          onClick={() => {
            const target = book.pages[i];
            if (target && target.items.length === 0 && !target.meta?.blocks?.length) {
              const nonEmpty = book.pages.findIndex(
                (p, idx) => idx >= i && (p.items.length > 0 || Boolean(p.meta?.blocks?.length)),
              );
              onJumpToPage(nonEmpty !== -1 ? nonEmpty : i);
              return;
            }
            onJumpToPage(i);
          }}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg py-0.5 text-start outline-none"
          aria-current={active ? 'page' : undefined}
          aria-label={`صفحه ${toPersianDigits(page.pageNumber)}: ${label}`}
        >
          <span
            className={cn(
              'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold transition-colors duration-150',
              !active &&
                'group-hover/row:bg-[var(--toc-badge-hover-bg)] group-hover/row:text-[var(--toc-badge-hover-fg)] group-focus-within/row:bg-[var(--toc-badge-hover-bg)] group-focus-within/row:text-[var(--toc-badge-hover-fg)]',
            )}
            style={
              {
                background: active ? s.accent : s.accent + '1a',
                color: active ? s.accentFg : s.accent,
                '--toc-badge-hover-bg': s.accent,
                '--toc-badge-hover-fg': s.accentFg,
              } as React.CSSProperties
            }
          >
            {active ? <Check className="h-3.5 w-3.5" /> : toPersianDigits(page.pageNumber)}
          </span>
          <span className="min-w-0 flex-1 transition-transform duration-150 group-hover/row:-translate-x-0.5">
            <span
              className={cn(
                'block truncate transition-colors duration-150',
                isHeading ? 'font-bold' : 'font-medium',
              )}
              dir="ltr"
              lang="en"
              style={{ color: isHeading || active ? s.accent : s.text }}
            >
              {label}
            </span>
            <span
              className="text-[11px] transition-opacity duration-150 group-hover/row:opacity-100"
              style={{ color: s.muted }}
            >
              صفحه {toPersianDigits(page.pageNumber)}
              {isBookmarked && ' · نشان‌شده'}
            </span>
          </span>
          {isHeading && (
            <BookOpen
              className="h-3.5 w-3.5 shrink-0 opacity-60 transition-opacity duration-150 group-hover/row:opacity-100"
              style={{ color: s.accent }}
            />
          )}
        </button>
        {onToggleBookmark && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-11 shrink-0"
            onClick={() => onToggleBookmark(i)}
            aria-label={
              isBookmarked
                ? `حذف نشان صفحه ${toPersianDigits(page.pageNumber)}`
                : `نشان‌گذاری صفحه ${toPersianDigits(page.pageNumber)}`
            }
            aria-pressed={isBookmarked}
            style={isBookmarked ? { color: s.accent } : undefined}
          >
            {isBookmarked ? (
              <BookmarkCheck className="h-3.5 w-3.5" fill="currentColor" />
            ) : (
              <Bookmark className="h-3.5 w-3.5" />
            )}
          </Button>
        )}
      </div>
    );
  };

  const panelInner = (
    <div className="flex min-h-0 flex-1 flex-col">
        {/* Header — visible title + close button */}
        <div
          dir="rtl"
          className="flex shrink-0 items-center justify-between border-b px-5 py-4"
          style={{ borderColor: s.border }}
        >
          <div className="flex items-center gap-2">
            <List className="h-5 w-5" style={{ color: s.accent }} />
            <h2 className="text-lg font-bold" aria-hidden>
              فهرست صفحه‌ها
            </h2>
            <span
              className="rounded-full px-2 py-0.5 text-xs font-bold"
              style={{ background: s.accent + '22', color: s.accent }}
            >
              {toPersianDigits(book.pages.length)}
            </span>
          </div>
          <Button type="button" variant="ghost" size="icon" onClick={onClose} aria-label="بستن">
            <X className="h-5 w-5" />
          </Button>
        </div>

        {/* Chapter list — collapsible chapter accordions when the book
            defines chapters; otherwise the flat per-page list. */}
        <div
          dir="rtl"
          className="flex-1 space-y-1.5 overflow-y-auto scroll-warm px-3 py-3 pb-safe"
          style={{ maxHeight: 'calc(100dvh - 8rem)' }}
        >
          {(() => {
            if (!chapters.length) return book.pages.map((_, i) => renderPageRow(i));

            const leadingPages =
              chapters[0].pageIndex > 0
                ? book.pages.slice(0, chapters[0].pageIndex).map((_, i) => renderPageRow(i))
                : null;

            // Group page indexes into chapter segments: [start, nextStart)
            return (
              <>
                {leadingPages}
                {chapters.map((ch, ci) => {
                  const chapterKey = ch.id || `${ch.slug}-${ci}`;
                  const end =
                    ci + 1 < chapters.length ? chapters[ci + 1].pageIndex : book.pages.length;
                  const pageCount = Math.max(0, end - ch.pageIndex);
                  const chapterActive = currentPage >= ch.pageIndex && currentPage < end;
                  const isExpanded = expandedChapters.has(chapterKey);
                  const firstPageNum = book.pages[ch.pageIndex]?.pageNumber ?? ch.startPage;
                  const lastPageNum =
                    pageCount > 0
                      ? (book.pages[end - 1]?.pageNumber ?? firstPageNum)
                      : firstPageNum;
                  const pageRangeLabel =
                    pageCount > 1 && lastPageNum !== firstPageNum
                      ? `ص ${toPersianDigits(firstPageNum)}–${toPersianDigits(lastPageNum)}`
                      : `ص ${toPersianDigits(firstPageNum)}`;

                  let chapterHasBookmark = false;
                  for (let idx = ch.pageIndex; idx < end; idx++) {
                    if (bookmarkedPages.has(idx)) {
                      chapterHasBookmark = true;
                      break;
                    }
                  }

                  const headerId = `chapter-header-${chapterKey}`;
                  const panelId = `chapter-pages-${chapterKey}`;

                  const chapterVars = {
                    '--toc-hover-bg': s.accent + '1c',
                    '--toc-hover-border': s.accent + '66',
                    borderColor: chapterActive
                      ? s.accent
                      : isExpanded
                        ? s.accent + '55'
                        : 'transparent',
                    background: chapterActive
                      ? s.accent + '1d'
                      : isExpanded
                        ? s.accent + '16'
                        : s.accent + '0d',
                  } as React.CSSProperties;

                  return (
                    <div key={chapterKey} className="space-y-1.5">
                      {/* Chapter accordion header — EN + FA titles, page range/count, expand/collapse */}
                      <button
                        type="button"
                        id={headerId}
                        onClick={() => toggleChapter(chapterKey)}
                        className={cn(
                          'group/ch flex w-full cursor-pointer items-center gap-2.5 rounded-xl border px-2.5 py-2.5 text-start transition-[transform,colors,border-color,background-color,box-shadow] duration-150 active:scale-[0.99]',
                          chapterActive || isExpanded
                            ? 'shadow-sm'
                            : 'hover:border-[var(--toc-hover-border)] hover:bg-[var(--toc-hover-bg)] hover:shadow-sm focus-visible:border-[var(--toc-hover-border)] focus-visible:bg-[var(--toc-hover-bg)]',
                        )}
                        style={chapterVars}
                        aria-expanded={isExpanded}
                        aria-controls={isExpanded && pageCount > 0 ? panelId : undefined}
                        aria-current={chapterActive ? 'true' : undefined}
                        aria-label={`فصل ${toPersianDigits(ci + 1)}: ${ch.title}${ch.titleFa ? ` — ${ch.titleFa}` : ''}`}
                      >
                        <span
                          className={cn(
                            'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold transition-colors duration-150',
                            !chapterActive &&
                              'group-hover/ch:bg-[var(--toc-badge-hover-bg)] group-hover/ch:text-[var(--toc-badge-hover-fg)]',
                          )}
                          style={
                            {
                              background: chapterActive ? s.accent : s.accent + '1a',
                              color: chapterActive ? s.accentFg : s.accent,
                              '--toc-badge-hover-bg': s.accent,
                              '--toc-badge-hover-fg': s.accentFg,
                            } as React.CSSProperties
                          }
                        >
                          {toPersianDigits(ci + 1)}
                        </span>
                        <span className="min-w-0 flex-1 text-right" dir="rtl">
                          {ch.titleFa && ch.titleFa.trim() !== ch.title.trim() ? (
                            <>
                              <span
                                className="block truncate text-sm font-bold"
                                lang="fa"
                                style={{ color: chapterActive ? s.accent : s.text }}
                              >
                                {ch.titleFa}
                              </span>
                              <span
                                className="block truncate text-[11px] font-medium opacity-75"
                                style={{ color: s.muted }}
                                lang="en"
                              >
                                {ch.title}
                              </span>
                            </>
                          ) : (
                            <span
                              className="block truncate text-sm font-bold"
                              dir={/[\u0600-\u06FF]/.test(ch.title) ? 'rtl' : 'ltr'}
                              style={{ color: chapterActive ? s.accent : s.text, textAlign: 'right' }}
                            >
                              {ch.title}
                            </span>
                          )}
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          {chapterHasBookmark && (
                            <BookmarkCheck
                              className="h-3.5 w-3.5 shrink-0"
                              fill="currentColor"
                              style={{ color: s.accent }}
                              aria-hidden="true"
                            />
                          )}
                          <span
                            className="flex flex-col items-end text-[10px] leading-tight tabular-nums"
                            style={{ color: s.muted }}
                            dir="rtl"
                          >
                            <span className="font-bold opacity-80">{pageRangeLabel}</span>
                            <span className="opacity-70">{toPersianDigits(pageCount)} صفحه</span>
                          </span>
                          <ChevronDown
                            className={cn(
                              'h-4 w-4 shrink-0 transition-transform duration-200',
                              isExpanded && 'rotate-180',
                            )}
                            style={{ color: chapterActive ? s.accent : s.muted }}
                            aria-hidden="true"
                          />
                        </span>
                      </button>

                      {/* Collapsible dropdown of pages inside this chapter */}
                      {isExpanded && pageCount > 0 && (
                        <div
                          id={panelId}
                          role="region"
                          aria-labelledby={headerId}
                          className="ms-3 space-y-1 border-s-2 ps-2.5 pt-0.5"
                          style={{ borderColor: chapterActive ? s.accent + '55' : s.border }}
                        >
                          {book.pages
                            .slice(ch.pageIndex, end)
                            .map((_, k) => renderPageRow(ch.pageIndex + k))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </>
            );
          })()}
        </div>

        <div
          className="border-t px-5 py-3 text-center text-xs opacity-60"
          style={{ borderColor: s.border }}
        >
          {toPersianDigits(book.pages.length)} صفحه — {toPersianDigits(readingPercent)}٪ مطالعه شده
        </div>
    </div>
  );

  const themeVars = {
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
  } as React.CSSProperties;

  if (isMobile) {
    return (
      <Drawer
        open={open}
        onOpenChange={(o) => {
          if (!o) onClose();
        }}
      >
        <DrawerContent
          data-reader-theme={theme}
          className="flex flex-col gap-0 overflow-hidden rounded-t-3xl border-t pb-safe"
          style={themeVars}
        >
          <DrawerHandle className="opacity-40" style={{ background: s.accent }} />
          <DrawerTitle className="sr-only">فهرست صفحه‌ها</DrawerTitle>
          <DrawerDescription className="sr-only">
            فهرست فصل‌ها و صفحه‌های این کتاب — برای باز کردن فصل و پرش به صفحه دلخواه روی آن کلیک کنید.
          </DrawerDescription>
          {panelInner}
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <SheetContent
        data-reader-theme={theme}
        side="right"
        showCloseButton={false}
        className="gap-0 border-e-2 p-0 sm:max-w-md"
        style={themeVars}
      >
        <SheetTitle className="sr-only">فهرست صفحه‌ها</SheetTitle>
        <SheetDescription className="sr-only">
          فهرست فصل‌ها و صفحه‌های این کتاب — برای باز کردن فصل و پرش به صفحه دلخواه روی آن کلیک کنید.
        </SheetDescription>
        {panelInner}
      </SheetContent>
    </Sheet>
  );
}
