'use client'

import { ArrowUp } from 'lucide-react'
import { usePathname } from 'next/navigation'
import { useCallback, useEffect, useRef } from 'react'
import { useScrollProgress } from '@/hooks/use-scroll-progress'

const RADIUS = 18
const CIRC = 2 * Math.PI * RADIUS

/**
 * Floating scroll-to-top button with a golden circular progress ring around it.
 * Self-contained via singleton `useScrollProgress` so visibility, progress ring
 * stroke offset, and smooth scroll-to-top work identically on mobile & desktop
 * across every route without extra React state re-renders.
 */
export function BackToTop() {
  const pathname = usePathname()
  const btnRef = useRef<HTMLButtonElement>(null)
  const ringRef = useRef<SVGCircleElement>(null)

  const syncVisuals = useCallback((progress: number, y: number) => {
    const btn = btnRef.current
    const ring = ringRef.current
    if (btn) {
      const visible = y > 220
      btn.dataset.visible = String(visible)
      btn.setAttribute('aria-hidden', String(!visible))
      btn.tabIndex = visible ? 0 : -1
    }
    if (ring) {
      ring.style.strokeDashoffset = `${CIRC * (1 - progress)}px`
    }
  }, [])

  useScrollProgress(syncVisuals)

  // Reset / resync immediately when navigating between pages
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const y = typeof window !== 'undefined' ? window.scrollY : 0
      const scrollHeight = Math.max(
        document.documentElement.scrollHeight,
        document.body?.scrollHeight || 0,
      )
      const clientHeight = window.innerHeight || document.documentElement.clientHeight || 0
      const max = Math.max(0, scrollHeight - clientHeight)
      const ratio = max > 0 ? Math.min(1, Math.max(0, y / max)) : 0
      syncVisuals(ratio, y)
    })
    return () => cancelAnimationFrame(frame)
  }, [pathname, syncVisuals])

  const handleClick = useCallback(() => {
    if (typeof window === 'undefined') return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' })
  }, [])

  return (
    <button
      ref={btnRef}
      id="back-to-top"
      type="button"
      onClick={handleClick}
      aria-label="بازگشت به بالا"
      aria-hidden="true"
      tabIndex={-1}
      data-visible="false"
      className="fixed end-4 bottom-24 z-30 flex h-11 w-11 translate-y-2 scale-75 items-center justify-center rounded-full border border-border/70 bg-background/95 text-foreground opacity-0 shadow-lg shadow-gold-500/15 pointer-events-none backdrop-blur-md transition-[opacity,transform,color,border-color] duration-300 ease-out hover:border-gold-500/60 hover:text-gold-600 data-[visible=true]:translate-y-0 data-[visible=true]:scale-100 data-[visible=true]:opacity-100 data-[visible=true]:pointer-events-auto dark:hover:text-gold-400 md:bottom-6 md:end-6 motion-safe:active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full -rotate-90"
        viewBox="0 0 44 44"
        fill="none"
        aria-hidden="true"
      >
        <circle cx="22" cy="22" r={RADIUS} className="stroke-border/40" strokeWidth="2.5" />
        <circle
          ref={ringRef}
          id="back-to-top-progress"
          cx="22"
          cy="22"
          r={RADIUS}
          className="stroke-gold-500 dark:stroke-gold-400"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray={CIRC}
          style={{ strokeDashoffset: `${CIRC}px` }}
        />
      </svg>
      <ArrowUp className="relative h-4.5 w-4.5" aria-hidden="true" />
    </button>
  )
}
