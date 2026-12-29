'use client'

import React, { useEffect, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  BarChart3,
  BookOpen,
  ExternalLink,
  FileText,
  Menu,
  Moon,
  PenTool,
  Quote,
  RefreshCw,
  Sun,
  Users,
  X,
} from 'lucide-react'
import { useThemeToggle } from '@/hooks/use-theme-toggle'
import { cn } from '@/lib/utils'

export type AdminShellTab = 'stats' | 'books' | 'authors' | 'quotes' | 'blog' | 'users'

const NAV_TABS: Array<{
  id: AdminShellTab
  label: string
  icon: React.ComponentType<{ className?: string }>
}> = [
  { id: 'stats', label: 'آمار', icon: BarChart3 },
  { id: 'books', label: 'کتاب‌ها', icon: BookOpen },
  { id: 'authors', label: 'نویسندگان', icon: PenTool },
  { id: 'quotes', label: 'نقل‌قول‌ها', icon: Quote },
  { id: 'blog', label: 'مقالات', icon: FileText },
  { id: 'users', label: 'کاربران', icon: Users },
]

export interface AdminAppShellProps {
  activeTab: AdminShellTab
  onTabChange: (tab: AdminShellTab) => void
  onRefresh: () => void
  refreshing?: boolean
  fullWidthContent?: boolean
  children: React.ReactNode
}

export const AdminAppShell: React.FC<AdminAppShellProps> = ({
  activeTab,
  onTabChange,
  onRefresh,
  refreshing = false,
  fullWidthContent = false,
  children,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false)
  const reduceMotion = useReducedMotion()
  const { resolvedTheme, toggleTheme } = useThemeToggle()

  // Hide Payload's default chrome strictly while the Bookzi Admin App shell is mounted.
  useEffect(() => {
    document.body.classList.add('bz-admin-shell-active')
    return () => {
      document.body.classList.remove('bz-admin-shell-active')
    }
  }, [])

  // Keep Payload's data-theme attribute and Tailwind's .dark class aligned bidirectionally.
  useEffect(() => {
    const el = document.documentElement
    const initialDark = el.classList.contains('dark')
    if (el.getAttribute('data-theme') !== (initialDark ? 'dark' : 'light')) {
      el.setAttribute('data-theme', initialDark ? 'dark' : 'light')
    }

    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.attributeName === 'class') {
          const isDark = el.classList.contains('dark')
          const next = isDark ? 'dark' : 'light'
          if (el.getAttribute('data-theme') !== next) {
            el.setAttribute('data-theme', next)
          }
        } else if (m.attributeName === 'data-theme') {
          const isDark = el.getAttribute('data-theme') === 'dark'
          if (el.classList.contains('dark') !== isDark) {
            el.classList.toggle('dark', isDark)
          }
        }
      }
    })
    observer.observe(el, {
      attributes: true,
      attributeFilter: ['class', 'data-theme'],
    })
    return () => observer.disconnect()
  }, [])

  const handleSelectTab = (tab: AdminShellTab) => {
    setMobileOpen(false)
    onTabChange(tab)
  }

  return (
    <div
      dir="rtl"
      data-bz-admin-shell="true"
      className="min-h-screen w-full bg-background font-sans text-foreground"
    >
      <header className="sticky top-0 z-40 border-b border-border/80 bg-card/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:gap-8">
          {/* Zone 1: Brand mark (single-line wordmark) */}
          <button
            type="button"
            onClick={() => handleSelectTab('stats')}
            className="flex shrink-0 items-center gap-2.5 rounded-lg py-1 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            <span
              aria-hidden="true"
              className="relative flex h-8 w-8 shrink-0 overflow-hidden rounded-full ring-1 ring-border"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- circular brand icon */}
              <img src="/icons/icon-192.png?v=2" alt="" className="h-full w-full object-cover" />
            </span>
            <span className="text-lg font-extrabold tracking-tight text-foreground">بوکزی</span>
            <span className="hidden h-4 w-px bg-border sm:inline-block" aria-hidden="true" />
            <span className="hidden text-xs font-medium text-muted-foreground sm:inline">
              مدیریت
            </span>
          </button>

          {/* Zone 2: Clean single-line native section tabs flush with header border */}
          <nav
            role="tablist"
            aria-label="بخش‌های مدیریت بوکزی"
            className="hidden h-full min-w-0 items-center gap-1 lg:flex"
          >
            {NAV_TABS.map((tab) => {
              const Icon = tab.icon
              const active = activeTab === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleSelectTab(tab.id)}
                  className={cn(
                    'relative flex h-full shrink-0 items-center gap-1.5 whitespace-nowrap px-3.5 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40',
                    active
                      ? 'font-semibold text-foreground'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{tab.label}</span>
                  {active && (
                    <motion.span
                      layoutId={reduceMotion ? undefined : 'bz-admin-tab-underline'}
                      transition={{ type: 'spring', stiffness: 450, damping: 36 }}
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-2 bottom-0 h-[2px] rounded-t-full bg-primary"
                    />
                  )}
                </button>
              )
            })}
          </nav>

          {/* Zone 3: Minimal native utility actions (no exposed CMS links) */}
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => toggleTheme()}
              aria-pressed={resolvedTheme === 'dark'}
              aria-label="تغییر تم روشن و تاریک"
              title="تغییر تم روشن و تاریک"
              className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              <Sun className="h-4 w-4 rotate-0 scale-100 transition-transform duration-150 dark:-rotate-90 dark:scale-0" />
              <Moon className="absolute h-4 w-4 rotate-90 scale-0 transition-transform duration-150 dark:rotate-0 dark:scale-100" />
            </button>

            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              aria-label="تازه‌سازی اطلاعات"
              title="تازه‌سازی اطلاعات"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              <RefreshCw className={cn('h-4 w-4', refreshing && 'animate-spin')} />
            </button>

            <a
              href="/"
              className="hidden h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-border/70 bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:inline-flex"
            >
              <ExternalLink className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <span>مشاهده سایت</span>
            </a>

            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-expanded={mobileOpen}
              aria-label={mobileOpen ? 'بستن منو' : 'باز کردن منو'}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-background text-foreground transition-colors hover:bg-muted lg:hidden"
            >
              {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Navigation Drawer */}
        <AnimatePresence initial={false}>
          {mobileOpen && (
            <motion.div
              initial={reduceMotion ? false : { height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={reduceMotion ? undefined : { height: 0, opacity: 0 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
              className="overflow-hidden border-t border-border/70 bg-card lg:hidden"
            >
              <div className="mx-auto max-w-7xl space-y-3 px-4 py-4">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {NAV_TABS.map((tab) => {
                    const Icon = tab.icon
                    const active = activeTab === tab.id
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => handleSelectTab(tab.id)}
                        className={cn(
                          'flex h-11 items-center gap-2 rounded-lg border px-3 text-sm font-medium transition-colors',
                          active
                            ? 'border-primary/40 bg-primary/10 font-semibold text-foreground'
                            : 'border-border/60 bg-background text-muted-foreground hover:text-foreground',
                        )}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{tab.label}</span>
                      </button>
                    )
                  })}
                </div>
                <a
                  href="/"
                  className="flex h-10 items-center justify-center gap-2 rounded-lg border border-border/70 bg-background px-3 text-xs font-medium text-foreground"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>مشاهده سایت بوکزی</span>
                </a>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      <main
        className={cn(
          'mx-auto w-full',
          fullWidthContent
            ? 'max-w-[1440px] px-3 py-5 sm:px-6'
            : 'max-w-7xl px-4 py-6 sm:px-6 sm:py-8',
        )}
      >
        {children}
      </main>
    </div>
  )
}
