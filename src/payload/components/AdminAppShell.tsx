'use client'

import React, { useEffect, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  BarChart3,
  BookOpen,
  ChevronDown,
  Database,
  ExternalLink,
  FileText,
  FileUp,
  Image as ImageIcon,
  Menu,
  Moon,
  PenTool,
  Quote,
  RefreshCw,
  Sparkles,
  Sun,
  Users,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useThemeToggle } from '@/hooks/use-theme-toggle'
import { cn } from '@/lib/utils'

export type AdminShellTab = 'stats' | 'library' | 'users' | 'epub' | 'prompts'

const NAV_TABS: Array<{
  id: AdminShellTab
  label: string
  icon: React.ComponentType<{ className?: string }>
}> = [
  { id: 'stats', label: 'آمار', icon: BarChart3 },
  { id: 'library', label: 'کتابخانه', icon: BookOpen },
  { id: 'users', label: 'کاربران', icon: Users },
  { id: 'epub', label: 'EPUB', icon: FileUp },
  { id: 'prompts', label: 'پرامپت‌ها', icon: Sparkles },
]

const COLLECTION_LINKS: Array<{
  href: string
  label: string
  icon: React.ComponentType<{ className?: string }>
}> = [
  { href: '/admin/collections/books', label: 'کتاب‌ها', icon: BookOpen },
  { href: '/admin/collections/authors', label: 'نویسندگان', icon: PenTool },
  { href: '/admin/collections/blogPosts', label: 'مقالات وبلاگ', icon: FileText },
  { href: '/admin/collections/quotes', label: 'نقل‌قول‌ها', icon: Quote },
  { href: '/admin/collections/media', label: 'رسانه و تصاویر', icon: ImageIcon },
  { href: '/admin/collections/users', label: 'کاربران CMS', icon: Users },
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

  // Mark body so Payload's chrome stays hidden only while this shell is mounted.
  useEffect(() => {
    document.body.classList.add('bz-admin-shell-active')
    return () => {
      document.body.classList.remove('bz-admin-shell-active')
    }
  }, [])

  // Keep Payload's data-theme attribute strictly aligned with Tailwind's .dark class.
  useEffect(() => {
    const syncPayloadTheme = () => {
      const isDark = document.documentElement.classList.contains('dark')
      const next = isDark ? 'dark' : 'light'
      if (document.documentElement.getAttribute('data-theme') !== next) {
        document.documentElement.setAttribute('data-theme', next)
      }
    }

    syncPayloadTheme()
    const observer = new MutationObserver(syncPayloadTheme)
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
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
      <header className="mac-glass-header sticky top-0 z-40 border-b border-gold-500/20 dark:border-border/50">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-4 sm:h-[72px] sm:gap-4 sm:px-6">
          {/* Brand */}
          <button
            type="button"
            onClick={() => handleSelectTab('stats')}
            className="flex shrink-0 items-center gap-2.5 rounded-xl py-1 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            <span
              aria-hidden="true"
              className="relative flex h-9 w-9 shrink-0 overflow-hidden rounded-full shadow-md shadow-gold-500/25 ring-2 ring-gold-400/40"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- circular brand icon */}
              <img src="/icons/icon-192.png?v=2" alt="" className="h-full w-full object-cover" />
            </span>
            <span className="flex items-baseline gap-2 whitespace-nowrap">
              <span className="text-lg font-extrabold tracking-tight text-foreground">بوکزی</span>
              <span className="hidden text-xs font-medium text-muted-foreground sm:inline">
                مدیریت
              </span>
            </span>
          </button>

          {/* Desktop Navigation Tabs */}
          <nav
            role="tablist"
            aria-label="بخش‌های پنل مدیریت بوکزی"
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
                    'relative inline-flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                    active
                      ? 'text-gold-600 dark:text-gold-400'
                      : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground',
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{tab.label}</span>
                  {active && (
                    <motion.span
                      layoutId={reduceMotion ? undefined : 'bz-admin-tab-underline'}
                      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-2.5 -bottom-[11px] h-[2.5px] rounded-t-full bg-gradient-to-l from-gold-400 via-gold-500 to-gold-700"
                    />
                  )}
                </button>
              )
            })}
          </nav>

          {/* Utility Actions */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <DropdownMenu dir="rtl">
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className="hidden shrink-0 gap-1.5 whitespace-nowrap rounded-xl border-border/70 bg-card/80 sm:inline-flex"
                >
                  <Database className="h-3.5 w-3.5 text-primary" />
                  <span>مدیریت محتوا</span>
                  <ChevronDown className="h-3.5 w-3.5 opacity-60" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="z-[100040] w-52 rounded-xl border-border/70 bg-popover p-1.5 shadow-lg"
              >
                <DropdownMenuLabel className="px-2.5 py-1.5 text-xs font-semibold text-muted-foreground">
                  کالکشن‌های Payload CMS
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {COLLECTION_LINKS.map((item) => {
                  const Icon = item.icon
                  return (
                    <DropdownMenuItem key={item.href} asChild className="rounded-lg">
                      <a href={item.href} className="flex w-full cursor-pointer items-center gap-2 px-2.5 py-2 text-xs font-medium">
                        <Icon className="h-3.5 w-3.5 text-muted-foreground" />
                        <span>{item.label}</span>
                      </a>
                    </DropdownMenuItem>
                  )
                })}
              </DropdownMenuContent>
            </DropdownMenu>

            <button
              type="button"
              onClick={() => toggleTheme()}
              aria-pressed={resolvedTheme === 'dark'}
              aria-label="تغییر تم روشن/تاریک"
              title="تغییر تم روشن/تاریک"
              className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border/60 bg-card/70 text-muted-foreground transition-colors hover:bg-accent/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              <Sun className="h-4 w-4 rotate-0 scale-100 transition-transform duration-150 dark:-rotate-90 dark:scale-0" />
              <Moon className="absolute h-4 w-4 rotate-90 scale-0 transition-transform duration-150 dark:rotate-0 dark:scale-100" />
            </button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onRefresh}
              disabled={refreshing}
              className="h-9 shrink-0 gap-1.5 whitespace-nowrap rounded-xl border-border/70 bg-card/80 px-2.5 sm:px-3"
              aria-label="تازه‌سازی اطلاعات"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} />
              <span className="hidden md:inline">تازه‌سازی</span>
            </Button>

            <Button
              asChild
              variant="ghost"
              size="sm"
              className="hidden h-9 shrink-0 gap-1.5 whitespace-nowrap rounded-xl text-muted-foreground hover:text-foreground md:inline-flex"
            >
              <a href="/">
                <ExternalLink className="h-3.5 w-3.5" />
                <span>بازگشت به سایت</span>
              </a>
            </Button>

            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-expanded={mobileOpen}
              aria-label={mobileOpen ? 'بستن منو' : 'باز کردن منو'}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border/60 bg-card/70 text-foreground transition-colors hover:bg-accent/70 lg:hidden"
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
              transition={{ duration: 0.2, ease: 'easeOut' }}
              className="overflow-hidden border-t border-border/60 bg-card/95 backdrop-blur-md lg:hidden"
            >
              <div className="mx-auto max-w-7xl space-y-4 px-4 py-4">
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {NAV_TABS.map((tab) => {
                    const Icon = tab.icon
                    const active = activeTab === tab.id
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => handleSelectTab(tab.id)}
                        className={cn(
                          'flex items-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold transition-colors',
                          active
                            ? 'bg-primary/12 text-primary'
                            : 'bg-muted/50 text-foreground hover:bg-muted',
                        )}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{tab.label}</span>
                      </button>
                    )
                  })}
                </div>

                <div className="border-t border-border/60 pt-3">
                  <p className="mb-2 px-1 text-[11px] font-semibold text-muted-foreground">
                    مدیریت محتوا (Payload CMS)
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {COLLECTION_LINKS.map((item) => {
                      const Icon = item.icon
                      return (
                        <a
                          key={item.href}
                          href={item.href}
                          className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-foreground transition-colors hover:bg-muted/70"
                        >
                          <Icon className="h-3.5 w-3.5 text-muted-foreground" />
                          <span>{item.label}</span>
                        </a>
                      )
                    })}
                  </div>
                </div>

                <div className="border-t border-border/60 pt-3">
                  <a
                    href="/"
                    className="flex items-center justify-center gap-2 rounded-xl border border-border/70 bg-background px-3 py-2 text-xs font-semibold text-foreground"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>بازگشت به سایت بوکزی</span>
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
            ? 'max-w-[1440px] px-2 py-4 sm:px-4'
            : 'max-w-7xl px-4 py-6 sm:px-6 sm:py-8',
        )}
      >
        {children}
      </main>
    </div>
  )
}
