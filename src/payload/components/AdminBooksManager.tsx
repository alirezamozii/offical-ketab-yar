'use client'

import React, { useEffect, useMemo, useState } from 'react'
import {
  ArrowUpDown,
  BookOpen,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileJson,
  FileUp,
  Languages,
  Loader2,
  MoreHorizontal,
  PencilLine,
  Plus,
  Search,
  Trash2,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import {
  computeBookCompleteness,
  downloadCsvFile,
} from '@/lib/admin-automation'
import { formatFaNumber, getCefrLabelFa } from '@/lib/admin-helpers'
import { cn } from '@/lib/utils'
import { CEFR_LEVELS, type AdminAuthorRecord, type AdminBookRecord } from './admin-types'
import {
  deleteBookAdminAction,
  listAuthorsAdminAction,
  listBooksAdminAction,
  toggleBookPublishAdminAction,
} from './cms-crud-actions'
import { importBookContentAction, importFullBookBundleAction } from './content-actions'
import { AdminBookWizard } from './AdminBookWizard'
import { ContentStudio } from './ContentStudio'
import { InlinePromptAssistant } from './InlinePromptAssistant'
import { SearchableSelect } from './SearchableSelect'

export type BooksManagerView = 'list' | 'wizard' | 'epub' | 'reader'

export interface AdminBooksManagerProps {
  books: AdminBookRecord[]
  authors: AdminAuthorRecord[]
  initialView?: BooksManagerView
  initialBookSlug?: string
  onRouteChange?: (view: BooksManagerView, bookSlug?: string) => void
  onBooksChange: (books: AdminBookRecord[]) => void
  onAuthorsChange: (authors: AdminAuthorRecord[]) => void
  onNotify: (type: 'success' | 'error', text: string) => void
  onFullWidthChange?: (fullWidth: boolean) => void
}

type SortField = 'title' | 'level' | 'pages' | 'year' | 'status'
type SortDir = 'asc' | 'desc'
type BookStatusFilter = 'all' | 'published' | 'draft' | 'needsContent'
type EpubMode = 'studio' | 'json'

const LEVEL_RANK: Record<AdminBookRecord['level'], number> = {
  A1: 1,
  A2: 2,
  B1: 3,
  B2: 4,
  C1: 5,
  C2: 6,
}

const SUB_TABS: Array<{
  id: BooksManagerView
  label: string
  icon: React.ComponentType<{ className?: string }>
}> = [
  { id: 'list', label: 'فهرست کتاب‌ها', icon: BookOpen },
  { id: 'wizard', label: 'ورود کتاب جدید', icon: Plus },
  { id: 'epub', label: 'محتوا و ترجمه', icon: FileUp },
  { id: 'reader', label: 'ویرایشگر کتاب‌خوان', icon: Languages },
]

const BookCoverThumb: React.FC<{ book: AdminBookRecord }> = ({ book }) => {
  const [imgFailed, setImgFailed] = useState(false)
  const hasImage = Boolean(book.coverImageUrl) && !imgFailed

  if (hasImage) {
    return (
      <img
        src={book.coverImageUrl}
        alt={book.title}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className="h-10 w-7 shrink-0 rounded-[4px] border border-border/40 object-cover"
      />
    )
  }

  return (
    <span
      aria-hidden="true"
      className="h-10 w-7 shrink-0 rounded-[4px] border border-border/40"
      style={{
        background: `linear-gradient(155deg, ${book.coverFrom || '#3b2d1f'}, ${book.coverTo || '#1a140e'})`,
      }}
    />
  )
}

export const AdminBooksManager: React.FC<AdminBooksManagerProps> = ({
  books,
  authors,
  initialView = 'list',
  initialBookSlug = '',
  onRouteChange,
  onBooksChange,
  onAuthorsChange,
  onNotify,
  onFullWidthChange,
}) => {
  const [view, setView] = useState<BooksManagerView>(initialView)
  const [activeBookSlug, setActiveBookSlug] = useState<string>(initialBookSlug)
  const [editingBook, setEditingBook] = useState<AdminBookRecord | null>(null)
  const [query, setQuery] = useState('')
  const [levelFilter, setLevelFilter] = useState<string>('all')
  const [statusFilter, setStatusFilter] = useState<BookStatusFilter>('all')
  const [sortField, setSortField] = useState<SortField>('title')
  const [sortDir, setSortDir] = useState<SortDir>('asc')
  const [epubMode, setEpubMode] = useState<EpubMode>('studio')
  const [sharedEpubDraft, setSharedEpubDraft] = useState<any | null>(null)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [busyId, setBusyId] = useState<string | null>(null)
  const [bulkBusy, setBulkBusy] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<AdminBookRecord | null>(null)
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false)

  useEffect(() => {
    setView(initialView)
  }, [initialView])

  useEffect(() => {
    if (initialBookSlug) {
      setActiveBookSlug(initialBookSlug)
    }
  }, [initialBookSlug])

  useEffect(() => {
    onFullWidthChange?.(view === 'reader' && Boolean(activeBookSlug || books[0]?.slug))
    return () => {
      onFullWidthChange?.(false)
    }
  }, [activeBookSlug, books, onFullWidthChange, view])

  useEffect(() => {
    setSelectedIds((prev) => prev.filter((id) => books.some((b) => b.id === id)))
  }, [books])

  const changeView = (nextView: BooksManagerView, slugOverride?: string) => {
    const nextSlug = slugOverride !== undefined ? slugOverride : activeBookSlug
    if (slugOverride !== undefined) {
      setActiveBookSlug(slugOverride)
    }
    setView(nextView)
    onRouteChange?.(nextView, nextSlug)
  }

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortField(field)
      setSortDir(field === 'pages' || field === 'year' ? 'desc' : 'asc')
    }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = books.filter((b) => {
      if (levelFilter !== 'all' && b.level !== levelFilter) return false
      if (statusFilter === 'published' && !b.isPublished) return false
      if (statusFilter === 'draft' && b.isPublished) return false
      if (statusFilter === 'needsContent' && Math.max(b.pagesLength || 0, b.pageCount || 0) > 0) {
        return false
      }
      if (!q) return true
      return (
        b.title.toLowerCase().includes(q) ||
        b.slug.toLowerCase().includes(q) ||
        b.authorName.toLowerCase().includes(q) ||
        b.authorNameFa.toLowerCase().includes(q)
      )
    })

    const dir = sortDir === 'asc' ? 1 : -1
    return [...list].sort((a, b) => {
      switch (sortField) {
        case 'title':
          return a.title.localeCompare(b.title) * dir
        case 'level':
          return ((LEVEL_RANK[a.level] || 0) - (LEVEL_RANK[b.level] || 0)) * dir
        case 'pages': {
          const ap = Math.max(a.pagesLength || 0, a.pageCount || 0)
          const bp = Math.max(b.pagesLength || 0, b.pageCount || 0)
          return (ap - bp) * dir
        }
        case 'year':
          return ((a.publishedYear || 0) - (b.publishedYear || 0)) * dir
        case 'status':
          return (Number(a.isPublished) - Number(b.isPublished)) * dir
      }
    })
  }, [books, levelFilter, query, sortDir, sortField, statusFilter])

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((b) => selectedIds.includes(b.id))

  const toggleSelectAll = () => {
    if (allFilteredSelected) {
      const visibleSet = new Set(filtered.map((b) => b.id))
      setSelectedIds((prev) => prev.filter((id) => !visibleSet.has(id)))
    } else {
      const next = new Set(selectedIds)
      for (const b of filtered) next.add(b.id)
      setSelectedIds(Array.from(next))
    }
  }

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    )
  }

  const activeBookRecord = useMemo(
    () => books.find((b) => b.slug === activeBookSlug) || null,
    [activeBookSlug, books],
  )

  const needsContentCount = useMemo(
    () => books.filter((b) => Math.max(b.pagesLength || 0, b.pageCount || 0) === 0).length,
    [books],
  )

  const refreshBooksAndAuthors = async (focusSlug?: string) => {
    const [nextBooks, nextAuthors] = await Promise.all([
      listBooksAdminAction().catch(() => null),
      listAuthorsAdminAction().catch(() => null),
    ])
    if (nextBooks) onBooksChange(nextBooks)
    if (nextAuthors) onAuthorsChange(nextAuthors)
    if (focusSlug) {
      setActiveBookSlug(focusSlug)
      onRouteChange?.(view, focusSlug)
    }
  }

  const handleOpenNewWizard = () => {
    setEditingBook(null)
    changeView('wizard', '')
  }

  const handleOpenEditWizard = (book: AdminBookRecord) => {
    setEditingBook(book)
    changeView('wizard', book.slug)
  }

  const handleOpenTranslate = (bookSlug: string) => {
    setEpubMode('studio')
    changeView('epub', bookSlug)
  }

  const handleOpenReader = (bookSlug: string) => {
    changeView('reader', bookSlug)
  }

  const handleWizardSaved = ({
    book,
    author,
  }: {
    book: AdminBookRecord
    author?: AdminAuthorRecord
  }) => {
    const existsBook = books.some((b) => b.id === book.id)
    onBooksChange(
      existsBook ? books.map((b) => (b.id === book.id ? book : b)) : [book, ...books],
    )
    if (author) {
      const existsAuthor = authors.some((a) => a.id === author.id)
      onAuthorsChange(
        existsAuthor ? authors.map((a) => (a.id === author.id ? author : a)) : [author, ...authors],
      )
    }
    setActiveBookSlug(book.slug)
    onRouteChange?.(view, book.slug)
  }

  const handleTogglePublish = async (book: AdminBookRecord) => {
    setBusyId(book.id)
    try {
      const res = await toggleBookPublishAdminAction(book.id, !book.isPublished)
      if (!res.success || !res.data) {
        onNotify('error', res.message)
        return
      }
      onBooksChange(books.map((b) => (b.id === res.data!.id ? res.data! : b)))
      onNotify('success', res.message)
    } finally {
      setBusyId(null)
    }
  }

  const handleNextStepAction = (book: AdminBookRecord) => {
    const { nextStep } = computeBookCompleteness(book)
    switch (nextStep.action) {
      case 'epub':
        handleOpenTranslate(book.slug)
        break
      case 'publish':
        void handleTogglePublish(book)
        break
      case 'wizard':
        handleOpenEditWizard(book)
        break
      case 'reader':
        handleOpenReader(book.slug)
        break
    }
  }

  const handleDeleteBook = async () => {
    if (!deleteTarget) return
    setBusyId(deleteTarget.id)
    try {
      const res = await deleteBookAdminAction(deleteTarget.id)
      if (!res.success) {
        onNotify('error', res.message)
        return
      }
      onBooksChange(books.filter((b) => b.id !== deleteTarget.id))
      onNotify('success', res.message)
      setDeleteTarget(null)
    } finally {
      setBusyId(null)
    }
  }

  const handleBulkPublish = async (publish: boolean) => {
    if (selectedIds.length === 0) return
    setBulkBusy(true)
    try {
      const targets = books.filter((b) => selectedIds.includes(b.id) && b.isPublished !== publish)
      if (targets.length === 0) {
        onNotify('success', publish ? 'همه کتاب‌های انتخاب‌شده منتشر هستند.' : 'همه کتاب‌های انتخاب‌شده پیش‌نویس هستند.')
        return
      }
      const updatedMap = new Map<string, AdminBookRecord>()
      let failures = 0
      for (const book of targets) {
        const res = await toggleBookPublishAdminAction(book.id, publish)
        if (res.success && res.data) {
          updatedMap.set(res.data.id, res.data)
        } else {
          failures++
        }
      }
      if (updatedMap.size > 0) {
        onBooksChange(books.map((b) => updatedMap.get(b.id) || b))
      }
      if (failures === 0) {
        onNotify(
          'success',
          `${formatFaNumber(updatedMap.size)} کتاب ${publish ? 'منتشر شد' : 'به پیش‌نویس منتقل شد'}.`,
        )
      } else {
        onNotify(
          'error',
          `${formatFaNumber(updatedMap.size)} کتاب به‌روزرسانی شد، ${formatFaNumber(failures)} مورد ناموفق بود.`,
        )
      }
      setSelectedIds([])
    } finally {
      setBulkBusy(false)
    }
  }

  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) return
    setBulkBusy(true)
    try {
      const removedIds = new Set<string>()
      let failures = 0
      for (const id of selectedIds) {
        const res = await deleteBookAdminAction(id)
        if (res.success) removedIds.add(id)
        else failures++
      }
      if (removedIds.size > 0) {
        onBooksChange(books.filter((b) => !removedIds.has(b.id)))
      }
      setSelectedIds([])
      setBulkDeleteOpen(false)
      if (failures === 0) {
        onNotify('success', `${formatFaNumber(removedIds.size)} کتاب حذف شد.`)
      } else {
        onNotify(
          'error',
          `${formatFaNumber(removedIds.size)} کتاب حذف شد، ${formatFaNumber(failures)} مورد ناموفق بود.`,
        )
      }
    } finally {
      setBulkBusy(false)
    }
  }

  const handleExportCsv = () => {
    downloadCsvFile(
      'bookzi-books',
      ['عنوان', 'اسلاگ', 'نویسنده', 'سطح', 'سال انتشار', 'تعداد صفحات', 'وضعیت', 'تکمیل (%)'],
      filtered.map((b) => {
        const comp = computeBookCompleteness(b)
        return [
          b.title,
          b.slug,
          b.authorNameFa || b.authorName || '',
          b.level,
          b.publishedYear || '',
          Math.max(b.pagesLength || 0, b.pageCount || 0),
          b.isPublished ? 'منتشر شده' : 'پیش‌نویس',
          comp.percent,
        ]
      }),
    )
    onNotify('success', `خروجی CSV شامل ${formatFaNumber(filtered.length)} کتاب آماده شد.`)
  }

  const handleDirectBundleImport = async (rawJson: string) => {
    const res = await importFullBookBundleAction(rawJson)
    if (res.success) {
      await refreshBooksAndAuthors(res.bookSlug)
      onNotify('success', 'پکیج کامل کتاب (نویسنده، مشخصات و صفحات) ثبت و فهرست به‌روزرسانی شد.')
    }
    return {
      success: res.success,
      message: res.success
        ? 'پکیج کامل کتاب با موفقیت ذخیره شد و در فهرست زیر نمایش داده می‌شود.'
        : 'ثبت پکیج کامل کتاب ناموفق بود.',
      details: res.log,
      bookSlug: res.bookSlug,
    }
  }

  const handleDirectContentImport = async (rawJson: string) => {
    const res = await importBookContentAction(rawJson)
    if (res.success) {
      await refreshBooksAndAuthors(res.bookSlug || activeBookSlug)
      onNotify('success', 'فصل‌ها و صفحات دوزبانه با موفقیت در کتاب ثبت شدند.')
    }
    return {
      success: res.success,
      message: res.success
        ? 'محتوا و ترجمه صفحات با موفقیت ثبت شد.'
        : 'ثبت محتوای کتاب ناموفق بود.',
      details: res.log,
      bookSlug: res.bookSlug || activeBookSlug,
    }
  }

  const SortHeaderButton: React.FC<{ field: SortField; label: string }> = ({ field, label }) => {
    const active = sortField === field
    return (
      <button
        type="button"
        onClick={() => handleSort(field)}
        className={cn(
          'inline-flex items-center gap-1 font-semibold transition-colors hover:text-foreground',
          active ? 'text-foreground' : 'text-muted-foreground',
        )}
      >
        <span>{label}</span>
        <ArrowUpDown className={cn('h-3 w-3', active ? 'opacity-100' : 'opacity-45')} />
      </button>
    )
  }

  return (
    <div className="space-y-5">
      {/* Section Header + Minimal Underline Sub-navigation */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border/60">
        <div className="pb-3">
          <h1 className="text-2xl font-extrabold tracking-tight text-foreground">کتاب‌ها</h1>
          <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
            {formatFaNumber(books.length)} عنوان ·{' '}
            {formatFaNumber(books.filter((b) => b.isPublished).length)} منتشر شده
            {needsContentCount > 0 ? ` · ${formatFaNumber(needsContentCount)} بدون محتوا` : ''}
          </p>
        </div>

        <div
          role="tablist"
          aria-label="ابزارهای مدیریت کتاب"
          className="flex flex-wrap items-center gap-1"
        >
          {SUB_TABS.map((tab) => {
            const Icon = tab.icon
            const active = view === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  if (tab.id === 'wizard') {
                    setEditingBook(null)
                    changeView('wizard', '')
                  } else {
                    changeView(tab.id)
                  }
                }}
                className={cn(
                  'relative inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap px-3 text-xs font-medium transition-colors',
                  active
                    ? 'font-semibold text-primary'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{tab.label}</span>
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-primary"
                  />
                )}
              </button>
            )
          })}
        </div>
      </div>

      {/* VIEW 1: BOOKS LIST */}
      {view === 'list' && (
        <div className="space-y-4">
          <InlinePromptAssistant
            promptIds={['full-bundle']}
            title="پرامپت پکیج کامل کتاب"
            description="پرامپت جامع را کپی کنید و خروجی JSON کامل کتاب (نویسنده، مشخصات و صفحات) را همین‌جا ثبت نمایید."
            onDirectImport={handleDirectBundleImport}
            importLabel="ثبت مستقیم پکیج کامل کتاب"
            onOpenImportedBook={(slug) => handleOpenReader(slug)}
          />

          {/* Filters & Toolbar */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="جستجوی عنوان کتاب، اسلاگ یا نویسنده..."
                aria-label="جستجو در فهرست کتاب‌ها"
                className="h-9 rounded-lg pr-9 text-xs"
              />
            </div>

            <SearchableSelect
              value={levelFilter}
              onValueChange={setLevelFilter}
              options={[
                { value: 'all', label: 'همه سطوح', keywords: 'all همه' },
                ...CEFR_LEVELS.map((lvl) => ({
                  value: lvl.value,
                  label: getCefrLabelFa(lvl.value),
                  keywords: `${lvl.value} ${lvl.label}`,
                })),
              ]}
              placeholder="همه سطوح"
              searchPlaceholder="جستجوی سطح..."
              ariaLabel="فیلتر بر اساس سطح زبان"
              className="h-9 w-[156px] text-xs"
            />

            <div className="inline-flex rounded-lg border border-border/70 bg-muted/40 p-0.5">
              {(
                [
                  { id: 'all', label: 'همه' },
                  { id: 'published', label: 'منتشر شده' },
                  { id: 'draft', label: 'پیش‌نویس' },
                  { id: 'needsContent', label: 'نیاز به محتوا' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setStatusFilter(item.id)}
                  className={cn(
                    'rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors',
                    statusFilter === item.id
                      ? 'bg-card font-semibold text-foreground'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              className="h-9 rounded-lg text-xs"
            >
              <Download className="ml-1.5 h-3.5 w-3.5" />
              خروجی CSV
            </Button>

            <Button type="button" size="sm" onClick={handleOpenNewWizard} className="h-9 rounded-lg text-xs">
              <Plus className="ml-1.5 h-3.5 w-3.5" />
              ورود کتاب جدید
            </Button>
          </div>

          {/* Bulk Action Bar */}
          {selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 px-4 py-2.5 text-xs">
              <span className="font-semibold text-foreground tabular-nums">
                {formatFaNumber(selectedIds.length)} کتاب انتخاب شده است
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={bulkBusy}
                  onClick={() => void handleBulkPublish(true)}
                  className="h-8 rounded-lg text-xs"
                >
                  {bulkBusy ? <Loader2 className="ml-1.5 h-3.5 w-3.5 animate-spin" /> : <Eye className="ml-1.5 h-3.5 w-3.5" />}
                  انتشار گروهی
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={bulkBusy}
                  onClick={() => void handleBulkPublish(false)}
                  className="h-8 rounded-lg text-xs"
                >
                  <EyeOff className="ml-1.5 h-3.5 w-3.5" />
                  انتقال به پیش‌نویس
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={bulkBusy}
                  onClick={() => setBulkDeleteOpen(true)}
                  className="h-8 rounded-lg text-xs"
                >
                  <Trash2 className="ml-1.5 h-3.5 w-3.5" />
                  حذف گروهی
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setSelectedIds([])}
                  className="h-8 rounded-lg text-xs text-muted-foreground"
                >
                  لغو انتخاب
                </Button>
              </div>
            </div>
          )}

          {/* Table */}
          <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-right text-xs">
                <thead className="border-b border-border/70 bg-muted/40 text-muted-foreground">
                  <tr>
                    <th className="w-10 px-4 py-3">
                      <input
                        type="checkbox"
                        checked={allFilteredSelected}
                        onChange={toggleSelectAll}
                        aria-label="انتخاب همه کتاب‌های نمایش‌داده‌شده"
                        className="h-3.5 w-3.5 cursor-pointer rounded border-border accent-primary"
                      />
                    </th>
                    <th className="px-3 py-3">
                      <SortHeaderButton field="title" label="کتاب" />
                    </th>
                    <th className="px-3 py-3 font-semibold">نویسنده</th>
                    <th className="px-3 py-3">
                      <SortHeaderButton field="level" label="سطح" />
                    </th>
                    <th className="px-3 py-3">
                      <SortHeaderButton field="pages" label="صفحات / سال" />
                    </th>
                    <th className="px-3 py-3 font-semibold">آمادگی و گام بعد</th>
                    <th className="px-3 py-3">
                      <SortHeaderButton field="status" label="وضعیت" />
                    </th>
                    <th className="px-4 py-3 text-left font-semibold">عملیات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-14 text-center text-muted-foreground">
                        کتابی با این فیلتر یافت نشد. می‌توانید از «ورود کتاب جدید» یا پرامپت پکیج
                        کامل کتاب استفاده کنید.
                      </td>
                    </tr>
                  ) : (
                    filtered.map((book) => {
                      const pageTotal = Math.max(book.pagesLength || 0, book.pageCount || 0)
                      const comp = computeBookCompleteness(book)
                      const checked = selectedIds.includes(book.id)

                      return (
                        <tr
                          key={book.id}
                          className={cn(
                            'transition-colors hover:bg-muted/30',
                            checked && 'bg-primary/[0.04]',
                          )}
                        >
                          <td className="px-4 py-3">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleSelectOne(book.id)}
                              aria-label={`انتخاب کتاب ${book.title}`}
                              className="h-3.5 w-3.5 cursor-pointer rounded border-border accent-primary"
                            />
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex items-center gap-3">
                              <BookCoverThumb book={book} />
                              <div className="min-w-0">
                                <button
                                  type="button"
                                  dir="ltr"
                                  onClick={() => handleOpenReader(book.slug)}
                                  className="block max-w-[230px] truncate text-left font-semibold text-foreground transition-colors hover:text-primary"
                                >
                                  {book.title}
                                </button>
                                <span
                                  dir="ltr"
                                  className="mt-0.5 block max-w-[230px] truncate font-mono text-[10px] text-muted-foreground"
                                >
                                  {book.slug}
                                </span>
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-3 text-muted-foreground">
                            {book.authorNameFa || book.authorName || 'نامشخص'}
                          </td>
                          <td className="px-3 py-3 font-semibold text-foreground tabular-nums">
                            {book.level}
                          </td>
                          <td className="px-3 py-3 tabular-nums text-muted-foreground">
                            {formatFaNumber(pageTotal)} ص
                            {book.publishedYear ? ` · ${book.publishedYear}` : ''}
                          </td>
                          <td className="px-3 py-3">
                            <div className="space-y-0.5">
                              <span className="block font-medium text-foreground tabular-nums">
                                {formatFaNumber(comp.percent)}٪ تکمیل
                              </span>
                              <span className="block text-[11px] text-muted-foreground">
                                {comp.nextStep.hint}
                              </span>
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <span
                              className={
                                book.isPublished
                                  ? 'font-medium text-emerald-600 dark:text-emerald-400'
                                  : 'text-muted-foreground'
                              }
                            >
                              {book.isPublished ? 'منتشر شده' : 'پیش‌نویس'}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-end gap-1.5">
                              <Button
                                type="button"
                                variant={comp.nextStep.kind === 'ready' ? 'ghost' : 'outline'}
                                size="sm"
                                disabled={busyId === book.id}
                                onClick={() => handleNextStepAction(book)}
                                className="h-8 rounded-lg px-2.5 text-[11px] whitespace-nowrap"
                              >
                                {busyId === book.id ? (
                                  <Loader2 className="ml-1 h-3.5 w-3.5 animate-spin" />
                                ) : null}
                                {comp.nextStep.label}
                              </Button>

                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    aria-label={`عملیات بیشتر برای ${book.title}`}
                                    className="h-8 w-8 rounded-lg text-muted-foreground hover:text-foreground"
                                  >
                                    <MoreHorizontal className="h-4 w-4" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="start" className="w-48 text-right">
                                  <DropdownMenuItem onClick={() => handleOpenEditWizard(book)}>
                                    <PencilLine className="ml-2 h-3.5 w-3.5" />
                                    ویرایش مشخصات
                                  </DropdownMenuItem>
                                  <DropdownMenuItem onClick={() => handleOpenTranslate(book.slug)}>
                                    <FileUp className="ml-2 h-3.5 w-3.5" />
                                    محتوا و ترجمه
                                  </DropdownMenuItem>
                                  <DropdownMenuItem onClick={() => handleOpenReader(book.slug)}>
                                    <Languages className="ml-2 h-3.5 w-3.5" />
                                    ویرایشگر کتاب‌خوان
                                  </DropdownMenuItem>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem
                                    disabled={busyId === book.id}
                                    onClick={() => void handleTogglePublish(book)}
                                  >
                                    {book.isPublished ? (
                                      <>
                                        <EyeOff className="ml-2 h-3.5 w-3.5" />
                                        انتقال به پیش‌نویس
                                      </>
                                    ) : (
                                      <>
                                        <Eye className="ml-2 h-3.5 w-3.5" />
                                        انتشار در سایت
                                      </>
                                    )}
                                  </DropdownMenuItem>
                                  <DropdownMenuItem asChild>
                                    <a
                                      href={`/books/${encodeURIComponent(book.slug)}`}
                                      target="_blank"
                                      rel="noreferrer"
                                    >
                                      <ExternalLink className="ml-2 h-3.5 w-3.5" />
                                      مشاهده در سایت
                                    </a>
                                  </DropdownMenuItem>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem
                                    variant="destructive"
                                    onClick={() => setDeleteTarget(book)}
                                  >
                                    <Trash2 className="ml-2 h-3.5 w-3.5" />
                                    حذف کتاب
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </div>
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 2: GUIDED BOOK ENTRY WIZARD */}
      {view === 'wizard' && (
        <AdminBookWizard
          key={editingBook?.id || 'new'}
          authors={authors}
          allBooks={books}
          editingBook={editingBook}
          initialEpubData={editingBook ? null : sharedEpubDraft}
          onEpubParsed={(d) => setSharedEpubDraft(d)}
          onCancel={() => {
            setEditingBook(null)
            changeView('list', '')
          }}
          onSaved={handleWizardSaved}
          onRefreshAfterImport={refreshBooksAndAuthors}
          onOpenTranslateStudio={handleOpenTranslate}
          onOpenReaderEditor={handleOpenReader}
        />
      )}

      {/* VIEW 3: CONTENT, TRANSLATION & EPUB STUDIO (clean 2-mode switcher) */}
      {view === 'epub' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-3">
            <div className="inline-flex rounded-lg border border-border/70 bg-muted/40 p-0.5">
              <button
                type="button"
                onClick={() => setEpubMode('studio')}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                  epubMode === 'studio'
                    ? 'bg-card font-semibold text-foreground'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <FileUp className="h-3.5 w-3.5" />
                EPUB و ترجمه دسته‌ای
              </button>
              <button
                type="button"
                onClick={() => setEpubMode('json')}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                  epubMode === 'json'
                    ? 'bg-card font-semibold text-foreground'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <FileJson className="h-3.5 w-3.5" />
                ورود مستقیم JSON
              </button>
            </div>

            {activeBookRecord && (
              <p className="text-xs text-muted-foreground">
                <span dir="ltr" className="font-semibold text-foreground">
                  {activeBookRecord.title}
                </span>
              </p>
            )}
          </div>

          {epubMode === 'json' ? (
            <InlinePromptAssistant
              promptIds={['book-content', 'epub-batch']}
              defaultOpen
              title="پرامپت محتوا و ترجمه دسته‌ای"
              contextSuffix={
                activeBookRecord
                  ? `bookTitle: ${activeBookRecord.title}\nbookSlug: ${activeBookRecord.slug}\nlevel: ${activeBookRecord.level}`
                  : undefined
              }
              onDirectImport={handleDirectContentImport}
              importLabel="ثبت صفحات در کتاب"
              onOpenImportedBook={(slug) => handleOpenReader(slug)}
            />
          ) : (
            <ContentStudio
              initialSection="epub"
              initialBookSlug={activeBookSlug}
              initialParsedEpub={sharedEpubDraft}
              onParsedEpubChange={setSharedEpubDraft}
              hideSectionTabs
              onBookSelect={(slug) => {
                setActiveBookSlug(slug)
                onRouteChange?.('epub', slug)
              }}
              onSectionChange={(sec) => {
                if (sec === 'reader') changeView('reader')
                else if (sec === 'epub') changeView('epub')
              }}
            />
          )}
        </div>
      )}

      {/* VIEW 4: EMBEDDED BILINGUAL READER EDITOR */}
      {view === 'reader' && (
        <ContentStudio
          initialSection="reader"
          initialBookSlug={activeBookSlug}
          hideSectionTabs
          onBookSelect={(slug) => {
            setActiveBookSlug(slug)
            onRouteChange?.('reader', slug)
          }}
          onSectionChange={(sec) => {
            if (sec === 'epub') changeView('epub')
            else if (sec === 'reader') changeView('reader')
          }}
        />
      )}

      {/* Single Delete Confirmation Dialog */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent dir="rtl" className="rounded-2xl border-border/70 bg-card sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">حذف کتاب</DialogTitle>
            <DialogDescription className="text-xs leading-relaxed">
              آیا از حذف کامل کتاب «{deleteTarget?.title}» اطمینان دارید؟ این عملیات قابل بازگشت
              نیست.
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
              disabled={!deleteTarget || busyId === deleteTarget.id}
              onClick={() => void handleDeleteBook()}
              className="rounded-lg"
            >
              {busyId && <Loader2 className="ml-1.5 h-4 w-4 animate-spin" />}
              حذف نهایی
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Bulk Delete Confirmation Dialog */}
      <Dialog open={bulkDeleteOpen} onOpenChange={(o) => !o && setBulkDeleteOpen(false)}>
        <DialogContent dir="rtl" className="rounded-2xl border-border/70 bg-card sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">حذف گروهی کتاب‌ها</DialogTitle>
            <DialogDescription className="text-xs leading-relaxed">
              آیا از حذف {formatFaNumber(selectedIds.length)} کتاب انتخاب‌شده اطمینان دارید؟ این
              عملیات قابل بازگشت نیست.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setBulkDeleteOpen(false)}
              className="rounded-lg"
            >
              انصراف
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={bulkBusy || selectedIds.length === 0}
              onClick={() => void handleBulkDelete()}
              className="rounded-lg"
            >
              {bulkBusy && <Loader2 className="ml-1.5 h-4 w-4 animate-spin" />}
              حذف نهایی ({formatFaNumber(selectedIds.length)})
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
