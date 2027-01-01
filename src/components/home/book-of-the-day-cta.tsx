'use client'

import { Button } from '@/components/ui/button'
import { getLocalProgress } from '@/hooks/reader/use-local-progress'
import { calculateProgressBarWidth, formatReadingPercent } from '@/lib/reader/progress'
import { ArrowLeft, BookOpen, CheckCircle2, Sparkles } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState } from 'react'

interface BookOfTheDayCtaProps {
  slug: string
}

/**
 * Cohesive smart CTA for "کتاب روز".
 * Matches ContinueReading's exact progress-bar & button grammar when the
 * user is already reading or has finished today's featured book.
 */
export function BookOfTheDayCta({ slug }: BookOfTheDayCtaProps) {
  const [entry, setEntry] = useState<{ percent: number; currentPage: number; totalPages: number } | null>(null)

  useEffect(() => {
    const sync = () => {
      const local = getLocalProgress()[slug]
      if (local && local.percent > 0) {
        setEntry({
          percent: local.percent,
          currentPage: local.currentPage,
          totalPages: local.totalPages,
        })
      } else {
        setEntry(null)
      }
    }
    sync()
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [slug])

  const percent = entry?.percent ?? 0
  const inProgress = percent > 0 && percent < 100
  const finished = percent >= 100

  return (
    <div className="w-full space-y-3 pt-1">
      {inProgress && entry && (
        <div className="w-full space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs font-bold text-foreground/85 sm:text-sm">
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-gold-600 dark:text-gold-400" />
              شما هم در حال مطالعه این کتاب هستید
            </span>
            <span className="shrink-0 rounded-[6px] bg-gold-500/18 px-2.5 py-0.5 text-[11px] font-black tabular-nums text-gold-900 dark:bg-gold-500/25 dark:text-gold-200 sm:text-xs">
              {formatReadingPercent(percent)}
            </span>
          </div>
          <div className="relative h-2 w-full overflow-hidden rounded-full bg-foreground/12 dark:bg-white/14">
            <div
              className="h-full rounded-full bg-gradient-to-l from-gold-300 via-gold-500 to-gold-700 transition-[width] duration-700 ease-out-expo"
              style={{
                width: calculateProgressBarWidth(percent),
                minWidth: '10px',
              }}
            />
          </div>
        </div>
      )}

      {finished && (
        <div className="inline-flex items-center gap-1.5 rounded-[7px] bg-emerald-500/14 px-3 py-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          آفرین! مطالعه این کتاب را قبلاً به پایان رسانده‌اید
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
        <Button
          asChild
          variant="glow"
          size="lg"
          className="group/cta h-10 rounded-[7px] px-5 text-xs font-extrabold shadow-lg sm:h-12 sm:rounded-[8px] sm:px-8 sm:text-[15px]"
        >
          <Link href={`/books/read/${slug}`}>
            <BookOpen className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
            {finished ? 'مرور دوباره' : inProgress ? 'ادامه مطالعه' : 'شروع مطالعه'}
            <ArrowLeft className="h-4 w-4 transition-transform duration-300 ease-out-expo group-hover/cta:-translate-x-1 sm:h-4.5 sm:w-4.5" />
          </Link>
        </Button>
        <Button
          asChild
          variant="ghost"
          size="lg"
          className="h-10 rounded-[7px] bg-background/55 px-4 text-xs font-bold text-foreground backdrop-blur-md ring-1 ring-foreground/10 transition-colors hover:bg-background/80 sm:h-12 sm:rounded-[8px] sm:px-6 sm:text-sm"
        >
          <Link href={`/books/${slug}`}>جزئیات</Link>
        </Button>
      </div>
    </div>
  )
}
