'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileCode2,
  FileUp,
  Layers,
  Quote,
  RefreshCw,
  Sparkles,
  UserPen,
  FileText,
  BookMarked,
  Upload,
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
import { formatFaNumber, validateImportedJson } from '@/lib/admin-helpers'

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
}

export const ContentStudio: React.FC<ContentStudioProps> = ({
  initialSection = 'prompts',
  initialBookSlug = '',
  onSectionChange,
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
        message: res.success ? 'اطلاعات با موفقیت ثبت و همگام‌سازی شد.' : 'ثبت اطلاعات با خطا مواجه شد.',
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

  return (
    <div dir="rtl" className="space-y-6">
      {/* Studio Sub-navigation & Sync Utilities */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="بخش‌های استودیوی محتوا"
          className="inline-flex flex-wrap items-center gap-1 rounded-xl border p-1"
          style={{
            borderColor: 'var(--bz-border)',
            background: 'var(--bz-card)',
          }}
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
                className="inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors"
                style={
                  active
                    ? { background: 'var(--bz-primary)', color: 'var(--bz-primary-fg)' }
                    : { color: 'var(--bz-fg)' }
                }
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            )
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSyncDb}
            disabled={syncingDb}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors hover:opacity-90 disabled:opacity-50"
            style={{
              borderColor: 'var(--bz-border)',
              background: 'var(--bz-card)',
              color: 'var(--bz-fg)',
            }}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncingDb ? 'animate-spin' : ''}`} />
            <span>همگام‌سازی دیتابیس</span>
          </button>

          {mockBooksCount > 0 && (
            <button
              type="button"
              onClick={handleToggleMockup}
              disabled={togglingMockup}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors hover:opacity-90 disabled:opacity-50"
              style={{
                borderColor: mockupEnabled ? 'var(--bz-primary)' : 'var(--bz-border)',
                background: mockupEnabled ? 'var(--bz-primary-soft)' : 'var(--bz-card)',
                color: mockupEnabled ? 'var(--bz-primary)' : 'var(--bz-fg)',
              }}
            >
              <span>
                {mockupEnabled ? 'حالت نمایشی فعال' : 'حالت نمایشی غیرفعال'} ·{' '}
                {formatFaNumber(mockBooksCount)}
              </span>
            </button>
          )}
        </div>
      </div>

      {syncNotice && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-medium"
          style={{
            borderColor: syncNotice.ok ? 'var(--bz-success)' : 'var(--bz-danger)',
            background: syncNotice.ok ? 'var(--bz-success-soft)' : 'var(--bz-danger-soft)',
            color: 'var(--bz-fg)',
          }}
        >
          {syncNotice.ok ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" style={{ color: 'var(--bz-success)' }} />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" style={{ color: 'var(--bz-danger)' }} />
          )}
          <span>{syncNotice.text}</span>
        </div>
      )}

      {/* SECTION 1: Prompts & JSON Importer */}
      {section === 'prompts' && (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          {/* Prompt Picker Sidebar */}
          <aside className="bz-admin-card p-3 xl:col-span-4">
            <h2 className="mb-3 px-2 text-xs font-semibold" style={{ color: 'var(--bz-muted-fg)' }}>
              انتخاب قالب پرامپت و درون‌ریزی
            </h2>
            <div className="space-y-1.5">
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
                    className="flex w-full items-start gap-3 rounded-xl border p-3 text-right transition-colors"
                    style={{
                      borderColor: active ? 'var(--bz-primary)' : 'transparent',
                      background: active ? 'var(--bz-primary-soft)' : 'transparent',
                      color: 'var(--bz-fg)',
                    }}
                  >
                    <Icon
                      className="mt-0.5 h-4 w-4 shrink-0"
                    />
                    <span className="min-w-0 flex-1">
                      <span
                        className="block text-sm font-semibold"
                        style={{ color: active ? 'var(--bz-primary)' : 'var(--bz-fg)' }}
                      >
                        {prompt.title}
                      </span>
                      <span
                        className="mt-0.5 block text-xs leading-relaxed"
                        style={{ color: 'var(--bz-muted-fg)' }}
                      >
                        {prompt.titleFa}
                      </span>
                    </span>
                  </button>
                )
              })}
            </div>
          </aside>

          {/* Prompt Details + JSON Validator & Importer */}
          <div className="space-y-5 xl:col-span-8">
            {/* Active Prompt Card */}
            <section className="bz-admin-card p-5">
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold" style={{ color: 'var(--bz-fg)' }}>
                    {activePrompt.title}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--bz-muted-fg)' }}>
                    {activePrompt.description}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={downloadPromptFile}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors"
                    style={{
                      borderColor: 'var(--bz-border)',
                      background: 'var(--bz-popover)',
                      color: 'var(--bz-fg)',
                    }}
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>دانلود فایل</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void copyText(activePrompt.systemPrompt, 'prompt')}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-opacity hover:opacity-90"
                    style={{
                      background: 'var(--bz-primary)',
                      color: 'var(--bz-primary-fg)',
                    }}
                  >
                    {copiedKey === 'prompt' ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedKey === 'prompt' ? 'کپی شد' : 'کپی پرامپت'}</span>
                  </button>
                </div>
              </div>

              <div
                className="max-h-72 overflow-y-auto rounded-xl border p-4 text-xs leading-7 whitespace-pre-wrap"
                style={{
                  borderColor: 'var(--bz-border)',
                  background: 'var(--bz-surface-subtle)',
                  color: 'var(--bz-fg)',
                }}
              >
                {activePrompt.systemPrompt}
              </div>

              <details className="mt-4 rounded-xl border" style={{ borderColor: 'var(--bz-border)' }}>
                <summary
                  className="flex cursor-pointer list-none items-center justify-between px-4 py-2.5 text-xs font-semibold"
                  style={{ color: 'var(--bz-fg)' }}
                >
                  <span>نمونه خروجی JSON معتبر</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault()
                      void copyText(JSON.stringify(activePrompt.sampleJson, null, 2), 'sample')
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-medium"
                    style={{ color: 'var(--bz-primary)' }}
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
                  className="max-h-60 overflow-auto border-t p-3 text-left font-mono text-[11px] leading-relaxed"
                  style={{
                    borderColor: 'var(--bz-border)',
                    background: 'var(--bz-surface-subtle)',
                    color: 'var(--bz-fg)',
                  }}
                >
                  {JSON.stringify(activePrompt.sampleJson, null, 2)}
                </pre>
              </details>
            </section>

            {/* JSON Import Card */}
            <section className="bz-admin-card p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold" style={{ color: 'var(--bz-fg)' }}>
                    درون‌ریزی خروجی JSON
                  </h3>
                  <p className="mt-0.5 text-xs" style={{ color: 'var(--bz-muted-fg)' }}>
                    متن تولیدشده توسط هوش مصنوعی را جای‌گذاری کنید یا فایل `.json` را بارگذاری نمایید.
                  </p>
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
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium"
                    style={{
                      borderColor: 'var(--bz-border)',
                      background: 'var(--bz-popover)',
                      color: 'var(--bz-fg)',
                    }}
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>بارگذاری فایل</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setJsonInput(JSON.stringify(activePrompt.sampleJson, null, 2))
                      setImportResult(null)
                    }}
                    className="inline-flex h-8 items-center rounded-lg border px-3 text-xs font-medium"
                    style={{
                      borderColor: 'var(--bz-border)',
                      background: 'var(--bz-popover)',
                      color: 'var(--bz-fg)',
                    }}
                  >
                    درج نمونه
                  </button>
                </div>
              </div>

              <label htmlFor="bz-json-importer-input" className="sr-only">
                محتوای JSON برای درون‌ریزی
              </label>
              <textarea
                id="bz-json-importer-input"
                dir="ltr"
                value={jsonInput}
                onChange={(e) => {
                  setJsonInput(e.target.value)
                  setImportResult(null)
                }}
                placeholder='{ "title": "...", ... }'
                rows={9}
                className="w-full rounded-xl border p-3.5 font-mono text-xs leading-relaxed focus:outline-none"
                style={{
                  borderColor: 'var(--bz-border)',
                  background: 'var(--bz-popover)',
                  color: 'var(--bz-fg)',
                }}
              />

              {/* Live Validation Summary */}
              {validation && (
                <div
                  className="mt-3 rounded-xl border px-3.5 py-2.5 text-xs"
                  style={{
                    borderColor: validation.valid ? 'var(--bz-border)' : 'var(--bz-danger)',
                    background: validation.valid ? 'var(--bz-surface-subtle)' : 'var(--bz-danger-soft)',
                    color: 'var(--bz-fg)',
                  }}
                >
                  {validation.valid ? (
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 font-semibold">
                        <CheckCircle2 className="h-4 w-4 shrink-0" style={{ color: 'var(--bz-success)' }} />
                        <span>ساختار معتبر</span>
                        {validation.summary.map((item, idx) => (
                          <span key={idx} style={{ color: 'var(--bz-muted-fg)' }}>
                            · {item}
                          </span>
                        ))}
                      </div>
                      {validation.warnings.map((w, idx) => (
                        <p key={idx} className="pr-6 text-[11px]" style={{ color: 'var(--bz-warning)' }}>
                          توجه: {w}
                        </p>
                      ))}
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 font-medium" style={{ color: 'var(--bz-danger)' }}>
                      <AlertCircle className="h-4 w-4 shrink-0" />
                      <span>{validation.error}</span>
                    </div>
                  )}
                </div>
              )}

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setJsonInput('')
                    setImportResult(null)
                  }}
                  className="text-xs font-medium transition-opacity hover:opacity-75"
                  style={{ color: 'var(--bz-muted-fg)' }}
                >
                  پاک کردن متن
                </button>
                <button
                  type="button"
                  onClick={() => void handleImportSubmit()}
                  disabled={importing || !validation?.valid}
                  className="inline-flex h-10 items-center gap-2 rounded-xl px-5 text-xs font-semibold transition-opacity disabled:opacity-45"
                  style={{
                    background: 'var(--bz-primary)',
                    color: 'var(--bz-primary-fg)',
                  }}
                >
                  {importing && <RefreshCw className="h-3.5 w-3.5 animate-spin" />}
                  <span>{importing ? 'در حال ثبت در دیتابیس...' : 'ثبت و انتشار در بوکزی'}</span>
                </button>
              </div>

              {importResult && (
                <div
                  role="status"
                  className="mt-4 rounded-xl border p-4 text-xs"
                  style={{
                    borderColor: importResult.success ? 'var(--bz-success)' : 'var(--bz-danger)',
                    background: importResult.success ? 'var(--bz-success-soft)' : 'var(--bz-danger-soft)',
                    color: 'var(--bz-fg)',
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                    <span className="flex items-center gap-2">
                      {importResult.success ? (
                        <CheckCircle2 className="h-4 w-4" style={{ color: 'var(--bz-success)' }} />
                      ) : (
                        <AlertCircle className="h-4 w-4" style={{ color: 'var(--bz-danger)' }} />
                      )}
                      {importResult.message}
                    </span>
                    {importResult.success && importResult.bookSlug && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedBookSlug(importResult.bookSlug!)
                          switchSection('reader')
                        }}
                        className="rounded-lg border px-3 py-1 text-[11px] font-semibold"
                        style={{
                          borderColor: 'var(--bz-primary)',
                          background: 'var(--bz-card)',
                          color: 'var(--bz-primary)',
                        }}
                      >
                        باز کردن در کتاب‌خوان
                      </button>
                    )}
                  </div>
                  {importResult.details && (
                    <pre className="mt-2 whitespace-pre-wrap text-[11px] leading-relaxed opacity-85">
                      {importResult.details}
                    </pre>
                  )}
                </div>
              )}
            </section>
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
          <div className="bz-admin-card flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="flex min-w-[240px] flex-1 flex-wrap items-center gap-3">
              <label
                htmlFor="bz-studio-book-picker"
                className="text-xs font-semibold"
                style={{ color: 'var(--bz-fg)' }}
              >
                انتخاب کتاب:
              </label>
              <select
                id="bz-studio-book-picker"
                value={selectedBookSlug}
                onChange={(e) => setSelectedBookSlug(e.target.value)}
                disabled={loadingBooks}
                className="min-w-[220px] rounded-lg border px-3 py-2 text-xs font-medium"
                style={{
                  borderColor: 'var(--bz-border)',
                  background: 'var(--bz-popover)',
                  color: 'var(--bz-fg)',
                }}
              >
                {booksList.length === 0 && <option value="">کتابی یافت نشد</option>}
                {booksList.map((b) => (
                  <option key={b.slug} value={b.slug}>
                    {b.title} · {b.level} ({formatFaNumber(b.pagesLength)} صفحه)
                  </option>
                ))}
              </select>
            </div>

            {selectedBookSlug && (
              <div className="flex items-center gap-2 text-xs">
                <a
                  href={`/books/read/${selectedBookSlug}?mode=read`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 font-medium"
                  style={{
                    borderColor: 'var(--bz-border)',
                    background: 'var(--bz-popover)',
                    color: 'var(--bz-fg)',
                  }}
                >
                  <span>تمام‌صفحه (مطالعه)</span>
                </a>
                <a
                  href={`/books/read/${selectedBookSlug}?mode=edit`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 font-semibold"
                  style={{
                    background: 'var(--bz-primary)',
                    color: 'var(--bz-primary-fg)',
                  }}
                >
                  <span>تمام‌صفحه (ویرایش)</span>
                </a>
              </div>
            )}
          </div>

          {loadingContent ? (
            <div className="bz-admin-card flex flex-col items-center justify-center gap-3 py-16 text-xs">
              <RefreshCw className="h-6 w-6 animate-spin" style={{ color: 'var(--bz-primary)' }} />
              <span style={{ color: 'var(--bz-muted-fg)' }}>در حال بارگذاری کتاب در کتاب‌خوان...</span>
            </div>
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
            <div className="bz-admin-card flex flex-col items-center justify-center gap-3 py-16 text-center">
              <BookOpen className="h-10 w-10" style={{ color: 'var(--bz-muted-fg)', opacity: 0.5 }} />
              <h3 className="text-sm font-bold" style={{ color: 'var(--bz-fg)' }}>
                کتابی برای نمایش انتخاب نشده است
              </h3>
              <p className="max-w-md text-xs leading-relaxed" style={{ color: 'var(--bz-muted-fg)' }}>
                یکی از کتاب‌های موجود را انتخاب کنید یا از طریق استودیو EPUB و درون‌ریزی JSON کتاب جدید اضافه نمایید.
              </p>
              <div className="mt-1 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => switchSection('epub')}
                  className="rounded-lg px-4 py-2 text-xs font-semibold"
                  style={{ background: 'var(--bz-primary)', color: 'var(--bz-primary-fg)' }}
                >
                  افزودن کتاب با EPUB
                </button>
                <button
                  type="button"
                  onClick={() => switchSection('prompts')}
                  className="rounded-lg border px-4 py-2 text-xs font-medium"
                  style={{ borderColor: 'var(--bz-border)', color: 'var(--bz-fg)' }}
                >
                  درون‌ریزی JSON
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
