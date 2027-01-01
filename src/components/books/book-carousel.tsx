'use client'

import { useRef, useState, useCallback, useEffect } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { BookListItem } from '@/lib/data'
import { BookCard } from '@/components/books/book-card'
import { cn } from '@/lib/utils'

interface BookCarouselProps {
  books: BookListItem[]
  progressMap?: Record<string, number>
}

/**
 * BookCarousel — horizontal scroller with arrows + drag-to-scroll.
 *
 * Per user feedback:
 *   • "فلش که درست کردیم برای اینو اونور کلا روی جلد ها میفته یهنی جای بده
 *     دمگش معلوم نیست اصلا نیشمه دیدیش" — arrows repositioned OUTSIDE the
 *     book covers, made always visible (no opacity fade) with a clear
 *     circular button style.
 *   • "مرود بعدحوری باشه که با موس هم اگه نکه داشتم مشیدم بتوتم برم به
 *     سسمت بعدی" — added drag-to-scroll: user can grab and drag the
 *     carousel with the mouse.
 *   • "رقتن به بعدی یه اینمشن با حا لمتس و نرم داشته باشه وای کند هم
 *     نباشه" — smooth scroll behavior, rAF-throttled drag for 60fps.
 */
export function BookCarousel({
  books,
  progressMap,
}: BookCarouselProps) {
  const scroller = useRef<HTMLDivElement>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [canScrollPrev, setCanScrollPrev] = useState(false)
  const [canScrollNext, setCanScrollNext] = useState(true)

  // Drag state — refs so we don't trigger re-renders during drag.
  const dragStart = useRef<{ x: number; scrollLeft: number } | null>(null)
  const dragMoved = useRef(false)

  /** Scroll by one "page" (80% of visible width) in the given direction.
   *  In RTL: the visual "left" arrow should scroll FORWARD (next), and
   *  the visual "right" arrow should scroll BACKWARD (previous).
   *  - dir=1  → scroll LEFT  (next item, toward the visual left)
   *  - dir=-1 → scroll RIGHT (prev item, toward the visual right)
   *  scrollBy with positive `left` scrolls RIGHT in LTR, but in RTL the
   *  browser negates it. So we use `left: -dir * amount` to get the
   *  correct visual direction. */
  const scrollBy = useCallback((dir: 1 | -1) => {
    const el = scroller.current
    if (!el) return
    const amount = Math.min(el.clientWidth * 0.8, 600)
    el.scrollBy({ left: -dir * amount, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }, [])

  // State refs to eliminate unnecessary setState calls on every scroll tick.
  const prevCanScrollPrev = useRef(false)
  const prevCanScrollNext = useRef(true)
  const scrollRaf = useRef<number | null>(null)

  /** Update arrow visibility based on scroll position. */
  const updateArrows = useCallback(() => {
    if (scrollRaf.current !== null) return
    scrollRaf.current = requestAnimationFrame(() => {
      scrollRaf.current = null
      const el = scroller.current
      if (!el) return
      const { scrollLeft, scrollWidth, clientWidth } = el
      const maxScroll = scrollWidth - clientWidth
      const absLeft = Math.abs(scrollLeft)
      const nextPrev = absLeft > 4
      const nextNext = absLeft < maxScroll - 4

      if (prevCanScrollPrev.current !== nextPrev) {
        prevCanScrollPrev.current = nextPrev
        setCanScrollPrev(nextPrev)
      }
      if (prevCanScrollNext.current !== nextNext) {
        prevCanScrollNext.current = nextNext
        setCanScrollNext(nextNext)
      }
    })
  }, [])

  useEffect(() => {
    const el = scroller.current
    if (!el) return
    const observer = new ResizeObserver(updateArrows)
    observer.observe(el)
    updateArrows()
    return () => {
      observer.disconnect()
      if (scrollRaf.current !== null) cancelAnimationFrame(scrollRaf.current)
      scrollRaf.current = null
    }
  }, [updateArrows, books.length])

  // ── Drag-to-scroll handlers ─────────────────────────────────────────
  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    const el = scroller.current
    if (!el) return
    // Touch/pen keep native scrolling and taps. Capture the mouse only
    // after an actual drag so ordinary card links retain their clicks.
    if (e.pointerType !== 'mouse' || e.button !== 0) return
    if ((e.target as HTMLElement).closest('button, input, select, textarea')) return
    dragStart.current = { x: e.clientX, scrollLeft: el.scrollLeft }
    dragMoved.current = false
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const el = scroller.current
    if (!el || !dragStart.current) return
    const dx = e.clientX - dragStart.current.x
    if (!dragMoved.current) {
      if (Math.abs(dx) <= 4) return
      dragMoved.current = true
      setIsDragging(true)
      el.setPointerCapture(e.pointerId)
    }
    // CSSOM scrollLeft decreases as RTL content moves to the right.
    el.scrollLeft = dragStart.current.scrollLeft - dx
  }

  function onPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    const el = scroller.current
    if (!el) return
    dragStart.current = null
    setIsDragging(false)
    try {
      el.releasePointerCapture(e.pointerId)
    } catch {
      /* no-op */
    }
    // Prevent the click that follows a drag from navigating to a book.
    if (dragMoved.current) {
      window.setTimeout(() => {
        dragMoved.current = false
      }, 0)
    }
  }

  /** Prevent click navigation if the user just finished dragging. */
  function onClickCapture(e: React.MouseEvent) {
    if (dragMoved.current) {
      e.preventDefault()
      e.stopPropagation()
    }
  }

  if (books.length === 0) return null

  const showArrows = canScrollPrev || canScrollNext

  return (
    <div className="group/carousel flex items-center gap-2 sm:gap-3">
      {/* RIGHT arrow — "قبلی" (previous), sits OUTSIDE covers */}
      {showArrows && (
        <button
          type="button"
          onClick={() => scrollBy(-1)}
          disabled={!canScrollPrev}
          aria-label="قبلی"
          className={cn(
            'flex h-8 w-8 shrink-0 items-center justify-center rounded-full sm:h-10 sm:w-10',
            'border border-border bg-background/95 shadow-sm',
            'transition-[transform,opacity,colors,border-color,background-color] duration-200',
            'hover:border-gold-500/50 hover:bg-accent hover:shadow-md',
            'disabled:pointer-events-none disabled:opacity-30',
            'no-tap-highlight touch-manipulation',
          )}
        >
          <ChevronRight className="h-4 w-4 sm:h-5 sm:w-5" />
        </button>
      )}

      <div
        ref={scroller}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={(e) => { if (!dragMoved.current) onPointerUp(e) }}
        onDragStart={(e) => e.preventDefault()}
        onClickCapture={onClickCapture}
        onScroll={updateArrows}
        className={cn(
          'min-w-0 flex-1 flex snap-x snap-mandatory gap-4 overflow-x-auto pb-4',
          'scroll-hidden',
          // Drag cursor on desktop — shows grab/grabbing so the user
          // knows they can drag the carousel.
          isDragging
            ? 'cursor-grabbing'
            : 'cursor-grab',
        )}
        style={{
          // Disable native scroll snap during drag for smoother feel.
          scrollSnapType: isDragging ? 'none' : 'x mandatory',
          // Prevent text selection during drag.
          userSelect: isDragging ? 'none' : 'auto',
          // IMPORTANT: removed scroll-smooth — it conflicts with drag
          // because the browser tries to animate every scrollLeft change,
          // making drag feel laggy/janky. Per user feedback: "مثل تو گوشی"
          // (like on mobile) — mobile touch scroll is direct, no smoothing.
          scrollBehavior: 'auto',
        }}
      >
        {books.map((b) => (
          <div
            key={b.id}
            className="w-[44%] shrink-0 snap-start sm:w-[31%] md:w-[23%] lg:w-[18.5%] xl:w-[15.5%]"
          >
            <BookCard
              book={b}
              progress={progressMap?.[b.slug]}
            />
          </div>
        ))}
      </div>

      {/* LEFT arrow — "بعدی" (next), sits OUTSIDE covers */}
      {showArrows && (
        <button
          type="button"
          onClick={() => scrollBy(1)}
          disabled={!canScrollNext}
          aria-label="بعدی"
          className={cn(
            'flex h-8 w-8 shrink-0 items-center justify-center rounded-full sm:h-10 sm:w-10',
            'border border-border bg-background/95 shadow-sm',
            'transition-[transform,opacity,colors,border-color,background-color] duration-200',
            'hover:border-gold-500/50 hover:bg-accent hover:shadow-md',
            'disabled:pointer-events-none disabled:opacity-30',
            'no-tap-highlight touch-manipulation',
          )}
        >
          <ChevronLeft className="h-4 w-4 sm:h-5 sm:w-5" />
        </button>
      )}
    </div>
  )
}
