'use client'

import React, { useMemo, useState } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ExternalLink,
  FileUp,
  Languages,
  Loader2,
  UserPlus,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import {
  AUTHOR_ERAS,
  CEFR_LEVELS,
  joinCsvList,
  splitCsvList,
  type AdminAuthorRecord,
  type AdminBookRecord,
} from './admin-types'
import { saveBookWithAuthorAdminAction, toggleBookPublishAdminAction } from './cms-crud-actions'
import { importBookContentAction, importFullBookBundleAction } from './content-actions'
import { InlinePromptAssistant } from './InlinePromptAssistant'

export interface AdminBookWizardProps {
  authors: AdminAuthorRecord[]
  editingBook?: AdminBookRecord | null
  onCancel: () => void
  onSaved: (result: { book: AdminBookRecord; author?: AdminAuthorRecord }) => void
  onRefreshAfterImport?: (bookSlug?: string) => Promise<void> | void
  onOpenTranslateStudio: (bookSlug: string) => void
  onOpenReaderEditor: (bookSlug: string) => void
}

type WizardStep = 1 | 2 | 3 | 4

const STEPS: Array<{ id: WizardStep; title: string; subtitle: string }> = [
  { id: 1, title: 'اطلاعات کتاب و نویسنده', subtitle: 'فیلدهای اصلی و بیوگرافی' },
  { id: 2, title: 'بازبینی', subtitle: 'بررسی قبل از ثبت' },
  { id: 3, title: 'ثبت و ترجمه', subtitle: 'ذخیره و ورود محتوا' },
  { id: 4, title: 'انتشار', subtitle: 'نمایش در کتابخانه' },
]

export const AdminBookWizard: React.FC<AdminBookWizardProps> = ({
  authors,
  editingBook,
  onCancel,
  onSaved,
  onRefreshAfterImport,
  onOpenTranslateStudio,
  onOpenReaderEditor,
}) => {
  const [step, setStep] = useState<WizardStep>(1)
  const [saving, setSaving] = useState(false)
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null)
  const [savedBook, setSavedBook] = useState<AdminBookRecord | null>(editingBook ?? null)

  // Book fields
  const [title, setTitle] = useState(editingBook?.title || '')
  const [slug, setSlug] = useState(editingBook?.slug || '')
  const [level, setLevel] = useState<AdminBookRecord['level']>(editingBook?.level || 'B1')
  const [publishedYear, setPublishedYear] = useState(String(editingBook?.publishedYear || 1900))
  const [genresText, setGenresText] = useState(joinCsvList(editingBook?.genres))
  const [description, setDescription] = useState(editingBook?.description || '')
  const [coverFrom, setCoverFrom] = useState(editingBook?.coverFrom || '#3b2d1f')
  const [coverTo, setCoverTo] = useState(editingBook?.coverTo || '#1a140e')
  const [coverAccent, setCoverAccent] = useState(editingBook?.coverAccent || '#d4a843')
  const [isPublished, setIsPublished] = useState(editingBook ? editingBook.isPublished : false)
  const [isPremium, setIsPremium] = useState(Boolean(editingBook?.isPremium))
  const [allowDownload, setAllowDownload] = useState(
    editingBook ? editingBook.allowDownload : true,
  )

  // Author selection / inline new author form
  const [authorMode, setAuthorMode] = useState<'existing' | 'new'>(
    editingBook?.authorId || authors.length > 0 ? 'existing' : 'new',
  )
  const [authorId, setAuthorId] = useState(editingBook?.authorId || authors[0]?.id || '')

  // Full new author fields (matches src/collections/Authors.ts)
  const [authorName, setAuthorName] = useState('')
  const [authorNameFa, setAuthorNameFa] = useState('')
  const [authorSlug, setAuthorSlug] = useState('')
  const [authorNationality, setAuthorNationality] = useState('')
  const [authorNationalityFa, setAuthorNationalityFa] = useState('')
  const [authorEra, setAuthorEra] = useState<AdminAuthorRecord['era']>('Modern')
  const [authorEraFa, setAuthorEraFa] = useState('')
  const [authorBirthYear, setAuthorBirthYear] = useState('')
  const [authorDeathYear, setAuthorDeathYear] = useState('')
  const [authorBio, setAuthorBio] = useState('')
  const [authorBioFa, setAuthorBioFa] = useState('')
  const [authorBiography, setAuthorBiography] = useState('')
  const [authorBiographyFa, setAuthorBiographyFa] = useState('')
  const [authorNotableWorks, setAuthorNotableWorks] = useState('')
  const [authorTags, setAuthorTags] = useState('')
  const [authorWebsite, setAuthorWebsite] = useState('')
  const [authorWikipedia, setAuthorWikipedia] = useState('')
  const [authorFeatured, setAuthorFeatured] = useState(false)

  const selectedAuthor = useMemo(
    () => authors.find((a) => a.id === authorId) || null,
    [authors, authorId],
  )

  const reviewChecks = useMemo(() => {
    const items: Array<{ label: string; ok: boolean; note: string }> = [
      {
        label: 'عنوان انگلیسی کتاب',
        ok: title.trim().length > 0,
        note: title.trim() || 'وارد نشده است',
      },
      {
        label: 'نویسنده کتاب',
        ok:
          authorMode === 'existing'
            ? Boolean(selectedAuthor)
            : authorName.trim().length > 0,
        note:
          authorMode === 'existing'
            ? selectedAuthor
              ? `${selectedAuthor.nameFa || selectedAuthor.name}`
              : 'انتخاب نشده'
            : authorName.trim()
              ? `${authorNameFa.trim() || authorName.trim()} (نویسنده جدید)`
              : 'نام نویسنده وارد نشده',
      },
      {
        label: 'خلاصه و معرفی کتاب',
        ok: description.trim().length >= 20,
        note: description.trim()
          ? `${description.trim().length} کاراکتر`
          : 'توصیه می‌شود خلاصه کتاب اضافه شود',
      },
      {
        label: 'ژانر و دسته‌بندی',
        ok: splitCsvList(genresText).length > 0,
        note: splitCsvList(genresText).join(' · ') || 'هنوز ژانری وارد نشده',
      },
    ]

    if (authorMode === 'new') {
      items.push(
        {
          label: 'نام فارسی نویسنده جدید',
          ok: authorNameFa.trim().length > 0,
          note: authorNameFa.trim() || 'توصیه می‌شود تکمیل شود',
        },
        {
          label: 'بیوگرافی فارسی نویسنده جدید',
          ok: authorBioFa.trim().length > 0 || authorBiographyFa.trim().length > 0,
          note:
            authorBioFa.trim() || authorBiographyFa.trim()
              ? 'تکمیل شده'
              : 'برای صفحه نویسنده توصیه می‌شود',
        },
      )
    }

    return items
  }, [
    authorBioFa,
    authorBiographyFa,
    authorMode,
    authorName,
    authorNameFa,
    description,
    genresText,
    selectedAuthor,
    title,
  ])

  const canProceedToReview =
    title.trim().length > 0 &&
    (authorMode === 'existing' ? Boolean(authorId) : authorName.trim().length > 0)

  const handleGoReview = () => {
    if (!canProceedToReview) {
      setFeedback({
        type: 'error',
        text: 'عنوان کتاب و انتخاب نویسنده (یا وارد کردن نام نویسنده جدید) الزامی است.',
      })
      return
    }
    setFeedback(null)
    setStep(2)
  }

  const handleSaveBook = async () => {
    setSaving(true)
    setFeedback(null)
    try {
      const parsedYear = Number.parseInt(publishedYear, 10)
      const birth = authorBirthYear.trim() ? Number.parseInt(authorBirthYear, 10) : null
      const death = authorDeathYear.trim() ? Number.parseInt(authorDeathYear, 10) : null

      const result = await saveBookWithAuthorAdminAction({
        id: savedBook?.id || editingBook?.id,
        title: title.trim(),
        slug: slug.trim() || undefined,
        description: description.trim(),
        level,
        genres: splitCsvList(genresText),
        publishedYear: Number.isFinite(parsedYear) ? parsedYear : 1900,
        coverFrom,
        coverTo,
        coverAccent,
        isPublished,
        isPremium,
        allowDownload,
        authorMode,
        authorId: authorMode === 'existing' ? authorId : undefined,
        newAuthor:
          authorMode === 'new'
            ? {
                name: authorName.trim(),
                nameFa: authorNameFa.trim(),
                slug: authorSlug.trim() || undefined,
                nationality: authorNationality.trim(),
                nationalityFa: authorNationalityFa.trim(),
                era: authorEra,
                eraFa: authorEraFa.trim(),
                birthYear: birth !== null && Number.isFinite(birth) ? birth : null,
                deathYear: death !== null && Number.isFinite(death) ? death : null,
                bio: authorBio.trim(),
                bioFa: authorBioFa.trim(),
                biography: authorBiography.trim(),
                biographyFa: authorBiographyFa.trim(),
                notableWorks: splitCsvList(authorNotableWorks),
                tags: splitCsvList(authorTags),
                website: authorWebsite.trim(),
                wikipedia: authorWikipedia.trim(),
                featured: authorFeatured,
              }
            : undefined,
      })

      if (!result.success || !result.data) {
        setFeedback({ type: 'error', text: result.message })
        return
      }

      setSavedBook(result.data.book)
      setSlug(result.data.book.slug)
      onSaved(result.data)
      setFeedback({ type: 'success', text: result.message })
      setStep(3)
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'خطا در ثبت کتاب.' })
    } finally {
      setSaving(false)
    }
  }

  const applyBookJson = (raw: any): string => {
    const book = raw?.book && typeof raw.book === 'object' ? raw.book : raw
    const listToCsv = (val: unknown) =>
      Array.isArray(val) ? val.map((v) => String(v).trim()).filter(Boolean).join(', ') : typeof val === 'string' ? val : ''

    if (typeof book?.title === 'string') setTitle(book.title)
    if (typeof book?.slug === 'string') setSlug(book.slug)
    if (CEFR_LEVELS.some((l) => l.value === book?.level)) {
      setLevel(book.level as AdminBookRecord['level'])
    }
    if (book?.publishedYear !== undefined && book?.publishedYear !== null) {
      setPublishedYear(String(book.publishedYear))
    }
    const genresCsv = listToCsv(book?.genres)
    if (genresCsv) setGenresText(genresCsv)
    if (typeof book?.description === 'string') setDescription(book.description)
    if (typeof book?.coverFrom === 'string') setCoverFrom(book.coverFrom)
    if (typeof book?.coverTo === 'string') setCoverTo(book.coverTo)
    if (typeof book?.coverAccent === 'string') setCoverAccent(book.coverAccent)
    if (typeof book?.isPublished === 'boolean') setIsPublished(book.isPublished)
    if (typeof book?.isPremium === 'boolean') setIsPremium(book.isPremium)
    if (typeof book?.allowDownload === 'boolean') setAllowDownload(book.allowDownload)

    const authorObj =
      raw?.author && typeof raw.author === 'object'
        ? raw.author
        : book?.author && typeof book.author === 'object'
          ? book.author
          : null
    const authorNameHint =
      typeof raw?.author === 'string'
        ? raw.author
        : typeof book?.author === 'string'
          ? book.author
          : typeof authorObj?.name === 'string'
            ? authorObj.name
            : ''
    const authorSlugHint = typeof authorObj?.slug === 'string' ? authorObj.slug : ''

    const matchedExisting = authors.find(
      (a) =>
        (authorSlugHint && a.slug.toLowerCase() === authorSlugHint.toLowerCase()) ||
        (authorNameHint && a.name.toLowerCase() === authorNameHint.toLowerCase()),
    )

    if (matchedExisting) {
      setAuthorMode('existing')
      setAuthorId(matchedExisting.id)
      return `اطلاعات کتاب در فرم قرار گرفت و نویسنده موجود «${matchedExisting.nameFa || matchedExisting.name}» انتخاب شد.`
    }

    if (authorObj || authorNameHint) {
      setAuthorMode('new')
      setAuthorName(authorNameHint)
      if (typeof authorObj?.nameFa === 'string') setAuthorNameFa(authorObj.nameFa)
      if (typeof authorObj?.slug === 'string') setAuthorSlug(authorObj.slug)
      if (typeof authorObj?.nationality === 'string') setAuthorNationality(authorObj.nationality)
      if (typeof authorObj?.nationalityFa === 'string') setAuthorNationalityFa(authorObj.nationalityFa)
      if (AUTHOR_ERAS.some((e) => e.value === authorObj?.era)) {
        setAuthorEra(authorObj.era as AdminAuthorRecord['era'])
      }
      if (typeof authorObj?.eraFa === 'string') setAuthorEraFa(authorObj.eraFa)
      if (authorObj?.birthYear !== undefined && authorObj?.birthYear !== null) {
        setAuthorBirthYear(String(authorObj.birthYear))
      }
      if (authorObj?.deathYear === null) setAuthorDeathYear('')
      else if (authorObj?.deathYear !== undefined) setAuthorDeathYear(String(authorObj.deathYear))
      if (typeof authorObj?.bio === 'string') setAuthorBio(authorObj.bio)
      if (typeof authorObj?.bioFa === 'string') setAuthorBioFa(authorObj.bioFa)
      if (typeof authorObj?.biography === 'string') setAuthorBiography(authorObj.biography)
      if (typeof authorObj?.biographyFa === 'string') setAuthorBiographyFa(authorObj.biographyFa)
      const worksCsv = listToCsv(authorObj?.notableWorks)
      if (worksCsv) setAuthorNotableWorks(worksCsv)
      const tagsCsv = listToCsv(authorObj?.tags)
      if (tagsCsv) setAuthorTags(tagsCsv)
      if (typeof authorObj?.website === 'string') setAuthorWebsite(authorObj.website)
      if (typeof authorObj?.wikipedia === 'string') setAuthorWikipedia(authorObj.wikipedia)
      if (typeof authorObj?.featured === 'boolean') setAuthorFeatured(authorObj.featured)
      return 'اطلاعات کتاب و نویسنده جدید با تمام فیلدهای بیوگرافی در فرم قرار گرفت.'
    }

    return 'اطلاعات کتاب در فرم قرار گرفت.'
  }

  const handleDirectImportStep1 = async (rawJson: string, promptId: string) => {
    if (promptId === 'book-info') {
      const parsed = JSON.parse(rawJson.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, ''))
      const msg = applyBookJson(parsed)
      return { success: true, message: msg }
    }
    const res = await importFullBookBundleAction(rawJson)
    if (res.success) {
      await onRefreshAfterImport?.(res.bookSlug)
      setFeedback({ type: 'success', text: 'پکیج کامل کتاب (نویسنده، اطلاعات و صفحات) با موفقیت ثبت شد.' })
    }
    return {
      success: res.success,
      message: res.success
        ? 'پکیج کامل کتاب با موفقیت ثبت شد و در کتابخانه در دسترس است.'
        : 'ثبت پکیج کامل کتاب ناموفق بود.',
      details: res.log,
      bookSlug: res.bookSlug,
    }
  }

  const handleDirectImportStep3 = async (rawJson: string) => {
    const res = await importBookContentAction(rawJson)
    if (res.success) {
      await onRefreshAfterImport?.(res.bookSlug || savedBook?.slug)
      setFeedback({ type: 'success', text: 'محتوا و صفحات دوزبانه کتاب با موفقیت ثبت شد.' })
    }
    return {
      success: res.success,
      message: res.success
        ? 'فصل‌ها و صفحات دوزبانه با موفقیت در این کتاب ذخیره شدند.'
        : 'ثبت محتوای کتاب ناموفق بود.',
      details: res.log,
      bookSlug: res.bookSlug || savedBook?.slug,
    }
  }

  const handleTogglePublish = async (nextPublished: boolean) => {
    if (!savedBook) return
    setSaving(true)
    setFeedback(null)
    try {
      const res = await toggleBookPublishAdminAction(savedBook.id, nextPublished)
      if (!res.success || !res.data) {
        setFeedback({ type: 'error', text: res.message })
        return
      }
      setSavedBook(res.data)
      setIsPublished(res.data.isPublished)
      onSaved({ book: res.data })
      setFeedback({ type: 'success', text: res.message })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Header row */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-foreground">
            {editingBook ? `ویرایش کتاب: ${editingBook.title}` : 'ورود کتاب جدید'}
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            اطلاعات کتاب و نویسنده را تکمیل کنید، بازبینی نمایید و سپس برای ترجمه و انتشار ادامه دهید.
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={onCancel} className="rounded-lg">
          <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
          بازگشت به فهرست
        </Button>
      </div>

      {/* Stepper */}
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {STEPS.map((s) => {
          const active = step === s.id
          const done = step > s.id
          return (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => {
                  if (s.id === 1 || (s.id === 2 && canProceedToReview) || savedBook) {
                    setStep(s.id)
                  }
                }}
                className={cn(
                  'flex w-full items-center gap-3 rounded-xl border px-3.5 py-3 text-right transition-colors',
                  active
                    ? 'border-primary/50 bg-primary/8 text-foreground'
                    : done
                      ? 'border-border/80 bg-card text-foreground'
                      : 'border-border/50 bg-muted/30 text-muted-foreground',
                )}
              >
                <span
                  className={cn(
                    'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums',
                    active
                      ? 'bg-primary text-primary-foreground'
                      : done
                        ? 'bg-emerald-600 text-white'
                        : 'bg-muted text-muted-foreground',
                  )}
                >
                  {done ? <Check className="h-3.5 w-3.5" /> : s.id}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-xs font-semibold">{s.title}</span>
                  <span className="block truncate text-[11px] text-muted-foreground">
                    {s.subtitle}
                  </span>
                </span>
              </button>
            </li>
          )
        })}
      </ol>

      {/* Feedback Banner */}
      {feedback && (
        <div
          role="alert"
          className={cn(
            'flex items-center gap-2.5 rounded-xl border px-4 py-3 text-xs font-medium',
            feedback.type === 'success'
              ? 'border-emerald-500/35 bg-emerald-500/10 text-foreground'
              : 'border-destructive/40 bg-destructive/10 text-foreground',
          )}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0 text-destructive" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* STEP 1: Book Info + Smart Author Form */}
      {step === 1 && (
        <div className="space-y-6">
          <InlinePromptAssistant
            promptIds={['book-info', 'full-bundle']}
            title="پرامپت و ورود سریع اطلاعات کتاب یا پکیج کامل"
            description="پرامپت «اطلاعات کتاب» برای پر کردن فرم این مرحله (همراه با نویسنده جدید یا موجود) یا «پکیج کامل» برای ثبت یکجای نویسنده، کتاب و همه صفحات."
            onApplyToForm={(parsed) => applyBookJson(parsed)}
            applyLabel="پر کردن فرم کتاب و نویسنده"
            onDirectImport={handleDirectImportStep1}
            importLabel="ثبت مستقیم پکیج کامل"
            onOpenImportedBook={(bookSlug) => onOpenReaderEditor(bookSlug)}
          />

          <div className="grid gap-6 lg:grid-cols-3">
            {/* Main book fields */}
            <div className="space-y-5 rounded-xl border border-border/70 bg-card p-5 lg:col-span-2">
              <h3 className="text-sm font-bold text-foreground">مشخصات کتاب</h3>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label htmlFor="bz-book-title" className="text-xs font-medium text-foreground">
                    عنوان انگلیسی کتاب *
                  </label>
                  <Input
                    id="bz-book-title"
                    dir="ltr"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Pride and Prejudice"
                    className="rounded-lg text-left"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="bz-book-slug" className="text-xs font-medium text-foreground">
                    شناسه یکتا (Slug)
                  </label>
                  <Input
                    id="bz-book-slug"
                    dir="ltr"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    placeholder="خودکار از عنوان ساخته می‌شود"
                    className="rounded-lg text-left"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-foreground">سطح زبان (CEFR)</label>
                  <Select
                    value={level}
                    onValueChange={(v) => setLevel(v as AdminBookRecord['level'])}
                  >
                    <SelectTrigger className="rounded-lg">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CEFR_LEVELS.map((l) => (
                        <SelectItem key={l.value} value={l.value}>
                          {l.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="bz-book-year" className="text-xs font-medium text-foreground">
                    سال انتشار (میلادی)
                  </label>
                  <Input
                    id="bz-book-year"
                    type="number"
                    dir="ltr"
                    value={publishedYear}
                    onChange={(e) => setPublishedYear(e.target.value)}
                    className="rounded-lg text-left tabular-nums"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="bz-book-genres" className="text-xs font-medium text-foreground">
                    ژانرها (با ویرگول جدا کنید)
                  </label>
                  <Input
                    id="bz-book-genres"
                    value={genresText}
                    onChange={(e) => setGenresText(e.target.value)}
                    placeholder="Classic، Drama، Romance"
                    className="rounded-lg"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="bz-book-desc" className="text-xs font-medium text-foreground">
                  خلاصه و معرفی کتاب
                </label>
                <Textarea
                  id="bz-book-desc"
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="معرفی کوتاه و جذاب داستان برای نمایش در صفحه کتاب..."
                  className="rounded-lg"
                />
              </div>

              <div className="flex flex-wrap items-center gap-6 pt-1 text-xs">
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={isPublished}
                    onChange={(e) => setIsPublished(e.target.checked)}
                    className="h-4 w-4 rounded border-border accent-primary"
                  />
                  <span>انتشار فوری در کتابخانه</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={isPremium}
                    onChange={(e) => setIsPremium(e.target.checked)}
                    className="h-4 w-4 rounded border-border accent-primary"
                  />
                  <span>مخصوص اعضای ویژه</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={allowDownload}
                    onChange={(e) => setAllowDownload(e.target.checked)}
                    className="h-4 w-4 rounded border-border accent-primary"
                  />
                  <span>اجازه دانلود</span>
                </label>
              </div>
            </div>

            {/* Cover palette preview */}
            <div className="space-y-4 rounded-xl border border-border/70 bg-card p-5">
              <h3 className="text-sm font-bold text-foreground">پیش‌نمایش جلد و رنگ‌ها</h3>
              <div
                className="relative flex aspect-[2/3] max-h-60 w-full flex-col justify-between overflow-hidden rounded-xl p-4 text-white shadow-sm"
                style={{
                  background: `linear-gradient(150deg, ${coverFrom} 0%, ${coverTo} 100%)`,
                }}
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-black/15 to-black/25"
                />
                <span
                  className="relative z-10 text-[11px] font-semibold tracking-wide drop-shadow-sm"
                  style={{ color: coverAccent }}
                >
                  {level}
                </span>
                <div className="relative z-10">
                  <p className="text-base font-extrabold leading-snug line-clamp-2 drop-shadow-sm">
                    {title.trim() || 'Book Title'}
                  </p>
                  <p className="mt-1 text-xs opacity-90 drop-shadow-sm">
                    {authorMode === 'existing'
                      ? selectedAuthor?.name || 'Author Name'
                      : authorName.trim() || 'New Author'}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <label className="space-y-1 text-[11px] text-muted-foreground">
                  <span>شروع</span>
                  <input
                    type="color"
                    value={coverFrom}
                    onChange={(e) => setCoverFrom(e.target.value)}
                    className="h-9 w-full cursor-pointer rounded-md border border-border bg-background p-0.5"
                  />
                </label>
                <label className="space-y-1 text-[11px] text-muted-foreground">
                  <span>پایان</span>
                  <input
                    type="color"
                    value={coverTo}
                    onChange={(e) => setCoverTo(e.target.value)}
                    className="h-9 w-full cursor-pointer rounded-md border border-border bg-background p-0.5"
                  />
                </label>
                <label className="space-y-1 text-[11px] text-muted-foreground">
                  <span>تاکید</span>
                  <input
                    type="color"
                    value={coverAccent}
                    onChange={(e) => setCoverAccent(e.target.value)}
                    className="h-9 w-full cursor-pointer rounded-md border border-border bg-background p-0.5"
                  />
                </label>
              </div>
            </div>
          </div>

          {/* Smart Author Section */}
          <div className="space-y-5 rounded-xl border border-border/70 bg-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-foreground">نویسنده کتاب</h3>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  اگر نویسنده قبلاً ثبت شده انتخاب کنید؛ در غیر این صورت «نویسنده جدید» را بزنید تا تمام مشخصات و بیوگرافی او همین‌جا ثبت شود.
                </p>
              </div>
              <div className="inline-flex rounded-lg border border-border/70 bg-muted/40 p-1">
                <button
                  type="button"
                  onClick={() => setAuthorMode('existing')}
                  className={cn(
                    'rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                    authorMode === 'existing'
                      ? 'bg-card font-semibold text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  نویسنده موجود
                </button>
                <button
                  type="button"
                  onClick={() => setAuthorMode('new')}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                    authorMode === 'new'
                      ? 'bg-card font-semibold text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  نویسنده جدید
                </button>
              </div>
            </div>

            {authorMode === 'existing' ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-foreground">انتخاب از فهرست نویسندگان</label>
                  <Select value={authorId} onValueChange={setAuthorId}>
                    <SelectTrigger className="rounded-lg">
                      <SelectValue placeholder="انتخاب نویسنده..." />
                    </SelectTrigger>
                    <SelectContent>
                      {authors.map((a) => (
                        <SelectItem key={a.id} value={a.id}>
                          {a.nameFa ? `${a.nameFa} — ${a.name}` : a.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {selectedAuthor && (
                  <div className="flex flex-col justify-center rounded-lg bg-muted/40 px-4 py-3 text-xs text-muted-foreground">
                    <span className="font-semibold text-foreground">
                      {selectedAuthor.nameFa || selectedAuthor.name}
                    </span>
                    <span className="mt-1">
                      {[selectedAuthor.nationalityFa || selectedAuthor.nationality, selectedAuthor.eraFa || selectedAuthor.era]
                        .filter(Boolean)
                        .join(' · ') || 'مشخصات تکمیلی در بخش نویسندگان قابل ویرایش است.'}
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-4 border-t border-border/60 pt-4">
                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <label htmlFor="bz-na-name" className="text-xs font-medium">
                      نام انگلیسی *
                    </label>
                    <Input
                      id="bz-na-name"
                      dir="ltr"
                      value={authorName}
                      onChange={(e) => setAuthorName(e.target.value)}
                      placeholder="Jane Austen"
                      className="rounded-lg text-left"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="bz-na-namefa" className="text-xs font-medium">
                      نام فارسی
                    </label>
                    <Input
                      id="bz-na-namefa"
                      value={authorNameFa}
                      onChange={(e) => setAuthorNameFa(e.target.value)}
                      placeholder="جین آستین"
                      className="rounded-lg"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="bz-na-slug" className="text-xs font-medium">
                      شناسه یکتا (Slug)
                    </label>
                    <Input
                      id="bz-na-slug"
                      dir="ltr"
                      value={authorSlug}
                      onChange={(e) => setAuthorSlug(e.target.value)}
                      placeholder="خودکار از نام"
                      className="rounded-lg text-left"
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-4">
                  <div className="space-y-1.5">
                    <label htmlFor="bz-na-nat" className="text-xs font-medium">
                      ملیت (انگلیسی)
                    </label>
                    <Input
                      id="bz-na-nat"
                      dir="ltr"
                      value={authorNationality}
                      onChange={(e) => setAuthorNationality(e.target.value)}
                      placeholder="British"
                      className="rounded-lg text-left"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="bz-na-natfa" className="text-xs font-medium">
                      ملیت (فارسی)
                    </label>
                    <Input
                      id="bz-na-natfa"
                      value={authorNationalityFa}
                      onChange={(e) => setAuthorNationalityFa(e.target.value)}
                      placeholder="بریتانیایی"
                      className="rounded-lg"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="bz-na-birth" className="text-xs font-medium">
                      سال تولد
                    </label>
                    <Input
                      id="bz-na-birth"
                      type="number"
                      dir="ltr"
                      value={authorBirthYear}
                      onChange={(e) => setAuthorBirthYear(e.target.value)}
                      placeholder="1775"
                      className="rounded-lg text-left tabular-nums"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="bz-na-death" className="text-xs font-medium">
                      سال وفات
                    </label>
                    <Input
                      id="bz-na-death"
                      type="number"
                      dir="ltr"
                      value={authorDeathYear}
                      onChange={(e) => setAuthorDeathYear(e.target.value)}
                      placeholder="1817"
                      className="rounded-lg text-left tabular-nums"
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium">دوره ادبی (Era)</label>
                    <Select
                      value={authorEra}
                      onValueChange={(v) => setAuthorEra(v as AdminAuthorRecord['era'])}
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
                    <label htmlFor="bz-na-erafa" className="text-xs font-medium">
                      نام فارسی دوره ادبی
                    </label>
                    <Input
                      id="bz-na-erafa"
                      value={authorEraFa}
                      onChange={(e) => setAuthorEraFa(e.target.value)}
                      placeholder="دوران رمانتیک"
                      className="rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label htmlFor="bz-na-biofa" className="text-xs font-medium">
                      بیوگرافی کوتاه فارسی
                    </label>
                    <Textarea
                      id="bz-na-biofa"
                      rows={3}
                      value={authorBioFa}
                      onChange={(e) => setAuthorBioFa(e.target.value)}
                      placeholder="خلاصه کوتاه برای کارت نویسنده..."
                      className="rounded-lg"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="bz-na-bio" className="text-xs font-medium">
                      بیوگرافی کوتاه انگلیسی
                    </label>
                    <Textarea
                      id="bz-na-bio"
                      dir="ltr"
                      rows={3}
                      value={authorBio}
                      onChange={(e) => setAuthorBio(e.target.value)}
                      placeholder="Short biography in English..."
                      className="rounded-lg text-left"
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label htmlFor="bz-na-fullfa" className="text-xs font-medium">
                      زندگی‌نامه کامل فارسی
                    </label>
                    <Textarea
                      id="bz-na-fullfa"
                      rows={4}
                      value={authorBiographyFa}
                      onChange={(e) => setAuthorBiographyFa(e.target.value)}
                      placeholder="متن کامل زندگی‌نامه فارسی (پشتیبانی از Markdown)..."
                      className="rounded-lg"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="bz-na-full" className="text-xs font-medium">
                      زندگی‌نامه کامل انگلیسی
                    </label>
                    <Textarea
                      id="bz-na-full"
                      dir="ltr"
                      rows={4}
                      value={authorBiography}
                      onChange={(e) => setAuthorBiography(e.target.value)}
                      placeholder="Full English biography..."
                      className="rounded-lg text-left"
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label htmlFor="bz-na-works" className="text-xs font-medium">
                      آثار برجسته (با ویرگول جدا کنید)
                    </label>
                    <Input
                      id="bz-na-works"
                      dir="ltr"
                      value={authorNotableWorks}
                      onChange={(e) => setAuthorNotableWorks(e.target.value)}
                      placeholder="Pride and Prejudice, Emma"
                      className="rounded-lg text-left"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="bz-na-tags" className="text-xs font-medium">
                      برچسب‌های سبک و موضوع
                    </label>
                    <Input
                      id="bz-na-tags"
                      value={authorTags}
                      onChange={(e) => setAuthorTags(e.target.value)}
                      placeholder="رمان کلاسیک، ادبیات انگلیسی"
                      className="rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label htmlFor="bz-na-web" className="text-xs font-medium">
                      وب‌سایت رسمی (اختیاری)
                    </label>
                    <Input
                      id="bz-na-web"
                      dir="ltr"
                      value={authorWebsite}
                      onChange={(e) => setAuthorWebsite(e.target.value)}
                      placeholder="https://..."
                      className="rounded-lg text-left"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="bz-na-wiki" className="text-xs font-medium">
                      لینک ویکی‌پدیا (اختیاری)
                    </label>
                    <Input
                      id="bz-na-wiki"
                      dir="ltr"
                      value={authorWikipedia}
                      onChange={(e) => setAuthorWikipedia(e.target.value)}
                      placeholder="https://en.wikipedia.org/wiki/..."
                      className="rounded-lg text-left"
                    />
                  </div>
                </div>

                <label className="inline-flex cursor-pointer items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={authorFeatured}
                    onChange={(e) => setAuthorFeatured(e.target.checked)}
                    className="h-4 w-4 rounded border-border accent-primary"
                  />
                  <span>نمایش به عنوان نویسنده برگزیده در ویترین</span>
                </label>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" onClick={handleGoReview} className="rounded-lg px-5">
              مرحله بعد: بازبینی
              <ArrowLeft className="mr-1.5 h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* STEP 2: Review before saving */}
      {step === 2 && (
        <div className="space-y-6 rounded-xl border border-border/70 bg-card p-6">
          <div>
            <h3 className="text-base font-bold text-foreground">بازبینی اطلاعات قبل از ثبت</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              اطلاعات واردشده را بررسی کنید. پس از تأیید، کتاب (و در صورت جدید بودن، نویسنده) در سیستم ذخیره می‌شوند.
            </p>
          </div>

          <div className="divide-y divide-border/60 border-y border-border/60">
            {reviewChecks.map((check) => (
              <div
                key={check.label}
                className="flex items-center justify-between gap-4 py-3 text-xs"
              >
                <span className="flex items-center gap-2 font-medium text-foreground">
                  {check.ok ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <AlertCircle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  )}
                  {check.label}
                </span>
                <span className="truncate text-muted-foreground">{check.note}</span>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => setStep(1)}
              className="rounded-lg"
            >
              <ArrowRight className="ml-1.5 h-4 w-4" />
              بازگشت و ویرایش
            </Button>
            <Button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveBook()}
              className="rounded-lg px-5"
            >
              {saving && <Loader2 className="ml-1.5 h-4 w-4 animate-spin" />}
              تأیید و ثبت کتاب {authorMode === 'new' ? 'و نویسنده جدید' : ''}
            </Button>
          </div>
        </div>
      )}

      {/* STEP 3: Content & Translation Handoff */}
      {step === 3 && savedBook && (
        <div className="space-y-6 rounded-xl border border-border/70 bg-card p-6">
          <div>
            <h3 className="text-base font-bold text-foreground">
              کتاب «{savedBook.title}» ثبت شد — مرحله ترجمه و ورود متن
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">
              یکی از ابزارهای زیر را انتخاب کنید تا متن انگلیسی، فصل‌بندی و ترجمه فارسی کتاب را اضافه یا ویرایش کنید.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <button
              type="button"
              onClick={() => onOpenTranslateStudio(savedBook.slug)}
              className="flex flex-col items-start rounded-xl border border-border/70 bg-background p-5 text-right transition-colors hover:border-primary/50"
            >
              <FileUp className="h-5 w-5 text-primary" />
              <span className="mt-3 text-sm font-bold text-foreground">ورود EPUB و ترجمه دسته‌ای</span>
              <span className="mt-1 text-xs leading-relaxed text-muted-foreground">
                فایل کتاب را بارگذاری کنید، ساختار را بررسی کرده و ترجمه‌های JSON را دسته‌ای اضافه کنید.
              </span>
            </button>

            <button
              type="button"
              onClick={() => onOpenReaderEditor(savedBook.slug)}
              className="flex flex-col items-start rounded-xl border border-border/70 bg-background p-5 text-right transition-colors hover:border-primary/50"
            >
              <Languages className="h-5 w-5 text-primary" />
              <span className="mt-3 text-sm font-bold text-foreground">ویرایشگر دوزبانه کتاب‌خوان</span>
              <span className="mt-1 text-xs leading-relaxed text-muted-foreground">
                صفحات انگلیسی و ترجمه فارسی را کنار هم ببینید و مستقیماً ویرایش کنید.
              </span>
            </button>
          </div>

          <InlinePromptAssistant
            promptIds={['book-content', 'epub-batch']}
            title="پرامپت و درون‌ریزی مستقیم صفحات و ترجمه همین کتاب"
            description="پرامپت تقطیع فصل‌ها یا ترجمه مستقیم دسته‌ای را همین‌جا کپی کنید و خروجی JSON را مستقیماً در این کتاب ثبت نمایید."
            contextSuffix={`اطلاعات کتاب فعال:\nbookTitle: ${savedBook.title}\nbookSlug: ${savedBook.slug}\nlevel: ${savedBook.level}`}
            defaultOpen
            onDirectImport={handleDirectImportStep3}
            importLabel="ثبت فصل‌ها و صفحات در این کتاب"
            onOpenImportedBook={(bookSlug) => onOpenReaderEditor(bookSlug)}
          />

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => setStep(1)}
              className="rounded-lg"
            >
              ویرایش مشخصات کتاب
            </Button>
            <Button type="button" onClick={() => setStep(4)} className="rounded-lg px-5">
              مرحله بعد: انتشار
              <ArrowLeft className="mr-1.5 h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* STEP 4: Publish */}
      {step === 4 && savedBook && (
        <div className="space-y-6 rounded-xl border border-border/70 bg-card p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-bold text-foreground">انتشار کتاب «{savedBook.title}»</h3>
              <p className="mt-1 text-xs text-muted-foreground">
                وضعیت فعلی:{' '}
                <strong className="text-foreground">
                  {savedBook.isPublished ? 'منتشر شده در کتابخانه عمومی' : 'پیش‌نویس (مخفی از کاربران)'}
                </strong>
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant={savedBook.isPublished ? 'outline' : 'default'}
                disabled={saving}
                onClick={() => void handleTogglePublish(!savedBook.isPublished)}
                className="rounded-lg"
              >
                {saving && <Loader2 className="ml-1.5 h-4 w-4 animate-spin" />}
                {savedBook.isPublished ? 'انتقال به پیش‌نویس' : 'انتشار در کتابخانه'}
              </Button>
              <a
                href={`/books/${encodeURIComponent(savedBook.slug)}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border/70 bg-background px-3 text-xs font-medium text-foreground hover:bg-muted"
              >
                <BookOpen className="h-3.5 w-3.5" />
                صفحه کتاب
                <ExternalLink className="h-3 w-3 opacity-60" />
              </a>
              <a
                href={`/books/read/${encodeURIComponent(savedBook.slug)}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border/70 bg-background px-3 text-xs font-medium text-foreground hover:bg-muted"
              >
                پیش‌نمایش در کتاب‌خوان
                <ExternalLink className="h-3 w-3 opacity-60" />
              </a>
            </div>
          </div>

          <div className="flex justify-end border-t border-border/60 pt-4">
            <Button type="button" variant="outline" onClick={onCancel} className="rounded-lg">
              پایان و بازگشت به فهرست کتاب‌ها
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
