'use client'

import { BookCarousel } from '@/components/books/book-carousel'
import { SectionHeader } from '@/components/layout/section-header'
import { Button } from '@/components/ui/button'
import { BookCover } from '@/components/books/book-cover'
import { ArrowLeft, BookOpen, BookmarkCheck, Clock, Sparkles } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import type { BookListItem } from '@/lib/data'
import { getLocalProgress } from '@/hooks/reader/use-local-progress'
import {
  calculateProgressBarWidth,
  formatReadingPercent,
} from '@/lib/reader/progress'

export function ContinueReading() {
  const [books, setBooks] = useState<BookListItem[]>([])
  const [progressMap, setProgressMap] = useState<
    Record<string, { percent: number; currentPage: number; totalPages: number; ts: number }>
  >({})
  const [loaded, setLoaded] = useState(false)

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

  const featured = books[0]
  const featuredProgress = progressMap[featured.slug]
  const rest = books.slice(1)
  const restProgressMap = Object.fromEntries(
    rest.map((b) => [b.slug, progressMap[b.slug]?.percent ?? 0]),
  )

  return (
    <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-12">
      <SectionHeader
        icon={BookmarkCheck}
        title="ادامه مطالعه"
        subtitle="از جایی که رها کرده‌اید ادامه دهید"
      />

      <div
        className="group relative mb-5 overflow-hidden rounded-2xl border border-border/70 bg-card/90 p-3.5 shadow-sm backdrop-blur-sm transition-all duration-300 hover:border-gold-500/40 hover:shadow-md sm:rounded-3xl sm:p-5 lg:p-6"
      >
        {/* Soft ambient glow derived from the book's own cover palette */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full opacity-20 blur-3xl transition-opacity duration-500 group-hover:opacity-35"
          style={{ background: featured.coverAccent || featured.coverFrom }}
        />
        <div className="relative flex items-center gap-3.5 sm:gap-5 lg:gap-7">
          <Link
            href={`/books/read/${featured.slug}`}
            className="w-[86px] shrink-0 overflow-hidden rounded-xl shadow-lg shadow-black/20 ring-1 ring-border/70 transition-transform duration-300 ease-out-expo group-hover:scale-[1.03] sm:w-[110px] lg:w-[126px]"
            aria-label={`ادامه مطالعه ${featured.title}`}
          >
            <div className="aspect-[2/3]">
              <BookCover
                title={featured.title}
                author={featured.author}
                from={featured.coverFrom}
                imageUrl={featured.coverImageUrl || featured.coverImage || undefined}
                blurhash={featured.coverBlurhash || undefined}
                to={featured.coverTo}
                accent={featured.coverAccent}
                size="sm"
              />
            </div>
          </Link>

          <div className="flex min-w-0 flex-1 flex-col gap-2 sm:gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 rounded-full bg-gold-500/15 px-2 py-0.5 text-[10px] font-bold text-gold-800 dark:text-gold-300 sm:px-2.5 sm:text-[11px]">
                  <Clock className="h-3 w-3" />
                  آخرین کتاب
                </span>
                {featured.level && (
                  <span className="rounded-full border border-border/70 bg-background/60 px-2 py-0.5 text-[10px] font-medium text-muted-foreground sm:text-[11px]">
                    سطح {featured.level}
                  </span>
                )}
              </div>
              <h3
                className="line-clamp-2 text-[15px] font-extrabold leading-snug tracking-tight text-foreground sm:text-xl lg:text-2xl"
                dir={/[\u0600-\u06FF]/.test(featured.title) ? 'rtl' : 'ltr'}
                style={{ textAlign: 'right' }}
              >
                <Link
                  href={`/books/read/${featured.slug}`}
                  className="transition-colors hover:text-gold-700 dark:hover:text-gold-400"
                >
                  {featured.title}
                </Link>
              </h3>
              <p
                className="truncate text-xs text-muted-foreground sm:text-sm"
                dir={/[\u0600-\u06FF]/.test(featured.authorNameFa || featured.author) ? 'rtl' : 'ltr'}
                style={{ textAlign: 'right' }}
              >
                {featured.authorNameFa?.trim() || featured.author}
              </p>
            </div>

            {featuredProgress && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground sm:text-xs">
                  <span className="tabular-nums">
                    صفحه {(featuredProgress.currentPage + 1).toLocaleString('fa-IR')} از{' '}
                    {featuredProgress.totalPages.toLocaleString('fa-IR')}
                  </span>
                  <span className="rounded-full bg-gold-500/12 px-2 py-0.5 text-[11px] font-bold tabular-nums text-gold-700 dark:text-gold-300">
                    {formatReadingPercent(featuredProgress.percent)}
                  </span>
                </div>
                <div className="relative h-2 w-full overflow-hidden rounded-full bg-muted/80">
                  <div
                    className="h-full rounded-full bg-gradient-to-l from-gold-400 via-gold-500 to-gold-700 transition-[width] duration-700 ease-out-expo"
                    style={{ width: calculateProgressBarWidth(featuredProgress.percent) }}
                  />
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 pt-0.5">
              <Button
                asChild
                variant="glow"
                size="sm"
                className="group/cta h-8 rounded-xl px-3.5 text-xs font-bold sm:h-9 sm:px-4"
              >
                <Link
                  href={`/books/read/${featured.slug}`}
                  aria-label={`ادامه مطالعه ${featured.title}`}
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  ادامه مطالعه
                  <ArrowLeft className="h-3.5 w-3.5 transition-transform duration-300 ease-out-expo group-hover/cta:-translate-x-0.5" />
                </Link>
              </Button>
              <Button
                asChild
                variant="ghost"
                size="sm"
                className="h-8 rounded-xl px-2.5 text-xs text-muted-foreground hover:text-foreground sm:h-9"
              >
                <Link href="/dashboard" aria-label="رفتن به داشبورد">
                  داشبورد
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </div>

      {rest.length > 0 && (
        <BookCarousel books={rest} progressMap={restProgressMap} />
      )}
    </section>
  )
}

export function EmptyStateCTA() {
  return (
    <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="group/empty flex flex-col items-center gap-4 rounded-2xl border border-dashed border-gold-300/60 bg-gold-500/5 p-8 text-center transition-colors hover:border-gold-400/80 hover:bg-gold-500/[0.08]">
        <span className="relative flex h-12 w-12 items-center justify-center rounded-full bg-gold-500/15 text-gold-600">
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-full bg-gold-500/30 blur-md transition-opacity duration-300 group-hover/empty:opacity-100"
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

