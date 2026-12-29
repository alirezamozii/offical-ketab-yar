'use client';

import { BookCover } from '@/components/books/book-cover';
import { FavoriteButton } from '@/components/books/favorite-button';
import { BookOpen, Star } from 'lucide-react';
import Link from 'next/link';
import { memo } from 'react';
import type { BookListItem } from '@/lib/data';
import { getPreferredBilingualText } from '@/lib/bilingual-text';
import { getGenreLabelFa } from '@/lib/genres';
import { toPersianDigits } from '@/lib/typography';

/**
 * List-view row variant of a book. Uses the stretched-link pattern (no
 * `<button>` inside `<a>`), disables aggressive prefetching for large
 * catalogs, and renders clean unboxed metadata separated by `·`.
 */
export const BookListItemRow = memo(function BookListItemRow({
  book,
  progress,
  priority = false,
}: {
  book: BookListItem;
  progress?: number;
  index?: number;
  priority?: boolean;
}) {
  const inProgress = progress !== undefined && progress > 0 && progress < 100;
  const description = getPreferredBilingualText(book.description, 'fa');

  return (
    <article className="group relative rounded-xl border border-border/60 bg-card p-3 transition-colors duration-200 hover:border-gold-400/50 hover:bg-card/90 sm:p-4">
      <div className="flex gap-3.5 sm:gap-4">
        {/* Cover */}
        <div className="relative w-18 shrink-0 overflow-hidden rounded-lg sm:w-22">
          <div className="aspect-[2/3]">
            <BookCover
              from={book.coverFrom}
              imageUrl={book.coverImageUrl || book.coverImage || undefined}
              blurhash={book.coverBlurhash || undefined}
              to={book.coverTo}
              accent={book.coverAccent}
              size="sm"
              priority={priority}
            />
          </div>
          {progress !== undefined && progress > 0 && (
            <div className="absolute inset-x-0 bottom-0 h-1 bg-black/40" aria-hidden="true">
              <div
                className="h-full bg-gradient-to-r from-gold-400 to-gold-500"
                style={{ width: `${Math.min(100, progress)}%` }}
              />
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <h3
                className="line-clamp-1 text-sm font-bold leading-snug transition-colors group-hover:text-primary sm:text-base"
                dir="ltr"
                lang="en"
              >
                {book.title}
              </h3>
              <p className="line-clamp-1 text-xs text-muted-foreground" dir="ltr" lang="en">
                {book.author}
              </p>
            </div>

            <div className="relative z-20 flex shrink-0 items-center gap-2">
              <FavoriteButton
                book={{
                  slug: book.slug,
                  title: book.title,
                  author: book.author,
                  coverFrom: book.coverFrom,
                  coverTo: book.coverTo,
                  coverAccent: book.coverAccent,
                }}
                size="sm"
              />
            </div>
          </div>

          {description && (
            <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
              {description}
            </p>
          )}

          {/* Quiet unboxed metadata row */}
          <div className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1 pt-1 text-[11px] text-muted-foreground">
            {book.level && (
              <span className="font-semibold text-foreground/85 tabular-nums">{book.level}</span>
            )}
            {book.rating > 0 && book.reviewCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 tabular-nums text-gold-700 dark:text-gold-300">
                  <Star className="h-3 w-3 fill-gold-400 text-gold-400" aria-hidden="true" />
                  {toPersianDigits(book.rating.toFixed(1))}
                </span>
              </>
            )}
            {book.publishedYear > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{toPersianDigits(book.publishedYear)}</span>
              </>
            )}
            {book.genres.slice(0, 2).map((g) => (
              <span key={g} className="hidden items-center gap-2 sm:inline-flex">
                <span aria-hidden="true">·</span>
                <span>{getGenreLabelFa(g)}</span>
              </span>
            ))}
            <span className="ms-auto hidden items-center gap-1.5 rounded-lg bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground sm:inline-flex">
              <BookOpen className="h-3 w-3" aria-hidden="true" />
              {inProgress ? 'ادامه' : 'مطالعه'}
            </span>
          </div>
        </div>
      </div>

      {/* Stretched link overlay */}
      <Link
        href={`/books/${book.slug}`}
        prefetch={false}
        className="absolute inset-0 z-10 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        aria-label={`مشاهده ${book.title}${book.author ? ` — ${book.author}` : ''}`}
      >
        <span className="sr-only">مشاهده {book.title}</span>
      </Link>
    </article>
  );
});
