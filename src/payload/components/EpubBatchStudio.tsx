'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  FileUp,
  GitCompare,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  UploadCloud,
  X,
} from 'lucide-react'
import { buildEpubBatchAiPrompt } from '@/payload/prompts/ai-prompts'
import { importFullBookBundleAction, parseEpubFileAction } from './content-actions'
import { parseAnyJsonPayload } from '@/lib/json-payload-helpers'
import { applyBlockPatches, type BlockTranslationPatch } from '@/lib/reader/page-meta'
import { ProfessionalReader } from '@/components/reader/professional-reader'
import type { BilingualItemType, ReaderBook, ReaderPage } from '@/lib/reader/types'
import { getGenreLabelFa } from '@/lib/genres'
import {
  computeRichTranslationProgress,
  formatFaNumber,
  getCefrLabelFa,
  type EditableChapter,
  type EditablePage,
} from '@/lib/admin-helpers'

export interface EpubBatchStudioProps {
  onBookCreated?: (slug: string) => void
}

interface PageConflict {
  pageNumber: number
  oldFarsi: string
  newFarsi: string
  action: 'pending' | 'overwrite' | 'keep'
}

export const EpubBatchStudio: React.FC<EpubBatchStudioProps> = ({ onBookCreated }) => {
  const [file, setFile] = useState<File | null>(null)
  const [dragging, setDragging] = useState(false)
  const [parsing, setParsing] = useState(false)
  const [parsedBook, setParsedBook] = useState<any | null>(null)
  const [actualPageCountInput, setActualPageCountInput] = useState('')

  // Step 2: selection & prompt
  const [selectedChapterOrder, setSelectedChapterOrder] = useState<number | 'custom'>('custom')
  const [startPage, setStartPage] = useState(1)
  const [endPage, setEndPage] = useState(20)
  const [includeRules, setIncludeRules] = useState(true)
  const [copiedPrompt, setCopiedPrompt] = useState(false)
  const [showPromptModal, setShowPromptModal] = useState(false)

  // Step 3: translation ingestion
  const [persianJsonInput, setPersianJsonInput] = useState('')
  const [conflicts, setConflicts] = useState<PageConflict[]>([])
  const [activeConflictIdx, setActiveConflictIdx] = useState(0)
  const [pendingMergedPages, setPendingMergedPages] = useState<any[] | null>(null)
  const [showConflictModal, setShowConflictModal] = useState(false)

  // Step 4: metadata & real Reader modal
  const [bookGenres, setBookGenres] = useState<string[]>(['Non-Fiction'])
  const [genreInputText, setGenreInputText] = useState('')
  const [bookLevel, setBookLevel] = useState('B2')
  const [coverFrom, setCoverFrom] = useState('#3b2d1f')
  const [coverTo, setCoverTo] = useState('#1a140e')
  const [coverAccent, setCoverAccent] = useState('#b8956a')
  const [showReaderModal, setShowReaderModal] = useState(false)
  const [readerInitialMode, setReaderInitialMode] = useState<'read' | 'edit'>('read')
  const [committing, setCommitting] = useState(false)
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error'
    text: string
  } | null>(null)
  const [mergeWarnings, setMergeWarnings] = useState<string[]>([])

  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const jsonBatchFilesRef = useRef<HTMLInputElement | null>(null)
  const restoreDraftRef = useRef<HTMLInputElement | null>(null)
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
    }
  }, [])

  const parseUploadedFile = async (uploadedFile: File, targetPageCount?: number) => {
    setFile(uploadedFile)
    setParsing(true)
    setStatusMessage(null)
    try {
      const formData = new FormData()
      formData.append('file', uploadedFile)
      if (targetPageCount) {
        formData.append('actualPageCount', String(targetPageCount))
      }
      const result = await parseEpubFileAction(formData)
      if (result.success && result.data) {
        const d = result.data
        setParsedBook(d)
        setStartPage(1)
        setEndPage(Math.min(25, d.totalPages || 1))
        setSelectedChapterOrder(d.chapters?.[0]?.order || 1)
        if (Array.isArray(d.genres) && d.genres.length > 0) setBookGenres(d.genres)
        if (typeof d.level === 'string' && ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].includes(d.level)) {
          setBookLevel(d.level)
        }
        if (d.cover?.colors) {
          setCoverFrom(d.cover.colors.from)
          setCoverTo(d.cover.colors.to)
          setCoverAccent(d.cover.colors.accent)
        }
        setStatusMessage({
          type: 'success',
          text:
            result.message ||
            `کتاب «${d.title}» تحلیل شد: ${formatFaNumber(d.chapters?.length || 0)} فصل و ${formatFaNumber(d.totalPages || 0)} صفحه.`,
        })
      } else {
        setStatusMessage({ type: 'error', text: result.message || 'خطا در تحلیل فایل EPUB.' })
      }
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: err?.message || 'خطا در استخراج فایل EPUB.' })
    } finally {
      setParsing(false)
    }
  }

  const handleRecalculatePages = async () => {
    if (!file) return
    const parsedCount = parseInt(actualPageCountInput, 10)
    if (!Number.isFinite(parsedCount) || parsedCount <= 0) {
      setStatusMessage({ type: 'error', text: 'لطفاً عدد معتبری برای تعداد صفحات وارد کنید.' })
      return
    }
    await parseUploadedFile(file, parsedCount)
  }

  const handleSelectChapter = (order: number | 'custom') => {
    setSelectedChapterOrder(order)
    if (!parsedBook || order === 'custom') return
    const idx = (parsedBook.chapters || []).findIndex((c: any) => c.order === order)
    if (idx === -1) return
    const chapter = parsedBook.chapters[idx]
    const nextChapter = parsedBook.chapters[idx + 1]
    setStartPage(chapter.startPage || 1)
    setEndPage(
      nextChapter ? Math.max(chapter.startPage || 1, (nextChapter.startPage || 1) - 1) : parsedBook.totalPages,
    )
  }

  const selectedPages = useMemo(() => {
    if (!parsedBook?.pages) return []
    const s = Math.max(1, Math.min(startPage, endPage))
    const e = Math.max(s, endPage)
    return parsedBook.pages.filter((p: any) => p.pageNumber >= s && p.pageNumber <= e)
  }, [parsedBook, startPage, endPage])

  const activeChapterTitle = useMemo(() => {
    if (!parsedBook || selectedChapterOrder === 'custom') return undefined
    const ch = (parsedBook.chapters || []).find((c: any) => c.order === selectedChapterOrder)
    return ch?.titleFa || ch?.title
  }, [parsedBook, selectedChapterOrder])

  const generatedAiPrompt = useMemo(() => {
    if (!parsedBook || selectedPages.length === 0) return ''
    return buildEpubBatchAiPrompt(selectedPages, {
      bookTitle: parsedBook.title,
      authorName: parsedBook.author?.name,
      chapterTitle: activeChapterTitle,
      genres: bookGenres,
      level: bookLevel,
      includeRules,
    })
  }, [parsedBook, selectedPages, activeChapterTitle, bookGenres, bookLevel, includeRules])

  const translationProgress = useMemo(
    () => computeRichTranslationProgress(parsedBook?.pages || []),
    [parsedBook],
  )

  const handleCopyPrompt = async () => {
    if (!generatedAiPrompt) return
    try {
      await navigator.clipboard.writeText(generatedAiPrompt)
      setCopiedPrompt(true)
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
      copyTimerRef.current = setTimeout(() => setCopiedPrompt(false), 1800)
    } catch {
      // Clipboard unavailable
    }
  }

  const handleDownloadPrompt = () => {
    if (!generatedAiPrompt) return
    const blob = new Blob([generatedAiPrompt], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${parsedBook?.slug || 'book'}-p${startPage}-${endPage}-prompt.txt`
    link.click()
    URL.revokeObjectURL(url)
  }

  const applyTranslationsList = (incomingPages: any[]) => {
    if (!parsedBook?.pages) return
    const byPage = new Map<number, any>()
    for (const item of incomingPages) {
      const pNum = Number(item?.pageNumber)
      if (Number.isFinite(pNum) && pNum > 0) byPage.set(pNum, item)
    }

    const foundConflicts: PageConflict[] = []
    const collectedWarnings: string[] = []
    let blocksPatchedCount = 0

    const mergedPages = parsedBook.pages.map((existing: any) => {
      const inc = byPage.get(existing.pageNumber)
      if (!inc) return existing

      const incomingFa = String(inc.fa ?? inc.farsi ?? '').trim()
      const existingFa = String(existing.farsi ?? '').trim()
      let nextMeta = existing.meta

      if (inc.blocks && typeof inc.blocks === 'object') {
        if (existing.meta?.blocks && Array.isArray(existing.meta.blocks)) {
          const patchRes = applyBlockPatches(
            existing.meta.blocks,
            inc.blocks as Record<string, BlockTranslationPatch>,
          )
          blocksPatchedCount += patchRes.appliedCount
          nextMeta = {
            ...existing.meta,
            blocks: patchRes.blocks,
          }
          for (const w of patchRes.warnings) {
            collectedWarnings.push(`صفحه ${formatFaNumber(existing.pageNumber)}: ${w}`)
          }
        } else {
          collectedWarnings.push(
            `صفحه ${formatFaNumber(existing.pageNumber)}: داده blocks دریافت شد ولی این صفحه بلوک ساختاریافته ندارد.`,
          )
        }
      }

      if (incomingFa && existingFa && existingFa !== incomingFa) {
        foundConflicts.push({
          pageNumber: existing.pageNumber,
          oldFarsi: existingFa,
          newFarsi: incomingFa,
          action: 'pending',
        })
      }

      return {
        ...existing,
        farsi: incomingFa || existingFa,
        meta: nextMeta,
      }
    })

    setMergeWarnings(collectedWarnings)

    if (foundConflicts.length > 0) {
      setConflicts(foundConflicts)
      setActiveConflictIdx(0)
      setPendingMergedPages(mergedPages)
      setShowConflictModal(true)
      return
    }

    setParsedBook((prev: any) => (prev ? { ...prev, pages: mergedPages } : prev))
    setPersianJsonInput('')
    setStatusMessage({
      type: 'success',
      text: `ترجمه ${formatFaNumber(byPage.size)} صفحه${blocksPatchedCount > 0 ? ` و ${formatFaNumber(blocksPatchedCount)} بلوک ساختاریافته` : ''} با موفقیت روی کتاب اعمال شد${collectedWarnings.length > 0 ? ` (${formatFaNumber(collectedWarnings.length)} هشدار)` : ''}.`,
    })
  }

  const handleIngestPersianJson = (rawText?: string) => {
    const source = rawText ?? persianJsonInput
    if (!source.trim() || !parsedBook) return
    try {
      const payload = parseAnyJsonPayload(source)
      const list = Array.isArray(payload) ? payload : payload?.pages
      if (!Array.isArray(list) || list.length === 0) {
        throw new Error('آرایه pages در JSON ورودی یافت نشد.')
      }
      applyTranslationsList(list)
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text: err?.message || 'خطا در خواندن JSON ترجمه فارسی.',
      })
    }
  }

  const handleUploadJsonBatches = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || [])
    if (!files.length || !parsedBook) return
    try {
      const combined: any[] = []
      for (const f of files) {
        const text = await f.text()
        const payload = parseAnyJsonPayload(text)
        const list = Array.isArray(payload) ? payload : payload?.pages
        if (Array.isArray(list)) combined.push(...list)
      }
      if (!combined.length) throw new Error('صفحه معتبری در فایل‌های انتخاب‌شده پیدا نشد.')
      applyTranslationsList(combined)
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: err?.message || 'خطا در بارگذاری فایل‌های ترجمه.' })
    } finally {
      e.target.value = ''
    }
  }

  const handleResolveConflicts = (mode?: 'overwrite_all' | 'keep_all') => {
    if (!pendingMergedPages || !parsedBook) return
    const decisions = new Map<number, 'overwrite' | 'keep'>()
    for (const c of conflicts) {
      if (mode === 'overwrite_all') decisions.set(c.pageNumber, 'overwrite')
      else if (mode === 'keep_all') decisions.set(c.pageNumber, 'keep')
      else decisions.set(c.pageNumber, c.action === 'keep' ? 'keep' : 'overwrite')
    }

    const oldByPage = new Map<number, { farsi: string; meta: any }>(
      parsedBook.pages.map((p: any) => [
        p.pageNumber,
        { farsi: String(p.farsi ?? ''), meta: p.meta },
      ]),
    )

    const resolved = pendingMergedPages.map((p: any) => {
      const decision = decisions.get(p.pageNumber)
      if (decision === 'keep') {
        const prev = oldByPage.get(p.pageNumber)
        return prev ? { ...p, farsi: prev.farsi, meta: prev.meta } : p
      }
      return p
    })

    setParsedBook((prev: any) => (prev ? { ...prev, pages: resolved } : prev))
    setShowConflictModal(false)
    setConflicts([])
    setPendingMergedPages(null)
    setPersianJsonInput('')
    setStatusMessage({ type: 'success', text: 'تفاوت‌ها بررسی و روی کتاب اعمال شدند.' })
  }

  const handleExportDraft = () => {
    if (!parsedBook) return
    const draft = {
      parsedBook,
      bookGenres,
      bookLevel,
      coverFrom,
      coverTo,
      coverAccent,
      savedAt: new Date().toISOString(),
    }
    const blob = new Blob([JSON.stringify(draft, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${parsedBook.slug || 'book'}-epub-draft.json`
    link.click()
    URL.revokeObjectURL(url)
  }

  const handleRestoreDraft = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    if (!f) return
    try {
      const text = await f.text()
      const data = JSON.parse(text)
      if (!data?.parsedBook?.pages) throw new Error('فایل پیش‌نویس معتبر نیست.')
      setParsedBook(data.parsedBook)
      if (Array.isArray(data.bookGenres)) setBookGenres(data.bookGenres)
      if (data.bookLevel) setBookLevel(data.bookLevel)
      if (data.coverFrom) setCoverFrom(data.coverFrom)
      if (data.coverTo) setCoverTo(data.coverTo)
      if (data.coverAccent) setCoverAccent(data.coverAccent)
      setStartPage(1)
      setEndPage(Math.min(25, data.parsedBook.totalPages || data.parsedBook.pages.length || 1))
      setStatusMessage({ type: 'success', text: 'پیش‌نویس کتاب با موفقیت بازیابی شد.' })
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: err?.message || 'بازیابی پیش‌نویس ناموفق بود.' })
    } finally {
      e.target.value = ''
    }
  }

  const handleAddGenre = () => {
    const cleaned = genreInputText.trim()
    if (!cleaned) return
    if (!bookGenres.includes(cleaned)) {
      setBookGenres((prev) => [...prev, cleaned])
    }
    setGenreInputText('')
  }

  const handleCommitToDatabase = async () => {
    if (!parsedBook || committing) return
    setCommitting(true)
    setStatusMessage(null)
    try {
      const bundle = {
        author: parsedBook.author || { name: 'Unknown Author' },
        book: {
          title: parsedBook.title,
          slug: parsedBook.slug,
          description: parsedBook.description || '',
          level: bookLevel,
          genres: bookGenres,
          pageCount: parsedBook.pages?.length || 0,
          publishedYear: parsedBook.publishedYear || new Date().getFullYear(),
          coverFrom,
          coverTo,
          coverAccent,
          coverImageUrl: parsedBook.cover?.url || parsedBook.coverImageUrl || undefined,
          coverBlurhash: parsedBook.cover?.blurhash || undefined,
        },
        chapters: parsedBook.chapters || [],
        pages: parsedBook.pages || [],
      }

      const res = await importFullBookBundleAction(JSON.stringify(bundle))
      if (res.success) {
        setStatusMessage({
          type: 'success',
          text: `کتاب «${parsedBook.title}» با موفقیت در پایگاه داده ثبت شد.`,
        })
        if (res.bookSlug && onBookCreated) {
          onBookCreated(res.bookSlug)
        }
      } else {
        setStatusMessage({ type: 'error', text: 'ثبت کتاب در پایگاه داده ناموفق بود.' })
      }
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: err?.message || 'خطا در ثبت کتاب.' })
    } finally {
      setCommitting(false)
    }
  }

  const readerBook = useMemo<ReaderBook | null>(() => {
    if (!parsedBook) return null
    const pages: ReaderPage[] = (parsedBook.pages || []).map((p: any, idx: number) => ({
      pageNumber: Number(p.pageNumber) || idx + 1,
      meta: p.meta,
      items: [
        {
          english: String(p.english || ''),
          farsi: String(p.farsi || ''),
          type: (p.type || 'text') as BilingualItemType,
          meta: p.meta,
        },
      ],
    }))
    return {
      slug: parsedBook.slug || 'epub-draft',
      title: parsedBook.title || 'کتاب جدید',
      author: parsedBook.author?.name || 'نویسنده',
      level: bookLevel,
      coverImageUrl: parsedBook.cover?.url,
      pageCount: pages.length,
      pages,
      chapters: (parsedBook.chapters || []).map((c: any, idx: number) => ({
        id: c.slug || `chapter-${idx + 1}`,
        title: c.title || '',
        titleFa: c.titleFa || '',
        slug: c.slug || `chapter-${idx + 1}`,
        order: c.order || idx + 1,
        startPage: c.startPage || 1,
      })),
    }
  }, [bookLevel, parsedBook])

  const steps = [
    { num: 1, title: 'آپلود EPUB', done: Boolean(parsedBook) },
    { num: 2, title: 'انتخاب فصل و پرامپت', done: Boolean(parsedBook && selectedPages.length > 0) },
    {
      num: 3,
      title: 'ورود ترجمه فارسی',
      done: translationProgress.pages.translated > 0 || translationProgress.blocks.translated > 0,
    },
    { num: 4, title: 'بررسی و ثبت کتاب', done: false },
  ]

  return (
    <div dir="rtl" className="space-y-5">
      {/* 4-Step Progress Bar */}
      <div className="bz-admin-card grid grid-cols-2 gap-3 p-4 sm:grid-cols-4">
        {steps.map((step) => (
          <div key={step.num} className="flex items-center gap-2.5 text-xs">
            <span
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border font-bold bz-tabular"
              style={
                step.done
                  ? {
                      borderColor: 'var(--bz-success)',
                      background: 'var(--bz-success-soft)',
                      color: 'var(--bz-success)',
                    }
                  : {
                      borderColor: 'var(--bz-border-strong)',
                      background: 'var(--bz-surface-subtle)',
                      color: 'var(--bz-muted-fg)',
                    }
              }
            >
              {step.done ? <Check className="h-3.5 w-3.5" /> : formatFaNumber(step.num)}
            </span>
            <span className="font-semibold" style={{ color: 'var(--bz-fg)' }}>
              {step.title}
            </span>
          </div>
        ))}
      </div>

      {statusMessage && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-xs font-medium"
          style={{
            borderColor: statusMessage.type === 'success' ? 'var(--bz-success)' : 'var(--bz-danger)',
            background:
              statusMessage.type === 'success' ? 'var(--bz-success-soft)' : 'var(--bz-danger-soft)',
            color: 'var(--bz-fg)',
          }}
        >
          <span className="flex items-center gap-2">
            {statusMessage.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" style={{ color: 'var(--bz-success)' }} />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" style={{ color: 'var(--bz-danger)' }} />
            )}
            {statusMessage.text}
          </span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            aria-label="بستن پیام"
            className="opacity-65 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {mergeWarnings.length > 0 && (
        <div
          role="alert"
          className="space-y-2 rounded-xl border px-4 py-3 text-xs"
          style={{
            borderColor: 'hsl(35 75% 48% / 0.45)',
            background: 'hsl(38 75% 50% / 0.09)',
            color: 'var(--bz-fg)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 font-semibold" style={{ color: 'hsl(32 72% 36%)' }}>
              <AlertCircle className="h-4 w-4 shrink-0" />
              هشدارهای ادغام بلوک و OCR ({formatFaNumber(mergeWarnings.length)})
            </span>
            <button
              type="button"
              onClick={() => setMergeWarnings([])}
              aria-label="بستن هشدارها"
              className="opacity-65 hover:opacity-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <ul className="max-h-36 list-disc space-y-1 overflow-y-auto ps-5 text-[11px] leading-relaxed">
            {mergeWarnings.slice(0, 20).map((w, idx) => (
              <li key={idx}>{w}</li>
            ))}
            {mergeWarnings.length > 20 && (
              <li>و {formatFaNumber(mergeWarnings.length - 20)} هشدار دیگر...</li>
            )}
          </ul>
        </div>
      )}

      {/* Upload Dropzone & Draft Restore */}
      <section className="bz-admin-card p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold" style={{ color: 'var(--bz-fg)' }}>
              بارگذاری فایل کتاب (EPUB)
            </h2>
            <p className="mt-0.5 text-xs" style={{ color: 'var(--bz-muted-fg)' }}>
              فصل‌ها، متن اصلی، تصاویر و جدول‌ها به‌صورت خودکار استخراج می‌شوند.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              ref={restoreDraftRef}
              type="file"
              accept=".json"
              onChange={handleRestoreDraft}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => restoreDraftRef.current?.click()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium"
              style={{
                borderColor: 'var(--bz-border)',
                background: 'var(--bz-popover)',
                color: 'var(--bz-fg)',
              }}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>بازیابی پیش‌نویس</span>
            </button>
            {parsedBook && (
              <button
                type="button"
                onClick={handleExportDraft}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium"
                style={{
                  borderColor: 'var(--bz-border)',
                  background: 'var(--bz-popover)',
                  color: 'var(--bz-fg)',
                }}
              >
                <Download className="h-3.5 w-3.5" />
                <span>ذخیره پیش‌نویس</span>
              </button>
            )}
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".epub"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void parseUploadedFile(f)
            e.target.value = ''
          }}
        />
        <div
          onDragOver={(e) => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDragging(false)
            const f = e.dataTransfer.files?.[0]
            if (f) void parseUploadedFile(f)
          }}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              fileInputRef.current?.click()
            }
          }}
          className="flex cursor-pointer flex-col items-center justify-center gap-2.5 rounded-xl border-2 border-dashed p-8 text-center transition-colors"
          style={{
            borderColor: dragging ? 'var(--bz-primary)' : 'var(--bz-border-strong)',
            background: dragging ? 'var(--bz-primary-soft)' : 'var(--bz-surface-subtle)',
          }}
        >
          {parsing ? (
            <>
              <RefreshCw className="h-8 w-8 animate-spin" style={{ color: 'var(--bz-primary)' }} />
              <p className="text-sm font-semibold" style={{ color: 'var(--bz-fg)' }}>
                در حال استخراج ساختار و صفحات کتاب...
              </p>
            </>
          ) : (
            <>
              <UploadCloud className="h-8 w-8" style={{ color: 'var(--bz-primary)' }} />
              <p className="text-sm font-semibold" style={{ color: 'var(--bz-fg)' }}>
                {file ? file.name : 'فایل EPUB را اینجا رها کنید یا کلیک کنید'}
              </p>
              <p className="text-xs" style={{ color: 'var(--bz-muted-fg)' }}>
                حداکثر حجم ۱۰۰ مگابایت · پشتیبانی از متن، فصل، جدول و تصاویر
              </p>
            </>
          )}
        </div>
      </section>

      {/* Main Workspace after EPUB parse */}
      {parsedBook && (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          {/* Left/Right Metadata & Publish Panel */}
          <aside className="space-y-5 xl:col-span-4">
            <section className="bz-admin-card space-y-4 p-5">
              <div className="flex items-start gap-3.5">
                <div
                  className="flex h-24 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border text-center text-[10px] font-bold text-white shadow-sm"
                  style={{
                    borderColor: 'var(--bz-border)',
                    background: `linear-gradient(135deg, ${coverFrom}, ${coverTo})`,
                  }}
                >
                  {parsedBook.cover?.url ? (
                    <img
                      src={parsedBook.cover.url}
                      alt={parsedBook.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span className="line-clamp-3 px-1">{parsedBook.title}</span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-sm font-bold" dir="ltr" style={{ color: 'var(--bz-fg)' }}>
                    {parsedBook.title}
                  </h3>
                  <p className="mt-0.5 text-xs" style={{ color: 'var(--bz-muted-fg)' }}>
                    {parsedBook.author?.name || 'نویسنده نامشخص'}
                  </p>
                  <p className="mt-2 text-xs bz-tabular" style={{ color: 'var(--bz-muted-fg)' }}>
                    {formatFaNumber(parsedBook.chapters?.length || 0)} فصل ·{' '}
                    {formatFaNumber(parsedBook.pages?.length || 0)} صفحه
                  </p>
                </div>
              </div>

              {/* Translation progress (Pages + Structured Blocks + OCR Lines) */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium" style={{ color: 'var(--bz-fg)' }}>
                    پیشرفت کل ترجمه فارسی
                  </span>
                  <span className="font-bold bz-tabular" style={{ color: 'var(--bz-primary)' }}>
                    {formatFaNumber(translationProgress.overallPercent)}٪
                  </span>
                </div>
                <div
                  className="h-2 w-full overflow-hidden rounded-full"
                  style={{ background: 'var(--bz-surface-subtle)' }}
                >
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${translationProgress.overallPercent}%`,
                      background: 'var(--bz-primary)',
                    }}
                  />
                </div>
                <div className="space-y-1 text-[11px] bz-tabular" style={{ color: 'var(--bz-muted-fg)' }}>
                  <div className="flex items-center justify-between">
                    <span>صفحات متنی</span>
                    <span>
                      {formatFaNumber(translationProgress.pages.translated)} از{' '}
                      {formatFaNumber(translationProgress.pages.total)}
                    </span>
                  </div>
                  {translationProgress.blocks.total > 0 && (
                    <div className="flex items-center justify-between">
                      <span>بلوک‌های ساختاریافته (جدول، تصویر، لیست)</span>
                      <span>
                        {formatFaNumber(translationProgress.blocks.translated)} از{' '}
                        {formatFaNumber(translationProgress.blocks.total)}
                      </span>
                    </div>
                  )}
                  {translationProgress.ocrLines.total > 0 && (
                    <div className="flex items-center justify-between">
                      <span>خطوط متن داخل تصاویر (OCR)</span>
                      <span>
                        {formatFaNumber(translationProgress.ocrLines.translated)} از{' '}
                        {formatFaNumber(translationProgress.ocrLines.total)}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Calibrate page count */}
              {file && (
                <div className="flex items-end gap-2 border-t pt-4" style={{ borderColor: 'var(--bz-border)' }}>
                  <div className="flex-1">
                    <label
                      htmlFor="epub-calibrate-pages"
                      className="mb-1 block text-[11px] font-medium"
                      style={{ color: 'var(--bz-muted-fg)' }}
                    >
                      تعداد صفحات واقعی کتاب (اختیاری)
                    </label>
                    <input
                      id="epub-calibrate-pages"
                      type="number"
                      min={1}
                      value={actualPageCountInput}
                      onChange={(e) => setActualPageCountInput(e.target.value)}
                      placeholder={String(parsedBook.totalPages || 200)}
                      className="h-9 w-full rounded-lg border px-2.5 text-xs bz-tabular"
                      style={{
                        borderColor: 'var(--bz-border)',
                        background: 'var(--bz-popover)',
                        color: 'var(--bz-fg)',
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRecalculatePages()}
                    disabled={parsing || !actualPageCountInput}
                    className="h-9 rounded-lg border px-3 text-xs font-medium disabled:opacity-45"
                    style={{
                      borderColor: 'var(--bz-border)',
                      background: 'var(--bz-surface-subtle)',
                      color: 'var(--bz-fg)',
                    }}
                  >
                    بازتنظیم
                  </button>
                </div>
              )}

              {/* CEFR Level */}
              <div>
                <label
                  htmlFor="epub-cefr-select"
                  className="mb-1 block text-[11px] font-medium"
                  style={{ color: 'var(--bz-muted-fg)' }}
                >
                  سطح دشواری زبان (CEFR)
                </label>
                <select
                  id="epub-cefr-select"
                  value={bookLevel}
                  onChange={(e) => setBookLevel(e.target.value)}
                  className="h-9 w-full rounded-lg border px-2.5 text-xs font-medium"
                  style={{
                    borderColor: 'var(--bz-border)',
                    background: 'var(--bz-popover)',
                    color: 'var(--bz-fg)',
                  }}
                >
                  {['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {getCefrLabelFa(lvl)}
                    </option>
                  ))}
                </select>
              </div>

              {/* Genres */}
              <div>
                <span className="mb-1.5 block text-[11px] font-medium" style={{ color: 'var(--bz-muted-fg)' }}>
                  ژانرها
                </span>
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {bookGenres.map((genre) => (
                    <span
                      key={genre}
                      className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium"
                      style={{
                        borderColor: 'var(--bz-border)',
                        background: 'var(--bz-surface-subtle)',
                        color: 'var(--bz-fg)',
                      }}
                    >
                      <span>{getGenreLabelFa(genre)}</span>
                      <button
                        type="button"
                        onClick={() => setBookGenres((prev) => prev.filter((g) => g !== genre))}
                        aria-label={`حذف ژانر ${getGenreLabelFa(genre)}`}
                        className="opacity-65 hover:opacity-100"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={genreInputText}
                    onChange={(e) => setGenreInputText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        handleAddGenre()
                      }
                    }}
                    placeholder="افزودن ژانر..."
                    className="h-8 flex-1 rounded-lg border px-2.5 text-xs"
                    style={{
                      borderColor: 'var(--bz-border)',
                      background: 'var(--bz-popover)',
                      color: 'var(--bz-fg)',
                    }}
                  />
                  <button
                    type="button"
                    onClick={handleAddGenre}
                    aria-label="افزودن ژانر"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border"
                    style={{ borderColor: 'var(--bz-border)', color: 'var(--bz-fg)' }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Cover Palette */}
              <div className="grid grid-cols-3 gap-2">
                {[
                  { label: 'شروع جلد', value: coverFrom, onChange: setCoverFrom },
                  { label: 'پایان جلد', value: coverTo, onChange: setCoverTo },
                  { label: 'تاکید', value: coverAccent, onChange: setCoverAccent },
                ].map((c) => (
                  <label key={c.label} className="block text-[10px]" style={{ color: 'var(--bz-muted-fg)' }}>
                    <span className="mb-1 block">{c.label}</span>
                    <input
                      type="color"
                      value={c.value}
                      onChange={(e) => c.onChange(e.target.value)}
                      className="h-8 w-full cursor-pointer rounded-md border p-0.5"
                      style={{ borderColor: 'var(--bz-border)' }}
                    />
                  </label>
                ))}
              </div>

              {/* Open in Real Bookzi Reader */}
              <div className="grid grid-cols-2 gap-2 border-t pt-4" style={{ borderColor: 'var(--bz-border)' }}>
                <button
                  type="button"
                  onClick={() => {
                    setReaderInitialMode('read')
                    setShowReaderModal(true)
                  }}
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border text-xs font-medium"
                  style={{
                    borderColor: 'var(--bz-border)',
                    background: 'var(--bz-popover)',
                    color: 'var(--bz-fg)',
                  }}
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>نمایش در کتاب‌خوان</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setReaderInitialMode('edit')
                    setShowReaderModal(true)
                  }}
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border text-xs font-medium"
                  style={{
                    borderColor: 'var(--bz-primary)',
                    background: 'var(--bz-primary-soft)',
                    color: 'var(--bz-primary)',
                  }}
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  <span>ویرایش در کتاب‌خوان</span>
                </button>
              </div>

              <button
                type="button"
                disabled={committing}
                onClick={() => void handleCommitToDatabase()}
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl text-xs font-semibold transition-opacity disabled:opacity-50"
                style={{ background: 'var(--bz-primary)', color: 'var(--bz-primary-fg)' }}
              >
                {committing ? (
                  <RefreshCw className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                <span>{committing ? 'در حال ثبت در پایگاه داده...' : 'ثبت نهایی کتاب در بوکزی'}</span>
              </button>
            </section>
          </aside>

          {/* Prompt Builder + Translation Ingestion */}
          <div className="space-y-5 xl:col-span-8">
            {/* Step 2: Chapter / Page Range Prompt */}
            <section className="bz-admin-card space-y-4 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold" style={{ color: 'var(--bz-fg)' }}>
                    ساخت پرامپت ترجمه دسته‌ای
                  </h3>
                  <p className="mt-0.5 text-xs" style={{ color: 'var(--bz-muted-fg)' }}>
                    فصل یا بازه صفحات را انتخاب کنید تا پرامپت استاندارد با تناظر یک‌به‌یک پاراگراف‌ها آماده شود.
                  </p>
                </div>
                <span className="text-xs font-semibold bz-tabular" style={{ color: 'var(--bz-primary)' }}>
                  {formatFaNumber(selectedPages.length)} صفحه انتخاب شده
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="epub-chapter-select"
                    className="mb-1 block text-[11px] font-medium"
                    style={{ color: 'var(--bz-muted-fg)' }}
                  >
                    فصل کتاب
                  </label>
                  <select
                    id="epub-chapter-select"
                    value={String(selectedChapterOrder)}
                    onChange={(e) =>
                      handleSelectChapter(
                        e.target.value === 'custom' ? 'custom' : Number(e.target.value),
                      )
                    }
                    className="h-9 w-full rounded-lg border px-2.5 text-xs"
                    style={{
                      borderColor: 'var(--bz-border)',
                      background: 'var(--bz-popover)',
                      color: 'var(--bz-fg)',
                    }}
                  >
                    <option value="custom">بازه سفارشی</option>
                    {(parsedBook.chapters || []).map((ch: any) => (
                      <option key={ch.order} value={String(ch.order)}>
                        {ch.order}. {ch.titleFa || ch.title} (از ص {ch.startPage})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="epub-start-page"
                    className="mb-1 block text-[11px] font-medium"
                    style={{ color: 'var(--bz-muted-fg)' }}
                  >
                    از صفحه
                  </label>
                  <input
                    id="epub-start-page"
                    type="number"
                    min={1}
                    max={parsedBook.totalPages || 1}
                    value={startPage}
                    onChange={(e) => {
                      setSelectedChapterOrder('custom')
                      setStartPage(Math.max(1, Number(e.target.value) || 1))
                    }}
                    className="h-9 w-full rounded-lg border px-2.5 text-xs bz-tabular"
                    style={{
                      borderColor: 'var(--bz-border)',
                      background: 'var(--bz-popover)',
                      color: 'var(--bz-fg)',
                    }}
                  />
                </div>

                <div>
                  <label
                    htmlFor="epub-end-page"
                    className="mb-1 block text-[11px] font-medium"
                    style={{ color: 'var(--bz-muted-fg)' }}
                  >
                    تا صفحه
                  </label>
                  <input
                    id="epub-end-page"
                    type="number"
                    min={1}
                    max={parsedBook.totalPages || 1}
                    value={endPage}
                    onChange={(e) => {
                      setSelectedChapterOrder('custom')
                      setEndPage(Math.max(1, Number(e.target.value) || 1))
                    }}
                    className="h-9 w-full rounded-lg border px-2.5 text-xs bz-tabular"
                    style={{
                      borderColor: 'var(--bz-border)',
                      background: 'var(--bz-popover)',
                      color: 'var(--bz-fg)',
                    }}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs" style={{ color: 'var(--bz-fg)' }}>
                  <input
                    type="checkbox"
                    checked={includeRules}
                    onChange={(e) => setIncludeRules(e.target.checked)}
                    className="h-4 w-4 rounded"
                  />
                  <span>افزودن کامل قواعد ترجمه ادبی و تناظر پاراگراف‌ها</span>
                </label>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowPromptModal(true)}
                    disabled={!generatedAiPrompt}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium disabled:opacity-45"
                    style={{
                      borderColor: 'var(--bz-border)',
                      background: 'var(--bz-popover)',
                      color: 'var(--bz-fg)',
                    }}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>مشاهده پرامپت</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadPrompt}
                    disabled={!generatedAiPrompt}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium disabled:opacity-45"
                    style={{
                      borderColor: 'var(--bz-border)',
                      background: 'var(--bz-popover)',
                      color: 'var(--bz-fg)',
                    }}
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>دانلود .txt</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyPrompt()}
                    disabled={!generatedAiPrompt}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-xs font-semibold disabled:opacity-45"
                    style={{ background: 'var(--bz-primary)', color: 'var(--bz-primary-fg)' }}
                  >
                    {copiedPrompt ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copiedPrompt ? 'کپی شد' : 'کپی پرامپت'}</span>
                  </button>
                </div>
              </div>
            </section>

            {/* Step 3: Translation JSON Ingestion */}
            <section className="bz-admin-card space-y-3 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold" style={{ color: 'var(--bz-fg)' }}>
                    ورود ترجمه فارسی (JSON)
                  </h3>
                  <p className="mt-0.5 text-xs" style={{ color: 'var(--bz-muted-fg)' }}>
                    خروجی هوش مصنوعی را جای‌گذاری کنید یا چند فایل JSON را به‌صورت یکجا بارگذاری نمایید.
                  </p>
                </div>
                <div>
                  <input
                    ref={jsonBatchFilesRef}
                    type="file"
                    accept=".json,.txt"
                    multiple
                    onChange={handleUploadJsonBatches}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => jsonBatchFilesRef.current?.click()}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium"
                    style={{
                      borderColor: 'var(--bz-border)',
                      background: 'var(--bz-popover)',
                      color: 'var(--bz-fg)',
                    }}
                  >
                    <FileUp className="h-3.5 w-3.5" />
                    <span>بارگذاری چند فایل</span>
                  </button>
                </div>
              </div>

              <label htmlFor="epub-fa-json-input" className="sr-only">
                خروجی JSON ترجمه فارسی
              </label>
              <textarea
                id="epub-fa-json-input"
                dir="ltr"
                value={persianJsonInput}
                onChange={(e) => setPersianJsonInput(e.target.value)}
                rows={7}
                placeholder='{ "pages": [ { "pageNumber": 1, "fa": "...", "blocks": { "c01-b0004": { "ocrLinesFa": ["..."] } } } ] }'
                className="w-full rounded-xl border p-3.5 font-mono text-xs leading-relaxed focus:outline-none"
                style={{
                  borderColor: 'var(--bz-border)',
                  background: 'var(--bz-popover)',
                  color: 'var(--bz-fg)',
                }}
              />

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={!persianJsonInput.trim()}
                  onClick={() => handleIngestPersianJson()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-xs font-semibold disabled:opacity-45"
                  style={{ background: 'var(--bz-primary)', color: 'var(--bz-primary-fg)' }}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>اعمال ترجمه‌ها روی کتاب</span>
                </button>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* REAL READER MODAL (Read / Edit switch inside the exact real ProfessionalReader) */}
      {showReaderModal && readerBook && (
        <div
          className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs sm:p-6"
          onClick={() => setShowReaderModal(false)}
          role="dialog"
          aria-modal="true"
          aria-label="پیش‌نمایش و ویرایش کتاب در کتاب‌خوان بوکزی"
        >
          <div className="w-full max-w-6xl" onClick={(e) => e.stopPropagation()}>
            <ProfessionalReader
              book={readerBook}
              adminMode={{
                enabled: true,
                initialMode: readerInitialMode,
                embedded: true,
                onClose: () => setShowReaderModal(false),
                onPagesChange: (nextPages: EditablePage[]) =>
                  setParsedBook((prev: any) => (prev ? { ...prev, pages: nextPages } : prev)),
                onChaptersChange: (nextChapters: EditableChapter[]) =>
                  setParsedBook((prev: any) => (prev ? { ...prev, chapters: nextChapters } : prev)),
                onSave: async (nextPages, nextChapters, meta) => {
                  setParsedBook((prev: any) =>
                    prev
                      ? {
                          ...prev,
                          title: meta.title,
                          pages: nextPages,
                          chapters: nextChapters,
                        }
                      : prev,
                  )
                  setBookLevel(meta.level)
                  return {
                    success: true,
                    message: 'تغییرات روی نسخه آماده ثبت اعمال شد. برای ذخیره در دیتابیس، دکمه ثبت نهایی را بزنید.',
                  }
                },
              }}
            />
          </div>
        </div>
      )}

      {/* Conflict Resolution Modal */}
      {showConflictModal && conflicts.length > 0 && (
        <div
          className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="بررسی تفاوت ترجمه‌ها"
        >
          <div
            className="bz-admin-card max-h-[88vh] w-full max-w-4xl overflow-y-auto p-6"
            style={{ background: 'var(--bz-card)' }}
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <GitCompare className="h-5 w-5" style={{ color: 'var(--bz-primary)' }} />
                <h3 className="text-base font-bold" style={{ color: 'var(--bz-fg)' }}>
                  مقایسه تفاوت ترجمه‌ها ({formatFaNumber(conflicts.length)} صفحه)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowConflictModal(false)}
                aria-label="بستن"
                className="opacity-70 hover:opacity-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mb-4 flex flex-wrap gap-2">
              {conflicts.map((c, idx) => (
                <button
                  key={c.pageNumber}
                  type="button"
                  onClick={() => setActiveConflictIdx(idx)}
                  className="rounded-lg border px-3 py-1 text-xs font-medium"
                  style={{
                    borderColor:
                      activeConflictIdx === idx ? 'var(--bz-primary)' : 'var(--bz-border)',
                    background:
                      activeConflictIdx === idx ? 'var(--bz-primary-soft)' : 'var(--bz-popover)',
                    color: 'var(--bz-fg)',
                  }}
                >
                  صفحه {formatFaNumber(c.pageNumber)}
                  {c.action === 'keep' ? ' · حفظ قبلی' : c.action === 'overwrite' ? ' · جایگزینی' : ''}
                </button>
              ))}
            </div>

            {conflicts[activeConflictIdx] && (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="bz-admin-card-subtle p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-semibold">ترجمه قبلی</span>
                    <button
                      type="button"
                      onClick={() =>
                        setConflicts((prev) =>
                          prev.map((item, i) =>
                            i === activeConflictIdx ? { ...item, action: 'keep' } : item,
                          ),
                        )
                      }
                      className="rounded-md border px-2.5 py-1 text-[11px] font-medium"
                      style={{
                        borderColor:
                          conflicts[activeConflictIdx].action === 'keep'
                            ? 'var(--bz-primary)'
                            : 'var(--bz-border)',
                        background:
                          conflicts[activeConflictIdx].action === 'keep'
                            ? 'var(--bz-primary-soft)'
                            : 'var(--bz-card)',
                      }}
                    >
                      حفظ این نسخه
                    </button>
                  </div>
                  <p className="whitespace-pre-wrap text-xs leading-7">
                    {conflicts[activeConflictIdx].oldFarsi}
                  </p>
                </div>

                <div className="bz-admin-card-subtle p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-semibold" style={{ color: 'var(--bz-success)' }}>
                      ترجمه جدید
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setConflicts((prev) =>
                          prev.map((item, i) =>
                            i === activeConflictIdx ? { ...item, action: 'overwrite' } : item,
                          ),
                        )
                      }
                      className="rounded-md border px-2.5 py-1 text-[11px] font-medium"
                      style={{
                        borderColor:
                          conflicts[activeConflictIdx].action === 'overwrite'
                            ? 'var(--bz-success)'
                            : 'var(--bz-border)',
                        background:
                          conflicts[activeConflictIdx].action === 'overwrite'
                            ? 'var(--bz-success-soft)'
                            : 'var(--bz-card)',
                      }}
                    >
                      جایگزینی با این نسخه
                    </button>
                  </div>
                  <p className="whitespace-pre-wrap text-xs leading-7">
                    {conflicts[activeConflictIdx].newFarsi}
                  </p>
                </div>
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t pt-4" style={{ borderColor: 'var(--bz-border)' }}>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleResolveConflicts('overwrite_all')}
                  className="rounded-lg border px-3 py-2 text-xs font-medium"
                  style={{ borderColor: 'var(--bz-border)', color: 'var(--bz-fg)' }}
                >
                  جایگزینی همه
                </button>
                <button
                  type="button"
                  onClick={() => handleResolveConflicts('keep_all')}
                  className="rounded-lg border px-3 py-2 text-xs font-medium"
                  style={{ borderColor: 'var(--bz-border)', color: 'var(--bz-fg)' }}
                >
                  حفظ همه نسخه‌های قبلی
                </button>
              </div>
              <button
                type="button"
                onClick={() => handleResolveConflicts()}
                className="rounded-lg px-4 py-2 text-xs font-semibold"
                style={{ background: 'var(--bz-primary)', color: 'var(--bz-primary-fg)' }}
              >
                اعمال تصمیمات
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Generated Prompt Preview Modal */}
      {showPromptModal && (
        <div
          className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => setShowPromptModal(false)}
          role="dialog"
          aria-modal="true"
          aria-label="متن کامل پرامپت ترجمه"
        >
          <div
            className="bz-admin-card flex max-h-[85vh] w-full max-w-4xl flex-col p-5"
            onClick={(e) => e.stopPropagation()}
            style={{ background: 'var(--bz-card)' }}
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b pb-3" style={{ borderColor: 'var(--bz-border)' }}>
              <h3 className="text-sm font-bold" style={{ color: 'var(--bz-fg)' }}>
                پرامپت آماده ترجمه ({formatFaNumber(selectedPages.length)} صفحه)
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadPrompt}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium"
                  style={{ borderColor: 'var(--bz-border)', color: 'var(--bz-fg)' }}
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>دانلود</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyPrompt()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold"
                  style={{ background: 'var(--bz-primary)', color: 'var(--bz-primary-fg)' }}
                >
                  {copiedPrompt ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedPrompt ? 'کپی شد' : 'کپی پرامپت'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowPromptModal(false)}
                  aria-label="بستن"
                  className="p-1 opacity-70 hover:opacity-100"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
            <pre
              className="flex-1 overflow-y-auto whitespace-pre-wrap rounded-xl border p-4 text-xs leading-7"
              style={{
                borderColor: 'var(--bz-border)',
                background: 'var(--bz-surface-subtle)',
                color: 'var(--bz-fg)',
              }}
            >
              {generatedAiPrompt}
            </pre>
          </div>
        </div>
      )}
    </div>
  )
}
