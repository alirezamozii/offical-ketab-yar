import { BookCover } from '@/components/books/book-cover'
import { Button } from '@/components/ui/button'
import { getBookOfTheDay } from '@/lib/data'
import { getPreferredBilingualText } from '@/lib/bilingual-text'
import { getGenreLabelFa } from '@/lib/genres'
import { toPersianDigits } from '@/lib/typography'
import { ArrowLeft, BookOpen, CalendarDays, Clock, Sparkles, Star } from 'lucide-react'
import Link from 'next/link'

/**
 * BookOfTheDay — a curated daily book recommendation on the home page.
 *
 * Picks a book deterministically based on the current date (so every visitor
 * sees the same "book of the day" — creates a shared experience). Rotates
 * daily through the published catalog.
 */

function readingTimeEstimate(pageCount: number): string {
  const minutes = Math.max(1, Math.round(pageCount * 3))
  if (minutes < 60) return `${toPersianDigits(minutes)} دقیقه`
  const hours = Math.floor(minutes / 60)
  const rem = minutes % 60
  if (rem === 0) return `${toPersianDigits(hours)} ساعت`
  return `${toPersianDigits(hours)} ساعت و ${toPersianDigits(rem)} دقیقه`
}

const PERSIAN_RE = /[\u0600-\u06FF]/

export async function BookOfTheDay() {
  const book = await getBookOfTheDay()
  if (!book) return null

  const description = getPreferredBilingualText(book.description, 'fa')
  const isDescFa = PERSIAN_RE.test(description)
  const authorDisplay = book.authorNameFa?.trim() || book.author
  const authorDir: 'rtl' | 'ltr' = PERSIAN_RE.test(authorDisplay) ? 'rtl' : 'ltr'
  const titleDir: 'rtl' | 'ltr' = PERSIAN_RE.test(book.title) ? 'rtl' : 'ltr'
  const accentColor = book.coverAccent || book.coverFrom

  return (
    <section className="relative overflow-hidden border-y border-border/60 bg-gradient-to-br from-gold-50/60 via-card to-background dark:from-gold-900/10 dark:via-card dark:to-background">
      {/* Subtle ambient glow matched to the book cover palette */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage: `radial-gradient(circle at 82% 22%, ${accentColor}22 0%, transparent 48%), radial-gradient(circle at 18% 85%, rgba(212,175,55,0.08) 0%, transparent 55%)`,
        }}
      />

      <div className="relative mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10">
        {/* Section header */}
        <div className="mb-4 flex items-center gap-2.5 sm:mb-5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-gold-400 to-gold-700 text-white shadow-sm shadow-gold-600/25">
            <CalendarDays className="h-4.5 w-4.5" />
          </div>
          <div>
            <h2 className="flex items-center gap-1.5 text-lg font-extrabold text-foreground sm:text-xl">
              کتاب روز
              <Sparkles className="h-4 w-4 text-gold-500" />
            </h2>
            <p className="text-xs text-muted-foreground">پیشنهاد ویژه بوکزی برای امروز</p>
          </div>
        </div>

        {/* Compact horizontal editorial card */}
        <div className="group relative overflow-hidden rounded-2xl border border-border/70 bg-card/90 p-3.5 shadow-sm backdrop-blur-sm transition-all duration-300 hover:border-gold-500/40 hover:shadow-md sm:rounded-3xl sm:p-5 lg:p-6">
          {/* Corner cover-tinted glow */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full opacity-20 blur-3xl transition-opacity duration-500 group-hover:opacity-35"
            style={{ background: accentColor }}
          />

          <div className="relative flex items-start gap-3.5 sm:items-center sm:gap-5 lg:gap-7">
            {/* Cover (RTL: right side, compact on mobile) */}
            <Link
              href={`/books/${book.slug}`}
              className="w-[86px] shrink-0 overflow-hidden rounded-xl shadow-lg shadow-black/20 ring-1 ring-border/70 transition-transform duration-300 ease-out-expo group-hover:scale-[1.03] sm:w-[116px] lg:w-[144px]"
              aria-label={`جزئیات کتاب ${book.title}`}
            >
              <div className="aspect-[2/3]">
                <BookCover
                  title={book.title}
                  author={book.author}
                  from={book.coverFrom}
                  imageUrl={book.coverImageUrl || book.coverImage || undefined}
                  blurhash={book.coverBlurhash || undefined}
                  to={book.coverTo}
                  accent={book.coverAccent}
                  size="md"
                />
              </div>
            </Link>

            {/* Meta — all aligned cleanly to the RTL start edge beside the cover */}
            <div className="flex min-w-0 flex-1 flex-col gap-2 sm:gap-3">
              {/* Badges: level + Persian genre labels */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center rounded-full bg-gold-500/15 px-2 py-0.5 text-[10px] font-bold text-gold-800 dark:text-gold-300 sm:px-2.5 sm:text-[11px]">
                  سطح {book.level}
                </span>
                {book.genres.slice(0, 2).map((g) => (
                  <span
                    key={g}
                    className="rounded-full border border-border/70 bg-background/60 px-2 py-0.5 text-[10px] font-medium text-muted-foreground sm:px-2.5 sm:text-[11px]"
                  >
                    {getGenreLabelFa(g)}
                  </span>
                ))}
              </div>

              {/* Title + Author — locked to the same edge */}
              <div className="min-w-0 space-y-0.5">
                <h3
                  className="line-clamp-2 text-[15px] font-extrabold leading-snug tracking-tight text-foreground sm:text-xl lg:text-2xl"
                  dir={titleDir}
                  style={{ textAlign: 'right' }}
                >
                  <Link
                    href={`/books/${book.slug}`}
                    className="transition-colors hover:text-gold-700 dark:hover:text-gold-400"
                  >
                    {book.title}
                  </Link>
                </h3>
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground sm:text-sm">
                  {book.authorPhotoUrl ? (
                    <img
                      src={book.authorPhotoUrl}
                      alt={authorDisplay}
                      width={20}
                      height={20}
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="h-5 w-5 shrink-0 rounded-full border border-gold-500/30 object-cover"
                    />
                  ) : null}
                  {book.authorSlug ? (
                    <Link
                      href={`/authors/${book.authorSlug}`}
                      dir={authorDir}
                      className="truncate transition-colors hover:text-gold-600 dark:hover:text-gold-400"
                    >
                      {authorDisplay}
                    </Link>
                  ) : (
                    <span dir={authorDir} className="truncate">
                      {authorDisplay}
                    </span>
                  )}
                </div>
              </div>

              {/* Description — correct bidi direction so punctuation never flips */}
              {description && (
                <p
                  dir={isDescFa ? 'rtl' : 'ltr'}
                  className={`line-clamp-2 text-xs leading-relaxed text-muted-foreground sm:text-[13px] lg:text-sm ${
                    isDescFa ? 'text-right' : 'text-left'
                  }`}
                >
                  {description}
                </p>
              )}

              {/* Quick stats + CTA row */}
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pt-0.5">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium text-muted-foreground sm:text-xs">
                  {book.rating > 0 && book.reviewCount > 0 && (
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Star className="h-3.5 w-3.5 fill-gold-500 text-gold-500" />
                      {toPersianDigits(book.rating.toFixed(1))}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <BookOpen className="h-3.5 w-3.5" />
                    {toPersianDigits(book.pageCount)} صفحه
                  </span>
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Clock className="h-3.5 w-3.5" />
                    {readingTimeEstimate(book.pageCount)}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    asChild
                    variant="glow"
                    size="sm"
                    className="group/cta h-8 rounded-xl px-3.5 text-xs font-bold sm:h-9 sm:px-4"
                  >
                    <Link href={`/books/read/${book.slug}`}>
                      <BookOpen className="h-3.5 w-3.5" />
                      شروع مطالعه
                      <ArrowLeft className="h-3.5 w-3.5 transition-transform duration-300 ease-out-expo group-hover/cta:-translate-x-0.5" />
                    </Link>
                  </Button>
                  <Button
                    asChild
                    variant="ghost"
                    size="sm"
                    className="h-8 rounded-xl px-2.5 text-xs text-muted-foreground hover:text-foreground sm:h-9"
                  >
                    <Link href={`/books/${book.slug}`}>جزئیات</Link>
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
