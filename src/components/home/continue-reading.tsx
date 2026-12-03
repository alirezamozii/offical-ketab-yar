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
        className="group relative mb-6 overflow-hidden rounded-3xl border border-gold-400/40 bg-gradient-to-l from-gold-500/15 via-card to-card p-5 shadow-sm sm:p-6"
      >
        <div className="pointer-events-none absolute -left-10 -top-10 h-40 w-40 rounded-full bg-gold-500/15 blur-3xl transition-opacity duration-500 group-hover:bg-gold-500/25" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-gold-500/60 to-transparent"
        />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center">
          <div className="mx-auto h-40 w-28 shrink-0 overflow-hidden rounded-xl shadow-xl ring-1 ring-border sm:mx-0 sm:h-48 sm:w-32">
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

          <div className="flex-1 space-y-3 text-center sm:text-end">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-gold-500/15 px-3 py-1 text-xs font-bold text-gold-700 dark:text-gold-400">
              <Clock className="h-3.5 w-3.5" />
              آخرین کتاب شما
            </div>
            <h3
              className="text-xl font-extrabold tracking-tight sm:text-2xl"
              dir="ltr"
            >
              {featured.title}
            </h3>
            <p
              className="text-sm text-muted-foreground"
              dir="ltr"
            >
              {featured.author}
            </p>

            {featuredProgress && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                  <span>
                    صفحه {(featuredProgress.currentPage + 1).toLocaleString('fa-IR')} از{' '}
                    {featuredProgress.totalPages.toLocaleString('fa-IR')}
                  </span>
                  <span className="font-bold text-gold-700 dark:text-gold-400">
                    {formatReadingPercent(featuredProgress.percent)}
                  </span>
                </div>
                <div className="relative h-2 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="relative h-full rounded-full bg-gradient-to-l from-gold-500 to-gold-700 transition-[width] duration-700 ease-out-expo"
                    style={{ width: calculateProgressBarWidth(featuredProgress.percent) }}
                  >
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 overflow-hidden rounded-full"
                    >
                      <span
                        className="absolute inset-y-0 -left-1/3 w-1/3 bg-gradient-to-r from-transparent via-white/40 to-transparent motion-reduce:hidden"
                        style={{
                          animation: 'shimmer-streak 2.2s ease-in-out 0.4s infinite',
                        }}
                      />
                    </span>
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {formatReadingPercent(featuredProgress.percent)} پیش رفته‌اید — ادامه بده
                </p>
              </div>
            )}

            <div className="flex flex-wrap justify-center gap-2 pt-1 sm:justify-start">
              <Button
                asChild
                variant="glow"
                size="lg"
                className="group/cta"
              >
                <Link
                  href={`/books/read/${featured.slug}`}
                  prefetch={false}
                  aria-label={`ادامه مطالعه ${featured.title}`}
                >
                  <BookOpen className="h-4 w-4" />
                  ادامه مطالعه
                  <ArrowLeft className="h-4 w-4 transition-transform duration-300 ease-out-expo group-hover/cta:-translate-x-1" />
                </Link>
              </Button>
              <Button asChild variant="outline" size="lg">
                <Link href="/dashboard" prefetch={false} aria-label="رفتن به داشبورد">
                  رفتن به داشبورد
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
          <Link href="/library" prefetch={false} aria-label="مرور کتابخانه">
            <BookOpen className="h-4 w-4" />
            مرور کتابخانه
          </Link>
        </Button>
      </div>
    </section>
  )
}

