'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  AlertCircle,
  Ban,
  BookOpen,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileUp,
  MessageSquare,
  PencilLine,
  Plus,
  Search,
  Shield,
  Sparkles,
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
import { getBookListForEditingAction } from './content-actions'
import { AdminAppShell, type AdminShellTab } from './AdminAppShell'
import { ContentStudio } from './ContentStudio'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import {
  filterManagedUsers,
  formatFaNumber,
  formatReadingDurationFa,
  getCefrLabelFa,
  type UserSegmentFilter,
} from '@/lib/admin-helpers'
import { cn } from '@/lib/utils'

export interface AdminBookSummary {
  id: string
  title: string
  slug: string
  level: string
  pageCount: number
  pagesLength: number
  authorName: string
  isPublished: boolean
}

interface DashboardClientProps {
  initialStats: DashboardStats
  initialUsers: ManagedUser[]
  initialBooks: AdminBookSummary[]
  currentAdminRole: 'owner' | 'admin' | 'editor'
}

type DashboardTab = AdminShellTab

function normalizeTab(raw: string | null): DashboardTab {
  if (raw === 'library' || raw === 'users' || raw === 'epub' || raw === 'prompts') return raw
  if (raw === 'import' || raw === 'studio') return 'prompts'
  return 'stats'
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

function AdminKpiCard({
  icon: Icon,
  label,
  value,
  sub,
  gradient,
  delay,
}: {
  icon: React.ComponentType<{ className?: string }>
  label: string
  value: string
  sub?: string
  gradient: string
  delay: number
}) {
  const reduceMotion = useReducedMotion()
  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.35, ease: 'easeOut' }}
      whileHover={reduceMotion ? undefined : { y: -3 }}
      className="group relative overflow-hidden rounded-2xl border border-border/60 bg-card p-5 shadow-sm transition-shadow hover:shadow-md"
    >
      <span
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-l from-transparent via-gold-500/60 to-transparent"
        aria-hidden="true"
      />
      <div className="flex items-center justify-between gap-2">
        <div
          className={cn(
            'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-md',
            gradient,
          )}
          aria-hidden="true"
        >
          <Icon className="h-4 w-4" />
        </div>
        {sub && (
          <span className="truncate text-[11px] font-medium text-muted-foreground bz-tabular">
            {sub}
          </span>
        )}
      </div>
      <div className="mt-4 text-2xl font-extrabold leading-none text-foreground bz-tabular">
        {value}
      </div>
      <div className="mt-1.5 text-xs font-medium text-muted-foreground">{label}</div>
    </motion.div>
  )
}

export const DashboardClient: React.FC<DashboardClientProps> = ({
  initialStats,
  initialUsers,
  initialBooks,
  currentAdminRole,
}) => {
  const router = useRouter()
  const searchParams = useSearchParams()
  const reduceMotion = useReducedMotion()

  const [activeTab, setActiveTab] = useState<DashboardTab>(() =>
    normalizeTab(searchParams?.get('tab') || null),
  )

  const [stats, setStats] = useState<DashboardStats>(initialStats)
  const [users, setUsers] = useState<ManagedUser[]>(initialUsers)
  const [books, setBooks] = useState<AdminBookSummary[]>(initialBooks)
  const [refreshing, setRefreshing] = useState(false)

  // Library filters
  const [bookQuery, setBookQuery] = useState('')
  const [bookLevelFilter, setBookLevelFilter] = useState<string>('all')
  const [readerBookSlug, setReaderBookSlug] = useState<string>('')

  // Users filters & modals
  const [userSegment, setUserSegment] = useState<UserSegmentFilter>('all')
  const [userQuery, setUserQuery] = useState('')
  const [selectedUser, setSelectedUser] = useState<ManagedUser | null>(null)
  const [banTarget, setBanTarget] = useState<ManagedUser | null>(null)
  const [banReason, setBanReason] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<ManagedUser | null>(null)
  const [actionBusyId, setActionBusyId] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  useEffect(() => {
    setActiveTab(normalizeTab(searchParams?.get('tab') || null))
  }, [searchParams])

  const changeTab = (next: DashboardTab) => {
    setActiveTab(next)
    setReaderBookSlug('')
    router.replace(`/admin?tab=${next}`, { scroll: false })
  }

  const handleRefreshAll = async () => {
    setRefreshing(true)
    try {
      const [nextStats, nextUsers, nextBooks] = await Promise.all([
        fetchStats(),
        searchUsers(''),
        getBookListForEditingAction(),
      ])
      setStats(nextStats)
      setUsers(nextUsers)
      setBooks(nextBooks)
      setNotice({ type: 'success', text: 'اطلاعات پیشخوان به‌روزرسانی شد.' })
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'خطا در به‌روزرسانی اطلاعات.' })
    } finally {
      setRefreshing(false)
    }
  }

  const filteredBooks = useMemo(() => {
    const q = bookQuery.trim().toLowerCase()
    return books.filter((b) => {
      if (bookLevelFilter !== 'all' && b.level !== bookLevelFilter) return false
      if (!q) return true
      return (
        b.title.toLowerCase().includes(q) ||
        b.authorName.toLowerCase().includes(q) ||
        b.slug.toLowerCase().includes(q)
      )
    })
  }, [books, bookLevelFilter, bookQuery])

  const filteredUsers = useMemo(
    () => filterManagedUsers(users, userSegment, userQuery),
    [users, userSegment, userQuery],
  )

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

  const handleRoleChange = async (userId: string, role: string) => {
    setActionBusyId(userId)
    setNotice(null)
    try {
      await updateUserRole(userId, role)
      setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, role } : u)))
      setNotice({ type: 'success', text: 'نقش کاربر با موفقیت تغییر کرد.' })
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'تغییر نقش کاربر ناموفق بود.' })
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
      setNotice({ type: 'success', text: 'حساب کاربر مسدود شد.' })
      setBanTarget(null)
      setBanReason('')
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'خطا در مسدودسازی کاربر.' })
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
      setNotice({ type: 'success', text: 'مسدودیت کاربر برداشته شد.' })
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'خطا در رفع مسدودیت کاربر.' })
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
      setNotice({ type: 'success', text: 'حساب کاربر حذف شد.' })
      setDeleteTarget(null)
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'خطا در حذف کاربر.' })
    } finally {
      setActionBusyId(null)
    }
  }

  const isOwner = currentAdminRole === 'owner'
  const publishedBooksCount = useMemo(
    () => books.filter((b) => b.isPublished).length,
    [books],
  )
  const bannedUsersCount = useMemo(
    () => users.filter((u) => u.banned).length,
    [users],
  )

  const tooltipStyle: React.CSSProperties = {
    backgroundColor: 'hsl(var(--popover))',
    border: '1px solid hsl(var(--border))',
    borderRadius: '12px',
    color: 'hsl(var(--popover-foreground))',
    fontSize: '12px',
    boxShadow: 'var(--bz-shadow-md)',
    direction: 'rtl',
  }

  return (
    <AdminAppShell
      activeTab={activeTab}
      onTabChange={changeTab}
      onRefresh={() => void handleRefreshAll()}
      refreshing={refreshing}
      fullWidthContent={activeTab === 'library' && Boolean(readerBookSlug)}
    >
      <div className="space-y-6 pb-10">
        {/* Inline Feedback Notice */}
        <AnimatePresence initial={false}>
          {notice && (
            <motion.div
              initial={reduceMotion ? false : { opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? undefined : { opacity: 0, y: -8 }}
              transition={{ duration: 0.18 }}
            >
              <Alert
                variant={notice.type === 'error' ? 'destructive' : 'default'}
                className={cn(
                  'flex items-center justify-between gap-3 rounded-2xl border px-4 py-3',
                  notice.type === 'success'
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-foreground'
                    : 'border-destructive/40 bg-destructive/10 text-foreground',
                )}
              >
                <div className="flex items-center gap-2.5">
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

        {/* TAB 1: STATS & OVERVIEW */}
        {activeTab === 'stats' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="text-2xl font-extrabold tracking-tight text-foreground">
                  پیشخوان مدیریت
                </h1>
                <p className="mt-1 text-xs text-muted-foreground bz-tabular">
                  {formatFaNumber(books.length)} کتاب · {formatFaNumber(stats.totalUsers)} کاربر ·{' '}
                  {formatFaNumber(stats.totalPagesRead)} صفحه خوانده‌شده
                </p>
              </div>
              <Button
                type="button"
                onClick={() => changeTab('epub')}
                className="gap-1.5 rounded-xl bg-primary text-primary-foreground shadow-sm hover:bg-primary/90"
              >
                <FileUp className="h-4 w-4" />
                <span>افزودن کتاب جدید</span>
              </Button>
            </div>

            {/* Primary KPI Row */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <AdminKpiCard
                icon={Users}
                label="کاربران کل"
                value={formatFaNumber(stats.totalUsers)}
                sub={`${formatFaNumber(stats.activeUsers)} فعال`}
                gradient="from-gold-400 to-gold-600"
                delay={0}
              />
              <AdminKpiCard
                icon={BookOpen}
                label="صفحات خوانده‌شده"
                value={formatFaNumber(stats.totalPagesRead)}
                sub={`میانگین ${formatFaNumber(stats.averagePagesPerUser)}`}
                gradient="from-amber-500 to-orange-600"
                delay={0.05}
              />
              <AdminKpiCard
                icon={Clock}
                label="زمان مطالعه"
                value={formatReadingDurationFa(stats.totalMinutesRead)}
                sub={`${formatFaNumber(stats.totalReadingSessions)} جلسه`}
                gradient="from-teal-500 to-emerald-600"
                delay={0.1}
              />
              <AdminKpiCard
                icon={Sparkles}
                label="کتاب‌های کتابخانه"
                value={formatFaNumber(books.length)}
                sub={`${formatFaNumber(publishedBooksCount)} منتشرشده`}
                gradient="from-gold-500 to-amber-700"
                delay={0.15}
              />
            </div>

            {/* Secondary Metrics Strip */}
            <Card className="rounded-2xl border-border/60 bg-card py-0 shadow-sm">
              <CardContent className="grid grid-cols-2 gap-4 px-5 py-4 text-xs sm:grid-cols-4 sm:divide-x sm:divide-x-reverse sm:divide-border/60">
                <div className="flex items-center gap-2.5 sm:ps-4">
                  <Download className="h-4 w-4 shrink-0 text-primary" />
                  <span className="text-muted-foreground">دانلودها</span>
                  <span className="ms-auto text-sm font-bold text-foreground bz-tabular">
                    {formatFaNumber(stats.totalDownloads)}
                  </span>
                </div>
                <div className="flex items-center gap-2.5 sm:px-4">
                  <MessageSquare className="h-4 w-4 shrink-0 text-primary" />
                  <span className="text-muted-foreground">تیکت‌های باز</span>
                  <span className="ms-auto text-sm font-bold text-foreground bz-tabular">
                    {formatFaNumber(stats.openTickets)}
                  </span>
                </div>
                <div className="flex items-center gap-2.5 sm:px-4">
                  <Ban className="h-4 w-4 shrink-0 text-destructive" />
                  <span className="text-muted-foreground">کاربران مسدود</span>
                  <span className="ms-auto text-sm font-bold text-foreground bz-tabular">
                    {formatFaNumber(bannedUsersCount)}
                  </span>
                </div>
                <div className="flex items-center gap-2.5 sm:pe-4">
                  <Shield className="h-4 w-4 shrink-0 text-primary" />
                  <span className="text-muted-foreground">نقش شما</span>
                  <Badge variant="secondary" className="ms-auto rounded-lg text-[11px] font-semibold">
                    {currentAdminRole === 'owner'
                      ? 'مالک اصلی'
                      : currentAdminRole === 'admin'
                        ? 'مدیر ارشد'
                        : 'ویرایشگر'}
                  </Badge>
                </div>
              </CardContent>
            </Card>

            {/* Charts Row */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <Card className="rounded-2xl border-border/60 bg-card shadow-sm">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-bold text-foreground">
                    خلاصه تعامل کاربران
                  </CardTitle>
                  <CardDescription className="text-xs text-muted-foreground">
                    مقایسه کاربران کل، فعال، جلسات مطالعه و دانلودها
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="h-64 w-full" dir="ltr">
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
                        <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'hsl(var(--muted) / 0.45)' }} />
                        <Bar
                          dataKey="value"
                          name="تعداد"
                          fill="hsl(var(--primary))"
                          radius={[8, 8, 0, 0]}
                          maxBarSize={52}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </CardContent>
              </Card>

              <Card className="rounded-2xl border-border/60 bg-card shadow-sm">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-bold text-foreground">
                    توزیع سطح کتاب‌ها (CEFR)
                  </CardTitle>
                  <CardDescription className="text-xs text-muted-foreground">
                    تعداد کتاب‌های ثبت‌شده به تفکیک سطح زبان
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="h-64 w-full" dir="ltr">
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
                        <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'hsl(var(--muted) / 0.45)' }} />
                        <Bar
                          dataKey="books"
                          name="کتاب‌ها"
                          fill="hsl(var(--chart-2, 35 65% 48%))"
                          radius={[8, 8, 0, 0]}
                          maxBarSize={44}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Quick Actions */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {[
                {
                  tab: 'library' as const,
                  title: 'ویرایش کتاب در کتاب‌خوان',
                  desc: 'مطالعه و ویرایش مستقیم متن انگلیسی و ترجمه فارسی در همان کتاب‌خوان اصلی.',
                  icon: BookOpen,
                  gradient: 'from-gold-400 to-gold-600',
                },
                {
                  tab: 'epub' as const,
                  title: 'ورود و پردازش EPUB',
                  desc: 'آپلود فایل، بازبینی مشخصات و فهرست، ساخت پرامپت هوشمند و انتشار نهایی.',
                  icon: FileUp,
                  gradient: 'from-amber-500 to-orange-600',
                },
                {
                  tab: 'prompts' as const,
                  title: 'پرامپت‌ها و درون‌ریزی JSON',
                  desc: 'دسترسی به قالب‌های آماده نویسنده، کتاب، مقاله و نقل‌قول با اعتبارسنجی.',
                  icon: Sparkles,
                  gradient: 'from-teal-500 to-emerald-600',
                },
              ].map((action) => {
                const Icon = action.icon
                return (
                  <button
                    key={action.tab}
                    type="button"
                    onClick={() => changeTab(action.tab)}
                    className="card-hover-lift flex flex-col items-start gap-2.5 rounded-2xl border border-border/60 bg-card p-5 text-start shadow-sm transition-colors hover:border-gold-500/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                  >
                    <span
                      className={cn(
                        'flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-sm',
                        action.gradient,
                      )}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="text-sm font-bold text-foreground">{action.title}</span>
                    <span className="text-xs leading-relaxed text-muted-foreground">
                      {action.desc}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {/* TAB 2: LIBRARY & REAL READER */}
        {activeTab === 'library' && (
          <div className="space-y-4">
            {readerBookSlug ? (
              <ContentStudio
                initialSection="reader"
                initialBookSlug={readerBookSlug}
                hideSectionTabs
                onSectionChange={(sec) => {
                  if (sec === 'epub') changeTab('epub')
                  else if (sec === 'prompts') changeTab('prompts')
                }}
              />
            ) : (
              <>
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <h1 className="text-2xl font-extrabold tracking-tight text-foreground">
                      کتابخانه
                    </h1>
                    <p className="mt-1 text-xs text-muted-foreground bz-tabular">
                      {formatFaNumber(filteredBooks.length)} کتاب نمایش‌داده‌شده از{' '}
                      {formatFaNumber(books.length)} عنوان
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button asChild variant="outline" size="sm" className="rounded-xl">
                      <a href="/admin/collections/books/create">
                        <Plus className="h-4 w-4" />
                        <span>ثبت دستی در کالکشن</span>
                      </a>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => changeTab('epub')}
                      className="rounded-xl"
                    >
                      <FileUp className="h-4 w-4" />
                      <span>ورود از EPUB</span>
                    </Button>
                  </div>
                </div>

                <Card className="rounded-2xl border-border/60 bg-card py-0 shadow-sm">
                  <CardContent className="flex flex-wrap items-center gap-3 p-4">
                    <div className="relative min-w-[220px] flex-1">
                      <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        type="search"
                        value={bookQuery}
                        onChange={(e) => setBookQuery(e.target.value)}
                        placeholder="جستجوی عنوان کتاب، اسلاگ یا نویسنده..."
                        aria-label="جستجو در کتابخانه"
                        className="h-9 rounded-xl ps-9 text-xs"
                      />
                    </div>
                    <Select value={bookLevelFilter} onValueChange={setBookLevelFilter}>
                      <SelectTrigger
                        aria-label="فیلتر بر اساس سطح زبان"
                        className="h-9 w-[160px] rounded-xl text-xs"
                      >
                        <SelectValue placeholder="همه سطوح" />
                      </SelectTrigger>
                      <SelectContent className="z-[100040] rounded-xl">
                        <SelectItem value="all">همه سطوح</SelectItem>
                        {['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].map((lvl) => (
                          <SelectItem key={lvl} value={lvl}>
                            {getCefrLabelFa(lvl)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </CardContent>
                </Card>

                <Card className="overflow-hidden rounded-2xl border-border/60 bg-card py-0 shadow-sm">
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[700px] border-collapse text-start text-xs">
                      <thead>
                        <tr className="border-b border-border/60 bg-muted/50 text-muted-foreground">
                          <th className="px-5 py-3.5 text-start font-semibold">کتاب</th>
                          <th className="px-4 py-3.5 text-start font-semibold">نویسنده</th>
                          <th className="px-4 py-3.5 text-start font-semibold">سطح</th>
                          <th className="px-4 py-3.5 text-start font-semibold">صفحات</th>
                          <th className="px-4 py-3.5 text-start font-semibold">وضعیت</th>
                          <th className="px-5 py-3.5 text-start font-semibold">عملیات</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/50">
                        {filteredBooks.length === 0 ? (
                          <tr>
                            <td
                              colSpan={6}
                              className="px-4 py-14 text-center text-sm text-muted-foreground"
                            >
                              کتابی با این مشخصات یافت نشد.
                            </td>
                          </tr>
                        ) : (
                          filteredBooks.map((book) => (
                            <tr
                              key={book.id}
                              className="transition-colors hover:bg-muted/35"
                            >
                              <td className="px-5 py-3.5">
                                <span
                                  dir="ltr"
                                  className="block font-semibold text-foreground"
                                >
                                  {book.title}
                                </span>
                                <span
                                  dir="ltr"
                                  className="mt-0.5 block font-mono text-[10px] text-muted-foreground"
                                >
                                  {book.slug}
                                </span>
                              </td>
                              <td className="px-4 py-3.5 text-muted-foreground">
                                {book.authorName || 'نامشخص'}
                              </td>
                              <td className="px-4 py-3.5">
                                <Badge variant="outline" className="rounded-lg font-semibold">
                                  {book.level}
                                </Badge>
                              </td>
                              <td className="px-4 py-3.5 font-medium text-foreground bz-tabular">
                                {formatFaNumber(book.pagesLength || book.pageCount)}
                              </td>
                              <td className="px-4 py-3.5">
                                <Badge
                                  variant={book.isPublished ? 'default' : 'secondary'}
                                  className={cn(
                                    'rounded-lg text-[11px] font-medium',
                                    book.isPublished &&
                                      'bg-emerald-500/15 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300',
                                  )}
                                >
                                  {book.isPublished ? 'منتشرشده' : 'پیش‌نویس'}
                                </Badge>
                              </td>
                              <td className="px-5 py-3.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setReaderBookSlug(book.slug)}
                                    className="h-8 gap-1.5 rounded-lg text-[11px]"
                                  >
                                    <Eye className="h-3.5 w-3.5" />
                                    <span>مطالعه / ویرایش</span>
                                  </Button>
                                  <Button
                                    asChild
                                    size="sm"
                                    className="h-8 gap-1.5 rounded-lg text-[11px]"
                                  >
                                    <a
                                      href={`/books/read/${book.slug}?mode=edit`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                    >
                                      <PencilLine className="h-3.5 w-3.5" />
                                      <span>تمام‌صفحه</span>
                                    </a>
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </>
            )}
          </div>
        )}

        {/* TAB 3: USERS MANAGEMENT */}
        {activeTab === 'users' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="text-2xl font-extrabold tracking-tight text-foreground">
                  کاربران
                </h1>
                <p className="mt-1 text-xs text-muted-foreground bz-tabular">
                  {formatFaNumber(filteredUsers.length)} کاربر از {formatFaNumber(users.length)}{' '}
                  حساب کاربری
                </p>
              </div>
            </div>

            <Card className="rounded-2xl border-border/60 bg-card py-0 shadow-sm">
              <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                <Tabs
                  value={userSegment}
                  onValueChange={(v) => setUserSegment(v as UserSegmentFilter)}
                  className="w-auto"
                >
                  <TabsList className="h-9 rounded-xl bg-muted/60 p-1">
                    <TabsTrigger value="all" className="rounded-lg px-3 text-xs font-semibold">
                      همه
                    </TabsTrigger>
                    <TabsTrigger value="active" className="rounded-lg px-3 text-xs font-semibold">
                      فعال
                    </TabsTrigger>
                    <TabsTrigger value="banned" className="rounded-lg px-3 text-xs font-semibold">
                      مسدود
                    </TabsTrigger>
                    <TabsTrigger value="staff" className="rounded-lg px-3 text-xs font-semibold">
                      مدیران
                    </TabsTrigger>
                  </TabsList>
                </Tabs>

                <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
                  <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    type="search"
                    value={userQuery}
                    onChange={(e) => setUserQuery(e.target.value)}
                    placeholder="جستجوی نام، ایمیل یا نام کاربری..."
                    aria-label="جستجوی کاربران"
                    className="h-9 rounded-xl ps-9 text-xs"
                  />
                </div>
              </CardContent>
            </Card>

            <Card className="overflow-hidden rounded-2xl border-border/60 bg-card py-0 shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[780px] border-collapse text-start text-xs">
                  <thead>
                    <tr className="border-b border-border/60 bg-muted/50 text-muted-foreground">
                      <th className="px-5 py-3.5 text-start font-semibold">کاربر</th>
                      <th className="px-4 py-3.5 text-start font-semibold">نقش</th>
                      <th className="px-4 py-3.5 text-start font-semibold">پیشرفت مطالعه</th>
                      <th className="px-4 py-3.5 text-start font-semibold">وضعیت</th>
                      <th className="px-5 py-3.5 text-start font-semibold">عملیات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {filteredUsers.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-4 py-14 text-center text-sm text-muted-foreground"
                        >
                          کاربری با این فیلتر یافت نشد.
                        </td>
                      </tr>
                    ) : (
                      filteredUsers.map((user) => (
                        <tr
                          key={user.id}
                          className="transition-colors hover:bg-muted/35"
                        >
                          <td className="px-5 py-3.5">
                            <div className="flex items-center gap-3">
                              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-gold-400 to-gold-600 text-xs font-bold text-white shadow-sm">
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

                          <td className="px-4 py-3.5">
                            {isOwner ? (
                              <Select
                                value={user.role}
                                disabled={actionBusyId === user.id}
                                onValueChange={(role) => void handleRoleChange(user.id, role)}
                              >
                                <SelectTrigger
                                  aria-label={`نقش کاربر ${user.name || user.email || ''}`}
                                  className="h-8 w-[108px] rounded-lg text-[11px] font-medium"
                                >
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="z-[100040] rounded-xl">
                                  <SelectItem value="USER">کاربر</SelectItem>
                                  <SelectItem value="ADMIN">مدیر</SelectItem>
                                  <SelectItem value="OWNER">مالک</SelectItem>
                                </SelectContent>
                              </Select>
                            ) : (
                              <Badge variant="outline" className="rounded-lg text-[11px]">
                                {ROLE_LABELS[user.role] || 'کاربر'}
                              </Badge>
                            )}
                          </td>

                          <td className="px-4 py-3.5 text-muted-foreground bz-tabular">
                            سطح {formatFaNumber(user.stats.level)} ·{' '}
                            {formatFaNumber(user.stats.xp)} XP ·{' '}
                            {formatReadingDurationFa(user.stats.totalMinutesRead)}
                          </td>

                          <td className="px-4 py-3.5">
                            <Badge
                              variant={user.banned ? 'destructive' : 'secondary'}
                              className={cn(
                                'rounded-lg text-[11px] font-medium',
                                !user.banned &&
                                  'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
                              )}
                            >
                              {user.banned ? 'مسدود' : 'فعال'}
                            </Badge>
                          </td>

                          <td className="px-5 py-3.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setSelectedUser(user)}
                                className="h-8 rounded-lg text-[11px]"
                              >
                                جزئیات
                              </Button>

                              {user.banned ? (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  disabled={actionBusyId === user.id}
                                  onClick={() => void handleUnban(user)}
                                  className="h-8 rounded-lg border-emerald-500/40 text-[11px] text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-300"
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
                                  className="h-8 rounded-lg text-[11px] text-destructive hover:bg-destructive/10 hover:text-destructive"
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
            </Card>
          </div>
        )}

        {/* TAB 4: EPUB STUDIO */}
        {activeTab === 'epub' && (
          <ContentStudio
            initialSection="epub"
            hideSectionTabs
            onSectionChange={(sec) => {
              if (sec === 'prompts') changeTab('prompts')
              else if (sec === 'reader') changeTab('library')
            }}
          />
        )}

        {/* TAB 5: PROMPTS & JSON IMPORTER */}
        {activeTab === 'prompts' && (
          <ContentStudio
            initialSection="prompts"
            hideSectionTabs
            onSectionChange={(sec) => {
              if (sec === 'epub') changeTab('epub')
              else if (sec === 'reader') changeTab('library')
            }}
          />
        )}
      </div>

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
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-gold-400 to-gold-600 text-xs font-bold text-white">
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
                    className="rounded-xl border border-border/60 bg-muted/40 p-3"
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
              className="rounded-xl"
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
              className="rounded-xl text-xs"
            />
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setBanTarget(null)}
              className="rounded-xl"
            >
              انصراف
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={!banTarget || actionBusyId === banTarget.id}
              onClick={() => void handleConfirmBan()}
              className="rounded-xl"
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
              className="rounded-xl"
            >
              انصراف
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={!deleteTarget || actionBusyId === deleteTarget.id}
              onClick={() => void handleConfirmDelete()}
              className="rounded-xl"
            >
              حذف دائمی
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminAppShell>
  )
}
