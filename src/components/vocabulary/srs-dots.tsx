'use client'

import { masteryFor, masteryLabel, type SrsBox } from '@/hooks/reader/use-srs'
import { toPersianDigits } from '@/lib/typography'
import { cn } from '@/lib/utils'
import { memo } from 'react'

/**
 * Clean 7-step Leitner memory indicator.
 * All filled steps share one coherent color matching the current mastery stage
 * (so there is no confusing rainbow mix or mysterious divider line) and show
 * an explicit numeric step badge (`۳/۷`) so anyone immediately understands it.
 */
export const SrsDots = memo(function SrsDots({
  box,
  size = 'sm',
  className,
}: {
  box: SrsBox
  size?: 'sm' | 'md'
  className?: string
}) {
  const mastery = masteryFor(box)
  const label = masteryLabel(mastery)
  const fillClass =
    mastery === 'mastered'
      ? 'bg-emerald-500'
      : mastery === 'familiar'
        ? 'bg-gold-500'
        : mastery === 'learning'
          ? 'bg-amber-500'
          : 'bg-muted-foreground/40'

  const dot = size === 'sm' ? 'h-1.5 w-1.5' : 'h-2 w-2'

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-muted/30 px-2 py-0.5',
        className,
      )}
      role="img"
      aria-label={`پیشرفت حافظه: مرحله ${toPersianDigits(box)} از ۷ (${label})`}
      title={`پیشرفت حافظه (جعبه لایتنر ${toPersianDigits(box)} از ۷ — ${label})`}
    >
      <span className="inline-flex items-center gap-0.5">
        {[1, 2, 3, 4, 5, 6, 7].map((i) => (
          <span
            key={i}
            className={cn(
              'rounded-full transition-colors',
              dot,
              i <= box ? fillClass : 'bg-muted-foreground/20',
            )}
          />
        ))}
      </span>
      <span className="text-[10px] font-semibold text-muted-foreground tabular-nums">
        {toPersianDigits(box)}/{toPersianDigits(7)}
        {size === 'md' ? ` · ${label}` : ''}
      </span>
    </span>
  )
})
