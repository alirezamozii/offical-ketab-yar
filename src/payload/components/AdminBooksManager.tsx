'use client'

import React, { useEffect, useMemo, useState } from 'react'
import {
  BookOpen,
  ExternalLink,
  Eye,
  EyeOff,
  FileUp,
  Languages,
  Loader2,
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
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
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

export type BooksManagerView = 'list' | 'wizard' | 'epub' | 'reader'

export interface AdminBooksManagerProps {
  books: AdminBookRecord[]
  authors: AdminAuthorRecord[]
  initialView?: BooksManagerView
  initialBookSlug?: string
  onBooksChange: (books: AdminBookRecord[]) => void
  onAuthorsChange: (authors: AdminAuthorRecord[]) => void
  onNotify: (type: 'success' | 'error', text: string) => void
  onFullWidthChange?: (fullWidth: boolean) => void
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

export const AdminBooksManager: React.FC<AdminBooksManagerProps> = ({
  books,
  authors,
  initialView = 'list',
  initialBookSlug = '',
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
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'draft'>('all')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<AdminBookRecord | null>(null)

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

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return books.filter((b) => {
      if (levelFilter !== 'all' && b.level !== levelFilter) return false
      if (statusFilter === 'published' && !b.isPublished) return false
      if (statusFilter === 'draft' && b.isPublished) return false
      if (!q) return true
      return (
        b.title.toLowerCase().includes(q) ||
        b.slug.toLowerCase().includes(q) ||
        b.authorName.toLowerCase().includes(q) ||
        b.authorNameFa.toLowerCase().includes(q)
      )
    })
  }, [books, levelFilter, query, statusFilter])

  const activeBookRecord = useMemo(
    () => books.find((b) => b.slug === activeBookSlug) || null,
    [activeBookSlug, books],
  )

  const refreshBooksAndAuthors = async (focusSlug?: string) => {
    const [nextBooks, nextAuthors] = await Promise.all([
      listBooksAdminAction().catch(() => null),
      listAuthorsAdminAction().catch(() => null),
    ])
    if (nextBooks) onBooksChange(nextBooks)
    if (nextAuthors) onAuthorsChange(nextAuthors)
    if (focusSlug) setActiveBookSlug(focusSlug)
  }

  const handleOpenNewWizard = () => {
    setEditingBook(null)
    setView('wizard')
  }

  const handleOpenEditWizard = (book: AdminBookRecord) => {
    setEditingBook(book)
    setActiveBookSlug(book.slug)
    setView('wizard')
  }

  const handleOpenTranslate = (bookSlug: string) => {
    setActiveBookSlug(bookSlug)
    setView('epub')
  }

  const handleOpenReader = (bookSlug: string) => {
    setActiveBookSlug(bookSlug)
    setView('reader')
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

  return (
    <div className="space-y-5">
      {/* Section Header + Native Sub-view Switch */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-foreground">کتاب‌ها</h1>
          <p className="mt-1 text-xs text-muted-foreground tabular-nums">
            {formatFaNumber(books.length)} عنوان ·{' '}
            {formatFaNumber(books.filter((b) => b.isPublished).length)} منتشر شده · مدیریت ورود،
            ترجمه و انتشار
          </p>
        </div>

        <div
          role="tablist"
          aria-label="ابزارهای مدیریت کتاب"
          className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-border/70 bg-card p-1"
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
                  }
                  setView(tab.id)
                }}
                className={cn(
                  'inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-xs font-medium transition-colors',
                  active
                    ? 'bg-primary font-semibold text-primary-foreground shadow-sm'
                    : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                )}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* VIEW 1: BOOKS LIST */}
      {view === 'list' && (
        <div className="space-y-4">
          {/* Contextual All-in-One Bundle prompt right inside Books */}
          <InlinePromptAssistant
            promptIds={['full-bundle']}
            title="پرامپت پکیج کامل کتاب (ثبت یکجای نویسنده، مشخصات و صفحات)"
            description="با یک کلیک پرامپت جامع را کپی کنید و خروجی JSON کامل کتاب را همین‌جا ثبت نمایید تا کتاب و نویسنده بلافاصله به فهرست اضافه شوند."
            onDirectImport={handleDirectBundleImport}
            importLabel="ثبت مستقیم پکیج کامل کتاب"
            onOpenImportedBook={(slug) => handleOpenReader(slug)}
          />

          {/* Filters */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="جستجوی عنوان کتاب، اسلاگ یا نویسنده..."
                aria-label="جستجو در فهرست کتاب‌ها"
                className="rounded-lg pr-9"
              />
            </div>

            <Select value={levelFilter} onValueChange={setLevelFilter}>
              <SelectTrigger
                aria-label="فیلتر بر اساس سطح زبان"
                className="h-10 w-[150px] rounded-lg text-xs"
              >
                <SelectValue placeholder="همه سطوح" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">همه سطوح</SelectItem>
                {CEFR_LEVELS.map((lvl) => (
                  <SelectItem key={lvl.value} value={lvl.value}>
                    {getCefrLabelFa(lvl.value)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <div className="inline-flex rounded-lg border border-border/70 bg-muted/40 p-1">
              {(
                [
                  { id: 'all', label: 'همه' },
                  { id: 'published', label: 'منتشر شده' },
                  { id: 'draft', label: 'پیش‌نویس' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setStatusFilter(item.id)}
                  className={cn(
                    'rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors',
                    statusFilter === item.id
                      ? 'bg-card font-semibold text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <Button type="button" onClick={handleOpenNewWizard} className="h-10 rounded-lg">
              <Plus className="ml-1.5 h-4 w-4" />
              ورود کتاب جدید
            </Button>
          </div>

          {/* Table */}
          <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-right text-xs">
                <thead className="border-b border-border/70 bg-muted/40 text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-semibold">کتاب</th>
                    <th className="px-4 py-3 font-semibold">نویسنده</th>
                    <th className="px-4 py-3 font-semibold">سطح</th>
                    <th className="px-4 py-3 font-semibold">صفحات</th>
                    <th className="px-4 py-3 font-semibold">وضعیت</th>
                    <th className="px-4 py-3 text-left font-semibold">عملیات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-14 text-center text-muted-foreground">
                        کتابی با این فیلتر یافت نشد. می‌توانید از «ورود کتاب جدید» یا پرامپت پکیج
                        کامل کتاب استفاده کنید.
                      </td>
                    </tr>
                  ) : (
                    filtered.map((book) => {
                      const pageTotal = book.pagesLength || book.pageCount || 0
                      return (
                        <tr key={book.id} className="transition-colors hover:bg-muted/30">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <span
                                aria-hidden="true"
                                className="h-9 w-6 shrink-0 rounded-[4px] border border-border/40"
                                style={{
                                  background: `linear-gradient(155deg, ${book.coverFrom || '#3b2d1f'}, ${book.coverTo || '#1a140e'})`,
                                }}
                              />
                              <div className="min-w-0">
                                <span
                                  dir="ltr"
                                  className="block truncate font-semibold text-foreground"
                                >
                                  {book.title}
                                </span>
                                <span
                                  dir="ltr"
                                  className="mt-0.5 block truncate font-mono text-[10px] text-muted-foreground"
                                >
                                  {book.slug}
                                </span>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-muted-foreground">
                            {book.authorNameFa || book.authorName || 'نامشخص'}
                          </td>
                          <td className="px-4 py-3 font-semibold text-foreground">{book.level}</td>
                          <td className="px-4 py-3 tabular-nums text-muted-foreground">
                            {formatFaNumber(pageTotal)} صفحه
                            {book.publishedYear ? ` · ${book.publishedYear}` : ''}
                          </td>
                          <td className="px-4 py-3">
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
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => handleOpenEditWizard(book)}
                                className="h-8 rounded-lg px-2 text-[11px]"
                              >
                                <PencilLine className="ml-1 h-3.5 w-3.5" />
                                مشخصات
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => handleOpenTranslate(book.slug)}
                                className="h-8 rounded-lg px-2 text-[11px]"
                              >
                                <FileUp className="ml-1 h-3.5 w-3.5" />
                                ترجمه
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => handleOpenReader(book.slug)}
                                className="h-8 rounded-lg px-2 text-[11px]"
                              >
                                <Languages className="ml-1 h-3.5 w-3.5" />
                                کتاب‌خوان
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                disabled={busyId === book.id}
                                title={book.isPublished ? 'انتقال به پیش‌نویس' : 'انتشار کتاب'}
                                aria-label={book.isPublished ? 'انتقال به پیش‌نویس' : 'انتشار کتاب'}
                                onClick={() => void handleTogglePublish(book)}
                                className="h-8 w-8 rounded-lg text-muted-foreground hover:text-foreground"
                              >
                                {busyId === book.id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : book.isPublished ? (
                                  <EyeOff className="h-3.5 w-3.5" />
                                ) : (
                                  <Eye className="h-3.5 w-3.5" />
                                )}
                              </Button>
                              <a
                                href={`/books/${encodeURIComponent(book.slug)}`}
                                target="_blank"
                                rel="noreferrer"
                                title="مشاهده در سایت"
                                aria-label={`مشاهده ${book.title}`}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                disabled={busyId === book.id}
                                title="حذف کتاب"
                                aria-label={`حذف ${book.title}`}
                                onClick={() => setDeleteTarget(book)}
                                className="h-8 w-8 rounded-lg text-destructive hover:bg-destructive/10 hover:text-destructive"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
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
          editingBook={editingBook}
          onCancel={() => {
            setEditingBook(null)
            setView('list')
          }}
          onSaved={handleWizardSaved}
          onRefreshAfterImport={refreshBooksAndAuthors}
          onOpenTranslateStudio={handleOpenTranslate}
          onOpenReaderEditor={handleOpenReader}
        />
      )}

      {/* VIEW 3: CONTENT, TRANSLATION & EPUB STUDIO */}
      {view === 'epub' && (
        <div className="space-y-5">
          {/* Contextual translation/content prompts live right inside Books -> Content & Translation */}
          <InlinePromptAssistant
            promptIds={['book-content', 'epub-batch']}
            title="پرامپت محتوا و ترجمه دسته‌ای صفحات کتاب"
            description={
              activeBookRecord
                ? `آماده برای کتاب «${activeBookRecord.title}» (${activeBookRecord.slug}). پرامپت را کپی کنید و خروجی JSON فصل‌ها و ترجمه‌ها را مستقیم ثبت نمایید.`
                : 'پرامپت تقطیع فصل‌ها یا ترجمه مستقیم دسته‌ای چندژانره را با یک کلیک کپی و خروجی JSON را ثبت کنید.'
            }
            contextSuffix={
              activeBookRecord
                ? `اطلاعات کتاب فعال:\nbookTitle: ${activeBookRecord.title}\nbookSlug: ${activeBookRecord.slug}\nlevel: ${activeBookRecord.level}`
                : undefined
            }
            onDirectImport={handleDirectContentImport}
            importLabel="ثبت صفحات و ترجمه در کتاب"
            onOpenImportedBook={(slug) => handleOpenReader(slug)}
          />

          <ContentStudio
            initialSection="epub"
            initialBookSlug={activeBookSlug}
            hideSectionTabs
            onSectionChange={(sec) => {
              if (sec === 'reader') setView('reader')
              else if (sec === 'epub') setView('epub')
            }}
          />
        </div>
      )}

      {/* VIEW 4: EMBEDDED BILINGUAL READER EDITOR */}
      {view === 'reader' && (
        <ContentStudio
          initialSection="reader"
          initialBookSlug={activeBookSlug}
          hideSectionTabs
          onSectionChange={(sec) => {
            if (sec === 'epub') setView('epub')
            else if (sec === 'reader') setView('reader')
          }}
        />
      )}

      {/* Delete confirmation dialog */}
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
    </div>
  )
}
