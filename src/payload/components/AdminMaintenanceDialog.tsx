'use client'

import React, { useEffect, useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  Download,
  RefreshCw,
  ToggleLeft,
  ToggleRight,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { downloadCsvFile } from '@/lib/admin-automation'
import { formatFaNumber } from '@/lib/admin-helpers'
import { cn } from '@/lib/utils'
import {
  getMockupModeAction,
  syncPrismaToPayloadAction,
  toggleMockupModeAction,
} from './content-actions'
import type {
  AdminAuthorRecord,
  AdminBlogPostRecord,
  AdminBookRecord,
  AdminQuoteRecord,
} from './admin-types'
import type { ManagedUser } from './actions'

export interface AdminMaintenanceDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  books: AdminBookRecord[]
  authors: AdminAuthorRecord[]
  quotes: AdminQuoteRecord[]
  posts: AdminBlogPostRecord[]
  users: ManagedUser[]
  onDataChanged?: () => Promise<void> | void
}

export const AdminMaintenanceDialog: React.FC<AdminMaintenanceDialogProps> = ({
  open,
  onOpenChange,
  books,
  authors,
  quotes,
  posts,
  users,
  onDataChanged,
}) => {
  const [syncing, setSyncing] = useState(false)
  const [togglingMockup, setTogglingMockup] = useState(false)
  const [mockupEnabled, setMockupEnabled] = useState(false)
  const [mockBooksCount, setMockBooksCount] = useState(0)
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    if (!open) return
    setNotice(null)
    void getMockupModeAction()
      .then((res) => {
        setMockupEnabled(res.enabled)
        setMockBooksCount(res.mockBooksCount)
      })
      .catch(() => {})
  }, [open])

  const handleSync = async () => {
    setSyncing(true)
    setNotice(null)
    try {
      const res = await syncPrismaToPayloadAction()
      setNotice({ ok: res.success, text: res.message })
      if (res.success) await onDataChanged?.()
    } catch (err: any) {
      setNotice({ ok: false, text: err?.message || 'خطا در همگام‌سازی دیتابیس.' })
    } finally {
      setSyncing(false)
    }
  }

  const handleToggleMockup = async () => {
    setTogglingMockup(true)
    setNotice(null)
    try {
      const res = await toggleMockupModeAction(!mockupEnabled)
      if (res.success) {
        setMockupEnabled((prev) => !prev)
        setNotice({ ok: true, text: res.message })
        await onDataChanged?.()
      } else {
        setNotice({ ok: false, text: res.message })
      }
    } catch (err: any) {
      setNotice({ ok: false, text: err?.message || 'خطا در تغییر حالت نمایشی.' })
    } finally {
      setTogglingMockup(false)
    }
  }

  const exportBooks = () => {
    downloadCsvFile(
      'bookzi-books.csv',
      ['title', 'slug', 'author', 'level', 'pages', 'year', 'status', 'genres'],
      books.map((b) => [
        b.title,
        b.slug,
        b.authorNameFa || b.authorName,
        b.level,
        b.pagesLength || b.pageCount || 0,
        b.publishedYear || '',
        b.isPublished ? 'published' : 'draft',
        b.genres.join(' | '),
      ]),
    )
    setNotice({ ok: true, text: 'فایل CSV فهرست کتاب‌ها دانلود شد.' })
  }

  const exportAuthors = () => {
    downloadCsvFile(
      'bookzi-authors.csv',
      ['name', 'nameFa', 'slug', 'nationalityFa', 'era', 'birthYear', 'deathYear', 'featured'],
      authors.map((a) => [
        a.name,
        a.nameFa,
        a.slug,
        a.nationalityFa || a.nationality,
        a.era,
        a.birthYear ?? '',
        a.deathYear ?? '',
        a.featured ? 'yes' : 'no',
      ]),
    )
    setNotice({ ok: true, text: 'فایل CSV فهرست نویسندگان دانلود شد.' })
  }

  const exportQuotes = () => {
    downloadCsvFile(
      'bookzi-quotes.csv',
      ['bookTitle', 'bookAuthor', 'pageNumber', 'length', 'isActive', 'textFa', 'text'],
      quotes.map((q) => [
        q.bookTitle,
        q.bookAuthor,
        q.pageNumber,
        q.length,
        q.isActive ? 'active' : 'inactive',
        q.textFa,
        q.text,
      ]),
    )
    setNotice({ ok: true, text: 'فایل CSV فهرست نقل‌قول‌ها دانلود شد.' })
  }

  const exportPosts = () => {
    downloadCsvFile(
      'bookzi-blog-posts.csv',
      ['title', 'slug', 'status', 'publishedAt', 'relatedBook', 'tags'],
      posts.map((p) => [
        p.title,
        p.slug,
        p.status,
        p.publishedAt,
        p.relatedBookTitle,
        p.tags.join(' | '),
      ]),
    )
    setNotice({ ok: true, text: 'فایل CSV فهرست مقالات دانلود شد.' })
  }

  const exportUsers = () => {
    downloadCsvFile(
      'bookzi-users.csv',
      ['name', 'username', 'email', 'role', 'banned', 'level', 'xp', 'minutesRead'],
      users.map((u) => [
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
    setNotice({ ok: true, text: 'فایل CSV فهرست کاربران دانلود شد.' })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        dir="rtl"
        className="rounded-2xl border-border/70 bg-card sm:max-w-lg"
      >
        <DialogHeader>
          <DialogTitle className="text-base font-bold">ابزارهای سیستم و پشتیبان‌گیری</DialogTitle>
          <DialogDescription className="text-xs">
            عملیات نگهداری دیتابیس، حالت نمایشی و خروجی CSV (سازگار با اکسل و حروف فارسی).
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5 py-1">
          {notice && (
            <div
              role="status"
              className={cn(
                'flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium',
                notice.ok
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-foreground'
                  : 'border-destructive/40 bg-destructive/10 text-foreground',
              )}
            >
              {notice.ok ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0 text-destructive" />
              )}
              <span>{notice.text}</span>
            </div>
          )}

          {/* Database Maintenance */}
          <div className="space-y-3 border-b border-border/60 pb-5">
            <h3 className="text-xs font-semibold text-muted-foreground">نگهداری و همگام‌سازی</h3>
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-foreground">همگام‌سازی Prisma و Payload</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  به‌روزرسانی رکوردهای مشترک کتابخانه در صورت نیاز
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={syncing}
                onClick={() => void handleSync()}
                className="h-9 shrink-0 gap-1.5 rounded-lg text-xs"
              >
                <RefreshCw className={cn('h-3.5 w-3.5', syncing && 'animate-spin')} />
                همگام‌سازی
              </Button>
            </div>

            {mockBooksCount > 0 && (
              <div className="flex items-center justify-between gap-3 pt-1">
                <div>
                  <p className="text-xs font-semibold text-foreground">حالت کتاب‌های نمایشی</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                    {formatFaNumber(mockBooksCount)} کتاب نمونه در پایگاه داده موجود است
                  </p>
                </div>
                <Button
                  type="button"
                  variant={mockupEnabled ? 'secondary' : 'outline'}
                  size="sm"
                  disabled={togglingMockup}
                  onClick={() => void handleToggleMockup()}
                  className="h-9 shrink-0 gap-1.5 rounded-lg text-xs"
                >
                  {mockupEnabled ? (
                    <ToggleRight className="h-4 w-4 text-primary" />
                  ) : (
                    <ToggleLeft className="h-4 w-4 text-muted-foreground" />
                  )}
                  {mockupEnabled ? 'فعال' : 'غیرفعال'}
                </Button>
              </div>
            )}
          </div>

          {/* CSV Exports */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold text-muted-foreground">خروجی اکسل (CSV)</h3>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {[
                { label: `کتاب‌ها (${formatFaNumber(books.length)})`, onClick: exportBooks },
                { label: `نویسندگان (${formatFaNumber(authors.length)})`, onClick: exportAuthors },
                { label: `نقل‌قول‌ها (${formatFaNumber(quotes.length)})`, onClick: exportQuotes },
                { label: `مقالات (${formatFaNumber(posts.length)})`, onClick: exportPosts },
                { label: `کاربران (${formatFaNumber(users.length)})`, onClick: exportUsers },
              ].map((item) => (
                <Button
                  key={item.label}
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={item.onClick}
                  className="h-9 justify-start gap-1.5 rounded-lg text-[11px] font-medium"
                >
                  <Download className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate">{item.label}</span>
                </Button>
              ))}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
