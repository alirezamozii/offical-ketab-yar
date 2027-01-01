'use client'

import { ReactNode, useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { useOptimizedScroll } from '@/hooks/use-optimized-scroll'

/**
 * Smart, low-end-friendly Lenis smooth-scroll provider.
 *
 * Optimizations:
 * 1. Skipped on reader pages (`/books/read/*`), touch/mobile, and reduced-motion.
 * 2. Skipped on low-end hardware (<= 4 CPU cores or <= 4 GB RAM) so weak PCs
 *    get zero-overhead native GPU scrolling with zero lag.
 * 3. Idle-smart rAF loop: does NOT spin at 60–144fps when idle — wakes on
 *    wheel/scroll/keydown and goes right back to sleep once settled (0% idle CPU).
 */
export function SmoothScrollProvider({ children }: { children?: ReactNode } = {}) {
  const pathname = usePathname() || '/'
  useOptimizedScroll()
  const isReaderPage = pathname.startsWith('/books/read/')

  useEffect(() => {
    if (isReaderPage) return

    const prefersReduced = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches
    if (prefersReduced) return

    const isTouchOrMobile =
      'ontouchstart' in window ||
      navigator.maxTouchPoints > 0 ||
      window.matchMedia('(max-width: 767px)').matches
    if (isTouchOrMobile) return

    // Skip JS smooth-scrolling on low-end devices -> native GPU scroll is faster
    const nav = navigator as Navigator & { deviceMemory?: number }
    const isLowEnd =
      (typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency <= 4) ||
      (typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 4)
    if (isLowEnd) return

    let lenis: import('lenis').default | null = null
    let rafId = 0
    let idleTimer = 0
    let cancelled = false
    let running = false

    const stopLoop = () => {
      running = false
      if (rafId) {
        cancelAnimationFrame(rafId)
        rafId = 0
      }
    }

    const tick = (time: number) => {
      if (cancelled || !lenis) {
        stopLoop()
        return
      }
      lenis.raf(time)
      // Stop spinning once scroll velocity settles to near zero
      if (!lenis.isScrolling && Math.abs(lenis.velocity) < 0.01) {
        stopLoop()
        return
      }
      rafId = requestAnimationFrame(tick)
    }

    const wakeLoop = () => {
      if (cancelled || !lenis || running) return
      running = true
      rafId = requestAnimationFrame(tick)
      clearTimeout(idleTimer)
      idleTimer = window.setTimeout(() => {
        if (lenis && !lenis.isScrolling && Math.abs(lenis.velocity) < 0.01) {
          stopLoop()
        }
      }, 900)
    }

    import('lenis').then((mod) => {
      if (cancelled) return
      const Lenis = mod.default
      lenis = new Lenis({
        lerp: 0.24,
        smoothWheel: true,
        wheelMultiplier: 2.1,
        touchMultiplier: 1.8,
      })

      window.addEventListener('wheel', wakeLoop, { passive: true })
      window.addEventListener('scroll', wakeLoop, { passive: true })
      window.addEventListener('keydown', wakeLoop, { passive: true })
      window.addEventListener('resize', wakeLoop, { passive: true })
    })

    return () => {
      cancelled = true
      clearTimeout(idleTimer)
      stopLoop()
      window.removeEventListener('wheel', wakeLoop)
      window.removeEventListener('scroll', wakeLoop)
      window.removeEventListener('keydown', wakeLoop)
      window.removeEventListener('resize', wakeLoop)
      lenis?.destroy()
    }
  }, [isReaderPage])

  return children ? <>{children}</> : null
}
