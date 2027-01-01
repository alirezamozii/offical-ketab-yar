'use client';

import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card';
import { BookCover } from '@/components/books/book-cover';
import { AddToCollectionButton } from '@/components/books/add-to-collection-button';
import { Button } from '@/components/ui/button';
import { BookOpen, Clock, Star } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { BookListItem } from '@/lib/data';
import { toPersianDigits } from '@/lib/typography';

interface DesktopHoverPreviewProps {
  book: BookListItem;
  progress?: number;
  snippet: string;
  snippetFa?: string;
  snippetLoaded: boolean;
  onHoverStart: () => void;
  children: React.ReactNode;
}

/**
 * DesktopHoverPreview — Gallery-grade quick preview popover for desktop pointers.
 * - Controlled open state stays pinned whenever the nested AddToCollection dropdown
 *   or CreateInlineDialog is open (eliminates flickering / disappearing mid-click).
 * - Automatically closes once the dropdown/dialog dismisses if the pointer is outside.
 * - Clean hairline-separated layout with uniform h-9 action row — zero nested boxes.
 */
export function DesktopHoverPreview({
  book,
  progress,
  snippet,
  snippetFa,
  snippetLoaded,
  onHoverStart,
  children,
}: DesktopHoverPreviewProps) {
  const [hoverOpen, setHoverOpen] = useState(false);
  const [collectionLocked, setCollectionLocked] = useState(false);
  const pointerInsideRef = useRef(false);
  const closeTimerRef = useRef<number | undefined>(undefined);

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== undefined) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = undefined;
    }
  }, []);

  useEffect(() => clearCloseTimer, [clearCloseTimer]);

  const handlePointerEnter = useCallback(() => {
    pointerInsideRef.current = true;
    clearCloseTimer();
    onHoverStart();
  }, [clearCloseTimer, onHoverStart]);

  const handlePointerLeave = useCallback(() => {
    pointerInsideRef.current = false;
  }, []);

  const handleHoverOpenChange = useCallback(
    (next: boolean) => {
      clearCloseTimer();
      if (!next && collectionLocked) return;
      setHoverOpen(next);
      if (next) onHoverStart();
    },
    [clearCloseTimer, collectionLocked, onHoverStart],
  );

  const handleCollectionState = useCallback(
    (active: boolean) => {
      clearCloseTimer();
      setCollectionLocked(active);
      if (active) {
        setHoverOpen(true);
      } else if (!pointerInsideRef.current) {
        closeTimerRef.current = window.setTimeout(() => {
          if (!pointerInsideRef.current) setHoverOpen(false);
        }, 120);
      }
    },
    [clearCloseTimer],
  );

  const inProgress = progress !== undefined && progress > 0 && progress < 100;
  const finished = progress !== undefined && progress >= 100;
  const minutes = Math.max(1, Math.round((book.pageCount * 3) / 60));

  return (
    <HoverCard
      open={hoverOpen}
      onOpenChange={handleHoverOpenChange}
      openDelay={260}
      closeDelay={180}
    >
      <HoverCardTrigger asChild>
        <div
          className="block h-full"
          onPointerEnter={handlePointerEnter}
          onPointerLeave={handlePointerLeave}
        >
          {children}
        </div>
      </HoverCardTrigger>
      <HoverCardContent
        align="center"
        side="top"
        sideOffset={12}
        collisionPadding={16}
        avoidCollisions
        dir="rtl"
        onPointerEnter={handlePointerEnter}
        onPointerLeave={handlePointerLeave}
        className="w-[360px] max-w-[92vw] overflow-hidden rounded-2xl border border-border/80 bg-popover p-0 shadow-2xl"
      >
        {/* Top editorial zone: cover + title + unboxed metadata */}
        <div className="flex gap-3.5 p-4">
          <Link
            href={`/books/${book.slug}`}
            className="relative block aspect-[2/3] w-[76px] shrink-0 overflow-hidden rounded-lg shadow-sm"
            aria-label={`مشاهده جزئیات ${book.title}`}
          >
            <BookCover
              from={book.coverFrom}
              to={book.coverTo}
              accent={book.coverAccent}
              size="sm"
              imageUrl={book.coverImageUrl || book.coverImage || undefined}
              blurhash={book.coverBlurhash || undefined}
            />
          </Link>

          <div className="flex min-w-0 flex-1 flex-col justify-between gap-1.5">
            <div className="space-y-0.5">
              <Link
                href={`/books/${book.slug}`}
                dir="ltr"
                lang="en"
                className="line-clamp-2 text-start text-sm font-bold leading-snug text-foreground transition-colors hover:text-primary"
              >
                {book.title}
              </Link>
              <p className="line-clamp-1 text-start text-xs text-muted-foreground" dir="ltr" lang="en">
                {book.author}
              </p>
            </div>

            {/* Quiet unboxed metadata line */}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground tabular-nums">
              {book.rating > 0 && book.reviewCount > 0 && (
                <>
                  <span className="inline-flex items-center gap-1 font-semibold text-gold-700 dark:text-gold-300">
                    <Star className="h-3 w-3 fill-gold-400 text-gold-400" aria-hidden="true" />
                    {toPersianDigits(book.rating.toFixed(1))}
                  </span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              {book.level && (
                <>
                  <span className="font-semibold text-foreground/85">{book.level}</span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3 w-3" aria-hidden="true" />
                {toPersianDigits(minutes)} دقیقه
              </span>
            </div>

            {/* Inline progress indicator when active */}
            {inProgress && (
              <div className="space-y-1 pt-0.5">
                <div className="flex items-center justify-between text-[10px] text-muted-foreground tabular-nums">
                  <span>در حال مطالعه</span>
                  <span className="font-semibold text-primary">
                    {toPersianDigits(progress ?? 0)}٪
                  </span>
                </div>
                <div className="h-1 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full bg-primary"
                    style={{ width: `${Math.min(100, progress ?? 0)}%` }}
                  />
                </div>
              </div>
            )}
            {finished && (
              <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                مطالعه شده ✓
              </span>
            )}
          </div>
        </div>

        {/* Actual opening prose from the book (bilingual EN + FA, continuous without paragraph breaks) */}
        {(snippet || snippetFa || !snippetLoaded) && (
          <div className="space-y-2 border-t border-border/50 px-4 py-3">
            {snippetLoaded ? (
              <>
                {snippet && (
                  <p
                    dir="ltr"
                    lang="en"
                    className="line-clamp-3 font-serif text-xs leading-relaxed text-foreground/90"
                  >
                    {snippet}
                  </p>
                )}
                {snippetFa && (
                  <p
                    dir="rtl"
                    lang="fa"
                    className="line-clamp-3 text-xs leading-relaxed text-muted-foreground"
                  >
                    {snippetFa}
                  </p>
                )}
              </>
            ) : (
              <div className="space-y-1.5 pt-0.5" aria-hidden="true">
                <div className="h-2.5 w-full animate-pulse rounded bg-muted" />
                <div className="h-2.5 w-5/6 animate-pulse rounded bg-muted" />
                <div className="h-2.5 w-2/3 animate-pulse rounded bg-muted" />
              </div>
            )}
          </div>
        )}

        {/* Uniform h-9 action row */}
        <div className="flex items-center gap-2 border-t border-border/50 bg-muted/25 px-4 py-3">
          <Button
            asChild
            size="sm"
            className="h-9 flex-1 gap-1.5 rounded-lg bg-primary text-xs font-semibold text-primary-foreground shadow-none hover:bg-primary/90"
          >
            <Link href={`/books/read/${book.slug}`}>
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
              {inProgress ? 'ادامه مطالعه' : 'شروع مطالعه'}
            </Link>
          </Button>
          <Button
            asChild
            variant="outline"
            size="sm"
            className="h-9 shrink-0 rounded-lg border-border/80 bg-background px-3.5 text-xs font-medium shadow-none"
          >
            <Link href={`/books/${book.slug}`}>
              جزئیات
            </Link>
          </Button>
          <AddToCollectionButton
            bookSlug={book.slug}
            bookTitle={book.title}
            bare
            onOpenStateChange={handleCollectionState}
            className="h-9 w-9 shrink-0 rounded-lg border border-border/80 bg-background text-foreground shadow-none hover:border-primary/50 hover:bg-background hover:text-primary dark:border-border/80 dark:bg-background dark:text-foreground dark:hover:border-primary/50 dark:hover:bg-background dark:hover:text-primary"
          />
        </div>
      </HoverCardContent>
    </HoverCard>
  );
}
