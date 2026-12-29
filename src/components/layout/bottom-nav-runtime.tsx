'use client'

import { usePathname } from 'next/navigation'
import { useEffect } from 'react'
import { DASHBOARD_BADGE_EVENT, syncDashboardBadgesInDom } from '@/lib/dashboard-badge'
import { REWARD_NOTIFICATIONS_EVENT } from '@/lib/reward-notifications'

export function BottomNavRuntime() {
  const pathname = usePathname()

  useEffect(() => {
    const nav = document.querySelector<HTMLElement>('[data-bottom-nav]')
    let lastY = typeof window !== 'undefined' ? window.scrollY : 0
    let frame = 0

    const setNavHidden = (hidden: boolean) => {
      if (nav) nav.dataset.hidden = String(hidden)
    }

    const update = () => {
      frame = 0
      const y = window.scrollY
      // Always reveal bottom navigation near top of page so it never stays stuck hidden
      if (y <= 120) {
        setNavHidden(false)
        lastY = y
        return
      }
      const delta = y - lastY
      if (Math.abs(delta) >= 4) {
        if (delta > 0) setNavHidden(true)
        else setNavHidden(false)
      }
      lastY = y
    }

    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }

    update()
    addEventListener('scroll', onScroll, { passive: true })
    addEventListener('resize', onScroll, { passive: true })

    const refreshBadges = () => syncDashboardBadgesInDom()
    refreshBadges()
    addEventListener('storage', refreshBadges)
    addEventListener('ky_srs:change', refreshBadges)
    addEventListener(REWARD_NOTIFICATIONS_EVENT, refreshBadges)
    addEventListener(DASHBOARD_BADGE_EVENT, refreshBadges)

    const onClick = () => {
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches && 'vibrate' in navigator) {
        navigator.vibrate(8)
      }
    }
    nav?.addEventListener('click', onClick)

    return () => {
      if (frame) cancelAnimationFrame(frame)
      removeEventListener('scroll', onScroll)
      removeEventListener('resize', onScroll)
      removeEventListener('storage', refreshBadges)
      removeEventListener('ky_srs:change', refreshBadges)
      removeEventListener(REWARD_NOTIFICATIONS_EVENT, refreshBadges)
      removeEventListener(DASHBOARD_BADGE_EVENT, refreshBadges)
      nav?.removeEventListener('click', onClick)
    }
  }, [pathname])

  return null
}
