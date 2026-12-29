'use client'

import React, { useMemo, useState } from 'react'
import { Loader2, PencilLine, Plus, Search, Star, Trash2 } from 'lucide-react'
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
  AUTHOR_ERAS,
  joinCsvList,
  splitCsvList,
  type AdminAuthorRecord,
} from './admin-types'
import {
  deleteAuthorAdminAction,
  listAuthorsAdminAction,
  saveAuthorAdminAction,
} from './cms-crud-actions'
import { importAuthorAction } from './content-actions'
import { InlinePromptAssistant } from './InlinePromptAssistant'

export interface AdminAuthorsManagerProps {
  authors: AdminAuthorRecord[]
  onAuthorsChange: (authors: AdminAuthorRecord[]) => void
  onNotify: (type: 'success' | 'error', text: string) => void
}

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

export const AdminAuthorsManager: React.FC<AdminAuthorsManagerProps> = ({
  authors,
  onAuthorsChange,
  onNotify,
}) => {
  const [query, setQuery] = useState('')
  const [featuredOnly, setFeaturedOnly] = useState(false)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<AdminAuthorRecord | null>(null)
  const [form, setForm] = useState(EMPTY_FORM)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return authors.filter((a) => {
      if (featuredOnly && !a.featured) return false
      if (!q) return true
      return (
        a.name.toLowerCase().includes(q) ||
        a.nameFa.toLowerCase().includes(q) ||
        a.nationalityFa.toLowerCase().includes(q) ||
        a.slug.toLowerCase().includes(q)
      )
    })
  }, [authors, featuredOnly, query])

  const openCreate = () => {
    setForm(EMPTY_FORM)
    setDialogOpen(true)
  }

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

  const applyAuthorJson = (raw: any, openModalAfter: boolean): string => {
    const data = raw?.author && typeof raw.author === 'object' ? raw.author : raw
    const validEra = AUTHOR_ERAS.some((e) => e.value === data?.era)
      ? (data.era as AdminAuthorRecord['era'])
      : form.era
    const listToCsv = (val: unknown) =>
      Array.isArray(val) ? val.map((v) => String(v).trim()).filter(Boolean).join(', ') : typeof val === 'string' ? val : ''
    setForm((prev) => ({
      ...prev,
      name: typeof data?.name === 'string' ? data.name : prev.name,
      nameFa: typeof data?.nameFa === 'string' ? data.nameFa : prev.nameFa,
      slug: typeof data?.slug === 'string' ? data.slug : prev.slug,
      nationality: typeof data?.nationality === 'string' ? data.nationality : prev.nationality,
      nationalityFa: typeof data?.nationalityFa === 'string' ? data.nationalityFa : prev.nationalityFa,
      era: validEra,
      eraFa: typeof data?.eraFa === 'string' ? data.eraFa : prev.eraFa,
      birthYear: data?.birthYear !== undefined && data?.birthYear !== null ? String(data.birthYear) : prev.birthYear,
      deathYear: data?.deathYear === null ? '' : data?.deathYear !== undefined ? String(data.deathYear) : prev.deathYear,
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

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-foreground">نویسندگان</h1>
          <p className="mt-1 text-xs text-muted-foreground tabular-nums">
            {authors.length.toLocaleString('fa-IR')} نویسنده · مدیریت کامل بیوگرافی، دوره ادبی و آثار
          </p>
        </div>
        <Button type="button" onClick={openCreate} className="rounded-lg">
          <Plus className="ml-1.5 h-4 w-4" />
          افزودن نویسنده
        </Button>
      </div>

      {/* Contextual Author Prompt & JSON Importer */}
      <InlinePromptAssistant
        promptIds={['author']}
        title="پرامپت و ورود سریع نویسنده با JSON"
        description="با یک کلیک پرامپت بیوگرافی نویسنده را کپی کنید و خروجی JSON را برای پر کردن فرم یا ثبت مستقیم اینجا قرار دهید."
        onApplyToForm={(parsed) => applyAuthorJson(parsed, true)}
        applyLabel="پر کردن و باز کردن فرم"
        onDirectImport={handleDirectAuthorImport}
        importLabel="ثبت مستقیم نویسنده"
      />

      {/* Filter toolbar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="جستجوی نام، ملیت یا شناسه نویسنده..."
            className="rounded-lg pr-9"
          />
        </div>
        <button
          type="button"
          onClick={() => setFeaturedOnly((prev) => !prev)}
          className={`inline-flex h-10 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors ${
            featuredOnly
              ? 'border-primary/50 bg-primary/10 text-foreground'
              : 'border-border/70 bg-card text-muted-foreground hover:text-foreground'
          }`}
        >
          <Star className="h-3.5 w-3.5" />
          فقط برگزیده‌ها
        </button>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="border-b border-border/70 bg-muted/40 text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-semibold">نویسنده</th>
                <th className="px-4 py-3 font-semibold">ملیت و دوره</th>
                <th className="px-4 py-3 font-semibold">سال‌ها</th>
                <th className="px-4 py-3 font-semibold">وضعیت بیوگرافی</th>
                <th className="px-4 py-3 text-left font-semibold">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-12 text-center text-muted-foreground">
                    نویسنده‌ای با این شرایط یافت نشد.
                  </td>
                </tr>
              ) : (
                filtered.map((author) => {
                  const hasFullBio = Boolean(author.biographyFa || author.bioFa)
                  return (
                    <tr key={author.id} className="transition-colors hover:bg-muted/30">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-foreground">
                          {author.nameFa || author.name}
                          {author.featured && (
                            <span className="mr-2 text-[11px] font-medium text-primary">
                              · برگزیده
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[11px] text-muted-foreground" dir="ltr">
                          {author.name}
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
                      <td className="px-4 py-3 text-muted-foreground">
                        {hasFullBio ? 'بیوگرافی فارسی تکمیل است' : 'نیاز به تکمیل بیوگرافی'}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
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

      {/* Create/Edit Author Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent
          dir="rtl"
          className="max-h-[90vh] overflow-y-auto rounded-2xl border-border/70 bg-card sm:max-w-3xl"
        >
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              {form.id ? 'ویرایش مشخصات نویسنده' : 'افزودن نویسنده جدید'}
            </DialogTitle>
            <DialogDescription className="text-xs">
              تمام مشخصات و بیوگرافی نویسنده مستقیماً در سیستم ذخیره و در صفحه نویسندگان نمایش داده می‌شود.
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
                <label className="text-xs font-medium">شناسه (Slug)</label>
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
                <label className="text-xs font-medium">ملیت انگلیسی</label>
                <Input
                  dir="ltr"
                  value={form.nationality}
                  onChange={(e) => setForm({ ...form, nationality: e.target.value })}
                  className="rounded-lg text-left"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium">ملیت فارسی</label>
                <Input
                  value={form.nationalityFa}
                  onChange={(e) => setForm({ ...form, nationalityFa: e.target.value })}
                  className="rounded-lg"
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
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-xs font-medium">دوره ادبی</label>
                <Select
                  value={form.era}
                  onValueChange={(v) => setForm({ ...form, era: v as AdminAuthorRecord['era'] })}
                >
                  <SelectTrigger className="rounded-lg">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {AUTHOR_ERAS.map((era) => (
                      <SelectItem key={era.value} value={era.value}>
                        {era.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium">نام فارسی دوره ادبی</label>
                <Input
                  value={form.eraFa}
                  onChange={(e) => setForm({ ...form, eraFa: e.target.value })}
                  className="rounded-lg"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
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
                <label className="text-xs font-medium">بیوگرافی کوتاه انگلیسی</label>
                <Textarea
                  dir="ltr"
                  rows={3}
                  value={form.bio}
                  onChange={(e) => setForm({ ...form, bio: e.target.value })}
                  className="rounded-lg text-left"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-xs font-medium">زندگی‌نامه کامل فارسی</label>
                <Textarea
                  rows={4}
                  value={form.biographyFa}
                  onChange={(e) => setForm({ ...form, biographyFa: e.target.value })}
                  className="rounded-lg"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium">زندگی‌نامه کامل انگلیسی</label>
                <Textarea
                  dir="ltr"
                  rows={4}
                  value={form.biography}
                  onChange={(e) => setForm({ ...form, biography: e.target.value })}
                  className="rounded-lg text-left"
                />
              </div>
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

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setDialogOpen(false)} className="rounded-lg">
              انصراف
            </Button>
            <Button type="button" disabled={saving} onClick={() => void handleSave()} className="rounded-lg">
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
