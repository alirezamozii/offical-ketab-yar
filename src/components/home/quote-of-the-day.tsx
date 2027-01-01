import { ArrowLeft, BookOpen } from 'lucide-react'
import Link from 'next/link'
import { BookCover } from '@/components/books/book-cover'
import type { BookListItem } from '@/lib/data'
import type { CuratedQuote } from '@/lib/quotes'

interface QuoteOfTheDayProps {
  quote: CuratedQuote | null
  book?: BookListItem | null
}

export function QuoteOfTheDay({ quote, book }: QuoteOfTheDayProps) {
  if (!quote) return null

  return (
    <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16">
      <div className="relative overflow-hidden rounded-3xl border border-gold-500/25 bg-card p-6 shadow-sm transition-all duration-300 hover:border-gold-500/45 hover:shadow-xl sm:p-10">
        {/* Section header */}
        <div className="relative mb-6 flex items-center justify-between gap-3">
          <span className="inline-flex items-center rounded-full border border-gold-500/30 bg-gold-500/10 px-3 py-1 text-xs font-semibold text-gold-700 dark:text-gold-300">
            کوت روز
          </span>
          <Link
            href="/quotes?tab=curated"
            className="text-xs font-medium text-muted-foreground transition-colors hover:text-gold-700 dark:hover:text-gold-400"
          >
            همه کوت‌ها ←
          </Link>
        </div>

        <div className="relative grid gap-6 sm:grid-cols-[auto_1fr] sm:gap-8">
          {/* Book cover thumbnail (real cover image when available) */}
          <div className="flex justify-center sm:block">
            <Link
              href={`/books/read/${book?.slug || quote.bookSlug}`}
              aria-label={`خواندن ${quote.bookTitle}`}
              className="block w-24 transition-transform hover:scale-105 sm:w-28 lg:w-32"
            >
              <div className="aspect-[2/3] overflow-hidden rounded-[8px] shadow-md">
                <BookCover
                  title={quote.bookTitle}
                  author={quote.bookAuthor}
                  from={book?.coverFrom || '#b8956a'}
                  to={book?.coverTo || '#6d523a'}
                  accent={book?.coverAccent || '#f4d35e'}
                  imageUrl={book?.coverImageUrl || book?.coverImage || undefined}
                  blurhash={book?.coverBlurhash || undefined}
                  size="md"
                />
              </div>
            </Link>
          </div>

          {/* Quote content */}
          <div className="min-w-0 space-y-4">
            {/* English quote */}
            <blockquote
              dir="ltr"
              className="text-lg font-medium leading-relaxed text-foreground/90 sm:text-xl lg:text-2xl"
            >
              &ldquo;{quote.text}&rdquo;
            </blockquote>

            {/* Persian translation */}
            {quote.textFa && (
              <p
                dir="rtl"
                className="border-r-2 border-gold-500/40 pr-4 text-sm leading-relaxed text-muted-foreground sm:text-base"
              >
                {quote.textFa}
              </p>
            )}

            {/* Attribution + CTA */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <div className="flex items-center gap-2 text-sm">
                <BookOpen className="h-4 w-4 shrink-0 text-gold-600 dark:text-gold-400" aria-hidden="true" />
                <Link
                  href={`/books/read/${book?.slug || quote.bookSlug}`}
                  className="font-semibold text-foreground transition-colors hover:text-gold-700 dark:hover:text-gold-400"
                  dir="ltr"
                >
                  {quote.bookTitle}
                </Link>
                <span className="text-muted-foreground" aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1.5 text-muted-foreground" dir="ltr">
                  {book?.authorPhotoUrl ? (
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={book.authorPhotoUrl}
                      alt={quote.bookAuthor}
                      width={20}
                      height={20}
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="h-5 w-5 shrink-0 rounded-full border border-gold-500/30 object-cover"
                    />
                  ) : null}
                  <span>{quote.bookAuthor}</span>
                </span>
              </div>
              <Link
                href={`/books/read/${book?.slug || quote.bookSlug}`}
                className="inline-flex items-center gap-1 text-sm font-semibold text-gold-700 transition-[transform,opacity,colors,border-color,background-color] hover:gap-2 dark:text-gold-400"
              >
                خواندن کتاب
                <ArrowLeft className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
