'use client';

import { BookCard } from '@/components/books/book-card';
import { ChevronLeft, ChevronRight, Flame } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { BookListItem } from '@/lib/data';
import { toPersianDigits } from '@/lib/typography';
import { cn } from '@/lib/utils';

/**
 * TopTrending — Open-canvas editorial showcase of the top 10 most-read books.
 * - ZERO outer card box: sits directly on the page canvas separated by a subtle hairline.
 * - Clean covers with zero overlays on cover art.
 * - Solid gold gradient icon badge matching Home section headers.
 * - Razor-aligned horizontal carousel with subtle editorial rank numerals beneath each cover.
 * - First two covers load with `priority` for fast mobile & desktop LCP.
 */
export function TopTrending({
  books,
  onViewAll,
  className,
}: {
  books: BookListItem[];
  onViewAll?: () => void;
  className?: string;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [canScrollPrev, setCanScrollPrev] = useState(false);
  const [canScrollNext, setCanScrollNext] = useState(true);

  const updateScrollState = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    if (maxScroll <= 4) {
      setCanScrollPrev(false);
      setCanScrollNext(false);
      return;
    }
    const absLeft = Math.abs(el.scrollLeft);
    setCanScrollPrev(absLeft > 8);
    setCanScrollNext(absLeft < maxScroll - 8);
  }, []);

  useEffect(() => {
    updateScrollState();
    const el = scrollerRef.current;
    if (!el) return;
    el.addEventListener('scroll', updateScrollState, { passive: true });
    window.addEventListener('resize', updateScrollState, { passive: true });
    return () => {
      el.removeEventListener('scroll', updateScrollState);
      window.removeEventListener('resize', updateScrollState);
    };
  }, [updateScrollState, books.length]);

  const scrollByDir = useCallback((dir: 'prev' | 'next') => {
    const el = scrollerRef.current;
    if (!el) return;
    const step = Math.max(260, Math.round(el.clientWidth * 0.72));
    el.scrollBy({ left: dir === 'next' ? -step : step, behavior: 'smooth' });
  }, []);

  if (!books || books.length === 0) return null;

  const topTen = books.slice(0, 10);

  return (
    <section
      aria-labelledby="top-trending-title"
      className={cn('border-b border-border/50 py-7', className)}
    >
      {/* Home-consistent section header with filled gold gradient icon badge */}
      <div className="mb-5 flex items-center justify-between gap-3 sm:gap-4">
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <div className="relative flex h-9 w-9 shrink-0 items-center justify-center sm:h-11 sm:w-11">
            <span
              aria-hidden="true"
              className="absolute inset-0 rounded-xl bg-gradient-to-br from-gold-400 to-gold-600 opacity-30 blur-md"
            />
            <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-gold-500 via-gold-600 to-gold-700 text-white shadow-md sm:h-11 sm:w-11">
              <Flame className="h-4.5 w-4.5 sm:h-5 sm:w-5" aria-hidden="true" />
            </div>
          </div>
          <div className="min-w-0 space-y-0.5">
            <h2
              id="top-trending-title"
              className="truncate text-base font-extrabold tracking-tight text-foreground sm:text-2xl"
            >
              محبوب‌ترین‌ها
            </h2>
            <p className="truncate text-xs text-muted-foreground sm:text-sm">
              پربازدیدترین انتخاب‌های خوانندگان کتابخانه
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
          {onViewAll && (
            <button
              type="button"
              onClick={onViewAll}
              className="group/more inline-flex h-8 items-center gap-0.5 whitespace-nowrap text-xs font-semibold text-gold-700 transition-colors hover:text-gold-800 dark:text-gold-400 dark:hover:text-gold-300 sm:text-sm"
            >
              <span>مشاهده همه</span>
              <ChevronLeft
                className="h-3.5 w-3.5 transition-transform duration-300 ease-out-expo group-hover/more:-translate-x-1 sm:h-4 sm:w-4"
                aria-hidden="true"
              />
            </button>
          )}
          <div className="hidden items-center gap-1 md:flex">
            <button
              type="button"
              onClick={() => scrollByDir('prev')}
              disabled={!canScrollPrev}
              aria-label="کتاب‌های قبلی"
              className="flex h-8 w-8 items-center justify-center rounded-full border border-border/70 text-foreground transition-colors hover:border-gold-500/60 hover:text-gold-600 disabled:pointer-events-none disabled:opacity-30 dark:hover:text-gold-400"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => scrollByDir('next')}
              disabled={!canScrollNext}
              aria-label="کتاب‌های بعدی"
              className="flex h-8 w-8 items-center justify-center rounded-full border border-border/70 text-foreground transition-colors hover:border-gold-500/60 hover:text-gold-600 disabled:pointer-events-none disabled:opacity-30 dark:hover:text-gold-400"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Horizontal rail — uniform widths, uniform aspect ratios, razor-aligned baseline */}
      <div
        ref={scrollerRef}
        className="-mx-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <ol className="flex snap-x snap-mandatory items-start gap-4 sm:gap-5">
          {topTen.map((b, idx) => (
            <li
              key={b.id}
              className="flex w-[42%] shrink-0 snap-start flex-col sm:w-[29%] md:w-[22%] lg:w-[17.5%] xl:w-[15%]"
            >
              <BookCard book={b} priority={idx < 2} />
              <div className="mt-2 flex items-center justify-between px-0.5 text-[11px] tabular-nums text-muted-foreground">
                <span
                  className={cn(
                    'font-extrabold',
                    idx < 3 ? 'text-gold-700 dark:text-gold-300' : 'text-muted-foreground/80',
                  )}
                >
                  {toPersianDigits(String(idx + 1).padStart(2, '0'))}
                </span>
                {b.level && <span className="font-medium">{b.level}</span>}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
