'use client'

import React, { useEffect, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  Archive,
  BarChart3,
  BookOpen,
  ExternalLink,
  FileText,
  Menu,
  Moon,
  PenTool,
  Quote,
  Search,
  Settings2,
  Sun,
  Users,
  X,
} from 'lucide-react'
import { useThemeToggle } from '@/hooks/use-theme-toggle'
import { cn } from '@/lib/utils'

export type AdminShellTab = 'stats' | 'books' | 'authors' | 'quotes' | 'blog' | 'users' | 'archive'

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
  { id: 'archive', label: 'آرشیو', icon: Archive },
]

export interface AdminAppShellProps {
  activeTab: AdminShellTab
  onTabChange: (tab: AdminShellTab) => void
  onOpenCommandPalette?: () => void
  onOpenMaintenance?: () => void
  fullWidthContent?: boolean
  children: React.ReactNode
}

export const AdminAppShell: React.FC<AdminAppShellProps> = ({
  activeTab,
  onTabChange,
  onOpenCommandPalette,
  onOpenMaintenance,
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
      <header className="sticky top-0 z-40 border-b border-border/70 bg-card/92 backdrop-blur-md">
        <div className="mx-auto flex h-15 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:gap-8">
          {/* Zone 1: Single-line Brand mark */}
          <button
            type="button"
            onClick={() => handleSelectTab('stats')}
            className="flex shrink-0 items-center gap-2 rounded-lg py-1 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            <span
              aria-hidden="true"
              className="relative flex h-7 w-7 shrink-0 overflow-hidden rounded-full ring-1 ring-border/80"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- tiny 3KB circular brand icon */}
              <img src="/icons/brand-icon.webp" alt="" width={28} height={28} decoding="async" className="h-full w-full object-cover" />
            </span>
            <span className="text-base font-extrabold tracking-tight text-foreground">بوکزی</span>
          </button>

          {/* Zone 2: Clean single-line native section tabs */}
          <nav
            role="tablist"
            aria-label="بخش‌های مدیریت بوکزی"
            className="hidden h-full min-w-0 items-center gap-0.5 lg:flex"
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
                    'relative flex h-full shrink-0 items-center gap-1.5 whitespace-nowrap px-3.5 text-[13px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40',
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
                      transition={{ type: 'spring', stiffness: 460, damping: 38 }}
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-2.5 bottom-0 h-[2px] rounded-t-full bg-primary"
                    />
                  )}
                </button>
              )
            })}
          </nav>

          {/* Zone 3: Calm compact utility actions */}
          <div className="flex shrink-0 items-center gap-1.5">
            {onOpenCommandPalette && (
              <button
                type="button"
                onClick={onOpenCommandPalette}
                aria-label="جستجو و دستور سریع"
                title="جستجو و دستور سریع (Ctrl+K)"
                className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg border border-border/70 bg-background px-2.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                <Search className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">جستجو</span>
                <kbd className="hidden rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground md:inline-block">
                  ⌘K
                </kbd>
              </button>
            )}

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

            {onOpenMaintenance && (
              <button
                type="button"
                onClick={onOpenMaintenance}
                aria-label="ابزارهای سیستم و خروجی CSV"
                title="ابزارهای سیستم و خروجی CSV"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                <Settings2 className="h-4 w-4" />
              </button>
            )}

            <a
              href="/"
              title="مشاهده سایت بوکزی"
              aria-label="مشاهده سایت بوکزی"
              className="hidden h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-border/70 bg-background px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 md:inline-flex"
            >
              <ExternalLink className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <span>سایت</span>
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
                <div className="grid grid-cols-2 gap-2">
                  {onOpenMaintenance && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileOpen(false)
                        onOpenMaintenance()
                      }}
                      className="flex h-10 items-center justify-center gap-2 rounded-lg border border-border/70 bg-background px-3 text-xs font-medium text-foreground"
                    >
                      <Settings2 className="h-3.5 w-3.5" />
                      <span>ابزارهای سیستم</span>
                    </button>
                  )}
                  <a
                    href="/"
                    className="flex h-10 items-center justify-center gap-2 rounded-lg border border-border/70 bg-background px-3 text-xs font-medium text-foreground"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>مشاهده سایت</span>
                  </a>
                </div>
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
