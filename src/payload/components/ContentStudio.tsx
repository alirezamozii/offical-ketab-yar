'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  BookMarked,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FileText,
  FileUp,
  Layers,
  Quote,
  RefreshCw,
  Sparkles,
  Upload,
  UserPen,
} from 'lucide-react'
import { ALL_AI_PROMPTS, type AIPromptDefinition } from '@/payload/prompts/ai-prompts'
import {
  getBookContentForEditingAction,
  getBookListForEditingAction,
  getMockupModeAction,
  importAuthorAction,
  importBlogPostAction,
  importBookContentAction,
  importBookInfoAction,
  importFullBookBundleAction,
  importQuoteAction,
  syncPrismaToPayloadAction,
  toggleMockupModeAction,
} from '@/payload/components/content-actions'
import { EpubBatchStudio } from './EpubBatchStudio'
import { WordBookEditor } from './WordBookEditor'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { formatFaNumber, validateImportedJson } from '@/lib/admin-helpers'
import { cn } from '@/lib/utils'

type StudioSection = 'prompts' | 'epub' | 'reader'

const PROMPT_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  'full-bundle': Layers,
  'epub-batch': FileUp,
  author: UserPen,
  'book-info': BookOpen,
  'book-content': BookMarked,
  'blog-post': FileText,
  quotes: Quote,
}

export interface ContentStudioProps {
  initialSection?: StudioSection
  initialBookSlug?: string
  onSectionChange?: (section: StudioSection) => void
  /** Hide redundant internal section tabs when rendered inside AdminAppShell. */
  hideSectionTabs?: boolean
}

export const ContentStudio: React.FC<ContentStudioProps> = ({
  initialSection = 'prompts',
  initialBookSlug = '',
  onSectionChange,
  hideSectionTabs = false,
}) => {
  const [section, setSection] = useState<StudioSection>(initialSection)
  const [selectedPromptId, setSelectedPromptId] = useState<string>(ALL_AI_PROMPTS[0].id)
  const [copiedKey, setCopiedKey] = useState<'prompt' | 'sample' | null>(null)

  const [jsonInput, setJsonInput] = useState('')
  const [importing, setImporting] = useState(false)
  const [importResult, setImportResult] = useState<{
    success: boolean
    message: string
    details?: string
    bookSlug?: string
  } | null>(null)

  const [syncingDb, setSyncingDb] = useState(false)
  const [syncNotice, setSyncNotice] = useState<{ ok: boolean; text: string } | null>(null)
  const [mockupEnabled, setMockupEnabled] = useState(false)
  const [mockBooksCount, setMockBooksCount] = useState(0)
  const [togglingMockup, setTogglingMockup] = useState(false)

  // Reader editor state
  const [booksList, setBooksList] = useState<
    Array<{
      id: string
      title: string
      slug: string
      level: string
      pageCount: number
      pagesLength: number
      authorName: string
      isPublished: boolean
    }>
  >([])
  const [selectedBookSlug, setSelectedBookSlug] = useState<string>(initialBookSlug)
  const [editingBook, setEditingBook] = useState<any | null>(null)
  const [loadingBooks, setLoadingBooks] = useState(false)
  const [loadingContent, setLoadingContent] = useState(false)

  const fileInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    setSection(initialSection)
  }, [initialSection])

  useEffect(() => {
    if (initialBookSlug) {
      setSelectedBookSlug(initialBookSlug)
    }
  }, [initialBookSlug])

  const switchSection = (next: StudioSection) => {
    setSection(next)
    onSectionChange?.(next)
  }

  const activePrompt = useMemo<AIPromptDefinition>(
    () => ALL_AI_PROMPTS.find((p) => p.id === selectedPromptId) || ALL_AI_PROMPTS[0],
    [selectedPromptId],
  )

  const validation = useMemo(
    () => (jsonInput.trim() ? validateImportedJson(activePrompt.id, jsonInput) : null),
    [activePrompt.id, jsonInput],
  )

  const loadBooks = useCallback(async () => {
    setLoadingBooks(true)
    try {
      const list = await getBookListForEditingAction()
      setBooksList(list)
      if (!selectedBookSlug && list.length > 0) {
        setSelectedBookSlug(list[0].slug)
      }
    } finally {
      setLoadingBooks(false)
    }
  }, [selectedBookSlug])

  const loadBookContent = useCallback(async (slug: string) => {
    if (!slug) return
    setLoadingContent(true)
    try {
      const data = await getBookContentForEditingAction(slug)
      setEditingBook(data)
    } finally {
      setLoadingContent(false)
    }
  }, [])

  useEffect(() => {
    void getMockupModeAction()
      .then((res) => {
        setMockupEnabled(res.enabled)
        setMockBooksCount(res.mockBooksCount)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (section === 'reader') {
      void loadBooks()
    }
  }, [section, loadBooks])

  useEffect(() => {
    if (section === 'reader' && selectedBookSlug) {
      void loadBookContent(selectedBookSlug)
    }
  }, [section, selectedBookSlug, loadBookContent])

  const copyText = async (text: string, key: 'prompt' | 'sample') => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedKey(key)
      setTimeout(() => setCopiedKey(null), 1800)
    } catch {
      // Clipboard unavailable
    }
  }

  const downloadPromptFile = () => {
    const content = `${activePrompt.systemPrompt}\n\n--- نمونه خروجی JSON ---\n${JSON.stringify(
      activePrompt.sampleJson,
      null,
      2,
    )}`
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `bookzi-prompt-${activePrompt.id}.txt`
    link.click()
    URL.revokeObjectURL(url)
  }

  const handleJsonUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setJsonInput(reader.result)
        setImportResult(null)
      }
    }
    reader.readAsText(file, 'utf-8')
    e.target.value = ''
  }

  const handleImportSubmit = async () => {
    if (!jsonInput.trim() || importing) return
    setImporting(true)
    setImportResult(null)
    try {
      let res: { success: boolean; log: string; bookSlug?: string }
      switch (activePrompt.id) {
        case 'author':
          res = await importAuthorAction(jsonInput)
          break
        case 'book-info':
          res = await importBookInfoAction(jsonInput)
          break
        case 'book-content':
        case 'epub-batch':
          res = await importBookContentAction(jsonInput)
          break
        case 'full-bundle':
          res = await importFullBookBundleAction(jsonInput)
          break
        case 'blog-post':
          res = await importBlogPostAction(jsonInput)
          break
        case 'quotes':
          res = await importQuoteAction(jsonInput)
          break
        default:
          res = await importFullBookBundleAction(jsonInput)
      }
      setImportResult({
        success: res.success,
        message: res.success
          ? 'اطلاعات با موفقیت ثبت و همگام‌سازی شد.'
          : 'ثبت اطلاعات با خطا مواجه شد.',
        details: res.log,
        bookSlug: res.bookSlug,
      })
    } catch (err: any) {
      setImportResult({
        success: false,
        message: err?.message || 'خطا در ارتباط با سرور هنگام درون‌ریزی.',
      })
    } finally {
      setImporting(false)
    }
  }

  const handleSyncDb = async () => {
    setSyncingDb(true)
    setSyncNotice(null)
    try {
      const res = await syncPrismaToPayloadAction()
      setSyncNotice({ ok: res.success, text: res.message })
      if (section === 'reader') void loadBooks()
    } catch (err: any) {
      setSyncNotice({ ok: false, text: err?.message || 'خطا در همگام‌سازی پایگاه داده.' })
    } finally {
      setSyncingDb(false)
    }
  }

  const handleToggleMockup = async () => {
    setTogglingMockup(true)
    try {
      const res = await toggleMockupModeAction(!mockupEnabled)
      if (res.success) {
        setMockupEnabled(!mockupEnabled)
        setSyncNotice({ ok: true, text: res.message })
        if (section === 'reader') void loadBooks()
      } else {
        setSyncNotice({ ok: false, text: res.message })
      }
    } finally {
      setTogglingMockup(false)
    }
  }

  const sectionHeading =
    section === 'epub'
      ? {
          title: 'استودیو EPUB',
          subtitle: 'بارگذاری فایل کتاب، بازبینی ساختار، ترجمه دسته‌ای و انتشار در بوکزی',
        }
      : section === 'prompts'
        ? {
            title: 'پرامپت‌ها و درون‌ریزی JSON',
            subtitle: 'قالب‌های استاندارد تولید محتوا و ثبت اعتبارسنجی‌شده در پایگاه داده',
          }
        : null

  return (
    <div dir="rtl" className="space-y-5">
      {/* Header & Sync Utilities */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        {!hideSectionTabs ? (
          <div
            role="tablist"
            aria-label="بخش‌های استودیوی محتوا"
            className="inline-flex flex-wrap items-center gap-1 rounded-2xl border border-border/60 bg-card p-1 shadow-sm"
          >
            {[
              { id: 'prompts' as const, label: 'پرامپت‌ها و درون‌ریزی JSON', icon: Sparkles },
              { id: 'epub' as const, label: 'استودیو EPUB', icon: FileUp },
              { id: 'reader' as const, label: 'ویرایش در کتاب‌خوان', icon: BookOpen },
            ].map((tab) => {
              const Icon = tab.icon
              const active = section === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => switchSection(tab.id)}
                  className={cn(
                    'inline-flex items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors',
                    active
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                </button>
              )
            })}
          </div>
        ) : sectionHeading ? (
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-foreground">
              {sectionHeading.title}
            </h1>
            <p className="mt-1 text-xs text-muted-foreground">{sectionHeading.subtitle}</p>
          </div>
        ) : (
          <div />
        )}

        {section !== 'reader' && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void handleSyncDb()}
              disabled={syncingDb}
              className="h-9 gap-1.5 rounded-xl border-border/70 bg-card text-xs"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', syncingDb && 'animate-spin')} />
              <span>همگام‌سازی دیتابیس</span>
            </Button>

            {mockBooksCount > 0 && (
              <Button
                type="button"
                variant={mockupEnabled ? 'secondary' : 'outline'}
                size="sm"
                onClick={() => void handleToggleMockup()}
                disabled={togglingMockup}
                className={cn(
                  'h-9 rounded-xl text-xs',
                  mockupEnabled && 'border border-primary/40 bg-primary/10 text-primary',
                )}
              >
                {mockupEnabled ? 'حالت نمایشی فعال' : 'حالت نمایشی غیرفعال'} ·{' '}
                {formatFaNumber(mockBooksCount)}
              </Button>
            )}
          </div>
        )}
      </div>

      {syncNotice && (
        <Alert
          variant={syncNotice.ok ? 'default' : 'destructive'}
          className={cn(
            'rounded-2xl border px-4 py-3',
            syncNotice.ok
              ? 'border-emerald-500/35 bg-emerald-500/10 text-foreground'
              : 'border-destructive/40 bg-destructive/10 text-foreground',
          )}
        >
          {syncNotice.ok ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <AlertCircle className="h-4 w-4 text-destructive" />
          )}
          <AlertDescription className="text-xs font-medium text-foreground">
            {syncNotice.text}
          </AlertDescription>
        </Alert>
      )}

      {/* SECTION 1: Prompts & JSON Importer */}
      {section === 'prompts' && (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          {/* Prompt Picker Sidebar */}
          <Card className="h-fit rounded-2xl border-border/60 bg-card py-0 shadow-sm xl:col-span-4">
            <CardHeader className="border-b border-border/50 px-4 py-3.5">
              <CardTitle className="text-xs font-bold text-muted-foreground">
                انتخاب قالب پرامپت
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5 p-3">
              {ALL_AI_PROMPTS.map((prompt) => {
                const Icon = PROMPT_ICONS[prompt.id] || FileCode2
                const active = prompt.id === selectedPromptId
                return (
                  <button
                    key={prompt.id}
                    type="button"
                    onClick={() => {
                      setSelectedPromptId(prompt.id)
                      setImportResult(null)
                    }}
                    className={cn(
                      'flex w-full items-start gap-3 rounded-xl border p-3 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                      active
                        ? 'border-primary/40 bg-primary/10'
                        : 'border-transparent hover:bg-muted/60',
                    )}
                  >
                    <Icon
                      className={cn(
                        'mt-0.5 h-4 w-4 shrink-0',
                        active ? 'text-primary' : 'text-muted-foreground',
                      )}
                    />
                    <span className="min-w-0 flex-1">
                      <span
                        className={cn(
                          'block text-sm font-semibold',
                          active ? 'text-primary' : 'text-foreground',
                        )}
                      >
                        {prompt.title}
                      </span>
                      <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
                        {prompt.titleFa}
                      </span>
                    </span>
                  </button>
                )
              })}
            </CardContent>
          </Card>

          {/* Prompt Details + JSON Validator & Importer */}
          <div className="space-y-5 xl:col-span-8">
            <Card className="rounded-2xl border-border/60 bg-card py-0 shadow-sm">
              <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 border-b border-border/50 p-5">
                <div className="space-y-1">
                  <CardTitle className="text-base font-bold text-foreground">
                    {activePrompt.title}
                  </CardTitle>
                  <CardDescription className="text-xs leading-relaxed text-muted-foreground">
                    {activePrompt.description}
                  </CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={downloadPromptFile}
                    className="h-8 gap-1.5 rounded-lg text-xs"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>دانلود</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => void copyText(activePrompt.systemPrompt, 'prompt')}
                    className="h-8 gap-1.5 rounded-lg text-xs"
                  >
                    {copiedKey === 'prompt' ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedKey === 'prompt' ? 'کپی شد' : 'کپی پرامپت'}</span>
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-4 p-5">
                <div className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-xl border border-border/60 bg-muted/40 p-4 text-xs leading-7 text-foreground">
                  {activePrompt.systemPrompt}
                </div>

                <details className="rounded-xl border border-border/60 bg-background">
                  <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-2.5 text-xs font-semibold text-foreground">
                    <span>نمونه خروجی JSON معتبر</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault()
                        void copyText(JSON.stringify(activePrompt.sampleJson, null, 2), 'sample')
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                    >
                      {copiedKey === 'sample' ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedKey === 'sample' ? 'کپی شد' : 'کپی نمونه'}</span>
                    </button>
                  </summary>
                  <pre
                    dir="ltr"
                    className="max-h-60 overflow-auto border-t border-border/60 bg-muted/40 p-3 text-left font-mono text-[11px] leading-relaxed text-foreground"
                  >
                    {JSON.stringify(activePrompt.sampleJson, null, 2)}
                  </pre>
                </details>
              </CardContent>
            </Card>

            {/* JSON Import Card */}
            <Card className="rounded-2xl border-border/60 bg-card py-0 shadow-sm">
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b border-border/50 p-5">
                <div className="space-y-1">
                  <CardTitle className="text-sm font-bold text-foreground">
                    درون‌ریزی خروجی JSON
                  </CardTitle>
                  <CardDescription className="text-xs text-muted-foreground">
                    خروجی JSON را جای‌گذاری کنید یا فایل `.json` بارگذاری نمایید.
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,.txt"
                    onChange={handleJsonUpload}
                    className="hidden"
                    aria-label="انتخاب فایل JSON"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => fileInputRef.current?.click()}
                    className="h-8 gap-1.5 rounded-lg text-xs"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>بارگذاری فایل</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setJsonInput(JSON.stringify(activePrompt.sampleJson, null, 2))
                      setImportResult(null)
                    }}
                    className="h-8 rounded-lg text-xs"
                  >
                    درج نمونه
                  </Button>
                </div>
              </CardHeader>

              <CardContent className="space-y-4 p-5">
                <label htmlFor="bz-json-importer-input" className="sr-only">
                  محتوای JSON برای درون‌ریزی
                </label>
                <Textarea
                  id="bz-json-importer-input"
                  dir="ltr"
                  value={jsonInput}
                  onChange={(e) => {
                    setJsonInput(e.target.value)
                    setImportResult(null)
                  }}
                  placeholder='{ "title": "...", ... }'
                  rows={9}
                  className="rounded-xl font-mono text-xs leading-relaxed"
                />

                {validation && (
                  <Alert
                    variant={validation.valid ? 'default' : 'destructive'}
                    className={cn(
                      'rounded-xl border px-3.5 py-2.5 text-xs',
                      validation.valid
                        ? 'border-border/60 bg-muted/40 text-foreground'
                        : 'border-destructive/40 bg-destructive/10 text-foreground',
                    )}
                  >
                    {validation.valid ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <AlertCircle className="h-4 w-4 text-destructive" />
                    )}
                    <AlertDescription className="space-y-1 text-xs text-foreground">
                      {validation.valid ? (
                        <>
                          <div className="flex flex-wrap items-center gap-2 font-semibold">
                            <span>ساختار معتبر</span>
                            {validation.summary.map((item, idx) => (
                              <span key={idx} className="font-normal text-muted-foreground">
                                · {item}
                              </span>
                            ))}
                          </div>
                          {validation.warnings.map((w, idx) => (
                            <p
                              key={idx}
                              className="text-[11px] text-amber-700 dark:text-amber-300"
                            >
                              توجه: {w}
                            </p>
                          ))}
                        </>
                      ) : (
                        <span className="font-medium text-destructive">{validation.error}</span>
                      )}
                    </AlertDescription>
                  </Alert>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setJsonInput('')
                      setImportResult(null)
                    }}
                    className="rounded-lg text-xs text-muted-foreground hover:text-foreground"
                  >
                    پاک کردن متن
                  </Button>
                  <Button
                    type="button"
                    onClick={() => void handleImportSubmit()}
                    disabled={importing || !validation?.valid}
                    className="h-10 gap-2 rounded-xl px-5 text-xs font-semibold"
                  >
                    {importing && <RefreshCw className="h-3.5 w-3.5 animate-spin" />}
                    <span>{importing ? 'در حال ثبت در دیتابیس...' : 'ثبت و انتشار در بوکزی'}</span>
                  </Button>
                </div>

                {importResult && (
                  <Alert
                    variant={importResult.success ? 'default' : 'destructive'}
                    className={cn(
                      'rounded-xl border p-4',
                      importResult.success
                        ? 'border-emerald-500/35 bg-emerald-500/10 text-foreground'
                        : 'border-destructive/40 bg-destructive/10 text-foreground',
                    )}
                  >
                    {importResult.success ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <AlertCircle className="h-4 w-4 text-destructive" />
                    )}
                    <AlertDescription className="w-full space-y-2 text-xs text-foreground">
                      <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                        <span>{importResult.message}</span>
                        {importResult.success && importResult.bookSlug && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setSelectedBookSlug(importResult.bookSlug!)
                              switchSection('reader')
                            }}
                            className="h-7 rounded-lg border-primary/40 bg-card text-[11px] font-semibold text-primary"
                          >
                            باز کردن در کتاب‌خوان
                          </Button>
                        )}
                      </div>
                      {importResult.details && (
                        <pre className="whitespace-pre-wrap text-[11px] leading-relaxed text-muted-foreground">
                          {importResult.details}
                        </pre>
                      )}
                    </AlertDescription>
                  </Alert>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* SECTION 2: EPUB Studio */}
      {section === 'epub' && (
        <EpubBatchStudio
          onBookCreated={(slug) => {
            setSelectedBookSlug(slug)
            switchSection('reader')
          }}
        />
      )}

      {/* SECTION 3: Unified Real Bookzi Reader (Read / Edit Switch) */}
      {section === 'reader' && (
        <div className="space-y-4">
          <Card className="rounded-2xl border-border/60 bg-card py-0 shadow-sm">
            <CardContent className="flex flex-wrap items-center justify-between gap-3 p-3.5 sm:px-4">
              <div className="flex min-w-[220px] flex-1 flex-wrap items-center gap-2.5">
                <span className="text-xs font-semibold text-muted-foreground">کتاب فعال:</span>
                <Select
                  value={selectedBookSlug}
                  onValueChange={setSelectedBookSlug}
                  disabled={loadingBooks || booksList.length === 0}
                >
                  <SelectTrigger
                    aria-label="انتخاب کتاب برای مطالعه و ویرایش"
                    className="h-9 min-w-[220px] max-w-md rounded-xl text-xs"
                  >
                    <SelectValue placeholder="یک کتاب انتخاب کنید..." />
                  </SelectTrigger>
                  <SelectContent className="z-[100040] rounded-xl">
                    {booksList.map((b) => (
                      <SelectItem key={b.slug} value={b.slug} className="text-xs">
                        <span className="inline-flex items-center gap-2">
                          <span dir="ltr" className="font-medium">
                            {b.title}
                          </span>
                          <Badge variant="outline" className="rounded px-1.5 py-0 text-[10px]">
                            {b.level}
                          </Badge>
                          <span className="text-muted-foreground bz-tabular">
                            ({formatFaNumber(b.pagesLength)} ص)
                          </span>
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {selectedBookSlug && (
                <div className="flex items-center gap-2 text-xs">
                  <Button asChild variant="outline" size="sm" className="h-9 gap-1.5 rounded-xl">
                    <a
                      href={`/books/read/${selectedBookSlug}?mode=read`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>مطالعه تمام‌صفحه</span>
                    </a>
                  </Button>
                  <Button asChild size="sm" className="h-9 gap-1.5 rounded-xl">
                    <a
                      href={`/books/read/${selectedBookSlug}?mode=edit`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>ویرایش تمام‌صفحه</span>
                    </a>
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          {loadingContent ? (
            <Card className="flex flex-col items-center justify-center gap-3 rounded-2xl border-border/60 bg-card py-20 text-xs shadow-sm">
              <RefreshCw className="h-6 w-6 animate-spin text-primary" />
              <span className="text-muted-foreground">در حال بارگذاری کتاب در کتاب‌خوان...</span>
            </Card>
          ) : editingBook ? (
            <WordBookEditor
              bookTitle={editingBook.title}
              bookSlug={selectedBookSlug}
              bookAuthor={editingBook.author}
              bookLevel={editingBook.level}
              pages={editingBook.pages || []}
              chapters={editingBook.chapters || []}
              onPagesChange={(nextPages) =>
                setEditingBook((prev: any) => (prev ? { ...prev, pages: nextPages } : prev))
              }
              onChaptersChange={(nextChapters) =>
                setEditingBook((prev: any) => (prev ? { ...prev, chapters: nextChapters } : prev))
              }
              onMetaChange={(meta) =>
                setEditingBook((prev: any) => (prev ? { ...prev, ...meta } : prev))
              }
              initialMode="read"
              embedded
            />
          ) : (
            <Card className="flex flex-col items-center justify-center gap-3 rounded-2xl border-border/60 bg-card py-20 text-center shadow-sm">
              <BookOpen className="h-10 w-10 text-muted-foreground/50" />
              <h3 className="text-sm font-bold text-foreground">
                کتابی برای نمایش انتخاب نشده است
              </h3>
              <p className="max-w-md text-xs leading-relaxed text-muted-foreground">
                یکی از کتاب‌های موجود را انتخاب کنید یا از طریق استودیو EPUB و درون‌ریزی JSON کتاب
                جدید اضافه نمایید.
              </p>
              <div className="mt-1 flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => switchSection('epub')}
                  className="rounded-xl"
                >
                  افزودن کتاب با EPUB
                </Button>
                {!hideSectionTabs && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => switchSection('prompts')}
                    className="rounded-xl"
                  >
                    درون‌ریزی JSON
                  </Button>
                )}
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  )
}
