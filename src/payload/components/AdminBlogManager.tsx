'use client'

import React, { useMemo, useState } from 'react'
import { ExternalLink, Loader2, PencilLine, Plus, Search, Trash2 } from 'lucide-react'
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
  joinCsvList,
  splitCsvList,
  type AdminBlogPostRecord,
  type AdminBookRecord,
} from './admin-types'
import {
  deleteBlogPostAdminAction,
  listBlogPostsAdminAction,
  saveBlogPostAdminAction,
} from './cms-crud-actions'
import { importBlogPostAction } from './content-actions'
import { InlinePromptAssistant } from './InlinePromptAssistant'

export interface AdminBlogManagerProps {
  posts: AdminBlogPostRecord[]
  books: AdminBookRecord[]
  onPostsChange: (posts: AdminBlogPostRecord[]) => void
  onNotify: (type: 'success' | 'error', text: string) => void
}

const EMPTY_FORM = {
  id: '',
  title: '',
  slug: '',
  excerpt: '',
  contentMarkdown: '',
  tags: '',
  relatedBookId: 'none',
  publishedAt: new Date().toISOString().slice(0, 10),
  status: 'draft' as 'draft' | 'published',
}

export const AdminBlogManager: React.FC<AdminBlogManagerProps> = ({
  posts,
  books,
  onPostsChange,
  onNotify,
}) => {
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'draft'>('all')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<AdminBlogPostRecord | null>(null)
  const [form, setForm] = useState(EMPTY_FORM)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return posts.filter((post) => {
      if (statusFilter !== 'all' && post.status !== statusFilter) return false
      if (!q) return true
      return (
        post.title.toLowerCase().includes(q) ||
        post.excerpt.toLowerCase().includes(q) ||
        post.slug.toLowerCase().includes(q)
      )
    })
  }, [posts, query, statusFilter])

  const openCreate = () => {
    setForm({ ...EMPTY_FORM, publishedAt: new Date().toISOString().slice(0, 10) })
    setDialogOpen(true)
  }

  const openEdit = (post: AdminBlogPostRecord) => {
    setForm({
      id: post.id,
      title: post.title,
      slug: post.slug,
      excerpt: post.excerpt,
      contentMarkdown: post.contentMarkdown,
      tags: joinCsvList(post.tags),
      relatedBookId: post.relatedBookId || 'none',
      publishedAt: post.publishedAt || new Date().toISOString().slice(0, 10),
      status: post.status,
    })
    setDialogOpen(true)
  }

  const handleSave = async () => {
    if (!form.title.trim()) {
      onNotify('error', 'عنوان مقاله الزامی است.')
      return
    }
    setSaving(true)
    try {
      const res = await saveBlogPostAdminAction({
        id: form.id || undefined,
        title: form.title.trim(),
        slug: form.slug.trim() || undefined,
        excerpt: form.excerpt.trim(),
        contentMarkdown: form.contentMarkdown,
        tags: splitCsvList(form.tags),
        relatedBookId: form.relatedBookId === 'none' ? undefined : form.relatedBookId,
        publishedAt: form.publishedAt || undefined,
        status: form.status,
      })
      if (!res.success || !res.data) {
        onNotify('error', res.message)
        return
      }
      const next = form.id
        ? posts.map((p) => (p.id === res.data!.id ? res.data! : p))
        : [res.data, ...posts]
      onPostsChange(next)
      onNotify('success', res.message)
      setDialogOpen(false)
    } finally {
      setSaving(false)
    }
  }

  const applyBlogJson = (raw: any, openModalAfter: boolean): string => {
    const data = raw?.post && typeof raw.post === 'object' ? raw.post : raw
    const matchedBook = data?.relatedBookSlug
      ? books.find((b) => b.slug === data.relatedBookSlug)
      : undefined
    const tagsText = Array.isArray(data?.tags)
      ? data.tags.map((t: unknown) => String(t).trim()).filter(Boolean).join(', ')
      : typeof data?.tags === 'string'
        ? data.tags
        : ''
    const nextContent =
      typeof data?.content === 'string'
        ? data.content
        : typeof data?.contentMarkdown === 'string'
          ? data.contentMarkdown
          : ''

    setForm((prev) => ({
      ...prev,
      title: typeof data?.title === 'string' ? data.title : prev.title,
      slug: typeof data?.slug === 'string' ? data.slug : prev.slug,
      excerpt: typeof data?.excerpt === 'string' ? data.excerpt : prev.excerpt,
      contentMarkdown: nextContent || prev.contentMarkdown,
      tags: tagsText || prev.tags,
      relatedBookId: matchedBook ? matchedBook.id : prev.relatedBookId,
      publishedAt:
        typeof data?.publishedAt === 'string' && data.publishedAt.length >= 10
          ? data.publishedAt.slice(0, 10)
          : prev.publishedAt,
      status:
        data?.status === 'published' || data?.status === 'draft' ? data.status : prev.status,
    }))
    if (openModalAfter) {
      setDialogOpen(true)
    }
    return 'تمام اطلاعات و متن مقاله در فرم قرار گرفت.'
  }

  const handleDirectBlogImport = async (rawJson: string) => {
    const res = await importBlogPostAction(rawJson)
    if (res.success) {
      const refreshed = await listBlogPostsAdminAction().catch(() => null)
      if (refreshed) onPostsChange(refreshed)
      onNotify('success', 'مقاله با موفقیت ثبت و فهرست به‌روزرسانی شد.')
    }
    return {
      success: res.success,
      message: res.success
        ? 'مقاله با موفقیت ذخیره شد و در جدول زیر نمایش داده می‌شود.'
        : 'ثبت مقاله ناموفق بود.',
      details: res.log,
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setSaving(true)
    try {
      const res = await deleteBlogPostAdminAction(deleteTarget.id)
      if (!res.success) {
        onNotify('error', res.message)
        return
      }
      onPostsChange(posts.filter((p) => p.id !== deleteTarget.id))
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
          <h1 className="text-2xl font-extrabold tracking-tight text-foreground">مقالات وبلاگ</h1>
          <p className="mt-1 text-xs text-muted-foreground tabular-nums">
            {posts.length.toLocaleString('fa-IR')} مقاله ·{' '}
            {posts.filter((p) => p.status === 'published').length.toLocaleString('fa-IR')} منتشر شده
          </p>
        </div>
        <Button type="button" onClick={openCreate} className="rounded-lg">
          <Plus className="ml-1.5 h-4 w-4" />
          مقاله جدید
        </Button>
      </div>

      {/* Contextual Blog Post Prompt & JSON Importer */}
      <InlinePromptAssistant
        promptIds={['blog-post']}
        title="پرامپت و ورود سریع مقاله با JSON"
        description="پرامپت تولید مقاله وبلاگ را کپی کنید و خروجی JSON را برای پر کردن فرم یا انتشار مستقیم اینجا قرار دهید."
        onApplyToForm={(parsed) => applyBlogJson(parsed, true)}
        applyLabel="پر کردن و باز کردن فرم"
        onDirectImport={handleDirectBlogImport}
        importLabel="ثبت مستقیم مقاله"
      />

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="جستجو در عنوان یا خلاصه مقاله..."
            className="rounded-lg pr-9"
          />
        </div>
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

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="border-b border-border/70 bg-muted/40 text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-semibold">عنوان مقاله</th>
                <th className="px-4 py-3 font-semibold">کتاب مرتبط</th>
                <th className="px-4 py-3 font-semibold">وضعیت</th>
                <th className="px-4 py-3 font-semibold">تاریخ</th>
                <th className="px-4 py-3 text-left font-semibold">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-12 text-center text-muted-foreground">
                    مقاله‌ای یافت نشد.
                  </td>
                </tr>
              ) : (
                filtered.map((post) => (
                  <tr key={post.id} className="transition-colors hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-foreground">{post.title}</div>
                      {post.excerpt && (
                        <div className="mt-0.5 line-clamp-1 max-w-md text-[11px] text-muted-foreground">
                          {post.excerpt}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {post.relatedBookTitle || '—'}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={
                          post.status === 'published'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-muted-foreground'
                        }
                      >
                        {post.status === 'published' ? 'منتشر شده' : 'پیش‌نویس'}
                      </span>
                    </td>
                    <td className="px-4 py-3 tabular-nums text-muted-foreground">
                      {post.publishedAt || '—'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        {post.status === 'published' && post.slug && (
                          <a
                            href={`/blog/${encodeURIComponent(post.slug)}`}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={`مشاهده مقاله ${post.title}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => openEdit(post)}
                          className="h-8 rounded-lg px-2.5 text-xs"
                        >
                          <PencilLine className="ml-1 h-3.5 w-3.5" />
                          ویرایش
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`حذف مقاله ${post.title}`}
                          onClick={() => setDeleteTarget(post)}
                          className="h-8 w-8 rounded-lg text-destructive hover:bg-destructive/10 hover:text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create/Edit dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent
          dir="rtl"
          className="max-h-[90vh] overflow-y-auto rounded-2xl border-border/70 bg-card sm:max-w-3xl"
        >
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              {form.id ? 'ویرایش مقاله' : 'نگارش مقاله جدید'}
            </DialogTitle>
            <DialogDescription className="text-xs">
              پاراگراف‌ها را با یک خط خالی جدا کنید. برای تیتر از «## » یا «### » در ابتدای خط استفاده کنید.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <InlinePromptAssistant
              promptIds={['blog-post']}
              title="تکمیل خودکار با پرامپت مقاله"
              compact
              onApplyToForm={(parsed) => applyBlogJson(parsed, false)}
              applyLabel="پر کردن همه فیلدهای این فرم"
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-xs font-medium">عنوان مقاله *</label>
                <Input
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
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

            <div className="space-y-1.5">
              <label className="text-xs font-medium">خلاصه کوتاه</label>
              <Textarea
                rows={2}
                value={form.excerpt}
                onChange={(e) => setForm({ ...form, excerpt: e.target.value })}
                className="rounded-lg"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium">متن کامل مقاله</label>
              <Textarea
                rows={8}
                value={form.contentMarkdown}
                onChange={(e) => setForm({ ...form, contentMarkdown: e.target.value })}
                placeholder="## مقدمه&#10;&#10;متن مقاله..."
                className="rounded-lg leading-relaxed"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium">کتاب مرتبط</label>
                <Select
                  value={form.relatedBookId}
                  onValueChange={(v) => setForm({ ...form, relatedBookId: v })}
                >
                  <SelectTrigger className="rounded-lg">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">بدون کتاب مرتبط</SelectItem>
                    {books.map((b) => (
                      <SelectItem key={b.id} value={b.id}>
                        {b.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium">وضعیت انتشار</label>
                <Select
                  value={form.status}
                  onValueChange={(v) => setForm({ ...form, status: v as 'draft' | 'published' })}
                >
                  <SelectTrigger className="rounded-lg">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="draft">پیش‌نویس</SelectItem>
                    <SelectItem value="published">منتشر شده</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium">تاریخ انتشار</label>
                <Input
                  type="date"
                  dir="ltr"
                  value={form.publishedAt}
                  onChange={(e) => setForm({ ...form, publishedAt: e.target.value })}
                  className="rounded-lg text-left tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium">برچسب‌ها (با ویرگول جدا کنید)</label>
              <Input
                value={form.tags}
                onChange={(e) => setForm({ ...form, tags: e.target.value })}
                placeholder="یادگیری زبان، کتاب‌خوانی"
                className="rounded-lg"
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setDialogOpen(false)} className="rounded-lg">
              انصراف
            </Button>
            <Button type="button" disabled={saving} onClick={() => void handleSave()} className="rounded-lg">
              {saving && <Loader2 className="ml-1.5 h-4 w-4 animate-spin" />}
              ذخیره مقاله
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirm */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent dir="rtl" className="rounded-2xl border-border/70 bg-card sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">حذف مقاله</DialogTitle>
            <DialogDescription className="text-xs leading-relaxed">
              آیا از حذف مقاله «{deleteTarget?.title}» اطمینان دارید؟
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
