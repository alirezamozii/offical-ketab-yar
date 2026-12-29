'use client'

import React, { useMemo, useState } from 'react'
import { Eye, EyeOff, Loader2, PencilLine, Plus, Search, Trash2 } from 'lucide-react'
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
import { Textarea } from '@/components/ui/textarea'
import {
  QUOTE_LENGTHS,
  joinCsvList,
  splitCsvList,
  type AdminBookRecord,
  type AdminQuoteRecord,
} from './admin-types'
import {
  deleteQuoteAdminAction,
  listQuotesAdminAction,
  saveQuoteAdminAction,
  toggleQuoteActiveAdminAction,
} from './cms-crud-actions'
import { importQuoteAction } from './content-actions'
import { InlinePromptAssistant } from './InlinePromptAssistant'

export interface AdminQuotesManagerProps {
  quotes: AdminQuoteRecord[]
  books: AdminBookRecord[]
  onQuotesChange: (quotes: AdminQuoteRecord[]) => void
  onNotify: (type: 'success' | 'error', text: string) => void
}

const EMPTY_FORM = {
  id: '',
  slug: '',
  text: '',
  textFa: '',
  bookId: 'none',
  bookSlug: '',
  bookTitle: '',
  bookAuthor: '',
  pageNumber: '1',
  themes: '',
  length: 'متوسط' as AdminQuoteRecord['length'],
  displayOrder: '0',
  isActive: true,
}

export const AdminQuotesManager: React.FC<AdminQuotesManagerProps> = ({
  quotes,
  books,
  onQuotesChange,
  onNotify,
}) => {
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<AdminQuoteRecord | null>(null)
  const [form, setForm] = useState(EMPTY_FORM)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return quotes.filter((item) => {
      if (statusFilter === 'active' && !item.isActive) return false
      if (statusFilter === 'inactive' && item.isActive) return false
      if (!q) return true
      return (
        item.text.toLowerCase().includes(q) ||
        item.textFa.toLowerCase().includes(q) ||
        item.bookTitle.toLowerCase().includes(q) ||
        item.bookAuthor.toLowerCase().includes(q)
      )
    })
  }, [query, quotes, statusFilter])

  const openCreate = () => {
    setForm(EMPTY_FORM)
    setDialogOpen(true)
  }

  const openEdit = (quote: AdminQuoteRecord) => {
    setForm({
      id: quote.id,
      slug: quote.slug,
      text: quote.text,
      textFa: quote.textFa,
      bookId: quote.bookId || 'none',
      bookSlug: quote.bookSlug,
      bookTitle: quote.bookTitle,
      bookAuthor: quote.bookAuthor,
      pageNumber: String(quote.pageNumber || 1),
      themes: joinCsvList(quote.themes),
      length: quote.length,
      displayOrder: String(quote.displayOrder || 0),
      isActive: quote.isActive,
    })
    setDialogOpen(true)
  }

  const handleBookPick = (bookId: string) => {
    if (bookId === 'none') {
      setForm({ ...form, bookId: 'none' })
      return
    }
    const found = books.find((b) => b.id === bookId)
    setForm({
      ...form,
      bookId,
      bookSlug: found?.slug || form.bookSlug,
      bookTitle: found?.title || form.bookTitle,
      bookAuthor: found ? found.authorNameFa || found.authorName : form.bookAuthor,
    })
  }

  const handleSave = async () => {
    if (!form.text.trim()) {
      onNotify('error', 'متن انگلیسی نقل‌قول الزامی است.')
      return
    }
    setSaving(true)
    try {
      const res = await saveQuoteAdminAction({
        id: form.id || undefined,
        slug: form.slug.trim() || undefined,
        text: form.text.trim(),
        textFa: form.textFa.trim(),
        bookId: form.bookId === 'none' ? undefined : form.bookId,
        bookSlug: form.bookSlug.trim(),
        bookTitle: form.bookTitle.trim(),
        bookAuthor: form.bookAuthor.trim(),
        pageNumber: Number.parseInt(form.pageNumber, 10) || 1,
        themes: splitCsvList(form.themes),
        length: form.length,
        displayOrder: Number.parseInt(form.displayOrder, 10) || 0,
        isActive: form.isActive,
      })
      if (!res.success || !res.data) {
        onNotify('error', res.message)
        return
      }
      const next = form.id
        ? quotes.map((q) => (q.id === res.data!.id ? res.data! : q))
        : [res.data, ...quotes]
      onQuotesChange(next)
      onNotify('success', res.message)
      setDialogOpen(false)
    } finally {
      setSaving(false)
    }
  }

  const applyQuoteJson = (raw: any, openModalAfter: boolean): string => {
    const first = Array.isArray(raw)
      ? raw[0]
      : Array.isArray(raw?.quotes)
        ? raw.quotes[0]
        : raw
    if (!first || typeof first !== 'object') {
      throw new Error('داده‌ی نقل‌قول معتبری در JSON یافت نشد.')
    }
    const matchedBook = first.bookSlug
      ? books.find((b) => b.slug === first.bookSlug)
      : first.bookTitle
        ? books.find((b) => b.title.toLowerCase() === String(first.bookTitle).toLowerCase())
        : undefined
    const themesText = Array.isArray(first.themes)
      ? first.themes.map((t: unknown) => String(t).trim()).filter(Boolean).join(', ')
      : typeof first.themes === 'string'
        ? first.themes
        : ''
    const validLength = QUOTE_LENGTHS.some((l) => l.value === first.length)
      ? (first.length as AdminQuoteRecord['length'])
      : form.length

    setForm((prev) => ({
      ...prev,
      slug: typeof first.slug === 'string' ? first.slug : prev.slug,
      text: typeof first.text === 'string' ? first.text : prev.text,
      textFa: typeof first.textFa === 'string' ? first.textFa : prev.textFa,
      bookId: matchedBook ? matchedBook.id : prev.bookId,
      bookSlug: typeof first.bookSlug === 'string' ? first.bookSlug : matchedBook?.slug || prev.bookSlug,
      bookTitle: typeof first.bookTitle === 'string' ? first.bookTitle : matchedBook?.title || prev.bookTitle,
      bookAuthor:
        typeof first.bookAuthor === 'string'
          ? first.bookAuthor
          : matchedBook
            ? matchedBook.authorNameFa || matchedBook.authorName
            : prev.bookAuthor,
      pageNumber:
        first.pageNumber !== undefined && first.pageNumber !== null
          ? String(first.pageNumber)
          : prev.pageNumber,
      themes: themesText || prev.themes,
      length: validLength,
      displayOrder:
        first.displayOrder !== undefined && first.displayOrder !== null
          ? String(first.displayOrder)
          : prev.displayOrder,
      isActive: typeof first.isActive === 'boolean' ? first.isActive : prev.isActive,
    }))
    if (openModalAfter) {
      setDialogOpen(true)
    }
    const count = Array.isArray(raw) ? raw.length : Array.isArray(raw?.quotes) ? raw.quotes.length : 1
    return count > 1
      ? `اولین نقل‌قول از ${count.toLocaleString('fa-IR')} مورد در فرم قرار گرفت. برای ثبت همه آن‌ها از دکمه «ثبت مستقیم نقل‌قول‌ها» استفاده کنید.`
      : 'مشخصات نقل‌قول در فرم قرار گرفت.'
  }

  const handleDirectQuoteImport = async (rawJson: string) => {
    const res = await importQuoteAction(rawJson)
    if (res.success) {
      const refreshed = await listQuotesAdminAction().catch(() => null)
      if (refreshed) onQuotesChange(refreshed)
      onNotify('success', 'نقل‌قول‌ها با موفقیت ثبت و فهرست به‌روزرسانی شد.')
    }
    return {
      success: res.success,
      message: res.success
        ? 'نقل‌قول‌ها با موفقیت ذخیره شدند و در فهرست نمایش داده می‌شوند.'
        : 'ثبت نقل‌قول‌ها ناموفق بود.',
      details: res.log,
    }
  }

  const handleToggleActive = async (quote: AdminQuoteRecord) => {
    const res = await toggleQuoteActiveAdminAction(quote.id, !quote.isActive)
    if (!res.success || !res.data) {
      onNotify('error', res.message)
      return
    }
    onQuotesChange(quotes.map((q) => (q.id === res.data!.id ? res.data! : q)))
    onNotify('success', res.message)
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setSaving(true)
    try {
      const res = await deleteQuoteAdminAction(deleteTarget.id)
      if (!res.success) {
        onNotify('error', res.message)
        return
      }
      onQuotesChange(quotes.filter((q) => q.id !== deleteTarget.id))
      onNotify('success', res.message)
      setDeleteTarget(null)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-foreground">نقل‌قول‌ها</h1>
          <p className="mt-1 text-xs text-muted-foreground tabular-nums">
            {quotes.length.toLocaleString('fa-IR')} نقل‌قول ·{' '}
            {quotes.filter((q) => q.isActive).length.toLocaleString('fa-IR')} فعال در سایت
          </p>
        </div>
        <Button type="button" onClick={openCreate} className="rounded-lg">
          <Plus className="ml-1.5 h-4 w-4" />
          افزودن نقل‌قول
        </Button>
      </div>

      {/* Contextual Quotes Prompt & Batch JSON Importer */}
      <InlinePromptAssistant
        promptIds={['quotes']}
        title="پرامپت و ورود دسته‌ای نقل‌قول‌ها با JSON"
        description="پرامپت استخراج نقل‌قول را کپی کنید و یک یا چند نقل‌قول JSON را مستقیماً ثبت یا در فرم بارگذاری نمایید."
        onApplyToForm={(parsed) => applyQuoteJson(parsed, true)}
        applyLabel="پر کردن فرم (اولین مورد)"
        onDirectImport={handleDirectQuoteImport}
        importLabel="ثبت مستقیم نقل‌قول‌ها"
      />

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="جستجو در متن، کتاب یا نویسنده..."
            className="rounded-lg pr-9"
          />
        </div>
        <div className="inline-flex rounded-lg border border-border/70 bg-muted/40 p-1">
          {(
            [
              { id: 'all', label: 'همه' },
              { id: 'active', label: 'فعال' },
              { id: 'inactive', label: 'غیرفعال' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setStatusFilter(item.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                statusFilter === item.id
                  ? 'bg-card font-semibold text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* List */}
      <div className="divide-y divide-border/60 rounded-xl border border-border/70 bg-card">
        {filtered.length === 0 ? (
          <div className="px-4 py-12 text-center text-xs text-muted-foreground">
            نقل‌قولی یافت نشد.
          </div>
        ) : (
          filtered.map((quote) => (
            <div
              key={quote.id}
              className="flex flex-col gap-3 p-4 transition-colors hover:bg-muted/25 sm:flex-row sm:items-start sm:justify-between"
            >
              <div className="min-w-0 flex-1 space-y-1.5">
                <p className="text-sm font-medium leading-relaxed text-foreground">
                  {quote.textFa || quote.text}
                </p>
                {quote.textFa && (
                  <p dir="ltr" className="text-left text-xs leading-relaxed text-muted-foreground">
                    {quote.text}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                  <span>{quote.bookTitle || 'بدون کتاب'}</span>
                  <span aria-hidden="true">·</span>
                  <span>{quote.bookAuthor || 'نویسنده نامشخص'}</span>
                  <span aria-hidden="true">·</span>
                  <span>{quote.length}</span>
                  <span aria-hidden="true">·</span>
                  <span className={quote.isActive ? 'text-emerald-600 dark:text-emerald-400' : ''}>
                    {quote.isActive ? 'فعال' : 'غیرفعال'}
                  </span>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => void handleToggleActive(quote)}
                  className="h-8 rounded-lg px-2.5 text-xs"
                >
                  {quote.isActive ? (
                    <EyeOff className="ml-1 h-3.5 w-3.5" />
                  ) : (
                    <Eye className="ml-1 h-3.5 w-3.5" />
                  )}
                  {quote.isActive ? 'مخفی' : 'فعال'}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => openEdit(quote)}
                  className="h-8 rounded-lg px-2.5 text-xs"
                >
                  <PencilLine className="ml-1 h-3.5 w-3.5" />
                  ویرایش
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="حذف نقل‌قول"
                  onClick={() => setDeleteTarget(quote)}
                  className="h-8 w-8 rounded-lg text-destructive hover:bg-destructive/10 hover:text-destructive"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Create/Edit dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent
          dir="rtl"
          className="max-h-[90vh] overflow-y-auto rounded-2xl border-border/70 bg-card sm:max-w-2xl"
        >
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              {form.id ? 'ویرایش نقل‌قول' : 'افزودن نقل‌قول جدید'}
            </DialogTitle>
            <DialogDescription className="text-xs">
              با انتخاب کتاب منبع، عنوان و نویسنده به‌صورت خودکار پر می‌شوند.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <InlinePromptAssistant
              promptIds={['quotes']}
              title="تکمیل خودکار با پرامپت نقل‌قول"
              compact
              onApplyToForm={(parsed) => applyQuoteJson(parsed, false)}
              applyLabel="پر کردن فیلدهای این فرم"
            />

            <div className="space-y-1.5">
              <label className="text-xs font-medium">متن انگلیسی نقل‌قول *</label>
              <Textarea
                dir="ltr"
                rows={3}
                value={form.text}
                onChange={(e) => setForm({ ...form, text: e.target.value })}
                className="rounded-lg text-left"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium">ترجمه فارسی</label>
              <Textarea
                rows={3}
                value={form.textFa}
                onChange={(e) => setForm({ ...form, textFa: e.target.value })}
                className="rounded-lg"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-xs font-medium">کتاب منبع</label>
                <Select value={form.bookId} onValueChange={handleBookPick}>
                  <SelectTrigger className="rounded-lg">
                    <SelectValue placeholder="انتخاب کتاب..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">بدون اتصال به کتاب</SelectItem>
                    {books.map((b) => (
                      <SelectItem key={b.id} value={b.id}>
                        {b.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium">طول نقل‌قول</label>
                <Select
                  value={form.length}
                  onValueChange={(v) => setForm({ ...form, length: v as AdminQuoteRecord['length'] })}
                >
                  <SelectTrigger className="rounded-lg">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {QUOTE_LENGTHS.map((l) => (
                      <SelectItem key={l.value} value={l.value}>
                        {l.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium">عنوان کتاب</label>
                <Input
                  value={form.bookTitle}
                  onChange={(e) => setForm({ ...form, bookTitle: e.target.value })}
                  className="rounded-lg"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium">نام نویسنده</label>
                <Input
                  value={form.bookAuthor}
                  onChange={(e) => setForm({ ...form, bookAuthor: e.target.value })}
                  className="rounded-lg"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium">شماره صفحه</label>
                <Input
                  type="number"
                  dir="ltr"
                  value={form.pageNumber}
                  onChange={(e) => setForm({ ...form, pageNumber: e.target.value })}
                  className="rounded-lg text-left tabular-nums"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-xs font-medium">موضوعات (با ویرگول جدا کنید)</label>
                <Input
                  value={form.themes}
                  onChange={(e) => setForm({ ...form, themes: e.target.value })}
                  placeholder="امید، خرد، عشق"
                  className="rounded-lg"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium">اولویت نمایش</label>
                <Input
                  type="number"
                  dir="ltr"
                  value={form.displayOrder}
                  onChange={(e) => setForm({ ...form, displayOrder: e.target.value })}
                  className="rounded-lg text-left tabular-nums"
                />
              </div>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                className="h-4 w-4 rounded border-border accent-primary"
              />
              <span>فعال و قابل نمایش در سایت</span>
            </label>
          </div>

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setDialogOpen(false)} className="rounded-lg">
              انصراف
            </Button>
            <Button type="button" disabled={saving} onClick={() => void handleSave()} className="rounded-lg">
              {saving && <Loader2 className="ml-1.5 h-4 w-4 animate-spin" />}
              ذخیره نقل‌قول
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirm */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent dir="rtl" className="rounded-2xl border-border/70 bg-card sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">حذف نقل‌قول</DialogTitle>
            <DialogDescription className="text-xs leading-relaxed">
              آیا از حذف این نقل‌قول اطمینان دارید؟
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setDeleteTarget(null)} className="rounded-lg">
              انصراف
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={saving}
              onClick={() => void handleDelete()}
              className="rounded-lg"
            >
              حذف نهایی
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
