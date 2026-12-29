'use client'

import React, { useMemo, useState, useEffect } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  AlertCircle,
  Ban,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileUp,
  MessageSquare,
  PencilLine,
  RefreshCw,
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
import { ContentStudio } from './ContentStudio'
import {
  filterManagedUsers,
  formatFaNumber,
  formatReadingDurationFa,
  getCefrLabelFa,
  type UserSegmentFilter,
} from '@/lib/admin-helpers'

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

type DashboardTab = 'stats' | 'library' | 'users' | 'epub' | 'prompts'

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

export const DashboardClient: React.FC<DashboardClientProps> = ({
  initialStats,
  initialUsers,
  initialBooks,
  currentAdminRole,
}) => {
  const router = useRouter()
  const searchParams = useSearchParams()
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
      await banUser(banTarget.id, banReason.trim() || 'مسدودشده توسط مدیر')
      setUsers((prev) =>
        prev.map((u) =>
          u.id === banTarget.id
            ? { ...u, banned: true, banReason: banReason.trim() || 'مسدودشده توسط مدیر' }
            : u,
        ),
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

  const tabs: Array<{ id: DashboardTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'stats', label: 'آمار و گزارش‌ها', icon: BarChart3 },
    { id: 'library', label: 'کتابخانه و کتاب‌خوان', icon: BookOpen },
    { id: 'users', label: 'کاربران', icon: Users },
    { id: 'epub', label: 'استودیو EPUB', icon: FileUp },
    { id: 'prompts', label: 'پرامپت‌ها و درون‌ریزی', icon: Sparkles },
  ]

  const isOwner = currentAdminRole === 'owner'

  return (
    <div dir="rtl" className="space-y-6 pb-12">
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-4 border-b pb-5" style={{ borderColor: 'var(--bz-border)' }}>
        <div>
          <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--bz-fg)' }}>
            مدیریت بوکزی
          </h1>
          <p className="mt-1 text-xs bz-tabular" style={{ color: 'var(--bz-muted-fg)' }}>
            {formatFaNumber(books.length)} کتاب · {formatFaNumber(stats.totalUsers)} کاربر ·{' '}
            {formatFaNumber(stats.totalPagesRead)} صفحه خوانده‌شده
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleRefreshAll()}
            disabled={refreshing}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors"
            style={{
              borderColor: 'var(--bz-border)',
              background: 'var(--bz-card)',
              color: 'var(--bz-fg)',
            }}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>به‌روزرسانی</span>
          </button>
          <a
            href="/"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors"
            style={{
              borderColor: 'var(--bz-border)',
              background: 'var(--bz-card)',
              color: 'var(--bz-fg)',
            }}
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>مشاهده سایت</span>
          </a>
          <button
            type="button"
            onClick={() => changeTab('epub')}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-opacity hover:opacity-90"
            style={{ background: 'var(--bz-primary)', color: 'var(--bz-primary-fg)' }}
          >
            <FileUp className="h-3.5 w-3.5" />
            <span>افزودن کتاب</span>
          </button>
        </div>
      </header>

      {/* Primary Navigation Tabs */}
      <nav
        role="tablist"
        aria-label="بخش‌های پنل مدیریت"
        className="flex flex-wrap items-center gap-1 border-b"
        style={{ borderColor: 'var(--bz-border)' }}
      >
        {tabs.map((tab) => {
          const Icon = tab.icon
          const active = activeTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => changeTab(tab.id)}
              className="relative -mb-px inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-medium transition-colors"
              style={{
                borderBottomColor: active ? 'var(--bz-primary)' : 'transparent',
                color: active ? 'var(--bz-primary)' : 'var(--bz-muted-fg)',
                fontWeight: active ? 600 : 500,
              }}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
            </button>
          )
        })}
      </nav>

      {/* Inline Feedback Notice */}
      {notice && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-xs font-medium"
          style={{
            borderColor: notice.type === 'success' ? 'var(--bz-success)' : 'var(--bz-danger)',
            background: notice.type === 'success' ? 'var(--bz-success-soft)' : 'var(--bz-danger-soft)',
            color: 'var(--bz-fg)',
          }}
        >
          <span className="flex items-center gap-2">
            {notice.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" style={{ color: 'var(--bz-success)' }} />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" style={{ color: 'var(--bz-danger)' }} />
            )}
            {notice.text}
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="بستن اعلان"
            className="opacity-65 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* TAB 1: STATS & OVERVIEW */}
      {activeTab === 'stats' && (
        <div className="space-y-6">
          {/* Primary KPI Row */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                label: 'کاربران کل',
                value: formatFaNumber(stats.totalUsers),
                sub: `${formatFaNumber(stats.activeUsers)} کاربر فعال`,
                icon: Users,
              },
              {
                label: 'صفحات خوانده‌شده',
                value: formatFaNumber(stats.totalPagesRead),
                sub: `میانگین ${formatFaNumber(stats.averagePagesPerUser)} صفحه به ازای هر کاربر`,
                icon: BookOpen,
              },
              {
                label: 'زمان مطالعه',
                value: formatReadingDurationFa(stats.totalMinutesRead),
                sub: `${formatFaNumber(stats.totalReadingSessions)} جلسه مطالعه ثبت‌شده`,
                icon: Clock,
              },
              {
                label: 'کتاب‌های کتابخانه',
                value: formatFaNumber(books.length),
                sub: `${formatFaNumber(books.filter((b) => b.isPublished).length)} منتشرشده`,
                icon: Sparkles,
              },
            ].map((kpi) => {
              const Icon = kpi.icon
              return (
                <div key={kpi.label} className="bz-admin-card p-5">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="text-xs font-medium" style={{ color: 'var(--bz-muted-fg)' }}>
                      {kpi.label}
                    </span>
                    <Icon className="h-4 w-4" />
                  </div>
                  <div
                    className="text-2xl font-bold bz-tabular"
                    style={{ color: 'var(--bz-fg)' }}
                  >
                    {kpi.value}
                  </div>
                  <p className="mt-1.5 text-[11px] bz-tabular" style={{ color: 'var(--bz-muted-fg)' }}>
                    {kpi.sub}
                  </p>
                </div>
              )
            })}
          </div>

          {/* Secondary Metric Strip */}
          <div className="bz-admin-card flex flex-wrap items-center justify-between gap-4 px-5 py-4 text-xs">
            <div className="flex items-center gap-2">
              <Download className="h-4 w-4" style={{ color: 'var(--bz-primary)' }} />
              <span style={{ color: 'var(--bz-muted-fg)' }}>دانلودها:</span>
              <span className="font-bold bz-tabular" style={{ color: 'var(--bz-fg)' }}>
                {formatFaNumber(stats.totalDownloads)}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4" style={{ color: 'var(--bz-primary)' }} />
              <span style={{ color: 'var(--bz-muted-fg)' }}>تیکت‌های باز:</span>
              <span className="font-bold bz-tabular" style={{ color: 'var(--bz-fg)' }}>
                {formatFaNumber(stats.openTickets)}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Ban className="h-4 w-4" style={{ color: 'var(--bz-primary)' }} />
              <span style={{ color: 'var(--bz-muted-fg)' }}>کاربران مسدود:</span>
              <span className="font-bold bz-tabular" style={{ color: 'var(--bz-fg)' }}>
                {formatFaNumber(users.filter((u) => u.banned).length)}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4" style={{ color: 'var(--bz-primary)' }} />
              <span style={{ color: 'var(--bz-muted-fg)' }}>سطح دسترسی شما:</span>
              <span className="font-bold" style={{ color: 'var(--bz-fg)' }}>
                {currentAdminRole === 'owner'
                  ? 'مالک اصلی'
                  : currentAdminRole === 'admin'
                    ? 'مدیر ارشد'
                    : 'ویرایشگر'}
              </span>
            </div>
          </div>

          {/* Real Recharts Analytics Row */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <section className="bz-admin-card p-5">
              <h2 className="mb-4 text-sm font-bold" style={{ color: 'var(--bz-fg)' }}>
                خلاصه تعامل کاربران
              </h2>
              <div className="h-64 w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={engagementChart} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--bz-border)" vertical={false} />
                    <XAxis dataKey="label" tick={{ fill: 'var(--bz-muted-fg)', fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fill: 'var(--bz-muted-fg)', fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{
                        background: 'var(--bz-popover)',
                        border: '1px solid var(--bz-border)',
                        borderRadius: '10px',
                        color: 'var(--bz-fg)',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="value" fill="var(--bz-primary)" radius={[6, 6, 0, 0]} maxBarSize={52} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="bz-admin-card p-5">
              <h2 className="mb-4 text-sm font-bold" style={{ color: 'var(--bz-fg)' }}>
                توزیع سطح کتاب‌ها (CEFR)
              </h2>
              <div className="h-64 w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={levelDistribution} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--bz-border)" vertical={false} />
                    <XAxis dataKey="level" tick={{ fill: 'var(--bz-muted-fg)', fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fill: 'var(--bz-muted-fg)', fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{
                        background: 'var(--bz-popover)',
                        border: '1px solid var(--bz-border)',
                        borderRadius: '10px',
                        color: 'var(--bz-fg)',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="books" fill="var(--bz-primary)" radius={[6, 6, 0, 0]} maxBarSize={44} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          {/* Quick Actions */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {[
              {
                tab: 'library' as const,
                title: 'باز کردن کتاب در کتاب‌خوان',
                desc: 'مطالعه و ویرایش مستقیم متن انگلیسی و ترجمه فارسی در همان کتاب‌خوان اصلی بوکزی.',
                icon: BookOpen,
              },
              {
                tab: 'epub' as const,
                title: 'تبدیل و ورود EPUB جدید',
                desc: 'بارگذاری فایل EPUB، ساخت پرامپت فصل‌به‌فصل، مقایسه ترجمه‌ها و ثبت نهایی.',
                icon: FileUp,
              },
              {
                tab: 'prompts' as const,
                title: 'پرامپت‌ها و درون‌ریزی JSON',
                desc: 'دسترسی به قالب‌های آماده نویسنده، کتاب، مقاله و نقل‌قول همراه با اعتبارسنجی.',
                icon: Sparkles,
              },
            ].map((action) => {
              const Icon = action.icon
              return (
                <button
                  key={action.tab}
                  type="button"
                  onClick={() => changeTab(action.tab)}
                  className="bz-admin-card flex flex-col items-start gap-2 p-5 text-right transition-colors hover:opacity-95"
                >
                  <span
                    className="flex h-9 w-9 items-center justify-center rounded-lg"
                    style={{ background: 'var(--bz-primary-soft)', color: 'var(--bz-primary)' }}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="text-sm font-bold" style={{ color: 'var(--bz-fg)' }}>
                    {action.title}
                  </span>
                  <span className="text-xs leading-relaxed" style={{ color: 'var(--bz-muted-fg)' }}>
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
              onSectionChange={(sec) => {
                if (sec === 'epub') changeTab('epub')
                else if (sec === 'prompts') changeTab('prompts')
              }}
            />
          ) : (
            <>
              <div className="bz-admin-card flex flex-wrap items-center gap-3 p-4">
                <div className="relative min-w-[220px] flex-1">
                  <Search
                    className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2"
                    style={{ color: 'var(--bz-muted-fg)' }}
                  />
                  <input
                    type="search"
                    value={bookQuery}
                    onChange={(e) => setBookQuery(e.target.value)}
                    placeholder="جستجوی عنوان کتاب یا نویسنده..."
                    aria-label="جستجو در کتابخانه"
                    className="h-9 w-full rounded-lg border pr-9 pl-3 text-xs focus:outline-none"
                    style={{
                      borderColor: 'var(--bz-border)',
                      background: 'var(--bz-popover)',
                      color: 'var(--bz-fg)',
                    }}
                  />
                </div>
                <select
                  value={bookLevelFilter}
                  onChange={(e) => setBookLevelFilter(e.target.value)}
                  aria-label="فیلتر بر اساس سطح زبان"
                  className="h-9 rounded-lg border px-3 text-xs font-medium"
                  style={{
                    borderColor: 'var(--bz-border)',
                    background: 'var(--bz-popover)',
                    color: 'var(--bz-fg)',
                  }}
                >
                  <option value="all">همه سطوح</option>
                  {['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {getCefrLabelFa(lvl)}
                    </option>
                  ))}
                </select>
                <a
                  href="/admin/collections/books/create"
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium"
                  style={{
                    borderColor: 'var(--bz-border)',
                    background: 'var(--bz-surface-subtle)',
                    color: 'var(--bz-fg)',
                  }}
                >
                  ثبت دستی در کالکشن
                </a>
              </div>

              <div className="bz-admin-card overflow-x-auto">
                <table className="w-full min-w-[680px] border-collapse text-right text-xs">
                  <thead>
                    <tr
                      className="border-b"
                      style={{
                        borderColor: 'var(--bz-border)',
                        background: 'var(--bz-surface-subtle)',
                        color: 'var(--bz-muted-fg)',
                      }}
                    >
                      <th className="px-4 py-3 font-semibold">کتاب</th>
                      <th className="px-4 py-3 font-semibold">نویسنده</th>
                      <th className="px-4 py-3 font-semibold">سطح</th>
                      <th className="px-4 py-3 font-semibold">صفحات</th>
                      <th className="px-4 py-3 font-semibold">وضعیت</th>
                      <th className="px-4 py-3 font-semibold">عملیات در کتاب‌خوان</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredBooks.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-4 py-12 text-center"
                          style={{ color: 'var(--bz-muted-fg)' }}
                        >
                          کتابی با این مشخصات یافت نشد.
                        </td>
                      </tr>
                    ) : (
                      filteredBooks.map((book) => (
                        <tr
                          key={book.id}
                          className="border-b last:border-b-0"
                          style={{ borderColor: 'var(--bz-border)' }}
                        >
                          <td className="px-4 py-3.5">
                            <span className="font-semibold" dir="ltr" style={{ color: 'var(--bz-fg)' }}>
                              {book.title}
                            </span>
                          </td>
                          <td className="px-4 py-3.5" style={{ color: 'var(--bz-muted-fg)' }}>
                            {book.authorName || 'نامشخص'}
                          </td>
                          <td className="px-4 py-3.5 font-medium" style={{ color: 'var(--bz-fg)' }}>
                            {book.level}
                          </td>
                          <td className="px-4 py-3.5 bz-tabular" style={{ color: 'var(--bz-fg)' }}>
                            {formatFaNumber(book.pagesLength || book.pageCount)}
                          </td>
                          <td className="px-4 py-3.5">
                            <span
                              className="font-medium"
                              style={{
                                color: book.isPublished ? 'var(--bz-success)' : 'var(--bz-muted-fg)',
                              }}
                            >
                              {book.isPublished ? 'منتشرشده' : 'پیش‌نویس'}
                            </span>
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setReaderBookSlug(book.slug)}
                                className="inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-medium"
                                style={{
                                  borderColor: 'var(--bz-border)',
                                  background: 'var(--bz-popover)',
                                  color: 'var(--bz-fg)',
                                }}
                              >
                                <Eye className="h-3.5 w-3.5" />
                                <span>مطالعه / ویرایش</span>
                              </button>
                              <a
                                href={`/books/read/${book.slug}?mode=edit`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold"
                                style={{
                                  background: 'var(--bz-primary)',
                                  color: 'var(--bz-primary-fg)',
                                }}
                              >
                                <PencilLine className="h-3.5 w-3.5" />
                                <span>تمام‌صفحه</span>
                              </a>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 3: USERS MANAGEMENT */}
      {activeTab === 'users' && (
        <div className="space-y-4">
          <div className="bz-admin-card flex flex-wrap items-center justify-between gap-3 p-4">
            <div
              role="tablist"
              aria-label="فیلتر وضعیت کاربران"
              className="flex flex-wrap items-center gap-1 rounded-lg border p-1"
              style={{
                borderColor: 'var(--bz-border)',
                background: 'var(--bz-surface-subtle)',
              }}
            >
              {(
                [
                  { id: 'all', label: 'همه' },
                  { id: 'active', label: 'فعال' },
                  { id: 'banned', label: 'مسدود' },
                  { id: 'staff', label: 'مدیران' },
                ] as const
              ).map((seg) => {
                const active = userSegment === seg.id
                return (
                  <button
                    key={seg.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setUserSegment(seg.id)}
                    className="rounded-md px-3 py-1.5 text-xs font-semibold transition-colors"
                    style={
                      active
                        ? { background: 'var(--bz-card)', color: 'var(--bz-primary)' }
                        : { color: 'var(--bz-muted-fg)' }
                    }
                  >
                    {seg.label}
                  </button>
                )
              })}
            </div>

            <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
              <Search
                className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2"
                style={{ color: 'var(--bz-muted-fg)' }}
              />
              <input
                type="search"
                value={userQuery}
                onChange={(e) => setUserQuery(e.target.value)}
                placeholder="جستجوی نام، ایمیل یا نام کاربری..."
                aria-label="جستجوی کاربران"
                className="h-9 w-full rounded-lg border pr-9 pl-3 text-xs focus:outline-none"
                style={{
                  borderColor: 'var(--bz-border)',
                  background: 'var(--bz-popover)',
                  color: 'var(--bz-fg)',
                }}
              />
            </div>
          </div>

          <div className="bz-admin-card overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-right text-xs">
              <thead>
                <tr
                  className="border-b"
                  style={{
                    borderColor: 'var(--bz-border)',
                    background: 'var(--bz-surface-subtle)',
                    color: 'var(--bz-muted-fg)',
                  }}
                >
                  <th className="px-4 py-3 font-semibold">کاربر</th>
                  <th className="px-4 py-3 font-semibold">نقش</th>
                  <th className="px-4 py-3 font-semibold">پیشرفت مطالعه</th>
                  <th className="px-4 py-3 font-semibold">وضعیت</th>
                  <th className="px-4 py-3 font-semibold">عملیات</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-12 text-center"
                      style={{ color: 'var(--bz-muted-fg)' }}
                    >
                      کاربری با این فیلتر یافت نشد.
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((user) => (
                    <tr
                      key={user.id}
                      className="border-b last:border-b-0"
                      style={{ borderColor: 'var(--bz-border)' }}
                    >
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-3">
                          <span
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold"
                            style={{
                              background: 'var(--bz-primary-soft)',
                              color: 'var(--bz-primary)',
                            }}
                          >
                            {getInitials(user.name, user.email)}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-semibold" style={{ color: 'var(--bz-fg)' }}>
                              {user.name || user.username || 'کاربر بدون نام'}
                            </p>
                            <p className="truncate text-[11px]" dir="ltr" style={{ color: 'var(--bz-muted-fg)' }}>
                              {user.email || user.username || '—'}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3.5">
                        {isOwner ? (
                          <select
                            value={user.role}
                            disabled={actionBusyId === user.id}
                            onChange={(e) => void handleRoleChange(user.id, e.target.value)}
                            aria-label={`نقش کاربر ${user.name || user.email || ''}`}
                            className="h-8 rounded-lg border px-2 text-[11px] font-medium"
                            style={{
                              borderColor: 'var(--bz-border)',
                              background: 'var(--bz-popover)',
                              color: 'var(--bz-fg)',
                            }}
                          >
                            <option value="USER">کاربر</option>
                            <option value="ADMIN">مدیر</option>
                            <option value="OWNER">مالک</option>
                          </select>
                        ) : (
                          <span className="font-medium" style={{ color: 'var(--bz-fg)' }}>
                            {user.role === 'OWNER'
                              ? 'مالک'
                              : user.role === 'ADMIN'
                                ? 'مدیر'
                                : 'کاربر'}
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 bz-tabular" style={{ color: 'var(--bz-muted-fg)' }}>
                        سطح {formatFaNumber(user.stats.level)} · {formatFaNumber(user.stats.xp)} امتیاز ·{' '}
                        {formatReadingDurationFa(user.stats.totalMinutesRead)}
                      </td>

                      <td className="px-4 py-3.5">
                        <span
                          className="font-medium"
                          style={{ color: user.banned ? 'var(--bz-danger)' : 'var(--bz-success)' }}
                        >
                          {user.banned ? 'مسدود' : 'فعال'}
                        </span>
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedUser(user)}
                            className="h-8 rounded-lg border px-2.5 text-[11px] font-medium"
                            style={{
                              borderColor: 'var(--bz-border)',
                              background: 'var(--bz-popover)',
                              color: 'var(--bz-fg)',
                            }}
                          >
                            جزئیات
                          </button>

                          {user.banned ? (
                            <button
                              type="button"
                              disabled={actionBusyId === user.id}
                              onClick={() => void handleUnban(user)}
                              className="h-8 rounded-lg border px-2.5 text-[11px] font-medium"
                              style={{
                                borderColor: 'var(--bz-success)',
                                color: 'var(--bz-success)',
                              }}
                            >
                              رفع مسدودیت
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={actionBusyId === user.id || user.role === 'OWNER'}
                              onClick={() => {
                                setBanTarget(user)
                                setBanReason('')
                              }}
                              className="h-8 rounded-lg border px-2.5 text-[11px] font-medium disabled:opacity-35"
                              style={{
                                borderColor: 'var(--bz-border)',
                                color: 'var(--bz-danger)',
                              }}
                            >
                              مسدودسازی
                            </button>
                          )}

                          {isOwner && user.role !== 'OWNER' && (
                            <button
                              type="button"
                              disabled={actionBusyId === user.id}
                              onClick={() => setDeleteTarget(user)}
                              title="حذف حساب کاربر"
                              aria-label={`حذف کاربر ${user.name || user.email || ''}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border"
                              style={{
                                borderColor: 'var(--bz-border)',
                                color: 'var(--bz-danger)',
                              }}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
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
      )}

      {/* TAB 4: EPUB STUDIO */}
      {activeTab === 'epub' && (
        <ContentStudio
          initialSection="epub"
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
          onSectionChange={(sec) => {
            if (sec === 'epub') changeTab('epub')
            else if (sec === 'reader') changeTab('library')
          }}
        />
      )}

      {/* USER DETAILS MODAL */}
      {selectedUser && (
        <div
          className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => setSelectedUser(null)}
          role="dialog"
          aria-modal="true"
          aria-label="جزئیات حساب کاربر"
        >
          <div
            className="bz-admin-card w-full max-w-lg p-6"
            onClick={(e) => e.stopPropagation()}
            style={{ background: 'var(--bz-card)' }}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold" style={{ color: 'var(--bz-fg)' }}>
                {selectedUser.name || selectedUser.username || 'جزئیات کاربر'}
              </h3>
              <button
                type="button"
                onClick={() => setSelectedUser(null)}
                aria-label="بستن"
                className="opacity-70 hover:opacity-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mb-4 text-xs" dir="ltr" style={{ color: 'var(--bz-muted-fg)' }}>
              {selectedUser.email || 'بدون ایمیل'}
            </p>
            <div className="grid grid-cols-2 gap-3 text-xs">
              {[
                { label: 'جلسات مطالعه', value: formatFaNumber(selectedUser.stats.sessionsCount) },
                { label: 'کتاب‌های تکمیل‌شده', value: formatFaNumber(selectedUser.stats.booksCompleted) },
                { label: 'زمان مطالعه', value: formatReadingDurationFa(selectedUser.stats.totalMinutesRead) },
                { label: 'واژگان ذخیره‌شده', value: formatFaNumber(selectedUser.stats.vocabulariesCount) },
                { label: 'رشته مطالعه (روز)', value: formatFaNumber(selectedUser.stats.streakDays) },
                { label: 'دستاوردها', value: formatFaNumber(selectedUser.stats.achievementsCount) },
              ].map((row) => (
                <div key={row.label} className="bz-admin-card-subtle p-3">
                  <span className="block text-[11px]" style={{ color: 'var(--bz-muted-fg)' }}>
                    {row.label}
                  </span>
                  <span className="mt-1 block text-sm font-bold bz-tabular" style={{ color: 'var(--bz-fg)' }}>
                    {row.value}
                  </span>
                </div>
              ))}
            </div>
            {selectedUser.banned && selectedUser.banReason && (
              <div
                className="mt-4 rounded-lg border p-3 text-xs"
                style={{
                  borderColor: 'var(--bz-danger)',
                  background: 'var(--bz-danger-soft)',
                  color: 'var(--bz-fg)',
                }}
              >
                علت مسدودسازی: {selectedUser.banReason}
              </div>
            )}
          </div>
        </div>
      )}

      {/* BAN DIALOG */}
      {banTarget && (
        <div
          className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => setBanTarget(null)}
          role="dialog"
          aria-modal="true"
          aria-label="مسدودسازی کاربر"
        >
          <div
            className="bz-admin-card w-full max-w-md space-y-4 p-6"
            onClick={(e) => e.stopPropagation()}
            style={{ background: 'var(--bz-card)' }}
          >
            <h3 className="text-base font-bold" style={{ color: 'var(--bz-fg)' }}>
              مسدودسازی {banTarget.name || banTarget.email}
            </h3>
            <div>
              <label
                htmlFor="bz-ban-reason"
                className="mb-1.5 block text-xs font-medium"
                style={{ color: 'var(--bz-muted-fg)' }}
              >
                علت مسدودسازی
              </label>
              <textarea
                id="bz-ban-reason"
                rows={3}
                value={banReason}
                onChange={(e) => setBanReason(e.target.value)}
                placeholder="مثال: نقض قوانین استفاده از پلتفرم"
                className="w-full rounded-lg border p-3 text-xs"
                style={{
                  borderColor: 'var(--bz-border)',
                  background: 'var(--bz-popover)',
                  color: 'var(--bz-fg)',
                }}
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setBanTarget(null)}
                className="h-9 rounded-lg border px-4 text-xs font-medium"
                style={{ borderColor: 'var(--bz-border)', color: 'var(--bz-fg)' }}
              >
                انصراف
              </button>
              <button
                type="button"
                disabled={actionBusyId === banTarget.id}
                onClick={() => void handleConfirmBan()}
                className="h-9 rounded-lg px-4 text-xs font-semibold text-white"
                style={{ background: 'var(--bz-danger)' }}
              >
                تأیید مسدودسازی
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE CONFIRM DIALOG */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => setDeleteTarget(null)}
          role="dialog"
          aria-modal="true"
          aria-label="حذف حساب کاربر"
        >
          <div
            className="bz-admin-card w-full max-w-md space-y-4 p-6"
            onClick={(e) => e.stopPropagation()}
            style={{ background: 'var(--bz-card)' }}
          >
            <h3 className="text-base font-bold" style={{ color: 'var(--bz-fg)' }}>
              حذف دائمی حساب کاربری
            </h3>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--bz-muted-fg)' }}>
              آیا از حذف کامل حساب «{deleteTarget.name || deleteTarget.email}» اطمینان دارید؟ این عملیات قابل بازگشت نیست.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="h-9 rounded-lg border px-4 text-xs font-medium"
                style={{ borderColor: 'var(--bz-border)', color: 'var(--bz-fg)' }}
              >
                انصراف
              </button>
              <button
                type="button"
                disabled={actionBusyId === deleteTarget.id}
                onClick={() => void handleConfirmDelete()}
                className="h-9 rounded-lg px-4 text-xs font-semibold text-white"
                style={{ background: 'var(--bz-danger)' }}
              >
                حذف دائمی
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
