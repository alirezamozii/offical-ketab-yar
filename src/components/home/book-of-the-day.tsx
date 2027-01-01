import { BookCover } from '@/components/books/book-cover'
import { BookOfTheDayCta } from '@/components/home/book-of-the-day-cta'
import { getBookOfTheDay } from '@/lib/data'
import { getPreferredBilingualText } from '@/lib/bilingual-text'
import { getGenreLabelFa } from '@/lib/genres'
import { toPersianDigits } from '@/lib/typography'
import { BookOpen, CalendarDays, Clock, Sparkles, Star } from 'lucide-react'
import Link from 'next/link'
import type { CSSProperties } from 'react'

/**
 * BookOfTheDay — unified flagship showcase matching ContinueReading's exact
 * spacing, typography, color system, and full-width edge alignment.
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
  const coverSrc = book.coverImageUrl || book.coverImage || undefined

  const themeVars = {
    '--book-from': book.coverFrom || '#b8956a',
    '--book-to': book.coverTo || '#3a2b20',
    '--book-accent': book.coverAccent || book.coverFrom || '#d4af37',
  } as CSSProperties

  return (
    <section
      className="group relative isolate overflow-hidden bg-gradient-to-br from-[#fdfbf7] via-[#f7f2e8] to-[#efe6d6] dark:from-background dark:via-background dark:to-background"
      style={themeVars}
    >
      {/* 1) Living cover-image backdrop — DARK MODE ONLY, brightness-capped so white/beige covers never turn muddy */}
      {coverSrc ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 hidden overflow-hidden dark:block"
        >
          <img
            src={coverSrc}
            alt=""
            decoding="async"
            referrerPolicy="no-referrer"
            className="book-aurora-drift h-full w-full scale-125 object-cover opacity-62 brightness-[0.55] saturate-[2.2] blur-[68px]"
          />
        </div>
      ) : (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 hidden opacity-80 dark:block"
          style={{
            background:
              'radial-gradient(ellipse 65% 85% at 78% 45%, var(--book-from), transparent 62%), radial-gradient(ellipse 60% 80% at 18% 65%, var(--book-to), transparent 64%)',
          }}
        />
      )}

      {/* 2) Subtle per-book accent bloom */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 right-[6%] h-[340px] w-[340px] rounded-full opacity-[0.14] blur-[95px] dark:opacity-45 dark:blur-[85px]"
        style={{ background: 'var(--book-accent)' }}
      />

      {/* 3) Readability scrim (dark mode) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 hidden bg-gradient-to-b from-background/95 via-background/35 to-background/95 dark:block"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 hidden bg-gradient-to-l from-transparent via-background/25 to-background/60 dark:block"
      />

      <div className="relative mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12 lg:py-14">
        {/* Section header — identical rhythm to ContinueReading */}
        <div className="mb-6 flex items-center gap-3 sm:mb-8">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-gradient-to-br from-gold-400 to-gold-700 text-white shadow-lg shadow-gold-600/30">
            <CalendarDays className="h-5 w-5" />
          </span>
          <div>
            <h2 className="flex items-center gap-1.5 text-xl font-black tracking-tight text-foreground sm:text-2xl">
              کتاب روز
              <Sparkles className="h-4.5 w-4.5 text-gold-500" />
            </h2>
            <p className="text-xs font-medium text-foreground/75 sm:text-sm">
              پیشنهاد ویژه بوکزی برای امروز
            </p>
          </div>
        </div>

        {/* Full-width unified hero layout */}
        <div className="grid grid-cols-[auto_1fr] items-start gap-5 sm:items-center sm:gap-10 lg:gap-14">
          {/* Hero book cover */}
          <div className="relative">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-6 rounded-3xl opacity-45 blur-3xl dark:opacity-55"
              style={{
                background:
                  'radial-gradient(circle, var(--book-accent) 0%, transparent 70%)',
              }}
            />
            <Link
              href={`/books/${book.slug}`}
              className="relative block w-[112px] overflow-hidden rounded-[8px] shadow-[0_24px_56px_-12px_rgba(0,0,0,0.62)] transition-all duration-500 ease-out-expo group-hover:-translate-y-1 group-hover:scale-[1.03] group-hover:-rotate-1 sm:w-[178px] lg:w-[228px]"
              aria-label={`جزئیات کتاب ${book.title}`}
            >
              <div className="aspect-[2/3]">
                <BookCover
                  title={book.title}
                  author={book.author}
                  from={book.coverFrom}
                  imageUrl={coverSrc}
                  blurhash={book.coverBlurhash || undefined}
                  to={book.coverTo}
                  accent={book.coverAccent}
                  size="lg"
                />
              </div>
            </Link>
          </div>

          {/* Bold, flush-aligned editorial meta */}
          <div className="flex min-w-0 flex-col items-start gap-3 text-right sm:gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-[6px] bg-background/60 px-2.5 py-0.5 text-[10.5px] font-extrabold text-foreground backdrop-blur-md ring-1 ring-foreground/10 sm:text-xs">
                سطح {book.level}
              </span>
              {book.genres.slice(0, 2).map((g) => (
                <span
                  key={g}
                  className="hidden rounded-[6px] bg-background/45 px-2.5 py-0.5 text-xs font-semibold text-foreground/90 backdrop-blur-md ring-1 ring-foreground/10 sm:inline-block"
                >
                  {getGenreLabelFa(g)}
                </span>
              ))}
            </div>

            <div className="w-full min-w-0 space-y-1.5">
              <h3
                className="line-clamp-2 text-[19px] font-black leading-snug tracking-tight text-foreground drop-shadow-sm sm:text-3xl lg:text-[2.6rem]"
                dir={titleDir}
              >
                <Link
                  href={`/books/${book.slug}`}
                  className="transition-colors duration-200 hover:text-gold-700 dark:hover:text-gold-300"
                >
                  {book.title}
                </Link>
              </h3>
              <div className="flex items-center gap-2 text-xs font-bold text-foreground/85 sm:text-base">
                {book.authorPhotoUrl ? (
                  <img
                    src={book.authorPhotoUrl}
                    alt={authorDisplay}
                    width={26}
                    height={26}
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="h-5.5 w-5.5 shrink-0 rounded-full object-cover ring-2 ring-white/40 sm:h-6.5 sm:w-6.5"
                  />
                ) : null}
                {book.authorSlug ? (
                  <Link
                    href={`/authors/${book.authorSlug}`}
                    dir={authorDir}
                    className="truncate transition-colors hover:text-gold-600 dark:hover:text-gold-300"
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

            {description && (
              <p
                dir={isDescFa ? 'rtl' : 'ltr'}
                className={`line-clamp-2 w-full text-xs font-medium leading-6 text-foreground/85 sm:line-clamp-3 sm:text-[15px] sm:leading-7 ${
                  isDescFa ? 'text-right' : 'text-left'
                }`}
              >
                {description}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11.5px] font-bold text-foreground/80 sm:gap-x-5 sm:text-sm">
              {book.rating > 0 && book.reviewCount > 0 && (
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Star className="h-3.5 w-3.5 fill-gold-500 text-gold-500 sm:h-4 sm:w-4" />
                  {toPersianDigits(book.rating.toFixed(1))}
                </span>
              )}
              <span className="inline-flex items-center gap-1 tabular-nums">
                <BookOpen className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                {toPersianDigits(book.pageCount)} صفحه
              </span>
              <span className="hidden items-center gap-1 tabular-nums sm:inline-flex">
                <Clock className="h-4 w-4" />
                {readingTimeEstimate(book.pageCount)}
              </span>
            </div>

            <BookOfTheDayCta slug={book.slug} />
          </div>
        </div>
      </div>
    </section>
  )
}
