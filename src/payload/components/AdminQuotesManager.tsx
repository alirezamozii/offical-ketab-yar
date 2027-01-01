'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { Download, Eye, EyeOff, Loader2, PencilLine, Plus, Search, Trash2 } from 'lucide-react'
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
import { Textarea } from '@/components/ui/textarea'
import {
  classifyQuoteLength,
  countWords,
  downloadCsvFile,
} from '@/lib/admin-automation'
import { formatFaNumber, stripJsonFences } from '@/lib/admin-helpers'
import {
  clearOverridesForKeys,
  isFieldChecked,
  isFieldFilled,
  type FieldCheckOverrides,
  type SmartPromptFieldDef,
} from '@/lib/smart-field-prompt'
import { cn } from '@/lib/utils'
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
import { FieldPromptCheck } from './FieldPromptCheck'
import { InlinePromptAssistant } from './InlinePromptAssistant'
import { SearchableSelect } from './SearchableSelect'
import { SmartDialogPromptBar } from './SmartDialogPromptBar'

export interface AdminQuotesManagerProps {
  quotes: AdminQuoteRecord[]
  books: AdminBookRecord[]
  initialEditId?: string | null
  onClearFocusId?: () => void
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
  initialEditId,
  onClearFocusId,
  onQuotesChange,
  onNotify,
}) => {
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all')
  const [bookFilter, setBookFilter] = useState<string>('all')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [dialogOpen, setDialogOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [bulkBusy, setBulkBusy] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<AdminQuoteRecord | null>(null)
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false)
  const [form, setForm] = useState(EMPTY_FORM)
  const [fieldOverrides, setFieldOverrides] = useState<FieldCheckOverrides>({})
  const [dialogFeedback, setDialogFeedback] = useState<{
    type: 'success' | 'error'
    text: string
  } | null>(null)

  const setOverride = (key: string, checked: boolean) => {
    setFieldOverrides((prev) => ({ ...prev, [key]: checked }))
  }

  const lengthFieldValue = form.text.trim() || form.id ? form.length : ''
  const pageNumberFieldValue =
    !form.id && form.pageNumber === '1' && !form.text.trim() ? '' : form.pageNumber

  const quotePromptFields = useMemo<SmartPromptFieldDef[]>(
    () => [
      {
        key: 'text',
        label: 'متن انگلیسی نقل‌قول',
        value: form.text,
        hint: 'جمله دقیق انگلیسی نقل‌قول',
        example: 'The only way out is through.',
      },
      {
        key: 'textFa',
        label: 'ترجمه فارسی',
        value: form.textFa,
        hint: 'ترجمه ادبی، روان و دقیق فارسی',
        example: 'تنها راه بیرون آمدن، گذر از دل آن است.',
      },
      {
        key: 'bookTitle',
        label: 'عنوان کتاب',
        value: form.bookTitle,
        hint: 'عنوان کتاب منبع به انگلیسی',
        example: 'The Obstacle Is the Way',
      },
      {
        key: 'bookAuthor',
        label: 'نام نویسنده',
        value: form.bookAuthor,
        hint: 'نام نویسنده کتاب به فارسی یا انگلیسی',
        example: 'رایان هالیدی',
      },
      {
        key: 'pageNumber',
        label: 'شماره صفحه',
        value: pageNumberFieldValue,
        hint: 'شماره صفحه تقریبی در کتاب (عدد صحیح)',
        example: 42,
      },
      {
        key: 'length',
        label: 'طول نقل‌قول',
        value: lengthFieldValue,
        hint: 'یکی از: کوتاه، متوسط، بلند',
        example: 'کوتاه',
      },
      {
        key: 'themes',
        label: 'موضوعات',
        value: form.themes,
        hint: 'آرایه ۲ تا ۴ کلیدواژه موضوعی فارسی',
        example: ['امید', 'پایداری', 'خرد'],
      },
    ],
    [form, lengthFieldValue, pageNumberFieldValue],
  )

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
    setFieldOverrides({})
    setDialogFeedback(null)
    setDialogOpen(true)
  }

  useEffect(() => {
    if (!initialEditId) return
    const target = quotes.find((q) => q.id === initialEditId)
    if (target) {
      openEdit(target)
      onClearFocusId?.()
    }
  }, [initialEditId, onClearFocusId, quotes])

  useEffect(() => {
    setSelectedIds((prev) => prev.filter((id) => quotes.some((q) => q.id === id)))
  }, [quotes])

  const bookOptions = useMemo(() => {
    const map = new Map<string, string>()
    for (const q of quotes) {
      if (q.bookSlug) map.set(q.bookSlug, q.bookTitle || q.bookSlug)
      else if (q.bookTitle) map.set(q.bookTitle, q.bookTitle)
    }
    return Array.from(map.entries()).map(([value, label]) => ({ value, label }))
  }, [quotes])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return quotes.filter((item) => {
      if (statusFilter === 'active' && !item.isActive) return false
      if (statusFilter === 'inactive' && item.isActive) return false
      if (bookFilter !== 'all') {
        const key = item.bookSlug || item.bookTitle
        if (key !== bookFilter) return false
      }
      if (!q) return true
      return (
        item.text.toLowerCase().includes(q) ||
        item.textFa.toLowerCase().includes(q) ||
        item.bookTitle.toLowerCase().includes(q) ||
        item.bookAuthor.toLowerCase().includes(q)
      )
    })
  }, [bookFilter, query, quotes, statusFilter])

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((q) => selectedIds.includes(q.id))

  const toggleSelectAll = () => {
    if (allFilteredSelected) {
      const visible = new Set(filtered.map((q) => q.id))
      setSelectedIds((prev) => prev.filter((id) => !visible.has(id)))
    } else {
      const next = new Set(selectedIds)
      for (const q of filtered) next.add(q.id)
      setSelectedIds(Array.from(next))
    }
  }

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    )
  }

  const openCreate = () => {
    setForm(EMPTY_FORM)
    setFieldOverrides({})
    setDialogFeedback(null)
    setDialogOpen(true)
  }

  const handleBookPick = (bookId: string) => {
    if (bookId === 'none') {
      // Clear stale book metadata when disconnecting a quote from its book.
      setForm({
        ...form,
        bookId: 'none',
        bookSlug: '',
        bookTitle: '',
        bookAuthor: '',
      })
      return
    }
    const found = books.find((b) => b.id === bookId)
    setForm({
      ...form,
      bookId,
      bookSlug: found?.slug || '',
      bookTitle: found?.title || '',
      bookAuthor: found ? found.authorNameFa || found.authorName : '',
    })
  }

  const quoteWordCount = useMemo(() => countWords(form.text), [form.text])
  const suggestedLength = useMemo(() => classifyQuoteLength(form.text), [form.text])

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
    const nextText = typeof first.text === 'string' ? first.text : ''
    const validLength = QUOTE_LENGTHS.some((l) => l.value === first.length)
      ? (first.length as AdminQuoteRecord['length'])
      : nextText
        ? classifyQuoteLength(nextText)
        : form.length

    setForm((prev) => ({
      ...prev,
      slug: typeof first.slug === 'string' ? first.slug : prev.slug,
      text: nextText || prev.text,
      textFa: typeof first.textFa === 'string' ? first.textFa : prev.textFa,
      bookId: matchedBook ? matchedBook.id : prev.bookId,
      bookSlug:
        typeof first.bookSlug === 'string' ? first.bookSlug : matchedBook?.slug || prev.bookSlug,
      bookTitle:
        typeof first.bookTitle === 'string'
          ? first.bookTitle
          : matchedBook?.title || prev.bookTitle,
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
    setFieldOverrides({})
    setDialogFeedback(null)
    if (openModalAfter) {
      setDialogOpen(true)
    }
    const count = Array.isArray(raw)
      ? raw.length
      : Array.isArray(raw?.quotes)
        ? raw.quotes.length
        : 1
    return count > 1
      ? `اولین نقل‌قول از ${formatFaNumber(count)} مورد در فرم قرار گرفت. برای ثبت همه آن‌ها از دکمه «ثبت مستقیم نقل‌قول‌ها» استفاده کنید.`
      : 'مشخصات نقل‌قول در فرم قرار گرفت.'
  }

  const applySmartDialogJson = (rawText: string) => {
    let raw: any
    try {
      raw = JSON.parse(stripJsonFences(rawText))
    } catch (err: any) {
      setDialogFeedback({ type: 'error', text: `JSON نامعتبر است: ${err?.message || 'خطای نحو'}` })
      return
    }
    const first = Array.isArray(raw)
      ? raw[0]
      : Array.isArray(raw?.quotes)
        ? raw.quotes[0]
        : raw?.quote && typeof raw.quote === 'object'
          ? raw.quote
          : raw
    if (!first || typeof first !== 'object') {
      setDialogFeedback({ type: 'error', text: 'ساختار JSON نقل‌قول معتبر نیست.' })
      return
    }

    const updatedKeys: string[] = []
    setForm((prev) => {
      const next = { ...prev }
      if (typeof first.text === 'string' && first.text.trim()) {
        next.text = first.text.trim()
        updatedKeys.push('text')
        if (!prev.id && !first.length) {
          next.length = classifyQuoteLength(next.text)
        }
      }
      if (typeof first.textFa === 'string' && first.textFa.trim()) {
        next.textFa = first.textFa.trim()
        updatedKeys.push('textFa')
      }
      if (typeof first.bookTitle === 'string' && first.bookTitle.trim()) {
        next.bookTitle = first.bookTitle.trim()
        updatedKeys.push('bookTitle')
      }
      if (typeof first.bookAuthor === 'string' && first.bookAuthor.trim()) {
        next.bookAuthor = first.bookAuthor.trim()
        updatedKeys.push('bookAuthor')
      }
      if (first.pageNumber !== undefined && first.pageNumber !== null && String(first.pageNumber).trim()) {
        next.pageNumber = String(first.pageNumber)
        updatedKeys.push('pageNumber')
      }
      const themesText = Array.isArray(first.themes)
        ? first.themes.map((t: unknown) => String(t).trim()).filter(Boolean).join(', ')
        : typeof first.themes === 'string'
          ? first.themes.trim()
          : ''
      if (themesText) {
        next.themes = themesText
        updatedKeys.push('themes')
      }
      if (QUOTE_LENGTHS.some((l) => l.value === first.length)) {
        next.length = first.length as AdminQuoteRecord['length']
        updatedKeys.push('length')
      }
      return next
    })

    setFieldOverrides((prev) => clearOverridesForKeys(prev, updatedKeys))
    setDialogFeedback({
      type: 'success',
      text:
        updatedKeys.length > 0
          ? `${formatFaNumber(updatedKeys.length)} فیلد به‌روزرسانی شد و تیک آن‌ها خودکار خاموش گردید.`
          : 'بررسی انجام شد: هوش مصنوعی تمام فیلدهای فعلی را تایید کرد و تغییری لازم نبود.',
    })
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

  const handleBulkToggle = async (activate: boolean) => {
    if (selectedIds.length === 0) return
    setBulkBusy(true)
    try {
      const targets = quotes.filter((q) => selectedIds.includes(q.id) && q.isActive !== activate)
      if (targets.length === 0) {
        onNotify('success', activate ? 'همه موارد انتخاب‌شده فعال هستند.' : 'همه موارد انتخاب‌شده مخفی هستند.')
        return
      }
      const updated = new Map<string, AdminQuoteRecord>()
      let failures = 0
      for (const quote of targets) {
        const res = await toggleQuoteActiveAdminAction(quote.id, activate)
        if (res.success && res.data) updated.set(res.data.id, res.data)
        else failures++
      }
      if (updated.size > 0) {
        onQuotesChange(quotes.map((q) => updated.get(q.id) || q))
      }
      setSelectedIds([])
      if (failures === 0) {
        onNotify(
          'success',
          `${formatFaNumber(updated.size)} نقل‌قول ${activate ? 'فعال' : 'مخفی'} شد.`,
        )
      } else {
        onNotify(
          'error',
          `${formatFaNumber(updated.size)} مورد به‌روزرسانی شد، ${formatFaNumber(failures)} مورد ناموفق بود.`,
        )
      }
    } finally {
      setBulkBusy(false)
    }
  }

  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) return
    setBulkBusy(true)
    try {
      const removed = new Set<string>()
      let failures = 0
      for (const id of selectedIds) {
        const res = await deleteQuoteAdminAction(id)
        if (res.success) removed.add(id)
        else failures++
      }
      if (removed.size > 0) {
        onQuotesChange(quotes.filter((q) => !removed.has(q.id)))
      }
      setSelectedIds([])
      setBulkDeleteOpen(false)
      if (failures === 0) {
        onNotify('success', `${formatFaNumber(removed.size)} نقل‌قول حذف شد.`)
      } else {
        onNotify(
          'error',
          `${formatFaNumber(removed.size)} نقل‌قول حذف شد، ${formatFaNumber(failures)} مورد ناموفق بود.`,
        )
      }
    } finally {
      setBulkBusy(false)
    }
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

  const handleExportCsv = () => {
    downloadCsvFile(
      'bookzi-quotes',
      ['متن فارسی', 'متن انگلیسی', 'کتاب', 'نویسنده', 'صفحه', 'طول', 'وضعیت'],
      filtered.map((q) => [
        q.textFa || '',
        q.text,
        q.bookTitle || '',
        q.bookAuthor || '',
        q.pageNumber || 1,
        q.length,
        q.isActive ? 'فعال' : 'غیرفعال',
      ]),
    )
    onNotify('success', `خروجی CSV شامل ${formatFaNumber(filtered.length)} نقل‌قول آماده شد.`)
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-foreground">نقل‌قول‌ها</h1>
          <p className="mt-1 text-xs text-muted-foreground tabular-nums">
            {formatFaNumber(quotes.length)} نقل‌قول ·{' '}
            {formatFaNumber(quotes.filter((q) => q.isActive).length)} فعال در سایت
          </p>
        </div>
        <div className="flex items-center gap-2">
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
          <Button type="button" size="sm" onClick={openCreate} className="h-9 rounded-lg text-xs">
            <Plus className="ml-1.5 h-3.5 w-3.5" />
            افزودن نقل‌قول
          </Button>
        </div>
      </div>

      {/* Contextual Quotes Prompt & Batch JSON Importer */}
      <InlinePromptAssistant
        promptIds={['quotes']}
        title="پرامپت و ورود دسته‌ای نقل‌قول‌ها"
        description="پرامپت استخراج نقل‌قول را کپی کنید و یک یا چند نقل‌قول JSON را مستقیماً ثبت یا در فرم بارگذاری نمایید."
        onApplyToForm={(parsed) => applyQuoteJson(parsed, true)}
        applyLabel="پر کردن فرم (اولین مورد)"
        onDirectImport={handleDirectQuoteImport}
        importLabel="ثبت مستقیم نقل‌قول‌ها"
      />

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="جستجو در متن، کتاب یا نویسنده..."
            className="h-9 rounded-lg pr-9 text-xs"
          />
        </div>

        <SearchableSelect
          value={bookFilter}
          onValueChange={setBookFilter}
          options={[
            { value: 'all', label: 'همه کتاب‌ها', keywords: 'all همه' },
            ...bookOptions.map((opt) => ({
              value: opt.value,
              label: opt.label,
              keywords: `${opt.value} ${opt.label}`,
            })),
          ]}
          placeholder="همه کتاب‌ها"
          searchPlaceholder="جستجوی کتاب..."
          ariaLabel="فیلتر بر اساس کتاب"
          className="h-9 w-[190px] text-xs"
        />

        <div className="inline-flex rounded-lg border border-border/70 bg-muted/40 p-0.5">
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
      </div>

      {/* Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 px-4 py-2.5 text-xs">
          <span className="font-semibold text-foreground tabular-nums">
            {formatFaNumber(selectedIds.length)} نقل‌قول انتخاب شده است
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={bulkBusy}
              onClick={() => void handleBulkToggle(true)}
              className="h-8 rounded-lg text-xs"
            >
              {bulkBusy ? <Loader2 className="ml-1.5 h-3.5 w-3.5 animate-spin" /> : <Eye className="ml-1.5 h-3.5 w-3.5" />}
              فعال‌سازی گروهی
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={bulkBusy}
              onClick={() => void handleBulkToggle(false)}
              className="h-8 rounded-lg text-xs"
            >
              <EyeOff className="ml-1.5 h-3.5 w-3.5" />
              مخفی‌سازی گروهی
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

      {/* List */}
      <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
        {filtered.length > 0 && (
          <div className="flex items-center justify-between border-b border-border/60 bg-muted/30 px-4 py-2 text-[11px] text-muted-foreground">
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={allFilteredSelected}
                onChange={toggleSelectAll}
                className="h-3.5 w-3.5 rounded border-border accent-primary"
              />
              <span>انتخاب همه ({formatFaNumber(filtered.length)} مورد)</span>
            </label>
          </div>
        )}

        <div className="divide-y divide-border/60">
          {filtered.length === 0 ? (
            <div className="px-4 py-12 text-center text-xs text-muted-foreground">
              نقل‌قولی یافت نشد.
            </div>
          ) : (
            filtered.map((quote) => {
              const checked = selectedIds.includes(quote.id)
              return (
                <div
                  key={quote.id}
                  className={cn(
                    'flex flex-col gap-3 p-4 transition-colors hover:bg-muted/25 sm:flex-row sm:items-start sm:justify-between',
                    checked && 'bg-primary/[0.04]',
                  )}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSelectOne(quote.id)}
                      aria-label="انتخاب نقل‌قول"
                      className="mt-1 h-3.5 w-3.5 shrink-0 cursor-pointer rounded border-border accent-primary"
                    />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <p className="text-sm font-medium leading-relaxed text-foreground">
                        {quote.textFa || quote.text}
                      </p>
                      {quote.textFa && (
                        <p
                          dir="ltr"
                          className="text-left text-xs leading-relaxed text-muted-foreground"
                        >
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
                        <span
                          className={
                            quote.isActive ? 'text-emerald-600 dark:text-emerald-400' : ''
                          }
                        >
                          {quote.isActive ? 'فعال' : 'غیرفعال'}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1 pr-6 sm:pr-0">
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
              )
            })
          )}
        </div>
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
              با انتخاب کتاب منبع، عنوان و نویسنده به‌صورت خودکار پر یا با قطع اتصال پاک می‌شوند.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <SmartDialogPromptBar
              entityLabel={form.bookTitle ? `این نقل‌قول از کتاب «${form.bookTitle}»` : 'این نقل‌قول'}
              fields={quotePromptFields}
              overrides={fieldOverrides}
              onResetOverrides={() => setFieldOverrides({})}
              onApplyJson={applySmartDialogJson}
              placeholder='{ "textFa": "...", "themes": ["امید", "خرد"] }'
              feedback={dialogFeedback}
              onClearFeedback={() => setDialogFeedback(null)}
            />

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-xs font-medium">
                  <FieldPromptCheck
                    label="متن انگلیسی نقل‌قول"
                    filled={isFieldFilled(form.text)}
                    checked={isFieldChecked('text', form.text, fieldOverrides)}
                    onChange={(c) => setOverride('text', c)}
                  />
                  متن انگلیسی نقل‌قول *
                </label>
                <span className="text-[11px] text-muted-foreground tabular-nums">
                  {formatFaNumber(quoteWordCount)} کلمه
                  {quoteWordCount > 0 && suggestedLength !== form.length && (
                    <>
                      {' · '}
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, length: suggestedLength })}
                        className="font-semibold text-primary hover:underline"
                      >
                        تنظیم طول به «{suggestedLength}»
                      </button>
                    </>
                  )}
                </span>
              </div>
              <Textarea
                dir="ltr"
                rows={3}
                value={form.text}
                onChange={(e) => {
                  const nextText = e.target.value
                  setForm((prev) => ({
                    ...prev,
                    text: nextText,
                    length: !prev.id ? classifyQuoteLength(nextText) : prev.length,
                  }))
                }}
                className="rounded-lg text-left"
              />
            </div>

            <div className="space-y-1.5">
              <label className="inline-flex items-center gap-2 text-xs font-medium">
                <FieldPromptCheck
                  label="ترجمه فارسی"
                  filled={isFieldFilled(form.textFa)}
                  checked={isFieldChecked('textFa', form.textFa, fieldOverrides)}
                  onChange={(c) => setOverride('textFa', c)}
                />
                ترجمه فارسی
              </label>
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
                <SearchableSelect
                  value={form.bookId}
                  onValueChange={handleBookPick}
                  options={[
                    { value: 'none', label: 'بدون اتصال به کتاب', keywords: 'none بدون' },
                    ...books.map((b) => ({
                      value: b.id,
                      label: b.title,
                      subtitle: b.authorName || undefined,
                      keywords: `${b.title} ${b.slug} ${b.authorName || ''}`,
                    })),
                  ]}
                  placeholder="انتخاب کتاب..."
                  searchPlaceholder="جستجوی نام کتاب یا نویسنده..."
                  ariaLabel="کتاب منبع نقل‌قول"
                />
              </div>
              <div className="space-y-1.5">
                <label className="inline-flex items-center gap-2 text-xs font-medium">
                  <FieldPromptCheck
                    label="طول نقل‌قول"
                    filled={isFieldFilled(lengthFieldValue)}
                    checked={isFieldChecked('length', lengthFieldValue, fieldOverrides)}
                    onChange={(c) => setOverride('length', c)}
                  />
                  طول نقل‌قول
                </label>
                <SearchableSelect
                  value={form.length}
                  onValueChange={(v) =>
                    setForm({ ...form, length: v as AdminQuoteRecord['length'] })
                  }
                  options={QUOTE_LENGTHS.map((l) => ({
                    value: l.value,
                    label: l.label,
                    keywords: l.label,
                  }))}
                  placeholder="انتخاب طول..."
                  searchPlaceholder="جستجو..."
                  ariaLabel="طول نقل‌قول"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <label className="inline-flex items-center gap-2 text-xs font-medium">
                  <FieldPromptCheck
                    label="عنوان کتاب"
                    filled={isFieldFilled(form.bookTitle)}
                    checked={isFieldChecked('bookTitle', form.bookTitle, fieldOverrides)}
                    onChange={(c) => setOverride('bookTitle', c)}
                  />
                  عنوان کتاب
                </label>
                <Input
                  value={form.bookTitle}
                  onChange={(e) => setForm({ ...form, bookTitle: e.target.value })}
                  className="rounded-lg"
                />
              </div>
              <div className="space-y-1.5">
                <label className="inline-flex items-center gap-2 text-xs font-medium">
                  <FieldPromptCheck
                    label="نام نویسنده"
                    filled={isFieldFilled(form.bookAuthor)}
                    checked={isFieldChecked('bookAuthor', form.bookAuthor, fieldOverrides)}
                    onChange={(c) => setOverride('bookAuthor', c)}
                  />
                  نام نویسنده
                </label>
                <Input
                  value={form.bookAuthor}
                  onChange={(e) => setForm({ ...form, bookAuthor: e.target.value })}
                  className="rounded-lg"
                />
              </div>
              <div className="space-y-1.5">
                <label className="inline-flex items-center gap-2 text-xs font-medium">
                  <FieldPromptCheck
                    label="شماره صفحه"
                    filled={isFieldFilled(pageNumberFieldValue)}
                    checked={isFieldChecked('pageNumber', pageNumberFieldValue, fieldOverrides)}
                    onChange={(c) => setOverride('pageNumber', c)}
                  />
                  شماره صفحه
                </label>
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
                <label className="inline-flex items-center gap-2 text-xs font-medium">
                  <FieldPromptCheck
                    label="موضوعات"
                    filled={isFieldFilled(form.themes)}
                    checked={isFieldChecked('themes', form.themes, fieldOverrides)}
                    onChange={(c) => setOverride('themes', c)}
                  />
                  موضوعات (با ویرگول جدا کنید)
                </label>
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
            <Button
              type="button"
              variant="outline"
              onClick={() => setDialogOpen(false)}
              className="rounded-lg"
            >
              انصراف
            </Button>
            <Button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="rounded-lg"
            >
              {saving && <Loader2 className="ml-1.5 h-4 w-4 animate-spin" />}
              ذخیره نقل‌قول
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Single Delete confirm */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent dir="rtl" className="rounded-2xl border-border/70 bg-card sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">انتقال نقل‌قول به آرشیو</DialogTitle>
            <DialogDescription className="text-xs leading-relaxed">
              این نقل‌قول از سایت و همه بخش‌ها حذف و به آرشیو منتقل می‌شود. بعداً می‌توانید از بخش
              «آرشیو» آن را بازگردانید یا برای همیشه حذف کنید.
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
              disabled={saving}
              onClick={() => void handleDelete()}
              className="rounded-lg"
            >
              {saving && <Loader2 className="ml-1.5 h-4 w-4 animate-spin" />}
              حذف نهایی
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Bulk Delete confirm */}
      <Dialog open={bulkDeleteOpen} onOpenChange={(o) => !o && setBulkDeleteOpen(false)}>
        <DialogContent dir="rtl" className="rounded-2xl border-border/70 bg-card sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">حذف گروهی نقل‌قول‌ها</DialogTitle>
            <DialogDescription className="text-xs leading-relaxed">
              آیا از حذف {formatFaNumber(selectedIds.length)} نقل‌قول انتخاب‌شده اطمینان دارید؟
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
