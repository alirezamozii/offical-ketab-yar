'use client'

import { Button } from '@/components/ui/button'
import { BookCover } from '@/components/books/book-cover'
import { ArrowLeft, BookOpen, BookmarkCheck, ChevronLeft, ChevronRight, Clock, Sparkles } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { BookListItem } from '@/lib/data'
import { getLocalProgress } from '@/hooks/reader/use-local-progress'
import {
  calculateProgressBarWidth,
  formatReadingPercent,
} from '@/lib/reader/progress'
import { cn } from '@/lib/utils'

const PERSIAN_RE = /[\u0600-\u06FF]/

export function ContinueReading() {
  const [books, setBooks] = useState<BookListItem[]>([])
  const [activeIndex, setActiveIndex] = useState(0)
  const [progressMap, setProgressMap] = useState<
    Record<string, { percent: number; currentPage: number; totalPages: number; ts: number }>
  >({})
  const [loaded, setLoaded] = useState(false)
  const shelfRef = useRef<HTMLDivElement>(null)

  const scrollShelf = (dir: -1 | 1) => {
    shelfRef.current?.scrollBy({ left: dir * 320, behavior: 'smooth' })
  }

  useEffect(() => {
    let alive = true
    const map = getLocalProgress()
    const slugs = Object.keys(map).filter((s) => map[s].percent > 0)
    setProgressMap(map)
    if (slugs.length === 0) {
      setLoaded(true)
      return
    }
    fetch(`/api/books?slugs=${encodeURIComponent(slugs.join(','))}`)
      .then((r) => (r.ok ? r.json() : []))
      .then((data: BookListItem[]) => {
        if (!alive) return
        const order = Object.entries(map)
          .sort((a, b) => b[1].ts - a[1].ts)
          .map(([s]) => s)
        const sorted = order
          .map((s) => data.find((b) => b.slug === s))
          .filter(Boolean) as BookListItem[]
        setBooks(sorted)
        setActiveIndex(0)
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoaded(true)
      })
    return () => {
      alive = false
    }
  }, [])

  if (!loaded || books.length === 0) return null

  const featured = books[activeIndex] || books[0]
  const featuredProgress = progressMap[featured.slug]
  const coverSrc = featured.coverImageUrl || featured.coverImage || undefined

  const themeVars = {
    '--book-from': featured.coverFrom || '#b8956a',
    '--book-to': featured.coverTo || '#3a2b20',
    '--book-accent': featured.coverAccent || featured.coverFrom || '#d4af37',
  } as CSSProperties

  const titleDir: 'rtl' | 'ltr' = PERSIAN_RE.test(featured.title) ? 'rtl' : 'ltr'
  const authorDisplay = featured.authorNameFa?.trim() || featured.author
  const authorDir: 'rtl' | 'ltr' = PERSIAN_RE.test(authorDisplay) ? 'rtl' : 'ltr'

  return (
    <section
      className="group relative isolate overflow-hidden bg-gradient-to-br from-[#fdfbf7] via-[#f7f2e8] to-[#efe6d6] transition-colors duration-500 dark:from-background dark:via-background dark:to-background"
      style={themeVars}
    >
      {/* 1) Living cover-image backdrop — DARK MODE ONLY, brightness-capped so white/beige covers never turn muddy */}
      {coverSrc ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 hidden overflow-hidden dark:block"
        >
          <img
            key={featured.slug}
            src={coverSrc}
            alt=""
            decoding="async"
            referrerPolicy="no-referrer"
            className="book-aurora-drift h-full w-full scale-125 object-cover opacity-62 brightness-[0.55] saturate-[2.2] blur-[68px] transition-opacity duration-500"
          />
        </div>
      ) : (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 hidden opacity-80 transition-all duration-500 dark:block"
          style={{
            background:
              'radial-gradient(ellipse 65% 85% at 78% 45%, var(--book-from), transparent 62%), radial-gradient(ellipse 60% 80% at 18% 65%, var(--book-to), transparent 64%)',
          }}
        />
      )}

      {/* 2) Subtle per-book accent bloom */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 right-[6%] h-[340px] w-[340px] rounded-full opacity-[0.14] blur-[95px] transition-colors duration-500 dark:opacity-45 dark:blur-[85px]"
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
        {/* Section header — clean, identical rhythm to BookOfTheDay */}
        <div className="mb-6 flex items-center gap-3 sm:mb-8">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-gradient-to-br from-gold-400 to-gold-700 text-white shadow-lg shadow-gold-600/30">
            <BookmarkCheck className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-xl font-black tracking-tight text-foreground sm:text-2xl">
              ادامه مطالعه
            </h2>
            <p className="text-xs font-medium text-foreground/75 sm:text-sm">
              از جایی که رها کرده‌اید ادامه دهید
            </p>
          </div>
        </div>

        {/* Full-width unified hero layout */}
        <div className="grid grid-cols-[auto_1fr] items-start gap-5 sm:items-center sm:gap-10 lg:gap-14">
          {/* Hero book cover */}
          <div className="relative">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-6 rounded-3xl opacity-45 blur-3xl transition-colors duration-500 dark:opacity-55"
              style={{
                background:
                  'radial-gradient(circle, var(--book-accent) 0%, transparent 70%)',
              }}
            />
            <Link
              href={`/books/read/${featured.slug}`}
              className="relative block w-[112px] overflow-hidden rounded-[8px] shadow-[0_24px_56px_-12px_rgba(0,0,0,0.62)] transition-all duration-500 ease-out-expo group-hover:-translate-y-1 group-hover:scale-[1.03] group-hover:-rotate-1 sm:w-[178px] lg:w-[228px]"
              aria-label={`ادامه مطالعه ${featured.title}`}
            >
              <div className="aspect-[2/3]">
                <BookCover
                  title={featured.title}
                  author={featured.author}
                  from={featured.coverFrom}
                  imageUrl={coverSrc}
                  blurhash={featured.coverBlurhash || undefined}
                  to={featured.coverTo}
                  accent={featured.coverAccent}
                  size="lg"
                />
              </div>
            </Link>
          </div>

          {/* Bold, flush-aligned editorial meta */}
          <div className="flex min-w-0 flex-col items-start gap-3 text-right sm:gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-[6px] bg-background/60 px-2.5 py-0.5 text-[10.5px] font-extrabold text-foreground backdrop-blur-md ring-1 ring-foreground/10 sm:text-xs">
                <Clock className="h-3.5 w-3.5" />
                {activeIndex === 0 ? 'آخرین کتاب' : 'در حال مطالعه'}
              </span>
              {featured.level && (
                <span className="rounded-[6px] bg-background/45 px-2.5 py-0.5 text-[10.5px] font-semibold text-foreground/90 backdrop-blur-md ring-1 ring-foreground/10 sm:text-xs">
                  سطح {featured.level}
                </span>
              )}
            </div>

            <div className="w-full min-w-0 space-y-1.5">
              <h3
                className="line-clamp-2 text-[19px] font-black leading-snug tracking-tight text-foreground drop-shadow-sm sm:text-3xl lg:text-[2.6rem]"
                dir={titleDir}
              >
                <Link
                  href={`/books/read/${featured.slug}`}
                  className="transition-colors duration-200 hover:text-gold-700 dark:hover:text-gold-300"
                >
                  {featured.title}
                </Link>
              </h3>
              <div className="flex items-center gap-2 text-xs font-bold text-foreground/85 sm:text-base">
                {featured.authorPhotoUrl ? (
                  <img
                    src={featured.authorPhotoUrl}
                    alt={authorDisplay}
                    width={26}
                    height={26}
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="h-5.5 w-5.5 shrink-0 rounded-full object-cover ring-2 ring-white/40 sm:h-6.5 sm:w-6.5"
                  />
                ) : null}
                {featured.authorSlug ? (
                  <Link
                    href={`/authors/${featured.authorSlug}`}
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

            {featuredProgress && (
              <div className="w-full space-y-2 pt-0.5">
                <div className="flex items-center justify-between gap-2 text-xs font-bold text-foreground/85 sm:text-sm">
                  <span className="tabular-nums">
                    صفحه {(featuredProgress.currentPage + 1).toLocaleString('fa-IR')} از{' '}
                    {featuredProgress.totalPages.toLocaleString('fa-IR')}
                  </span>
                  <span className="shrink-0 rounded-[6px] bg-gold-500/18 px-2.5 py-0.5 text-[11px] font-black tabular-nums text-gold-900 dark:bg-gold-500/25 dark:text-gold-200 sm:text-xs">
                    {formatReadingPercent(featuredProgress.percent)}
                  </span>
                </div>
                <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-foreground/12 dark:bg-white/14">
                  <div
                    className="h-full rounded-full bg-gradient-to-l from-gold-300 via-gold-500 to-gold-700 transition-[width] duration-700 ease-out-expo"
                    style={{
                      width: calculateProgressBarWidth(featuredProgress.percent),
                      minWidth: '10px',
                    }}
                  />
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5 pt-1 sm:gap-3">
              <Button
                asChild
                variant="glow"
                size="lg"
                className="group/cta h-10 rounded-[7px] px-5 text-xs font-extrabold shadow-lg sm:h-12 sm:rounded-[8px] sm:px-8 sm:text-[15px]"
              >
                <Link
                  href={`/books/read/${featured.slug}`}
                  aria-label={`ادامه مطالعه ${featured.title}`}
                >
                  <BookOpen className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
                  ادامه مطالعه
                  <ArrowLeft className="h-4 w-4 transition-transform duration-300 ease-out-expo group-hover/cta:-translate-x-1 sm:h-4.5 sm:w-4.5" />
                </Link>
              </Button>
              <Button
                asChild
                variant="ghost"
                size="lg"
                className="h-10 rounded-[7px] bg-background/55 px-4 text-xs font-bold text-foreground backdrop-blur-md ring-1 ring-foreground/10 transition-colors hover:bg-background/80 sm:h-12 sm:rounded-[8px] sm:px-6 sm:text-sm"
              >
                <Link href={`/books/${featured.slug}`}>جزئیات</Link>
              </Button>
            </div>
          </div>
        </div>

        {/* Bold, crisp horizontal bookshelf with "همه کتاب‌های من" integrated right inside */}
        <div className="mt-6 border-t border-foreground/10 pt-5 sm:mt-8 sm:pt-6 dark:border-white/10">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-sm font-black tracking-tight text-foreground sm:text-base">
                قفسه من
              </span>
              <span className="rounded-[6px] bg-foreground/[0.08] px-2 py-0.5 text-[11px] font-bold tabular-nums text-foreground/80 dark:bg-white/12">
                {books.length.toLocaleString('fa-IR')} کتاب
              </span>
            </div>

            <div className="flex items-center gap-2">
              {books.length > 4 && (
                <div className="hidden items-center gap-1.5 sm:flex">
                  <button
                    type="button"
                    onClick={() => scrollShelf(1)}
                    aria-label="قبلی"
                    className="flex h-8 w-8 items-center justify-center rounded-[7px] bg-background/60 text-foreground/85 ring-1 ring-foreground/10 transition-colors hover:bg-background hover:text-foreground"
                  >
                    <ChevronRight className="h-4.5 w-4.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollShelf(-1)}
                    aria-label="بعدی"
                    className="flex h-8 w-8 items-center justify-center rounded-[7px] bg-background/60 text-foreground/85 ring-1 ring-foreground/10 transition-colors hover:bg-background hover:text-foreground"
                  >
                    <ChevronLeft className="h-4.5 w-4.5" />
                  </button>
                </div>
              )}

              <Link
                href="/library?status=reading"
                className="inline-flex items-center gap-1 rounded-[7px] bg-background/55 px-3 py-1.5 text-xs font-bold text-foreground backdrop-blur-md ring-1 ring-foreground/10 transition-colors hover:bg-background/80"
              >
                همه کتاب‌های من
                <ArrowLeft className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          {books.length > 1 && (
            <div
              ref={shelfRef}
              className="flex gap-4 overflow-x-auto px-1.5 pb-2 pt-2.5 scroll-hidden sm:gap-5 lg:gap-6"
            >
              {books.map((b, idx) => {
                const isActive = idx === activeIndex
                const pct = progressMap[b.slug]?.percent ?? 0
                const thumbSrc = b.coverImageUrl || b.coverImage || undefined
                const bTitleDir: 'rtl' | 'ltr' = PERSIAN_RE.test(b.title) ? 'rtl' : 'ltr'
                return (
                  <button
                    key={b.slug}
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    aria-label={b.title}
                    aria-pressed={isActive}
                    className={cn(
                      'group/shelf flex w-[106px] shrink-0 flex-col gap-2.5 text-right transition-all duration-300 ease-out-expo sm:w-[132px] lg:w-[152px]',
                      isActive ? '-translate-y-1.5 opacity-100' : 'opacity-78 hover:-translate-y-1 hover:opacity-100',
                    )}
                  >
                    <div
                      className={cn(
                        'w-full overflow-hidden rounded-[8px] shadow-xl transition-all duration-300',
                        isActive
                          ? 'ring-1 ring-gold-500/85 shadow-[0_14px_28px_-8px_rgba(0,0,0,0.58)]'
                          : 'shadow-[0_10px_22px_-8px_rgba(0,0,0,0.45)] group-hover/shelf:shadow-[0_14px_26px_-8px_rgba(0,0,0,0.55)]',
                      )}
                    >
                      <div className="aspect-[2/3]">
                        <BookCover
                          title={b.title}
                          author={b.author}
                          from={b.coverFrom}
                          imageUrl={thumbSrc}
                          to={b.coverTo}
                          accent={b.coverAccent}
                          size="md"
                          className="rounded-none"
                        />
                      </div>
                    </div>

                    <div className="w-full space-y-1.5 px-0.5">
                      <p
                        dir={bTitleDir}
                        className={cn(
                          'line-clamp-1 text-xs font-extrabold leading-tight transition-colors sm:text-[13px]',
                          isActive ? 'text-foreground' : 'text-foreground/80 group-hover/shelf:text-foreground',
                        )}
                      >
                        {b.title}
                      </p>
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-foreground/15 dark:bg-white/18">
                          <div
                            className={cn(
                              'h-full rounded-full transition-[width] duration-500',
                              isActive
                                ? 'bg-gradient-to-l from-gold-300 to-gold-500'
                                : 'bg-foreground/45 dark:bg-white/55',
                            )}
                            style={{
                              width: calculateProgressBarWidth(pct),
                              minWidth: '7px',
                            }}
                          />
                        </div>
                        <span className="shrink-0 text-[10.5px] font-extrabold tabular-nums text-foreground/80 sm:text-[11px]">
                          {formatReadingPercent(pct)}
                        </span>
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

export function EmptyStateCTA() {
  return (
    <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="group/empty flex flex-col items-center gap-4 rounded-[10px] border border-dashed border-gold-300/60 bg-gold-500/5 p-8 text-center transition-colors hover:border-gold-400/80 hover:bg-gold-500/[0.08]">
        <span className="relative flex h-12 w-12 items-center justify-center rounded-[10px] bg-gold-500/15 text-gold-600">
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-[10px] bg-gold-500/30 blur-md transition-opacity duration-300 group-hover/empty:opacity-100"
          />
          <Sparkles className="relative h-6 w-6" />
        </span>
        <div className="space-y-1">
          <h3 className="text-lg font-bold">هنوز کتابی را شروع نکرده‌اید</h3>
          <p className="text-sm text-muted-foreground">
            اولین کتاب خود را انتخاب کنید و در کنار ترجمه فارسی بخوانید.
          </p>
        </div>
        <Button asChild variant="glow">
          <Link href="/library" aria-label="مرور کتابخانه">
            <BookOpen className="h-4 w-4" />
            مرور کتابخانه
          </Link>
        </Button>
      </div>
    </section>
  )
}
