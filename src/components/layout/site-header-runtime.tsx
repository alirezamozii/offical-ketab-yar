'use client'

import { usePathname } from 'next/navigation'
import { useEffect } from 'react'
import {
  DASHBOARD_BADGE_EVENT,
  syncDashboardBadgesInDom,
} from '@/lib/dashboard-badge'
import { REWARD_NOTIFICATIONS_EVENT } from '@/lib/reward-notifications'

export function SiteHeaderRuntime() {
  const pathname = usePathname()
  useEffect(() => {
    document.querySelectorAll<HTMLElement>('[data-nav-href]').forEach((link) => {
      const href = link.dataset.navHref || ''
      const active = href === '/' ? pathname === '/' : pathname.startsWith(href)
      link.dataset.active = String(active)
      if (active) link.setAttribute('aria-current', 'page')
      else link.removeAttribute('aria-current')
    })
    syncDashboardBadgesInDom()
  }, [pathname])

  useEffect(() => {
    const refreshBadges = () => syncDashboardBadgesInDom()
    refreshBadges()
    window.addEventListener('storage', refreshBadges)
    window.addEventListener('ky_srs:change', refreshBadges)
    window.addEventListener('bookzi:achievement-unlocked', refreshBadges)
    window.addEventListener('bookzi:achievement-closed', refreshBadges)
    window.addEventListener('bookzi:level-up', refreshBadges)
    window.addEventListener(REWARD_NOTIFICATIONS_EVENT, refreshBadges)
    window.addEventListener(DASHBOARD_BADGE_EVENT, refreshBadges)
    return () => {
      window.removeEventListener('storage', refreshBadges)
      window.removeEventListener('ky_srs:change', refreshBadges)
      window.removeEventListener('bookzi:achievement-unlocked', refreshBadges)
      window.removeEventListener('bookzi:achievement-closed', refreshBadges)
      window.removeEventListener('bookzi:level-up', refreshBadges)
      window.removeEventListener(REWARD_NOTIFICATIONS_EVENT, refreshBadges)
      window.removeEventListener(DASHBOARD_BADGE_EVENT, refreshBadges)
    }
  }, [])

  useEffect(() => {
    const shell = document.getElementById('site-header-shell')
    const header = document.getElementById('site-header')
    const progress = document.getElementById('site-scroll-progress')
    let frame = 0
    const update = () => {
      frame = 0
      const y = window.scrollY
      const scrolled = String(y > 24)
      if (shell) shell.dataset.scrolled = scrolled
      if (header) header.dataset.scrolled = scrolled
      const max = Math.max(
        document.documentElement.scrollHeight,
        document.body?.scrollHeight || 0,
      ) - window.innerHeight
      if (progress) {
        const ratio = max > 0 ? Math.min(1, Math.max(0, y / max)) : 0
        progress.style.transform = `scaleX(${ratio})`
      }
    }
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update) }
    update()
    const settleFrame = requestAnimationFrame(update)
    addEventListener('scroll', onScroll, { passive: true })
    addEventListener('resize', onScroll, { passive: true })
    return () => {
      if (frame) cancelAnimationFrame(frame)
      cancelAnimationFrame(settleFrame)
      removeEventListener('scroll', onScroll)
      removeEventListener('resize', onScroll)
    }
  }, [pathname])
  return null
}
