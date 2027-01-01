'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Download,
  FileText,
  PenTool,
  Plus,
  Quote,
  RefreshCw,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  banUser,
  deleteUser,
  fetchStats,
  searchUsers,
  unbanUser,
  updateUserRole,
  type DashboardStats,
  type ManagedUser,
} from './actions'
import {
  listAuthorsAdminAction,
  listBlogPostsAdminAction,
  listBooksAdminAction,
  listQuotesAdminAction,
} from './cms-crud-actions'
import type {
  AdminAuthorRecord,
  AdminBlogPostRecord,
  AdminBookRecord,
  AdminQuoteRecord,
} from './admin-types'
import { AdminAppShell, type AdminShellTab } from './AdminAppShell'
import { AdminArchiveManager } from './AdminArchiveManager'
import { AdminAuthorsManager } from './AdminAuthorsManager'
import { AdminBlogManager } from './AdminBlogManager'
import { AdminBooksManager, type BooksManagerView } from './AdminBooksManager'
import { AdminCommandPalette } from './AdminCommandPalette'
import { AdminMaintenanceDialog } from './AdminMaintenanceDialog'
import { AdminQuotesManager } from './AdminQuotesManager'
import { useThemeToggle } from '@/hooks/use-theme-toggle'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { SearchableSelect } from './SearchableSelect'
import { buildAdminTriageQueue, downloadCsvFile, type TriageItem } from '@/lib/admin-automation'
import {
  filterManagedUsers,
  formatFaNumber,
  formatReadingDurationFa,
  type UserSegmentFilter,
} from '@/lib/admin-helpers'
import { cn } from '@/lib/utils'

interface DashboardClientProps {
  initialStats: DashboardStats
  initialUsers: ManagedUser[]
  initialBooks: AdminBookRecord[]
  initialAuthors: AdminAuthorRecord[]
  initialQuotes: AdminQuoteRecord[]
  initialBlogPosts: AdminBlogPostRecord[]
  currentAdminRole: 'owner' | 'admin' | 'editor'
}

type DashboardTab = AdminShellTab
type UserSortKey = 'newest' | 'xp' | 'minutes' | 'level'

function normalizeRouteState(
  rawTab: string | null,
  rawView: string | null,
  rawBook: string | null,
): {
  tab: DashboardTab
  booksView: BooksManagerView
  bookSlug: string
} {
  const validBooksView: BooksManagerView =
    rawView === 'wizard' || rawView === 'epub' || rawView === 'reader' || rawView === 'list'
      ? rawView
      : 'list'
  const bookSlug = rawBook?.trim() || ''

  if (
    rawTab === 'authors' ||
    rawTab === 'quotes' ||
    rawTab === 'blog' ||
    rawTab === 'users' ||
    rawTab === 'archive' ||
    rawTab === 'books'
  ) {
    return {
      tab: rawTab,
      booksView: rawTab === 'books' ? validBooksView : 'list',
      bookSlug: rawTab === 'books' ? bookSlug : '',
    }
  }
  if (rawTab === 'epub') return { tab: 'books', booksView: 'epub', bookSlug }
  if (rawTab === 'library' || rawTab === 'prompts' || rawTab === 'import' || rawTab === 'studio') {
    return { tab: 'books', booksView: 'list', bookSlug }
  }
  return { tab: 'stats', booksView: 'list', bookSlug: '' }
}

function getInitials(name: string | null, email: string | null): string {
  const source = (name || email || 'ک').trim()
  const parts = source.split(/\s+/).filter(Boolean)
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
  return source.slice(0, 2).toUpperCase()
}

const ROLE_LABELS: Record<string, string> = {
  OWNER: 'مالک',
  ADMIN: 'مدیر',
  USER: 'کاربر',
}

function MetricTile({
  label,
  value,
  sub,
  onClick,
}: {
  label: string
  value: string
  sub?: string
  onClick?: () => void
}) {
  const content = (
    <>
      <div className="text-xs font-medium text-muted-foreground">{label}</div>
      <div className="mt-2.5 text-2xl font-extrabold leading-none tracking-tight text-foreground bz-tabular">
        {value}
      </div>
      {sub && (
        <div className="mt-2 text-[11px] text-muted-foreground bz-tabular">{sub}</div>
      )}
    </>
  )
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="rounded-xl border border-border/70 bg-card p-5 text-start transition-colors hover:border-primary/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
      >
        {content}
      </button>
    )
  }
  return (
    <div className="rounded-xl border border-border/70 bg-card p-5 text-start">
      {content}
    </div>
  )
}

export const DashboardClient: React.FC<DashboardClientProps> = ({
  initialStats,
  initialUsers,
  initialBooks,
  initialAuthors,
  initialQuotes,
  initialBlogPosts,
  currentAdminRole,
}) => {
  const router = useRouter()
  const searchParams = useSearchParams()
  const reduceMotion = useReducedMotion()
  const { resolvedTheme, toggleTheme } = useThemeToggle()

  const initialRoute = normalizeRouteState(
    searchParams?.get('tab') || null,
    searchParams?.get('view') || null,
    searchParams?.get('book') || null,
  )
  const [activeTab, setActiveTab] = useState<DashboardTab>(initialRoute.tab)
  const [booksView, setBooksView] = useState<BooksManagerView>(initialRoute.booksView)
  const [activeBookSlug, setActiveBookSlug] = useState<string>(initialRoute.bookSlug)
  const [focusRecordId, setFocusRecordId] = useState<string | null>(null)
  const [fullWidthReader, setFullWidthReader] = useState(false)
  const [commandOpen, setCommandOpen] = useState(false)
  const [maintenanceOpen, setMaintenanceOpen] = useState(false)
  const [triageFilter, setTriageFilter] = useState<'all' | 'high' | 'content'>('all')

  const [stats, setStats] = useState<DashboardStats>(initialStats)
  const [users, setUsers] = useState<ManagedUser[]>(initialUsers)
  const [books, setBooks] = useState<AdminBookRecord[]>(initialBooks)
  const [authors, setAuthors] = useState<AdminAuthorRecord[]>(initialAuthors)
  const [quotes, setQuotes] = useState<AdminQuoteRecord[]>(initialQuotes)
  const [blogPosts, setBlogPosts] = useState<AdminBlogPostRecord[]>(initialBlogPosts)
  const [refreshing, setRefreshing] = useState(false)

  // Users filters & modals
  const [userSegment, setUserSegment] = useState<UserSegmentFilter>('all')
  const [userQuery, setUserQuery] = useState('')
  const [userSort, setUserSort] = useState<UserSortKey>('newest')
  const [selectedUser, setSelectedUser] = useState<ManagedUser | null>(null)
  const [banTarget, setBanTarget] = useState<ManagedUser | null>(null)
  const [banReason, setBanReason] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<ManagedUser | null>(null)
  const [actionBusyId, setActionBusyId] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const notify = useCallback((type: 'success' | 'error', text: string) => {
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current)
    setNotice({ type, text })
    if (type === 'success') {
      noticeTimerRef.current = setTimeout(() => {
        setNotice((curr) => (curr?.type === 'success' && curr.text === text ? null : curr))
      }, 4500)
    }
  }, [])

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current)
    }
  }, [])

  // Global Ctrl+K / Cmd+K shortcut for Command Palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setCommandOpen((prev) => !prev)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  // Sync URL query params into local view state when browser history changes
  useEffect(() => {
    const next = normalizeRouteState(
      searchParams?.get('tab') || null,
      searchParams?.get('view') || null,
      searchParams?.get('book') || null,
    )
    setActiveTab(next.tab)
    if (next.tab === 'books') {
      setBooksView(next.booksView)
      if (next.bookSlug) setActiveBookSlug(next.bookSlug)
    }
  }, [searchParams])

  const pushRouteUrl = useCallback(
    (tab: DashboardTab, view?: BooksManagerView, bookSlug?: string) => {
      const params = new URLSearchParams()
      params.set('tab', tab)
      if (tab === 'books') {
        if (view && view !== 'list') params.set('view', view)
        if (bookSlug && (view === 'epub' || view === 'reader' || view === 'wizard')) {
          params.set('book', bookSlug)
        }
      }
      router.replace(`/admin?${params.toString()}`, { scroll: false })
    },
    [router],
  )

  const navigate = useCallback(
    (
      next: DashboardTab,
      options?: { booksView?: BooksManagerView; bookSlug?: string; recordId?: string },
    ) => {
      setActiveTab(next)
      if (next !== 'books') {
        setFullWidthReader(false)
      }
      const nextBooksView = next === 'books' ? options?.booksView || 'list' : 'list'
      const nextBookSlug = options?.bookSlug ?? (next === 'books' ? activeBookSlug : '')
      if (next === 'books') {
        setBooksView(nextBooksView)
        if (options?.bookSlug !== undefined) setActiveBookSlug(options.bookSlug)
      }
      setFocusRecordId(options?.recordId || null)
      pushRouteUrl(next, nextBooksView, nextBookSlug)
    },
    [activeBookSlug, pushRouteUrl],
  )

  const handleBooksRouteChange = useCallback(
    (view: BooksManagerView, bookSlug?: string) => {
      setBooksView(view)
      if (bookSlug !== undefined) setActiveBookSlug(bookSlug)
      pushRouteUrl('books', view, bookSlug ?? activeBookSlug)
    },
    [activeBookSlug, pushRouteUrl],
  )

  const handleRefreshAll = useCallback(async () => {
    setRefreshing(true)
    try {
      const [nextStats, nextUsers, nextBooks, nextAuthors, nextQuotes, nextPosts] =
        await Promise.all([
          fetchStats(),
          searchUsers(''),
          listBooksAdminAction(),
          listAuthorsAdminAction(),
          listQuotesAdminAction(),
          listBlogPostsAdminAction(),
        ])
      setStats(nextStats)
      setUsers(nextUsers)
      setBooks(nextBooks)
      setAuthors(nextAuthors)
      setQuotes(nextQuotes)
      setBlogPosts(nextPosts)
      notify('success', 'اطلاعات پیشخوان به‌روزرسانی شد.')
    } catch (err: any) {
      notify('error', err?.message || 'خطا در به‌روزرسانی اطلاعات.')
    } finally {
      setRefreshing(false)
    }
  }, [notify])

  const filteredUsers = useMemo(() => {
    const base = filterManagedUsers(users, userSegment, userQuery)
    const copy = [...base]
    if (userSort === 'xp') copy.sort((a, b) => b.stats.xp - a.stats.xp)
    else if (userSort === 'minutes')
      copy.sort((a, b) => b.stats.totalMinutesRead - a.stats.totalMinutesRead)
    else if (userSort === 'level') copy.sort((a, b) => b.stats.level - a.stats.level)
    else copy.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    return copy
  }, [users, userSegment, userQuery, userSort])

  const triageQueue = useMemo(
    () => buildAdminTriageQueue({ books, authors, quotes, posts: blogPosts }),
    [authors, blogPosts, books, quotes],
  )

  const visibleTriage = useMemo(() => {
    const filtered =
      triageFilter === 'high'
        ? triageQueue.filter((item) => item.priority === 'high')
        : triageFilter === 'content'
          ? triageQueue.filter(
              (item) =>
                item.category === 'author-bio' ||
                item.category === 'blog-draft' ||
                item.category === 'quote-inactive',
            )
          : triageQueue
    return filtered.slice(0, 8)
  }, [triageFilter, triageQueue])

  const levelDistribution = useMemo(() => {
    const levels = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2']
    return levels.map((lvl) => ({
      level: lvl,
      books: books.filter((b) => (b.level || '').toUpperCase() === lvl).length,
    }))
  }, [books])

  const engagementChart = useMemo(
    () => [
      { label: 'کاربران کل', value: stats.totalUsers },
      { label: 'کاربران فعال', value: stats.activeUsers },
      { label: 'جلسات مطالعه', value: stats.totalReadingSessions },
      { label: 'دانلودها', value: stats.totalDownloads },
    ],
    [stats],
  )

  const handleOpenTriageItem = (item: TriageItem) => {
    navigate(item.targetTab, {
      booksView: item.booksView,
      bookSlug: item.bookSlug,
      recordId: item.recordId,
    })
  }

  const handleRoleChange = async (userId: string, role: string) => {
    setActionBusyId(userId)
    setNotice(null)
    try {
      await updateUserRole(userId, role)
      setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, role } : u)))
      notify('success', 'نقش کاربر با موفقیت تغییر کرد.')
    } catch (err: any) {
      notify('error', err?.message || 'تغییر نقش کاربر ناموفق بود.')
    } finally {
      setActionBusyId(null)
    }
  }

  const handleConfirmBan = async () => {
    if (!banTarget) return
    setActionBusyId(banTarget.id)
    setNotice(null)
    try {
      const reasonText = banReason.trim() || 'مسدودشده توسط مدیر'
      await banUser(banTarget.id, reasonText)
      setUsers((prev) =>
        prev.map((u) => (u.id === banTarget.id ? { ...u, banned: true, banReason: reasonText } : u)),
      )
      notify('success', 'حساب کاربر مسدود شد.')
      setBanTarget(null)
      setBanReason('')
    } catch (err: any) {
      notify('error', err?.message || 'خطا در مسدودسازی کاربر.')
    } finally {
      setActionBusyId(null)
    }
  }

  const handleUnban = async (user: ManagedUser) => {
    setActionBusyId(user.id)
    setNotice(null)
    try {
      await unbanUser(user.id)
      setUsers((prev) =>
        prev.map((u) => (u.id === user.id ? { ...u, banned: false, banReason: null } : u)),
      )
      notify('success', 'مسدودیت کاربر برداشته شد.')
    } catch (err: any) {
      notify('error', err?.message || 'خطا در رفع مسدودیت کاربر.')
    } finally {
      setActionBusyId(null)
    }
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    setActionBusyId(deleteTarget.id)
    setNotice(null)
    try {
      await deleteUser(deleteTarget.id)
      setUsers((prev) => prev.filter((u) => u.id !== deleteTarget.id))
      notify('success', 'حساب کاربر حذف شد.')
      setDeleteTarget(null)
    } catch (err: any) {
      notify('error', err?.message || 'خطا در حذف کاربر.')
    } finally {
      setActionBusyId(null)
    }
  }

  const handleExportUsersCsv = () => {
    downloadCsvFile(
      'bookzi-users.csv',
      ['name', 'username', 'email', 'role', 'status', 'level', 'xp', 'minutesRead'],
      filteredUsers.map((u) => [
        u.name || '',
        u.username || '',
        u.email || '',
        u.role,
        u.banned ? 'banned' : 'active',
        u.stats.level,
        u.stats.xp,
        u.stats.totalMinutesRead,
      ]),
    )
    notify('success', 'فایل CSV کاربران دانلود شد.')
  }

  const isOwner = currentAdminRole === 'owner'
  const publishedBooksCount = useMemo(
    () => books.filter((b) => b.isPublished).length,
    [books],
  )
  const draftBooksCount = books.length - publishedBooksCount
  const bannedUsersCount = useMemo(
    () => users.filter((u) => u.banned).length,
    [users],
  )
  const highPriorityCount = useMemo(
    () => triageQueue.filter((item) => item.priority === 'high').length,
    [triageQueue],
  )

  const tooltipStyle: React.CSSProperties = {
    backgroundColor: 'hsl(var(--popover))',
    border: '1px solid hsl(var(--border))',
    borderRadius: '10px',
    color: 'hsl(var(--popover-foreground))',
    fontSize: '12px',
    direction: 'rtl',
  }

  const roleLabelFa =
    currentAdminRole === 'owner'
      ? 'مالک اصلی'
      : currentAdminRole === 'admin'
        ? 'مدیر ارشد'
        : 'ویرایشگر'

  const triageCategoryIcon = (cat: TriageItem['category']) => {
    if (cat === 'author-bio') return PenTool
    if (cat === 'blog-draft') return FileText
    if (cat === 'quote-inactive') return Quote
    return BookOpen
  }

  return (
    <AdminAppShell
      activeTab={activeTab}
      onTabChange={(tab) => navigate(tab)}
      onOpenCommandPalette={() => setCommandOpen(true)}
      onOpenMaintenance={() => setMaintenanceOpen(true)}
      fullWidthContent={activeTab === 'books' && fullWidthReader}
    >
      <div className="space-y-6 pb-10">
        {/* Inline Feedback Notice */}
        <AnimatePresence initial={false}>
          {notice && (
            <motion.div
              initial={reduceMotion ? false : { opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? undefined : { opacity: 0, y: -6 }}
              transition={{ duration: 0.16 }}
            >
              <Alert
                variant={notice.type === 'error' ? 'destructive' : 'default'}
                className={cn(
                  'flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5',
                  notice.type === 'success'
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-foreground'
                    : 'border-destructive/40 bg-destructive/10 text-foreground',
                )}
              >
                <div className="flex items-center gap-2">
                  {notice.type === 'success' ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <AlertCircle className="h-4 w-4 shrink-0 text-destructive" />
                  )}
                  <AlertDescription className="text-xs font-medium text-foreground">
                    {notice.text}
                  </AlertDescription>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => setNotice(null)}
                  aria-label="بستن اعلان"
                  className="h-7 w-7 shrink-0 rounded-lg text-muted-foreground hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </Button>
              </Alert>
            </motion.div>
          )}
        </AnimatePresence>

        {/* TAB 1: STATS & SMART OVERVIEW */}
        {activeTab === 'stats' && (
          <div className="space-y-6">
            {/* Clean Editorial Header */}
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="text-2xl font-extrabold tracking-tight text-foreground">
                  پیشخوان مدیریت
                </h1>
                <p className="mt-1 text-xs text-muted-foreground bz-tabular">
                  {formatFaNumber(books.length)} کتاب · {formatFaNumber(authors.length)} نویسنده ·{' '}
                  {formatFaNumber(quotes.length)} نقل‌قول · {formatFaNumber(blogPosts.length)}{' '}
                  مقاله · {roleLabelFa}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleRefreshAll()}
                  disabled={refreshing}
                  className="h-9 gap-1.5 rounded-lg text-xs"
                >
                  <RefreshCw className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} />
                  <span>تازه‌سازی</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => navigate('books', { booksView: 'wizard' })}
                  className="h-9 gap-1.5 rounded-lg px-4 text-xs font-semibold"
                >
                  <Plus className="h-4 w-4" />
                  <span>ورود کتاب جدید</span>
                </Button>
              </div>
            </div>

            {/* Calm Flat KPI Row (single elevation, tabular numerals) */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <MetricTile
                label="کاربران کل"
                value={formatFaNumber(stats.totalUsers)}
                sub={`${formatFaNumber(stats.activeUsers)} فعال · ${formatFaNumber(bannedUsersCount)} مسدود`}
                onClick={() => navigate('users')}
              />
              <MetricTile
                label="صفحات خوانده‌شده"
                value={formatFaNumber(stats.totalPagesRead)}
                sub={`میانگین ${formatFaNumber(stats.averagePagesPerUser)} به ازای هر کاربر`}
              />
              <MetricTile
                label="زمان کل مطالعه"
                value={formatReadingDurationFa(stats.totalMinutesRead)}
                sub={`${formatFaNumber(stats.totalReadingSessions)} جلسه · ${formatFaNumber(stats.totalDownloads)} دانلود`}
              />
              <MetricTile
                label="کتاب‌های کتابخانه"
                value={formatFaNumber(books.length)}
                sub={`${formatFaNumber(publishedBooksCount)} منتشر شده · ${formatFaNumber(draftBooksCount)} پیش‌نویس`}
                onClick={() => navigate('books')}
              />
            </div>

            {/* Smart Action Queue — Zero fake metrics, 100% live records needing attention */}
            <section className="overflow-hidden rounded-xl border border-border/70 bg-card">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 px-5 py-3.5">
                <div>
                  <h2 className="text-sm font-bold text-foreground">
                    اقدام‌های پیشنهادی
                  </h2>
                  <p className="mt-0.5 text-[11px] text-muted-foreground bz-tabular">
                    {triageQueue.length === 0
                      ? 'همه کتاب‌ها، نویسندگان و مقالات کامل و مرتب هستند.'
                      : `${formatFaNumber(triageQueue.length)} مورد نیازمند بررسی${highPriorityCount > 0 ? ` · ${formatFaNumber(highPriorityCount)} اولویت بالا` : ''}${stats.openTickets > 0 ? ` · ${formatFaNumber(stats.openTickets)} تیکت باز` : ''}`}
                  </p>
                </div>

                {triageQueue.length > 0 && (
                  <div className="inline-flex rounded-lg border border-border/60 bg-muted/40 p-0.5 text-[11px]">
                    {(
                      [
                        { id: 'all', label: 'همه' },
                        { id: 'high', label: 'اولویت بالا' },
                        { id: 'content', label: 'نویسنده و محتوا' },
                      ] as const
                    ).map((seg) => (
                      <button
                        key={seg.id}
                        type="button"
                        onClick={() => setTriageFilter(seg.id)}
                        className={cn(
                          'rounded-md px-2.5 py-1 font-medium whitespace-nowrap transition-colors',
                          triageFilter === seg.id
                            ? 'bg-card font-semibold text-foreground shadow-sm'
                            : 'text-muted-foreground hover:text-foreground',
                        )}
                      >
                        {seg.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {visibleTriage.length === 0 ? (
                <div className="flex items-center justify-center gap-2 px-5 py-8 text-xs text-muted-foreground">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  <span>
                    {triageQueue.length === 0
                      ? 'صف بررسی خالی است — می‌توانید کتاب یا مقاله جدید اضافه کنید.'
                      : 'موردی در این فیلتر وجود ندارد.'}
                  </span>
                </div>
              ) : (
                <div className="divide-y divide-border/50">
                  {visibleTriage.map((item) => {
                    const Icon = triageCategoryIcon(item.category)
                    return (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 transition-colors hover:bg-muted/25"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-foreground">
                              {item.title}
                            </p>
                            <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                              {item.subtitle}
                            </p>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-3">
                          {item.priority === 'high' && (
                            <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                              مهم
                            </span>
                          )}
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => handleOpenTriageItem(item)}
                            className="h-8 gap-1 rounded-lg px-3 text-[11px] font-medium"
                          >
                            <span>{item.actionLabel}</span>
                            <ArrowLeft className="h-3 w-3" />
                          </Button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </section>

            {/* Charts Row */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Card className="rounded-xl border-border/70 bg-card shadow-none">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-bold text-foreground">
                    خلاصه تعامل کاربران
                  </CardTitle>
                  <CardDescription className="text-xs text-muted-foreground">
                    مقایسه کاربران کل، فعال، جلسات مطالعه و دانلودها
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="h-60 w-full" dir="ltr">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={engagementChart}
                        margin={{ top: 8, right: 12, left: -12, bottom: 4 }}
                      >
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke="hsl(var(--border))"
                          vertical={false}
                        />
                        <XAxis
                          dataKey="label"
                          tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 11 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          allowDecimals={false}
                          tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 11 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          contentStyle={tooltipStyle}
                          cursor={{ fill: 'hsl(var(--muted) / 0.45)' }}
                        />
                        <Bar
                          dataKey="value"
                          name="تعداد"
                          fill="hsl(var(--primary))"
                          radius={[6, 6, 0, 0]}
                          maxBarSize={48}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </CardContent>
              </Card>

              <Card className="rounded-xl border-border/70 bg-card shadow-none">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-bold text-foreground">
                    توزیع سطح کتاب‌ها (CEFR)
                  </CardTitle>
                  <CardDescription className="text-xs text-muted-foreground">
                    تعداد کتاب‌های ثبت‌شده به تفکیک سطح زبان
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="h-60 w-full" dir="ltr">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={levelDistribution}
                        margin={{ top: 8, right: 12, left: -12, bottom: 4 }}
                      >
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke="hsl(var(--border))"
                          vertical={false}
                        />
                        <XAxis
                          dataKey="level"
                          tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 11 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          allowDecimals={false}
                          tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 11 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          contentStyle={tooltipStyle}
                          cursor={{ fill: 'hsl(var(--muted) / 0.45)' }}
                        />
                        <Bar
                          dataKey="books"
                          name="کتاب‌ها"
                          fill="hsl(var(--chart-2, 35 65% 48%))"
                          radius={[6, 6, 0, 0]}
                          maxBarSize={44}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        )}

        {/* TAB 2: BOOKS */}
        {activeTab === 'books' && (
          <AdminBooksManager
            books={books}
            authors={authors}
            initialView={booksView}
            initialBookSlug={activeBookSlug}
            onRouteChange={handleBooksRouteChange}
            onBooksChange={setBooks}
            onAuthorsChange={setAuthors}
            onNotify={notify}
            onFullWidthChange={setFullWidthReader}
          />
        )}

        {/* TAB 3: AUTHORS */}
        {activeTab === 'authors' && (
          <AdminAuthorsManager
            authors={authors}
            books={books}
            initialEditId={focusRecordId}
            onClearFocusId={() => setFocusRecordId(null)}
            onAuthorsChange={setAuthors}
            onNotify={notify}
          />
        )}

        {/* TAB 4: QUOTES */}
        {activeTab === 'quotes' && (
          <AdminQuotesManager
            quotes={quotes}
            books={books}
            initialEditId={focusRecordId}
            onClearFocusId={() => setFocusRecordId(null)}
            onQuotesChange={setQuotes}
            onNotify={notify}
          />
        )}

        {/* TAB 5: BLOG POSTS */}
        {activeTab === 'blog' && (
          <AdminBlogManager
            posts={blogPosts}
            books={books}
            initialEditId={focusRecordId}
            onClearFocusId={() => setFocusRecordId(null)}
            onPostsChange={setBlogPosts}
            onNotify={notify}
          />
        )}

        {/* TAB 7: ARCHIVE (soft-deleted content) */}
        {activeTab === 'archive' && (
          <AdminArchiveManager
            onDataChanged={handleRefreshAll}
            onNotify={notify}
          />
        )}

        {/* TAB 6: USERS MANAGEMENT */}
        {activeTab === 'users' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="text-2xl font-extrabold tracking-tight text-foreground">
                  کاربران
                </h1>
                <p className="mt-1 text-xs text-muted-foreground bz-tabular">
                  {formatFaNumber(filteredUsers.length)} از {formatFaNumber(users.length)} حساب
                  کاربری · {formatFaNumber(bannedUsersCount)} مسدود
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleExportUsersCsv}
                className="h-9 gap-1.5 rounded-lg text-xs"
              >
                <Download className="h-3.5 w-3.5" />
                <span>خروجی CSV</span>
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  type="search"
                  value={userQuery}
                  onChange={(e) => setUserQuery(e.target.value)}
                  placeholder="جستجوی نام، ایمیل یا نام کاربری..."
                  aria-label="جستجوی کاربران"
                  className="h-10 rounded-lg ps-9 text-xs"
                />
              </div>

              <Tabs
                value={userSegment}
                onValueChange={(v) => setUserSegment(v as UserSegmentFilter)}
                className="w-auto"
              >
                <TabsList className="h-10 rounded-lg border border-border/70 bg-muted/40 p-1">
                  <TabsTrigger value="all" className="rounded-md px-3 text-xs font-medium">
                    همه
                  </TabsTrigger>
                  <TabsTrigger value="active" className="rounded-md px-3 text-xs font-medium">
                    فعال
                  </TabsTrigger>
                  <TabsTrigger value="banned" className="rounded-md px-3 text-xs font-medium">
                    مسدود
                  </TabsTrigger>
                  <TabsTrigger value="staff" className="rounded-md px-3 text-xs font-medium">
                    مدیران
                  </TabsTrigger>
                </TabsList>
              </Tabs>

              <SearchableSelect
                value={userSort}
                onValueChange={(v) => setUserSort(v as UserSortKey)}
                options={[
                  { value: 'newest', label: 'جدیدترین', keywords: 'newest جدید' },
                  { value: 'xp', label: 'بیشترین XP', keywords: 'xp امتیاز' },
                  { value: 'minutes', label: 'بیشترین مطالعه', keywords: 'minutes زمان مطالعه' },
                  { value: 'level', label: 'بالاترین سطح', keywords: 'level سطح' },
                ]}
                placeholder="مرتب‌سازی..."
                searchPlaceholder="جستجو..."
                ariaLabel="مرتب‌سازی کاربران"
                className="h-10 w-[160px] text-xs"
              />
            </div>

            <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[780px] border-collapse text-start text-xs">
                  <thead>
                    <tr className="border-b border-border/60 bg-muted/40 text-muted-foreground">
                      <th className="px-5 py-3 text-start font-semibold">کاربر</th>
                      <th className="px-4 py-3 text-start font-semibold">نقش</th>
                      <th className="px-4 py-3 text-start font-semibold">پیشرفت مطالعه</th>
                      <th className="px-4 py-3 text-start font-semibold">وضعیت</th>
                      <th className="px-5 py-3 text-end font-semibold">عملیات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {filteredUsers.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-4 py-14 text-center text-xs text-muted-foreground"
                        >
                          کاربری با این فیلتر یافت نشد.
                        </td>
                      </tr>
                    ) : (
                      filteredUsers.map((user) => (
                        <tr
                          key={user.id}
                          className="transition-colors hover:bg-muted/25"
                        >
                          <td className="px-5 py-3">
                            <div className="flex items-center gap-3">
                              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-gold-700 to-gold-900 text-[11px] font-bold text-gold-50">
                                {getInitials(user.name, user.email)}
                              </span>
                              <div className="min-w-0">
                                <p className="truncate font-semibold text-foreground">
                                  {user.name || user.username || 'کاربر بدون نام'}
                                </p>
                                <p
                                  className="truncate text-[11px] text-muted-foreground"
                                  dir="ltr"
                                >
                                  {user.email || user.username || '—'}
                                </p>
                              </div>
                            </div>
                          </td>

                          <td className="px-4 py-3">
                            {isOwner ? (
                              <SearchableSelect
                                value={user.role}
                                disabled={actionBusyId === user.id}
                                onValueChange={(role) => void handleRoleChange(user.id, role)}
                                options={[
                                  { value: 'USER', label: 'کاربر', keywords: 'user کاربر' },
                                  { value: 'ADMIN', label: 'مدیر', keywords: 'admin مدیر' },
                                  { value: 'OWNER', label: 'مالک', keywords: 'owner مالک' },
                                ]}
                                searchPlaceholder="جستجوی نقش..."
                                ariaLabel={`نقش کاربر ${user.name || user.email || ''}`}
                                className="h-8 w-[112px] text-[11px] font-medium"
                              />
                            ) : (
                              <span className="font-medium text-muted-foreground">
                                {ROLE_LABELS[user.role] || 'کاربر'}
                              </span>
                            )}
                          </td>

                          <td className="px-4 py-3 text-muted-foreground bz-tabular">
                            سطح {formatFaNumber(user.stats.level)} ·{' '}
                            {formatFaNumber(user.stats.xp)} XP ·{' '}
                            {formatReadingDurationFa(user.stats.totalMinutesRead)}
                          </td>

                          <td className="px-4 py-3">
                            <span
                              className={cn(
                                'font-medium',
                                user.banned
                                  ? 'text-destructive'
                                  : 'text-emerald-700 dark:text-emerald-400',
                              )}
                            >
                              {user.banned ? 'مسدود' : 'فعال'}
                            </span>
                          </td>

                          <td className="px-5 py-3">
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setSelectedUser(user)}
                                className="h-8 rounded-lg px-2.5 text-[11px]"
                              >
                                جزئیات
                              </Button>

                              {user.banned ? (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  disabled={actionBusyId === user.id}
                                  onClick={() => void handleUnban(user)}
                                  className="h-8 rounded-lg px-2.5 text-[11px] text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-400"
                                >
                                  رفع مسدودیت
                                </Button>
                              ) : (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  disabled={actionBusyId === user.id || user.role === 'OWNER'}
                                  onClick={() => {
                                    setBanTarget(user)
                                    setBanReason('')
                                  }}
                                  className="h-8 rounded-lg px-2.5 text-[11px] text-destructive hover:bg-destructive/10 hover:text-destructive"
                                >
                                  مسدودسازی
                                </Button>
                              )}

                              {isOwner && user.role !== 'OWNER' && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  disabled={actionBusyId === user.id}
                                  onClick={() => setDeleteTarget(user)}
                                  title="حذف حساب کاربر"
                                  aria-label={`حذف کاربر ${user.name || user.email || ''}`}
                                  className="h-8 w-8 rounded-lg text-destructive hover:bg-destructive/10 hover:text-destructive"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Global Ctrl+K Command Palette */}
      <AdminCommandPalette
        open={commandOpen}
        onOpenChange={setCommandOpen}
        books={books}
        authors={authors}
        quotes={quotes}
        posts={blogPosts}
        users={users}
        isDark={resolvedTheme === 'dark'}
        onToggleTheme={() => toggleTheme()}
        onRefreshAll={() => void handleRefreshAll()}
        onOpenMaintenance={() => setMaintenanceOpen(true)}
        onNavigate={navigate}
      />

      {/* System Maintenance & CSV Export Dialog */}
      <AdminMaintenanceDialog
        open={maintenanceOpen}
        onOpenChange={setMaintenanceOpen}
        books={books}
        authors={authors}
        quotes={quotes}
        posts={blogPosts}
        users={users}
        onDataChanged={handleRefreshAll}
      />

      {/* USER DETAILS DIALOG */}
      <Dialog
        open={Boolean(selectedUser)}
        onOpenChange={(open) => {
          if (!open) setSelectedUser(null)
        }}
      >
        <DialogContent
          dir="rtl"
          className="rounded-2xl border-border/70 bg-card sm:max-w-lg"
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-3 text-base font-bold">
              {selectedUser && (
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-gold-700 to-gold-900 text-xs font-bold text-gold-50">
                  {getInitials(selectedUser.name, selectedUser.email)}
                </span>
              )}
              <span>{selectedUser?.name || selectedUser?.username || 'جزئیات کاربر'}</span>
            </DialogTitle>
            <DialogDescription dir="ltr" className="text-start text-xs">
              {selectedUser?.email || 'بدون ایمیل'}
            </DialogDescription>
          </DialogHeader>

          {selectedUser && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-xs">
                {[
                  { label: 'جلسات مطالعه', value: formatFaNumber(selectedUser.stats.sessionsCount) },
                  {
                    label: 'کتاب‌های تکمیل‌شده',
                    value: formatFaNumber(selectedUser.stats.booksCompleted),
                  },
                  {
                    label: 'زمان مطالعه',
                    value: formatReadingDurationFa(selectedUser.stats.totalMinutesRead),
                  },
                  {
                    label: 'واژگان ذخیره‌شده',
                    value: formatFaNumber(selectedUser.stats.vocabulariesCount),
                  },
                  {
                    label: 'رشته مطالعه (روز)',
                    value: formatFaNumber(selectedUser.stats.streakDays),
                  },
                  { label: 'دستاوردها', value: formatFaNumber(selectedUser.stats.achievementsCount) },
                ].map((row) => (
                  <div
                    key={row.label}
                    className="rounded-xl border border-border/60 bg-muted/35 p-3"
                  >
                    <span className="block text-[11px] text-muted-foreground">{row.label}</span>
                    <span className="mt-1 block text-sm font-bold text-foreground bz-tabular">
                      {row.value}
                    </span>
                  </div>
                ))}
              </div>
              {selectedUser.banned && selectedUser.banReason && (
                <Alert variant="destructive" className="rounded-xl border-destructive/40 bg-destructive/10">
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription className="text-xs">
                    علت مسدودسازی: {selectedUser.banReason}
                  </AlertDescription>
                </Alert>
              )}
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setSelectedUser(null)}
              className="rounded-lg"
            >
              بستن
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* BAN DIALOG */}
      <Dialog
        open={Boolean(banTarget)}
        onOpenChange={(open) => {
          if (!open) setBanTarget(null)
        }}
      >
        <DialogContent
          dir="rtl"
          className="rounded-2xl border-border/70 bg-card sm:max-w-md"
        >
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              مسدودسازی {banTarget?.name || banTarget?.email}
            </DialogTitle>
            <DialogDescription className="text-xs">
              دسترسی این کاربر به حساب کاربری موقتاً مسدود می‌شود.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-1.5">
            <label htmlFor="bz-ban-reason" className="block text-xs font-medium text-muted-foreground">
              علت مسدودسازی
            </label>
            <Textarea
              id="bz-ban-reason"
              rows={3}
              value={banReason}
              onChange={(e) => setBanReason(e.target.value)}
              placeholder="مثال: نقض قوانین استفاده از پلتفرم"
              className="rounded-lg text-xs"
            />
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setBanTarget(null)}
              className="rounded-lg"
            >
              انصراف
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={!banTarget || actionBusyId === banTarget.id}
              onClick={() => void handleConfirmBan()}
              className="rounded-lg"
            >
              تأیید مسدودسازی
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* DELETE CONFIRM DIALOG */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null)
        }}
      >
        <DialogContent
          dir="rtl"
          className="rounded-2xl border-border/70 bg-card sm:max-w-md"
        >
          <DialogHeader>
            <DialogTitle className="text-base font-bold">حذف دائمی حساب کاربری</DialogTitle>
            <DialogDescription className="text-xs leading-relaxed">
              آیا از حذف کامل حساب «{deleteTarget?.name || deleteTarget?.email}» اطمینان دارید؟
              این عملیات قابل بازگشت نیست.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteTarget(null)}
              className="rounded-lg"
            >
              انصراف
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={!deleteTarget || actionBusyId === deleteTarget.id}
              onClick={() => void handleConfirmDelete()}
              className="rounded-lg"
            >
              حذف دائمی
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminAppShell>
  )
}
