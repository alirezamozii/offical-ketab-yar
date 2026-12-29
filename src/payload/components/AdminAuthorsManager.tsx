'use client'

import React, { useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  Download,
  Loader2,
  PencilLine,
  Plus,
  Search,
  Star,
  Trash2,
  Wand2,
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
import { Textarea } from '@/components/ui/textarea'
import {
  buildSmartSlug,
  downloadCsvFile,
  findDuplicateAuthor,
} from '@/lib/admin-automation'
import { formatFaNumber } from '@/lib/admin-helpers'
import {
  STANDARD_ERA_OPTIONS,
  buildUnifiedEraOptions,
  buildUnifiedNationalityOptions,
  matchStandardEra,
  resolveEraSelection,
} from '@/lib/literary-eras'
import { cn } from '@/lib/utils'
import {
  AUTHOR_ERAS,
  joinCsvList,
  splitCsvList,
  type AdminAuthorRecord,
  type AdminBookRecord,
} from './admin-types'
import {
  deleteAuthorAdminAction,
  listAuthorsAdminAction,
  saveAuthorAdminAction,
} from './cms-crud-actions'
import { importAuthorAction } from './content-actions'
import { InlinePromptAssistant } from './InlinePromptAssistant'
import { SearchableSelect, type SearchableOption } from './SearchableSelect'

export interface AdminAuthorsManagerProps {
  authors: AdminAuthorRecord[]
  books?: AdminBookRecord[]
  initialEditId?: string | null
  onClearFocusId?: () => void
  onAuthorsChange: (authors: AdminAuthorRecord[]) => void
  onNotify: (type: 'success' | 'error', text: string) => void
}

type AuthorFilterMode = 'all' | 'featured' | 'incompleteBio'
type DialogTab = 'primary' | 'english'

const EMPTY_FORM = {
  id: '',
  name: '',
  nameFa: '',
  slug: '',
  nationality: '',
  nationalityFa: '',
  era: 'Modern' as AdminAuthorRecord['era'],
  eraFa: '',
  birthYear: '',
  deathYear: '',
  bio: '',
  bioFa: '',
  biography: '',
  biographyFa: '',
  notableWorks: '',
  tags: '',
  website: '',
  wikipedia: '',
  featured: false,
}

const AuthorAvatar: React.FC<{ author: AdminAuthorRecord }> = ({ author }) => {
  const [failed, setFailed] = useState(false)
  const displayName = author.nameFa || author.name || '؟'
  const initials = displayName.trim().slice(0, 1)

  if (author.photoUrl && !failed) {
    return (
      <img
        src={author.photoUrl}
        alt={displayName}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="h-9 w-9 shrink-0 rounded-full border border-border/50 object-cover"
      />
    )
  }

  return (
    <span
      aria-hidden="true"
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border/50 bg-muted/70 text-xs font-bold text-foreground"
    >
      {initials}
    </span>
  )
}

export const AdminAuthorsManager: React.FC<AdminAuthorsManagerProps> = ({
  authors,
  books = [],
  initialEditId,
  onClearFocusId,
  onAuthorsChange,
  onNotify,
}) => {
  const [query, setQuery] = useState('')
  const [filterMode, setFilterMode] = useState<AuthorFilterMode>('all')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [dialogTab, setDialogTab] = useState<DialogTab>('primary')
  const [saving, setSaving] = useState(false)
  const [togglingId, setTogglingId] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<AdminAuthorRecord | null>(null)
  const [form, setForm] = useState(EMPTY_FORM)

  const openEdit = (author: AdminAuthorRecord) => {
    setForm({
      id: author.id,
      name: author.name,
      nameFa: author.nameFa,
      slug: author.slug,
      nationality: author.nationality,
      nationalityFa: author.nationalityFa,
      era: author.era,
      eraFa: author.eraFa,
      birthYear: author.birthYear ? String(author.birthYear) : '',
      deathYear: author.deathYear ? String(author.deathYear) : '',
      bio: author.bio,
      bioFa: author.bioFa,
      biography: author.biography,
      biographyFa: author.biographyFa,
      notableWorks: joinCsvList(author.notableWorks),
      tags: joinCsvList(author.tags),
      website: author.website,
      wikipedia: author.wikipedia,
      featured: author.featured,
    })
    setDialogTab('primary')
    setDialogOpen(true)
  }

  useEffect(() => {
    if (!initialEditId) return
    const target = authors.find((a) => a.id === initialEditId)
    if (target) {
      openEdit(target)
      onClearFocusId?.()
    }
  }, [authors, initialEditId, onClearFocusId])

  const booksCountByAuthorId = useMemo(() => {
    const map = new Map<string, number>()
    for (const b of books) {
      if (!b.authorId) continue
      map.set(b.authorId, (map.get(b.authorId) || 0) + 1)
    }
    return map
  }, [books])

  const incompleteBioCount = useMemo(
    () => authors.filter((a) => !a.bioFa?.trim() && !a.biographyFa?.trim()).length,
    [authors],
  )

  const duplicateAuthor = useMemo(
    () =>
      dialogOpen
        ? findDuplicateAuthor(
            authors,
            form.name,
            form.slug || buildSmartSlug(form.name),
            form.id || undefined,
          )
        : null,
    [authors, dialogOpen, form.id, form.name, form.slug],
  )

  const unifiedEraOptions = useMemo(() => buildUnifiedEraOptions(authors), [authors])
  const eraCategoryOptions = useMemo<SearchableOption[]>(
    () =>
      STANDARD_ERA_OPTIONS.map((e) => ({
        value: e.value,
        label: e.labelFa,
        subtitle: e.labelEn,
        keywords: e.keywords,
      })),
    [],
  )
  const nationalityFaOptions = useMemo(
    () => buildUnifiedNationalityOptions(authors, 'fa'),
    [authors],
  )
  const nationalityEnOptions = useMemo(
    () => buildUnifiedNationalityOptions(authors, 'en'),
    [authors],
  )
  const isCustomEra = Boolean(form.eraFa.trim() && !matchStandardEra(form.eraFa))

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return authors.filter((a) => {
      if (filterMode === 'featured' && !a.featured) return false
      if (filterMode === 'incompleteBio' && (a.bioFa?.trim() || a.biographyFa?.trim())) return false
      if (!q) return true
      return (
        a.name.toLowerCase().includes(q) ||
        a.nameFa.toLowerCase().includes(q) ||
        a.nationalityFa.toLowerCase().includes(q) ||
        a.slug.toLowerCase().includes(q)
      )
    })
  }, [authors, filterMode, query])

  const openCreate = () => {
    setForm(EMPTY_FORM)
    setDialogTab('primary')
    setDialogOpen(true)
  }

  const handleSave = async () => {
    if (!form.name.trim()) {
      onNotify('error', 'نام انگلیسی نویسنده الزامی است.')
      return
    }
    setSaving(true)
    try {
      const birth = form.birthYear.trim() ? Number.parseInt(form.birthYear, 10) : null
      const death = form.deathYear.trim() ? Number.parseInt(form.deathYear, 10) : null
      const res = await saveAuthorAdminAction({
        id: form.id || undefined,
        name: form.name.trim(),
        nameFa: form.nameFa.trim(),
        slug: form.slug.trim() || undefined,
        nationality: form.nationality.trim(),
        nationalityFa: form.nationalityFa.trim(),
        era: form.era,
        eraFa: form.eraFa.trim(),
        birthYear: birth !== null && Number.isFinite(birth) ? birth : null,
        deathYear: death !== null && Number.isFinite(death) ? death : null,
        bio: form.bio.trim(),
        bioFa: form.bioFa.trim(),
        biography: form.biography.trim(),
        biographyFa: form.biographyFa.trim(),
        notableWorks: splitCsvList(form.notableWorks),
        tags: splitCsvList(form.tags),
        website: form.website.trim(),
        wikipedia: form.wikipedia.trim(),
        featured: form.featured,
      })
      if (!res.success || !res.data) {
        onNotify('error', res.message)
        return
      }
      const next = form.id
        ? authors.map((a) => (a.id === res.data!.id ? res.data! : a))
        : [res.data, ...authors]
      onAuthorsChange(next)
      onNotify('success', res.message)
      setDialogOpen(false)
    } finally {
      setSaving(false)
    }
  }

  const handleToggleFeatured = async (author: AdminAuthorRecord) => {
    setTogglingId(author.id)
    try {
      const res = await saveAuthorAdminAction({
        id: author.id,
        name: author.name,
        nameFa: author.nameFa,
        slug: author.slug,
        nationality: author.nationality,
        nationalityFa: author.nationalityFa,
        era: author.era,
        eraFa: author.eraFa,
        birthYear: author.birthYear,
        deathYear: author.deathYear,
        bio: author.bio,
        bioFa: author.bioFa,
        biography: author.biography,
        biographyFa: author.biographyFa,
        notableWorks: author.notableWorks,
        tags: author.tags,
        website: author.website,
        wikipedia: author.wikipedia,
        featured: !author.featured,
      })
      if (!res.success || !res.data) {
        onNotify('error', res.message)
        return
      }
      onAuthorsChange(authors.map((a) => (a.id === res.data!.id ? res.data! : a)))
      onNotify(
        'success',
        res.data.featured
          ? `«${res.data.nameFa || res.data.name}» به برگزیده‌ها اضافه شد.`
          : `«${res.data.nameFa || res.data.name}» از برگزیده‌ها برداشته شد.`,
      )
    } finally {
      setTogglingId(null)
    }
  }

  const applyAuthorJson = (raw: any, openModalAfter: boolean): string => {
    const data = raw?.author && typeof raw.author === 'object' ? raw.author : raw
    const validEra = AUTHOR_ERAS.some((e) => e.value === data?.era)
      ? (data.era as AdminAuthorRecord['era'])
      : form.era
    const listToCsv = (val: unknown) =>
      Array.isArray(val)
        ? val.map((v) => String(v).trim()).filter(Boolean).join(', ')
        : typeof val === 'string'
          ? val
          : ''
    setForm((prev) => ({
      ...prev,
      name: typeof data?.name === 'string' ? data.name : prev.name,
      nameFa: typeof data?.nameFa === 'string' ? data.nameFa : prev.nameFa,
      slug: typeof data?.slug === 'string' ? data.slug : prev.slug,
      nationality: typeof data?.nationality === 'string' ? data.nationality : prev.nationality,
      nationalityFa:
        typeof data?.nationalityFa === 'string' ? data.nationalityFa : prev.nationalityFa,
      era: validEra,
      eraFa: typeof data?.eraFa === 'string' ? data.eraFa : prev.eraFa,
      birthYear:
        data?.birthYear !== undefined && data?.birthYear !== null
          ? String(data.birthYear)
          : prev.birthYear,
      deathYear:
        data?.deathYear === null
          ? ''
          : data?.deathYear !== undefined
            ? String(data.deathYear)
            : prev.deathYear,
      bio: typeof data?.bio === 'string' ? data.bio : prev.bio,
      bioFa: typeof data?.bioFa === 'string' ? data.bioFa : prev.bioFa,
      biography: typeof data?.biography === 'string' ? data.biography : prev.biography,
      biographyFa: typeof data?.biographyFa === 'string' ? data.biographyFa : prev.biographyFa,
      notableWorks: listToCsv(data?.notableWorks) || prev.notableWorks,
      tags: listToCsv(data?.tags) || prev.tags,
      website: typeof data?.website === 'string' ? data.website : prev.website,
      wikipedia: typeof data?.wikipedia === 'string' ? data.wikipedia : prev.wikipedia,
      featured: typeof data?.featured === 'boolean' ? data.featured : prev.featured,
    }))
    if (openModalAfter) {
      setDialogTab('primary')
      setDialogOpen(true)
    }
    return 'تمام مشخصات و بیوگرافی نویسنده در فرم قرار گرفت.'
  }

  const handleDirectAuthorImport = async (rawJson: string) => {
    const res = await importAuthorAction(rawJson)
    if (res.success) {
      const refreshed = await listAuthorsAdminAction().catch(() => null)
      if (refreshed) onAuthorsChange(refreshed)
      onNotify('success', 'نویسنده با موفقیت ثبت و فهرست به‌روزرسانی شد.')
    }
    return {
      success: res.success,
      message: res.success
        ? 'نویسنده با موفقیت ذخیره شد و در جدول زیر نمایش داده می‌شود.'
        : 'ثبت نویسنده ناموفق بود.',
      details: res.log,
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setSaving(true)
    try {
      const res = await deleteAuthorAdminAction(deleteTarget.id)
      if (!res.success) {
        onNotify('error', res.message)
        return
      }
      onAuthorsChange(authors.filter((a) => a.id !== deleteTarget.id))
      onNotify('success', res.message)
      setDeleteTarget(null)
    } finally {
      setSaving(false)
    }
  }

  const handleExportCsv = () => {
    downloadCsvFile(
      'bookzi-authors',
      ['نام فارسی', 'نام انگلیسی', 'اسلاگ', 'ملیت', 'دوره', 'تولد', 'وفات', 'تعداد کتاب', 'برگزیده'],
      filtered.map((a) => [
        a.nameFa || '',
        a.name,
        a.slug,
        a.nationalityFa || a.nationality || '',
        a.eraFa || a.era || '',
        a.birthYear ?? '',
        a.deathYear ?? '',
        booksCountByAuthorId.get(a.id) || 0,
        a.featured ? 'بله' : 'خیر',
      ]),
    )
    onNotify('success', `خروجی CSV شامل ${formatFaNumber(filtered.length)} نویسنده آماده شد.`)
  }

  const deleteLinkedCount = deleteTarget ? booksCountByAuthorId.get(deleteTarget.id) || 0 : 0

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-foreground">نویسندگان</h1>
          <p className="mt-1 text-xs text-muted-foreground tabular-nums">
            {formatFaNumber(authors.length)} نویسنده
            {incompleteBioCount > 0 ? ` · ${formatFaNumber(incompleteBioCount)} بیوگرافی ناقص` : ''}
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
            افزودن نویسنده
          </Button>
        </div>
      </div>

      {/* Contextual Author Prompt & JSON Importer */}
      <InlinePromptAssistant
        promptIds={['author']}
        title="پرامپت و ورود سریع نویسنده"
        description="پرامپت بیوگرافی نویسنده را کپی کنید و خروجی JSON را برای پر کردن فرم یا ثبت مستقیم اینجا قرار دهید."
        onApplyToForm={(parsed) => applyAuthorJson(parsed, true)}
        applyLabel="پر کردن و باز کردن فرم"
        onDirectImport={handleDirectAuthorImport}
        importLabel="ثبت مستقیم نویسنده"
      />

      {/* Filter toolbar */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="جستجوی نام، ملیت یا شناسه نویسنده..."
            className="h-9 rounded-lg pr-9 text-xs"
          />
        </div>

        <div className="inline-flex rounded-lg border border-border/70 bg-muted/40 p-0.5">
          {(
            [
              { id: 'all', label: 'همه' },
              { id: 'featured', label: 'برگزیده‌ها' },
              { id: 'incompleteBio', label: 'بیوگرافی ناقص' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilterMode(item.id)}
              className={cn(
                'rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors',
                filterMode === item.id
                  ? 'bg-card font-semibold text-foreground'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-right text-xs">
            <thead className="border-b border-border/70 bg-muted/40 text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-semibold">نویسنده</th>
                <th className="px-4 py-3 font-semibold">ملیت و دوره</th>
                <th className="px-4 py-3 font-semibold">سال‌ها</th>
                <th className="px-4 py-3 font-semibold">کتاب‌ها</th>
                <th className="px-4 py-3 font-semibold">وضعیت بیوگرافی</th>
                <th className="px-4 py-3 text-left font-semibold">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-muted-foreground">
                    نویسنده‌ای با این شرایط یافت نشد.
                  </td>
                </tr>
              ) : (
                filtered.map((author) => {
                  const hasFullBio = Boolean(author.biographyFa?.trim() || author.bioFa?.trim())
                  const bookCount = booksCountByAuthorId.get(author.id) || 0
                  return (
                    <tr key={author.id} className="transition-colors hover:bg-muted/30">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <AuthorAvatar author={author} />
                          <div className="min-w-0">
                            <div className="font-semibold text-foreground">
                              {author.nameFa || author.name}
                            </div>
                            <div className="mt-0.5 text-[11px] text-muted-foreground" dir="ltr">
                              {author.name}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {[author.nationalityFa || author.nationality, author.eraFa || author.era]
                          .filter(Boolean)
                          .join(' · ') || '—'}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-muted-foreground">
                        {author.birthYear || author.deathYear
                          ? `${author.birthYear ?? '؟'} – ${author.deathYear ?? 'امروز'}`
                          : '—'}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-foreground">
                        {bookCount > 0 ? `${formatFaNumber(bookCount)} کتاب` : '—'}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={
                            hasFullBio
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }
                        >
                          {hasFullBio ? 'تکمیل شده' : 'نیاز به بیوگرافی'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            disabled={togglingId === author.id}
                            title={author.featured ? 'حذف از برگزیده‌ها' : 'افزودن به برگزیده‌ها'}
                            aria-label={
                              author.featured
                                ? `حذف ${author.nameFa || author.name} از برگزیده‌ها`
                                : `برگزیده کردن ${author.nameFa || author.name}`
                            }
                            onClick={() => void handleToggleFeatured(author)}
                            className="h-8 w-8 rounded-lg"
                          >
                            {togglingId === author.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Star
                                className={cn(
                                  'h-3.5 w-3.5',
                                  author.featured
                                    ? 'fill-primary text-primary'
                                    : 'text-muted-foreground',
                                )}
                              />
                            )}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => openEdit(author)}
                            className="h-8 rounded-lg px-2.5 text-xs"
                          >
                            <PencilLine className="ml-1 h-3.5 w-3.5" />
                            ویرایش
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`حذف ${author.nameFa || author.name}`}
                            onClick={() => setDeleteTarget(author)}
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

      {/* Create/Edit Author Dialog (2 clean tabs) */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent
          dir="rtl"
          className="max-h-[90vh] overflow-y-auto rounded-2xl border-border/70 bg-card sm:max-w-2xl"
        >
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              {form.id ? 'ویرایش مشخصات نویسنده' : 'افزودن نویسنده جدید'}
            </DialogTitle>
            <DialogDescription className="text-xs">
              اطلاعات فارسی و انگلیسی نویسنده را در دو تب منظم تکمیل و ذخیره کنید.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <InlinePromptAssistant
              promptIds={['author']}
              title="تکمیل خودکار با پرامپت نویسنده"
              compact
              onApplyToForm={(parsed) => applyAuthorJson(parsed, false)}
              applyLabel="پر کردن همه فیلدهای این فرم"
            />

            <div className="inline-flex rounded-lg border border-border/70 bg-muted/40 p-0.5">
              <button
                type="button"
                onClick={() => setDialogTab('primary')}
                className={cn(
                  'rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                  dialogTab === 'primary'
                    ? 'bg-card font-semibold text-foreground'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                اطلاعات اصلی و فارسی
              </button>
              <button
                type="button"
                onClick={() => setDialogTab('english')}
                className={cn(
                  'rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                  dialogTab === 'english'
                    ? 'bg-card font-semibold text-foreground'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                متن انگلیسی و لینک‌ها
              </button>
            </div>

            {duplicateAuthor && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-foreground"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>
                  نویسنده مشابهی با نام «{duplicateAuthor.nameFa || duplicateAuthor.name}» از قبل
                  ثبت شده است.
                </span>
              </div>
            )}

            {dialogTab === 'primary' ? (
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium">نام انگلیسی *</label>
                    <Input
                      dir="ltr"
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      className="rounded-lg text-left"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium">نام فارسی</label>
                    <Input
                      value={form.nameFa}
                      onChange={(e) => setForm({ ...form, nameFa: e.target.value })}
                      className="rounded-lg"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-medium">شناسه (Slug)</label>
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, slug: buildSmartSlug(form.name) })}
                        disabled={!form.name.trim()}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline disabled:opacity-40"
                      >
                        <Wand2 className="h-3 w-3" />
                        خودکار
                      </button>
                    </div>
                    <Input
                      dir="ltr"
                      value={form.slug}
                      onChange={(e) => setForm({ ...form, slug: e.target.value })}
                      placeholder="خودکار"
                      className="rounded-lg text-left"
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium">ملیت فارسی</label>
                    <SearchableSelect
                      value={form.nationalityFa}
                      onValueChange={(val) => setForm({ ...form, nationalityFa: val })}
                      onSelectOption={(opt) => {
                        if (opt?.meta && !form.nationality.trim()) {
                          setForm((prev) => ({ ...prev, nationality: opt.meta || prev.nationality }))
                        }
                      }}
                      options={nationalityFaOptions}
                      allowCustom
                      placeholder="انتخاب یا نوشتن..."
                      searchPlaceholder="جستجو یا ملیت دلخواه..."
                      ariaLabel="ملیت فارسی نویسنده"
                    />
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <label className="text-xs font-medium">دوره ادبی</label>
                    <SearchableSelect
                      value={form.eraFa}
                      onValueChange={(val) => {
                        const resolved = resolveEraSelection(val, form.era, authors)
                        setForm({ ...form, eraFa: resolved.eraFa, era: resolved.era })
                      }}
                      options={unifiedEraOptions}
                      allowCustom
                      clearable
                      placeholder="انتخاب یا نوشتن دوره ادبی..."
                      searchPlaceholder="جستجو یا نام دوره جدید..."
                      ariaLabel="دوره ادبی نویسنده"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium">سال تولد</label>
                    <Input
                      type="number"
                      dir="ltr"
                      value={form.birthYear}
                      onChange={(e) => setForm({ ...form, birthYear: e.target.value })}
                      className="rounded-lg text-left tabular-nums"
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium">سال وفات</label>
                    <Input
                      type="number"
                      dir="ltr"
                      value={form.deathYear}
                      onChange={(e) => setForm({ ...form, deathYear: e.target.value })}
                      className="rounded-lg text-left tabular-nums"
                    />
                  </div>
                  {isCustomEra && (
                    <div className="space-y-1.5 sm:col-span-2">
                      <label className="text-xs font-medium">دسته اصلی دوره (برای فیلتر سایت)</label>
                      <SearchableSelect
                        value={form.era}
                        onValueChange={(v) => setForm({ ...form, era: v as AdminAuthorRecord['era'] })}
                        options={eraCategoryOptions}
                        placeholder="انتخاب دسته..."
                        searchPlaceholder="جستجو..."
                        ariaLabel="دسته اصلی دوره ادبی"
                      />
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium">بیوگرافی کوتاه فارسی</label>
                  <Textarea
                    rows={3}
                    value={form.bioFa}
                    onChange={(e) => setForm({ ...form, bioFa: e.target.value })}
                    className="rounded-lg"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium">زندگی‌نامه کامل فارسی</label>
                  <Textarea
                    rows={5}
                    value={form.biographyFa}
                    onChange={(e) => setForm({ ...form, biographyFa: e.target.value })}
                    className="rounded-lg"
                  />
                </div>

                <label className="inline-flex cursor-pointer items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={form.featured}
                    onChange={(e) => setForm({ ...form, featured: e.target.checked })}
                    className="h-4 w-4 rounded border-border accent-primary"
                  />
                  <span>نویسنده برگزیده (نمایش در ویترین)</span>
                </label>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium">ملیت انگلیسی</label>
                  <SearchableSelect
                    value={form.nationality}
                    onValueChange={(val) => setForm({ ...form, nationality: val })}
                    onSelectOption={(opt) => {
                      if (opt?.meta && !form.nationalityFa.trim()) {
                        setForm((prev) => ({
                          ...prev,
                          nationalityFa: opt.meta || prev.nationalityFa,
                        }))
                      }
                    }}
                    options={nationalityEnOptions}
                    allowCustom
                    dir="ltr"
                    placeholder="Select or type..."
                    searchPlaceholder="Search nationality..."
                    ariaLabel="ملیت انگلیسی نویسنده"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium">بیوگرافی کوتاه انگلیسی</label>
                  <Textarea
                    dir="ltr"
                    rows={3}
                    value={form.bio}
                    onChange={(e) => setForm({ ...form, bio: e.target.value })}
                    className="rounded-lg text-left"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium">زندگی‌نامه کامل انگلیسی</label>
                  <Textarea
                    dir="ltr"
                    rows={5}
                    value={form.biography}
                    onChange={(e) => setForm({ ...form, biography: e.target.value })}
                    className="rounded-lg text-left"
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium">آثار برجسته (با ویرگول جدا کنید)</label>
                    <Input
                      dir="ltr"
                      value={form.notableWorks}
                      onChange={(e) => setForm({ ...form, notableWorks: e.target.value })}
                      className="rounded-lg text-left"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium">برچسب‌ها</label>
                    <Input
                      value={form.tags}
                      onChange={(e) => setForm({ ...form, tags: e.target.value })}
                      className="rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium">وب‌سایت رسمی</label>
                    <Input
                      dir="ltr"
                      value={form.website}
                      onChange={(e) => setForm({ ...form, website: e.target.value })}
                      className="rounded-lg text-left"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium">صفحه ویکی‌پدیا</label>
                    <Input
                      dir="ltr"
                      value={form.wikipedia}
                      onChange={(e) => setForm({ ...form, wikipedia: e.target.value })}
                      className="rounded-lg text-left"
                    />
                  </div>
                </div>
              </div>
            )}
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
              ذخیره نویسنده
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirm */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent dir="rtl" className="rounded-2xl border-border/70 bg-card sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">حذف نویسنده</DialogTitle>
            <DialogDescription className="text-xs leading-relaxed">
              آیا از حذف «{deleteTarget?.nameFa || deleteTarget?.name}» اطمینان دارید؟
            </DialogDescription>
          </DialogHeader>
          {deleteLinkedCount > 0 && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-foreground"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                این نویسنده هم‌اکنون به {formatFaNumber(deleteLinkedCount)} کتاب متصل است. پس از حذف،
                ارتباط آن کتاب‌ها با این نویسنده قطع خواهد شد.
              </span>
            </div>
          )}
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
    </div>
  )
}
