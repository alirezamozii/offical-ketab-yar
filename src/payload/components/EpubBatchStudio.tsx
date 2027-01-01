'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  Archive,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  FileUp,
  GitCompare,
  Image as ImageIcon,
  Layers,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Square,
  UploadCloud,
  X,
} from 'lucide-react'
import { buildEpubBatchAiPrompt } from '@/payload/prompts/ai-prompts'
import {
  importFullBookBundleAction,
  parseEpubFileAction,
  saveBookPagesAction,
} from './content-actions'
import { parseAnyJsonPayload } from '@/lib/json-payload-helpers'
import { applyEpubTranslationsPayload } from '@/lib/epub-translation-apply'
import {
  copyContextSheetToClipboard,
  copyImageUrlAsPngToClipboard,
  copyPromptAndImagesToClipboard,
  downloadContextImagesZip,
  downloadSingleContextImage,
  extractContextImagesFromPages,
  type PromptContextImage,
} from '@/lib/reader/image-context-clipboard'
import { ProfessionalReader } from '@/components/reader/professional-reader'
import type { BilingualItemType, ReaderBook, ReaderPage } from '@/lib/reader/types'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { runGeminiAutomation } from './gemini-automation-client'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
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
import { findNextUntranslatedRange } from '@/lib/admin-automation'
import {
  computeRichTranslationProgress,
  formatFaNumber,
  getCefrLabelFa,
  type EditableChapter,
  type EditablePage,
} from '@/lib/admin-helpers'
import { cn } from '@/lib/utils'
import { GenreSelector } from './GenreSelector'
import { SearchableSelect } from './SearchableSelect'

export interface EpubBatchStudioProps {
  initialParsedBook?: any | null
  onParsedBookChange?: (book: any | null) => void
  onBookCreated?: (slug: string) => void
  /** When inside AdminBookWizard Step 2 for an existing saved book slug, saves pages/chapters directly to that book. */
  existingBookSlug?: string
  /** Optional metadata overrides synced from Step 1 of the book wizard. */
  bookMetaOverride?: {
    title?: string
    slug?: string
    level?: string
    genres?: string[]
    description?: string
    publishedYear?: number
    coverFrom?: string
    coverTo?: string
    coverAccent?: string
    author?: any
  }
  /** Hide redundant metadata card when embedded inside AdminBookWizard Step 2. */
  hideMetadataCard?: boolean
  /** Books list used to dynamically populate GenreSelector suggestions. */
  availableBooks?: ReadonlyArray<{ genres: unknown; viewCount?: number | null }>
  /** Auto-start the Gemini Web translation loop when arriving from Step 1 automation. */
  autoStartGemini?: boolean
  onAutoStartGeminiHandled?: () => void
  /** Dedicated Gemini Web CDP tab ID owned by this book (reused across all chapters). */
  geminiTabId?: string
  onGeminiTabIdChange?: (tabId: string) => void
}

interface PageConflict {
  pageNumber: number
  oldFarsi: string
  newFarsi: string
  action: 'pending' | 'overwrite' | 'keep'
}

/** Resolve the real [startPage, endPage] range of a chapter from parsed EPUB data. */
function getChapterRange(
  book: any,
  chapter: any,
  chapterIndex: number,
): { start: number; end: number } {
  const totalPages = Math.max(1, Number(book?.totalPages) || 1)
  const chapters = Array.isArray(book?.chapters) ? book.chapters : []
  const nextChapter = chapters[chapterIndex + 1]
  const rawStart = Number(chapter?.startPage) || 1
  const start = Math.max(1, Math.min(totalPages, rawStart))
  const rawEnd =
    Number(chapter?.endPage) ||
    (nextChapter ? (Number(nextChapter.startPage) || 1) - 1 : totalPages) ||
    totalPages
  const end = Math.max(start, Math.min(totalPages, rawEnd))
  return { start, end }
}

export const EpubBatchStudio: React.FC<EpubBatchStudioProps> = ({
  initialParsedBook = null,
  onParsedBookChange,
  onBookCreated,
  existingBookSlug,
  bookMetaOverride,
  hideMetadataCard = false,
  availableBooks = [],
  autoStartGemini = false,
  onAutoStartGeminiHandled,
  geminiTabId,
  onGeminiTabIdChange,
}) => {
  const [file, setFile] = useState<File | null>(null)
  const [dragging, setDragging] = useState(false)
  const [parsing, setParsing] = useState(false)
  const [parsedBook, setParsedBook] = useState<any | null>(initialParsedBook)
  const [actualPageCountInput, setActualPageCountInput] = useState('')

  // Step 2: selection & prompt
  const initialFirstChapter = initialParsedBook?.chapters?.[0]
  const initialChapterRange = initialFirstChapter
    ? getChapterRange(initialParsedBook, initialFirstChapter, 0)
    : null
  const [selectedChapterOrder, setSelectedChapterOrder] = useState<number | 'custom'>(
    initialFirstChapter?.order ?? 'custom',
  )
  const [startPage, setStartPage] = useState(initialChapterRange?.start ?? 1)
  const [endPage, setEndPage] = useState(
    initialChapterRange?.end ??
      (initialParsedBook?.totalPages ? Math.max(1, initialParsedBook.totalPages) : 20),
  )
  const [includeRules, setIncludeRules] = useState(true)
  const [copyImagesWithPrompt, setCopyImagesWithPrompt] = useState(true)
  const [copiedPrompt, setCopiedPrompt] = useState(false)
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null)
  const [copyingImages, setCopyingImages] = useState(false)
  const [zipBusy, setZipBusy] = useState(false)
  const [copiedThumbKey, setCopiedThumbKey] = useState<string | null>(null)
  const [showPromptModal, setShowPromptModal] = useState(false)

  // Step 3: translation ingestion
  const [persianJsonInput, setPersianJsonInput] = useState('')
  const [conflicts, setConflicts] = useState<PageConflict[]>([])
  const [activeConflictIdx, setActiveConflictIdx] = useState(0)
  const [pendingMergedPages, setPendingMergedPages] = useState<any[] | null>(null)
  const [showConflictModal, setShowConflictModal] = useState(false)
  const [runningGemini, setRunningGemini] = useState(false)
  const [autoLoopGemini, setAutoLoopGemini] = useState(true)
  const [preferAdjacentGeminiTab, setPreferAdjacentGeminiTab] = useState(true)
  const [geminiLoopTick, setGeminiLoopTick] = useState(0)
  const geminiAbortRef = useRef<AbortController | null>(null)
  const geminiLoopActiveRef = useRef(false)
  const geminiTabIdRef = useRef<string>(geminiTabId || '')

  useEffect(() => {
    if (geminiTabId) geminiTabIdRef.current = geminiTabId
  }, [geminiTabId])

  // Step 4: metadata & real Reader modal
  const [bookGenres, setBookGenres] = useState<string[]>(
    bookMetaOverride?.genres?.length
      ? bookMetaOverride.genres
      : Array.isArray(initialParsedBook?.genres) && initialParsedBook.genres.length > 0
        ? initialParsedBook.genres
        : ['Non-Fiction'],
  )
  const [bookLevel, setBookLevel] = useState(
    bookMetaOverride?.level ||
      (typeof initialParsedBook?.level === 'string' &&
      ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].includes(initialParsedBook.level)
        ? initialParsedBook.level
        : 'B2'),
  )
  const [coverFrom, setCoverFrom] = useState(initialParsedBook?.cover?.colors?.from || '#3b2d1f')
  const [coverTo, setCoverTo] = useState(initialParsedBook?.cover?.colors?.to || '#1a140e')
  const [coverAccent, setCoverAccent] = useState(initialParsedBook?.cover?.colors?.accent || '#b8956a')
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
  const lastSyncedPropRef = useRef<any | null>(initialParsedBook)

  const syncParsedBook = (nextBookOrUpdater: any | ((prev: any) => any)) => {
    setParsedBook((prev: any) => {
      const next =
        typeof nextBookOrUpdater === 'function'
          ? nextBookOrUpdater(prev)
          : nextBookOrUpdater
      lastSyncedPropRef.current = next
      if (onParsedBookChange) {
        queueMicrotask(() => onParsedBookChange(next))
      }
      return next
    })
  }

  useEffect(() => {
    if (initialParsedBook === lastSyncedPropRef.current) return
    lastSyncedPropRef.current = initialParsedBook
    setParsedBook(initialParsedBook)
    if (!initialParsedBook) return
    if (Array.isArray(initialParsedBook.genres) && initialParsedBook.genres.length > 0) {
      setBookGenres(initialParsedBook.genres)
    }
    if (
      typeof initialParsedBook.level === 'string' &&
      ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].includes(initialParsedBook.level)
    ) {
      setBookLevel(initialParsedBook.level)
    }
    if (initialParsedBook.cover?.colors) {
      if (initialParsedBook.cover.colors.from) setCoverFrom(initialParsedBook.cover.colors.from)
      if (initialParsedBook.cover.colors.to) setCoverTo(initialParsedBook.cover.colors.to)
      if (initialParsedBook.cover.colors.accent) {
        setCoverAccent(initialParsedBook.cover.colors.accent)
      }
    }
    const initialNextRange = findNextUntranslatedRange(initialParsedBook.pages || [], 20)
    const chapters = Array.isArray(initialParsedBook.chapters) ? initialParsedBook.chapters : []
    if (initialNextRange) {
      setStartPage(initialNextRange.start)
      setEndPage(initialNextRange.end)
      const matchingChapter = chapters.find((ch: any, idx: number) => {
        const range = getChapterRange(initialParsedBook, ch, idx)
        return initialNextRange.start >= range.start && initialNextRange.start <= range.end
      })
      setSelectedChapterOrder(matchingChapter ? matchingChapter.order : 'custom')
    } else if (chapters[0]) {
      const range = getChapterRange(initialParsedBook, chapters[0], 0)
      setStartPage(range.start)
      setEndPage(range.end)
      setSelectedChapterOrder(chapters[0].order)
    } else {
      setStartPage(1)
      setEndPage((prev) =>
        initialParsedBook.totalPages ? Math.max(1, initialParsedBook.totalPages) : prev,
      )
      setSelectedChapterOrder('custom')
    }
  }, [initialParsedBook])

  const nextUntranslatedRange = useMemo(
    () => findNextUntranslatedRange(parsedBook?.pages || [], 20),
    [parsedBook?.pages],
  )

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (!showReaderModal) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('[data-reader-fullscreen]')) {
        setShowReaderModal(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [showReaderModal])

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
        syncParsedBook(d)
        const firstChapter = d.chapters?.[0]
        if (firstChapter) {
          const range = getChapterRange(d, firstChapter, 0)
          setStartPage(range.start)
          setEndPage(range.end)
          setSelectedChapterOrder(firstChapter.order ?? 1)
        } else {
          setStartPage(1)
          setEndPage(Math.max(1, d.totalPages || 1))
          setSelectedChapterOrder('custom')
        }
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
    const range = getChapterRange(parsedBook, chapter, idx)
    setStartPage(range.start)
    setEndPage(range.end)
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

  const effectiveTitle = bookMetaOverride?.title || parsedBook?.title || 'کتاب'
  const effectiveSlug = bookMetaOverride?.slug || existingBookSlug || parsedBook?.slug || ''
  const effectiveAuthor = bookMetaOverride?.author || parsedBook?.author
  const effectiveLevel = bookMetaOverride?.level || bookLevel
  const effectiveGenres = bookMetaOverride?.genres?.length ? bookMetaOverride.genres : bookGenres

  const activeRangeChapters = useMemo(() => {
    const allChapters = (parsedBook?.chapters || []) as Array<{
      order: number
      title: string
      titleFa?: string
      startPage?: number
    }>
    if (allChapters.length === 0) return []
    if (selectedChapterOrder !== 'custom') {
      const exact = allChapters.find((c) => c.order === selectedChapterOrder)
      return exact ? [exact] : []
    }
    const s = Math.max(1, Math.min(startPage, endPage))
    const e = Math.max(s, endPage)
    return allChapters.filter((ch, idx) => {
      const chStart = ch.startPage || 1
      const nextStart = allChapters[idx + 1]?.startPage ?? Number.MAX_SAFE_INTEGER
      return chStart <= e && nextStart > s
    })
  }, [parsedBook, selectedChapterOrder, startPage, endPage])

  const generatedAiPrompt = useMemo(() => {
    if (!parsedBook || selectedPages.length === 0) return ''
    return buildEpubBatchAiPrompt(selectedPages, {
      bookTitle: effectiveTitle,
      authorName: effectiveAuthor?.name,
      chapterTitle: activeChapterTitle,
      chapters: activeRangeChapters,
      genres: effectiveGenres,
      level: effectiveLevel,
      includeRules,
    })
  }, [parsedBook, selectedPages, effectiveTitle, effectiveAuthor, activeChapterTitle, activeRangeChapters, effectiveGenres, effectiveLevel, includeRules])

  const selectedContextImages = useMemo(
    () => extractContextImagesFromPages(selectedPages),
    [selectedPages],
  )

  const translationProgress = useMemo(
    () => computeRichTranslationProgress(parsedBook?.pages || []),
    [parsedBook],
  )

  const flashCopyFeedback = (msg: string) => {
    setCopyFeedback(msg)
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
    copyTimerRef.current = setTimeout(() => {
      setCopiedPrompt(false)
      setCopyFeedback(null)
    }, 3400)
  }

  const handleCopyPrompt = async () => {
    if (!generatedAiPrompt) return
    const res = await copyPromptAndImagesToClipboard(
      generatedAiPrompt,
      selectedContextImages,
      copyImagesWithPrompt,
    )
    if (res.ok) {
      setCopiedPrompt(true)
    }
    flashCopyFeedback(res.message)
  }

  const handleCopyTextOnly = async () => {
    if (!generatedAiPrompt) return
    try {
      await navigator.clipboard.writeText(generatedAiPrompt)
      setCopiedPrompt(true)
      flashCopyFeedback('متن پرامپت (بدون تصویر) کپی شد.')
    } catch {
      flashCopyFeedback('دسترسی به کلیپ‌بورد مسدود است.')
    }
  }

  const handleCopyContextImagesSheet = async () => {
    if (selectedContextImages.length === 0 || copyingImages) return
    setCopyingImages(true)
    try {
      const res = await copyContextSheetToClipboard(selectedContextImages)
      flashCopyFeedback(res.message)
    } finally {
      setCopyingImages(false)
    }
  }

  const handleDownloadContextZip = async () => {
    if (selectedContextImages.length === 0 || zipBusy) return
    setZipBusy(true)
    try {
      const res = await downloadContextImagesZip(
        selectedContextImages,
        parsedBook?.slug || 'book',
      )
      flashCopyFeedback(
        res.ok
          ? `فایل ZIP شامل ${formatFaNumber(res.count)} تصویر آماده دانلود شد.`
          : 'امکان دریافت تصاویر برای ساخت فایل ZIP وجود نداشت.',
      )
    } finally {
      setZipBusy(false)
    }
  }

  const handleCopySingleContextImage = async (imgMeta: PromptContextImage) => {
    const ok = await copyImageUrlAsPngToClipboard(imgMeta.url)
    const key = `${imgMeta.pageNumber}:${imgMeta.blockId}`
    if (ok) {
      setCopiedThumbKey(key)
      setTimeout(() => setCopiedThumbKey((prev) => (prev === key ? null : prev)), 1800)
      flashCopyFeedback(`تصویر صفحه ${formatFaNumber(imgMeta.pageNumber)} (${imgMeta.blockId}) کپی شد.`)
    } else {
      flashCopyFeedback('کپی مستقیم این تصویر ممکن نشد — از دانلود تکی یا ZIP استفاده کنید.')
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

  useEffect(() => {
    if (!autoStartGemini || runningGemini) return
    if (!generatedAiPrompt) return
    geminiLoopActiveRef.current = true
    setAutoLoopGemini(true)
    onAutoStartGeminiHandled?.()
    setGeminiLoopTick((t) => t + 1)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStartGemini, generatedAiPrompt])

  useEffect(() => {
    if (geminiLoopTick === 0 || !geminiLoopActiveRef.current || !autoLoopGemini || runningGemini) return
    if (!generatedAiPrompt) return
    const controller = new AbortController()
    geminiAbortRef.current = controller
    setRunningGemini(true)
    void (async () => {
      try {
        const data = await runGeminiAutomation(
          {
            prompt: generatedAiPrompt,
            model: 'Helium',
            timeoutSec: 0,
            tabId: geminiTabIdRef.current || undefined,
            preferAdjacentTab: preferAdjacentGeminiTab,
            adminUrl: typeof window !== 'undefined' ? window.location.href : undefined,
            imageUrls:
              copyImagesWithPrompt && selectedContextImages.length > 0
                ? selectedContextImages.map((img) => img.url).filter(Boolean)
                : [],
          },
          { signal: controller.signal },
        )
        if (data.tabId) {
          geminiTabIdRef.current = String(data.tabId)
          onGeminiTabIdChange?.(String(data.tabId))
        }
        if (data.raw) {
          handleIngestPersianJson(String(data.raw))
        } else {
          geminiLoopActiveRef.current = false
          setStatusMessage({ type: 'error', text: 'پاسخ خالی از Gemini Web دریافت شد.' })
        }
      } catch (err: any) {
        geminiLoopActiveRef.current = false
        if (err?.name === 'AbortError') return
        setStatusMessage({
          type: 'error',
          text: err?.message || 'خطا در ارتباط با Gemini Web.',
        })
      } finally {
        if (geminiAbortRef.current === controller) {
          geminiAbortRef.current = null
        }
        setRunningGemini(false)
      }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geminiLoopTick])

  const [pendingMergedChapters, setPendingMergedChapters] = useState<any[] | null>(null)

  const applyTranslationsPayload = (payload: unknown) => {
    if (!parsedBook?.pages) return
    const result = applyEpubTranslationsPayload({ parsedBook, payload })
    const formattedWarnings = result.warnings.map((w) => w)
    setMergeWarnings(formattedWarnings)

    if (
      result.matchedPagesCount === 0 &&
      result.blocksPatchedCount === 0 &&
      result.chaptersPatchedCount === 0
    ) {
      setStatusMessage({
        type: 'error',
        text: 'هیچ‌یک از صفحات یا فصل‌های JSON ورودی با این کتاب مطابقت نداشت.',
      })
      return
    }

    if (result.conflicts.length > 0 && !geminiLoopActiveRef.current) {
      setConflicts(result.conflicts)
      setActiveConflictIdx(0)
      setPendingMergedPages(result.mergedPages)
      setPendingMergedChapters(result.mergedChapters || null)
      setShowConflictModal(true)
      return
    }

    const mergedChapters = Array.isArray(result.mergedChapters)
      ? result.mergedChapters
      : parsedBook.chapters || []
    syncParsedBook((prev: any) =>
      prev
        ? {
            ...prev,
            pages: result.mergedPages,
            ...(result.mergedChapters ? { chapters: result.mergedChapters } : {}),
          }
        : prev,
    )
    setPersianJsonInput('')
    const summaryText = `ترجمه ${formatFaNumber(result.matchedPagesCount)} صفحه${
      result.blocksPatchedCount > 0
        ? ` و ${formatFaNumber(result.blocksPatchedCount)} بلوک ساختاریافته`
        : ''
    }${
      result.chaptersPatchedCount > 0
        ? ` و ${formatFaNumber(result.chaptersPatchedCount)} عنوان فصل`
        : ''
    } با موفقیت اعمال شد${formattedWarnings.length > 0 ? ` (${formatFaNumber(formattedWarnings.length)} هشدار)` : ''}`
    void autoPersistToDatabase(mergedChapters, result.mergedPages, summaryText)
    const nextRange = findNextUntranslatedRange(result.mergedPages || [], 20, endPage)
    if (nextRange) {
      setStartPage(nextRange.start)
      setEndPage(nextRange.end)
      const chapters = mergedChapters
      const nextBook = {
        ...parsedBook,
        chapters,
        pages: result.mergedPages || parsedBook.pages || [],
      }
      const nextChapter = chapters.find((ch: any, idx: number) => {
        const range = getChapterRange(nextBook, ch, idx)
        return nextRange.start >= range.start && nextRange.start <= range.end
      })
      if (nextChapter) {
        setSelectedChapterOrder(nextChapter.order)
      } else {
        setSelectedChapterOrder('custom')
      }
      if (geminiLoopActiveRef.current && autoLoopGemini) {
        setGeminiLoopTick((t) => t + 1)
      }
    } else if (geminiLoopActiveRef.current) {
      geminiLoopActiveRef.current = false
      setStatusMessage({
        type: 'success',
        text: 'ترجمه خودکار همه فصل‌های کتاب با Gemini Web با موفقیت کامل شد.',
      })
      return
    }
    setStatusMessage({
      type: 'success',
      text: existingBookSlug && !file ? `${summaryText} (در حال ذخیره خودکار در دیتابیس...)` : `${summaryText}.`,
    })
  }

  const handleIngestPersianJson = (rawText?: string) => {
    const source = rawText ?? persianJsonInput
    if (!source.trim() || !parsedBook) return
    try {
      const payload = parseAnyJsonPayload(source)
      const list = Array.isArray(payload) ? payload : payload?.pages
      const chaptersList = !Array.isArray(payload) ? payload?.chapters : undefined
      if (
        (!Array.isArray(list) || list.length === 0) &&
        (!Array.isArray(chaptersList) || chaptersList.length === 0)
      ) {
        throw new Error('آرایه pages یا chapters در JSON ورودی یافت نشد.')
      }
      applyTranslationsPayload(payload)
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
      const combinedPages: any[] = []
      const combinedChapters: any[] = []
      for (const f of files) {
        const text = await f.text()
        const payload = parseAnyJsonPayload(text)
        const list = Array.isArray(payload) ? payload : payload?.pages
        if (Array.isArray(list)) combinedPages.push(...list)
        if (!Array.isArray(payload) && Array.isArray(payload?.chapters)) {
          combinedChapters.push(...payload.chapters)
        }
      }
      if (!combinedPages.length && !combinedChapters.length) {
        throw new Error('صفحه یا فصل معتبری در فایل‌های انتخاب‌شده پیدا نشد.')
      }
      applyTranslationsPayload({ pages: combinedPages, chapters: combinedChapters })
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

    const resolvedChapters = pendingMergedChapters || parsedBook.chapters || []
    syncParsedBook((prev: any) =>
      prev
        ? {
            ...prev,
            pages: resolved,
            ...(pendingMergedChapters ? { chapters: pendingMergedChapters } : {}),
          }
        : prev,
    )
    void autoPersistToDatabase(resolvedChapters, resolved, 'تغییرات و حل تداخل‌ها اعمال شد')
    setShowConflictModal(false)
    setConflicts([])
    setPendingMergedPages(null)
    setPendingMergedChapters(null)
    setPersianJsonInput('')
    const nextRange = findNextUntranslatedRange(resolved || [], 20, endPage)
    if (nextRange) {
      setStartPage(nextRange.start)
      setEndPage(nextRange.end)
      const nextBook = {
        ...parsedBook,
        chapters: resolvedChapters,
        pages: resolved,
      }
      const nextChapter = resolvedChapters.find((ch: any, idx: number) => {
        const range = getChapterRange(nextBook, ch, idx)
        return nextRange.start >= range.start && nextRange.start <= range.end
      })
      setSelectedChapterOrder(nextChapter ? nextChapter.order : 'custom')
    }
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
      syncParsedBook(data.parsedBook)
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

  const autoSaveInFlightRef = useRef(false)

  const autoPersistToDatabase = async (
    nextChapters: any[],
    nextPages: any[],
    summaryPrefix: string,
  ) => {
    const targetSlug = (existingBookSlug || '').trim()
    if (!targetSlug || file) return
    if (autoSaveInFlightRef.current) return
    autoSaveInFlightRef.current = true
    try {
      const res = await saveBookPagesAction(targetSlug, nextChapters, nextPages, {
        title: effectiveTitle,
        level: effectiveLevel,
      })
      if (res.success) {
        setStatusMessage({
          type: 'success',
          text: `${summaryPrefix} و به‌صورت خودکار در دیتابیس ذخیره شد.`,
        })
      } else {
        setStatusMessage({
          type: 'error',
          text: `${summaryPrefix}، اما ذخیره خودکار در دیتابیس ناموفق بود: ${res.message}`,
        })
      }
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text: `${summaryPrefix}، اما خطا در ذخیره خودکار رخ داد: ${err?.message || String(err)}`,
      })
    } finally {
      autoSaveInFlightRef.current = false
    }
  }

  const handleCommitToDatabase = async () => {
    if (!parsedBook || committing) return
    setCommitting(true)
    setStatusMessage(null)
    try {
      // When working on an already-saved DB book without a freshly uploaded EPUB bundle override, update pages & chapters cleanly
      if (existingBookSlug && !file) {
        const res = await saveBookPagesAction(
          existingBookSlug,
          parsedBook.chapters || [],
          parsedBook.pages || [],
          {
            title: effectiveTitle,
            level: effectiveLevel,
          },
        )
        if (res.success) {
          setStatusMessage({
            type: 'success',
            text: res.message || `صفحات و ترجمه‌های «${effectiveTitle}» با موفقیت ذخیره شدند.`,
          })
          if (onBookCreated) {
            onBookCreated(existingBookSlug)
          }
        } else {
          setStatusMessage({ type: 'error', text: res.message || 'ذخیره صفحات ناموفق بود.' })
        }
        return
      }

      const bundle = {
        author: effectiveAuthor || { name: 'Unknown Author' },
        book: {
          title: effectiveTitle,
          slug: effectiveSlug || parsedBook.slug,
          description: bookMetaOverride?.description ?? parsedBook.description ?? '',
          level: effectiveLevel,
          genres: effectiveGenres,
          pageCount: parsedBook.pages?.length || 0,
          publishedYear:
            bookMetaOverride?.publishedYear || parsedBook.publishedYear || new Date().getFullYear(),
          coverFrom: bookMetaOverride?.coverFrom || coverFrom,
          coverTo: bookMetaOverride?.coverTo || coverTo,
          coverAccent: bookMetaOverride?.coverAccent || coverAccent,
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
          text: `کتاب «${effectiveTitle}» با موفقیت در پایگاه داده ثبت شد.`,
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

  const hasTranslations =
    translationProgress.pages.translated > 0 || translationProgress.blocks.translated > 0

  const steps = [
    {
      num: 1,
      title: 'آپلود EPUB',
      done: Boolean(parsedBook),
      active: !parsedBook,
      onClick: () => document.getElementById('epub-step-upload')?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
    },
    {
      num: 2,
      title: 'بازبینی و پرامپت',
      done: Boolean(parsedBook && hasTranslations),
      active: Boolean(parsedBook && !hasTranslations),
      onClick: () => document.getElementById('epub-step-prompt')?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
    },
    {
      num: 3,
      title: 'ورود ترجمه JSON',
      done: Boolean(parsedBook && translationProgress.overallPercent >= 100),
      active: Boolean(parsedBook && hasTranslations && translationProgress.overallPercent < 100),
      onClick: () => document.getElementById('epub-step-json')?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
    },
    {
      num: 4,
      title: 'پیش‌نمایش و ثبت',
      done: false,
      active: Boolean(parsedBook && translationProgress.overallPercent >= 100),
      onClick: () => {
        if (parsedBook) {
          setReaderInitialMode('read')
          setShowReaderModal(true)
        }
      },
    },
  ]

  return (
    <div dir="rtl" className="space-y-5">
      {/* 4-Step Progress Bar */}
      <Card className="rounded-2xl border-border/60 bg-card py-0 shadow-sm">
        <CardContent className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-4 sm:gap-3 sm:p-4">
          {steps.map((step) => (
            <button
              key={step.num}
              type="button"
              disabled={step.num > 1 && !parsedBook}
              onClick={step.onClick}
              className="flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-start text-xs transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span
                className={cn(
                  'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border font-bold bz-tabular transition-colors',
                  step.done
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : step.active
                      ? 'border-primary/50 bg-primary/12 text-primary ring-2 ring-primary/15'
                      : 'border-border bg-muted/60 text-muted-foreground',
                )}
              >
                {step.done ? <Check className="h-3.5 w-3.5" /> : formatFaNumber(step.num)}
              </span>
              <span
                className={cn(
                  'truncate font-semibold',
                  step.active || step.done ? 'text-foreground' : 'text-muted-foreground',
                )}
              >
                {step.title}
              </span>
            </button>
          ))}
        </CardContent>
      </Card>

      {statusMessage && (
        <Alert
          variant={statusMessage.type === 'error' ? 'destructive' : 'default'}
          className={cn(
            'flex items-center justify-between gap-2 rounded-2xl border px-4 py-3',
            statusMessage.type === 'success'
              ? 'border-emerald-500/35 bg-emerald-500/10 text-foreground'
              : 'border-destructive/40 bg-destructive/10 text-foreground',
          )}
        >
          <div className="flex items-center gap-2">
            {statusMessage.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0 text-destructive" />
            )}
            <AlertDescription className="text-xs font-medium text-foreground">
              {statusMessage.text}
            </AlertDescription>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setStatusMessage(null)}
            aria-label="بستن پیام"
            className="h-7 w-7 shrink-0 rounded-lg"
          >
            <X className="h-4 w-4" />
          </Button>
        </Alert>
      )}

      {mergeWarnings.length > 0 && (
        <Alert className="rounded-2xl border-amber-500/40 bg-amber-500/10 text-foreground">
          <AlertCircle className="h-4 w-4 text-amber-700 dark:text-amber-300" />
          <div className="w-full space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <AlertTitle className="text-xs font-bold text-amber-800 dark:text-amber-200">
                هشدارهای ادغام بلوک و OCR ({formatFaNumber(mergeWarnings.length)})
              </AlertTitle>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setMergeWarnings([])}
                aria-label="بستن هشدارها"
                className="h-6 w-6 rounded-lg"
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
            <AlertDescription>
              <ul className="max-h-36 list-disc space-y-1 overflow-y-auto ps-5 text-[11px] leading-relaxed text-foreground">
                {mergeWarnings.slice(0, 20).map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
                {mergeWarnings.length > 20 && (
                  <li>و {formatFaNumber(mergeWarnings.length - 20)} هشدار دیگر...</li>
                )}
              </ul>
            </AlertDescription>
          </div>
        </Alert>
      )}

      {/* Upload Dropzone & Draft Restore (collapsed into compact strip once loaded) */}
      <Card id="epub-step-upload" className="scroll-mt-24 rounded-2xl border-border/60 bg-card py-0 shadow-sm">
        <input
          ref={restoreDraftRef}
          type="file"
          accept=".json"
          onChange={handleRestoreDraft}
          className="hidden"
        />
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
        <CardHeader className={cn('flex flex-row flex-wrap items-center justify-between gap-3', parsedBook ? 'p-4' : 'p-5 pb-3')}>
          <div className="min-w-0 space-y-0.5">
            <CardTitle className="flex flex-wrap items-center gap-2 text-sm font-bold text-foreground sm:text-base">
              <span>{parsedBook ? 'فایل EPUB بارگذاری شد' : 'بارگذاری فایل کتاب (EPUB)'}</span>
              {parsedBook && (
                <span className="max-w-xs truncate rounded-lg border border-border/60 bg-muted/40 px-2 py-0.5 text-xs font-medium text-muted-foreground" dir="ltr">
                  {file?.name || parsedBook.title}
                </span>
              )}
            </CardTitle>
            {!parsedBook && (
              <CardDescription className="text-xs text-muted-foreground">
                فصل‌ها، متن اصلی، تصاویر، جدول‌ها و خطوط OCR به‌صورت خودکار استخراج می‌شوند.
              </CardDescription>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {parsedBook && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={parsing}
                onClick={() => fileInputRef.current?.click()}
                className="h-9 gap-1.5 rounded-xl text-xs"
              >
                <FileUp className={cn('h-3.5 w-3.5', parsing && 'animate-spin')} />
                <span>{parsing ? 'در حال تحلیل...' : 'تغییر فایل EPUB'}</span>
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => restoreDraftRef.current?.click()}
              className="h-9 gap-1.5 rounded-xl text-xs"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>بازیابی پیش‌نویس</span>
            </Button>
            {parsedBook && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleExportDraft}
                className="h-9 gap-1.5 rounded-xl text-xs"
              >
                <Download className="h-3.5 w-3.5" />
                <span>ذخیره پیش‌نویس</span>
              </Button>
            )}
          </div>
        </CardHeader>

        {!parsedBook && (
          <CardContent className="p-5 pt-2">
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
              className={cn(
                'flex cursor-pointer flex-col items-center justify-center gap-2.5 rounded-2xl border-2 border-dashed p-8 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                dragging
                  ? 'border-primary bg-primary/10'
                  : 'border-border bg-muted/35 hover:border-primary/50 hover:bg-muted/55',
              )}
            >
              {parsing ? (
                <>
                  <RefreshCw className="h-8 w-8 animate-spin text-primary" />
                  <p className="text-sm font-semibold text-foreground">
                    در حال استخراج ساختار و صفحات کتاب...
                  </p>
                </>
              ) : (
                <>
                  <UploadCloud className="h-8 w-8 text-primary" />
                  <p className="text-sm font-semibold text-foreground">
                    {file ? file.name : 'فایل EPUB را اینجا رها کنید یا کلیک کنید'}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    حداکثر حجم ۱۰۰ مگابایت · پشتیبانی از متن، فصل، جدول و تصاویر
                  </p>
                </>
              )}
            </div>
          </CardContent>
        )}
      </Card>

      {/* Main Workspace after EPUB parse */}
      {parsedBook && (
        <div className="space-y-5">
          {hideMetadataCard && (
            <Card className="rounded-2xl border-border/60 bg-card py-0 shadow-sm">
              <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5">
                <div className="min-w-[200px] flex-1 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-foreground" dir="ltr">
                      {effectiveTitle}
                    </span>
                    <span className="font-bold text-primary bz-tabular">
                      پیشرفت ترجمه: {formatFaNumber(translationProgress.overallPercent)}٪
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-gradient-to-l from-gold-400 to-gold-600 transition-all duration-300"
                      style={{ width: `${translationProgress.overallPercent}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap gap-3 text-[11px] text-muted-foreground bz-tabular">
                    <span>
                      صفحات متنی: {formatFaNumber(translationProgress.pages.translated)} از{' '}
                      {formatFaNumber(translationProgress.pages.total)}
                    </span>
                    {translationProgress.blocks.total > 0 && (
                      <span>
                        بلوک‌ها: {formatFaNumber(translationProgress.blocks.translated)} از{' '}
                        {formatFaNumber(translationProgress.blocks.total)}
                      </span>
                    )}
                    {translationProgress.ocrLines.total > 0 && (
                      <span>
                        OCR تصاویر: {formatFaNumber(translationProgress.ocrLines.translated)} از{' '}
                        {formatFaNumber(translationProgress.ocrLines.total)}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setReaderInitialMode('read')
                      setShowReaderModal(true)
                    }}
                    className="h-9 gap-1.5 rounded-xl text-xs"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>پیش‌نمایش</span>
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setReaderInitialMode('edit')
                      setShowReaderModal(true)
                    }}
                    className="h-9 gap-1.5 rounded-xl border border-primary/35 bg-primary/10 text-xs text-primary hover:bg-primary/15"
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    <span>ویرایش در کتاب‌خوان</span>
                  </Button>
                  <Button
                    type="button"
                    disabled={committing}
                    onClick={() => void handleCommitToDatabase()}
                    className="h-9 gap-1.5 rounded-xl px-4 text-xs font-semibold shadow-sm"
                  >
                    {committing ? (
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {committing
                        ? 'در حال ذخیره...'
                        : existingBookSlug && !file
                          ? 'ذخیره صفحات و ترجمه‌ها'
                          : 'ثبت نهایی کتاب در بوکزی'}
                    </span>
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          <div className={cn('grid grid-cols-1 gap-5', !hideMetadataCard && 'xl:grid-cols-12')}>
          {/* Metadata & Publish Panel */}
          {!hideMetadataCard && (
          <Card className="h-fit rounded-2xl border-border/60 bg-card py-0 shadow-sm xl:col-span-4">
            <CardContent className="space-y-4 p-5">
              <div className="flex items-start gap-3.5">
                <div
                  className="relative flex h-24 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border/60 text-center text-[10px] font-bold text-white shadow-sm"
                  style={{
                    background: `linear-gradient(135deg, ${coverFrom}, ${coverTo})`,
                  }}
                >
                  {parsedBook.cover?.url ? (
                    // eslint-disable-next-line @next/next/no-img-element -- extracted local cover preview
                    <img
                      src={parsedBook.cover.url}
                      alt={parsedBook.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <>
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 bg-black/35"
                      />
                      <span className="relative z-10 line-clamp-3 px-1 drop-shadow-sm">
                        {parsedBook.title}
                      </span>
                    </>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-sm font-bold text-foreground" dir="ltr">
                    {parsedBook.title}
                  </h3>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {parsedBook.author?.name || 'نویسنده نامشخص'}
                  </p>
                  <p className="mt-2 text-xs text-muted-foreground bz-tabular">
                    {formatFaNumber(parsedBook.chapters?.length || 0)} فصل ·{' '}
                    {formatFaNumber(parsedBook.pages?.length || 0)} صفحه
                  </p>
                </div>
              </div>

              {/* Translation progress */}
              <div className="space-y-2.5 rounded-xl border border-border/60 bg-muted/35 p-3.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-foreground">پیشرفت ترجمه فارسی</span>
                  <span className="font-bold text-primary bz-tabular">
                    {formatFaNumber(translationProgress.overallPercent)}٪
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-gradient-to-l from-gold-400 to-gold-600 transition-all duration-300"
                    style={{ width: `${translationProgress.overallPercent}%` }}
                  />
                </div>
                <div className="space-y-1 text-[11px] text-muted-foreground bz-tabular">
                  <div className="flex items-center justify-between">
                    <span>صفحات متنی</span>
                    <span>
                      {formatFaNumber(translationProgress.pages.translated)} از{' '}
                      {formatFaNumber(translationProgress.pages.total)}
                    </span>
                  </div>
                  {translationProgress.blocks.total > 0 && (
                    <div className="flex items-center justify-between">
                      <span>بلوک‌های ساختاریافته</span>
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
                <div className="flex items-end gap-2 border-t border-border/50 pt-4">
                  <div className="flex-1 space-y-1">
                    <label
                      htmlFor="epub-calibrate-pages"
                      className="block text-[11px] font-medium text-muted-foreground"
                    >
                      تعداد صفحات واقعی کتاب (اختیاری)
                    </label>
                    <Input
                      id="epub-calibrate-pages"
                      type="number"
                      min={1}
                      value={actualPageCountInput}
                      onChange={(e) => setActualPageCountInput(e.target.value)}
                      placeholder={String(parsedBook.totalPages || 200)}
                      className="h-9 rounded-xl text-xs bz-tabular"
                    />
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void handleRecalculatePages()}
                    disabled={parsing || !actualPageCountInput}
                    className="h-9 rounded-xl text-xs"
                  >
                    بازتنظیم
                  </Button>
                </div>
              )}

              {/* CEFR Level */}
              <div className="space-y-1">
                <span className="block text-[11px] font-medium text-muted-foreground">
                  سطح دشواری زبان (CEFR)
                </span>
                <SearchableSelect
                  value={bookLevel}
                  onValueChange={setBookLevel}
                  searchPlaceholder="جستجوی سطح..."
                  ariaLabel="سطح دشواری زبان کتاب"
                  className="h-9 w-full rounded-xl text-xs"
                  options={['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].map((lvl) => ({
                    value: lvl,
                    label: getCefrLabelFa(lvl),
                    keywords: lvl,
                  }))}
                />
              </div>

              {/* Genres */}
              <div className="space-y-1.5">
                <span className="block text-[11px] font-medium text-muted-foreground">ژانرها</span>
                <GenreSelector
                  value={bookGenres}
                  onChange={setBookGenres}
                  books={availableBooks}
                  ariaLabel="انتخاب ژانرهای کتاب"
                />
              </div>

              {/* Cover Palette */}
              <div className="grid grid-cols-3 gap-2">
                {[
                  { label: 'شروع جلد', value: coverFrom, onChange: setCoverFrom },
                  { label: 'پایان جلد', value: coverTo, onChange: setCoverTo },
                  { label: 'تاکید', value: coverAccent, onChange: setCoverAccent },
                ].map((c) => (
                  <label key={c.label} className="block text-[10px] text-muted-foreground">
                    <span className="mb-1 block">{c.label}</span>
                    <input
                      type="color"
                      value={c.value}
                      onChange={(e) => c.onChange(e.target.value)}
                      className="h-8 w-full cursor-pointer rounded-lg border border-border bg-background p-0.5"
                    />
                  </label>
                ))}
              </div>

              {/* Open in Real Bookzi Reader */}
              <div className="grid grid-cols-2 gap-2 border-t border-border/50 pt-4">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setReaderInitialMode('read')
                    setShowReaderModal(true)
                  }}
                  className="h-9 gap-1.5 rounded-xl text-xs"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>پیش‌نمایش</span>
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setReaderInitialMode('edit')
                    setShowReaderModal(true)
                  }}
                  className="h-9 gap-1.5 rounded-xl border border-primary/35 bg-primary/10 text-xs text-primary hover:bg-primary/15"
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  <span>ویرایش در کتاب‌خوان</span>
                </Button>
              </div>

              <Button
                type="button"
                disabled={committing}
                onClick={() => void handleCommitToDatabase()}
                className="h-10 w-full gap-2 rounded-xl text-xs font-semibold shadow-sm"
              >
                {committing ? (
                  <RefreshCw className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                <span>
                  {committing ? 'در حال ثبت در پایگاه داده...' : 'ثبت نهایی کتاب در بوکزی'}
                </span>
              </Button>
            </CardContent>
          </Card>
          )}

          {/* Prompt Builder + Translation Ingestion */}
          <div className={cn('space-y-5', !hideMetadataCard && 'xl:col-span-8')}>
            <Card id="epub-step-prompt" className="scroll-mt-24 rounded-2xl border-border/60 bg-card py-0 shadow-sm">
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b border-border/50 p-5">
                <div className="space-y-0.5">
                  <CardTitle className="text-sm font-bold text-foreground">
                    ساخت پرامپت ترجمه دسته‌ای
                  </CardTitle>
                  <CardDescription className="text-xs text-muted-foreground">
                    فصل یا بازه صفحات را انتخاب کنید تا پرامپت استاندارد با تناظر یک‌به‌یک آماده شود.
                  </CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  {nextUntranslatedRange && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        const chapters = parsedBook.chapters || []
                        const targetChapter = chapters.find((ch: any, idx: number) => {
                          const range = getChapterRange(parsedBook, ch, idx)
                          return (
                            nextUntranslatedRange.start >= range.start &&
                            nextUntranslatedRange.start <= range.end
                          )
                        })
                        setSelectedChapterOrder(targetChapter ? targetChapter.order : 'custom')
                        setStartPage(nextUntranslatedRange.start)
                        setEndPage(nextUntranslatedRange.end)
                      }}
                      className="h-8 rounded-lg text-[11px] font-medium"
                    >
                      بازه ترجمه‌نشده بعدی ({formatFaNumber(nextUntranslatedRange.start)}–
                      {formatFaNumber(nextUntranslatedRange.end)})
                    </Button>
                  )}
                  <span className="text-[11px] font-semibold text-primary tabular-nums">
                    {formatFaNumber(selectedPages.length)} صفحه انتخاب‌شده
                  </span>
                </div>
              </CardHeader>

              <CardContent className="space-y-4 p-5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="space-y-1">
                    <span className="block text-[11px] font-medium text-muted-foreground">
                      فصل کتاب
                    </span>
                    <SearchableSelect
                      value={String(selectedChapterOrder)}
                      onValueChange={(val) =>
                        handleSelectChapter(val === 'custom' ? 'custom' : Number(val))
                      }
                      searchPlaceholder="جستجوی فصل..."
                      ariaLabel="انتخاب فصل کتاب"
                      className="h-9 w-full rounded-xl text-xs"
                      options={[
                        { value: 'custom', label: 'بازه سفارشی' },
                        ...(parsedBook.chapters || []).map((ch: any, idx: number, arr: any[]) => {
                          const chStart = Number(ch.startPage || 1)
                          const nextCh = arr[idx + 1]
                          const chEnd = Number(
                            ch.endPage || (nextCh ? Number(nextCh.startPage || 1) - 1 : parsedBook.totalPages || chStart),
                          )
                          const chPages = (parsedBook.pages || []).filter(
                            (p: any) => p.pageNumber >= chStart && p.pageNumber <= chEnd,
                          )
                          const doneCount = chPages.filter(
                            (p: any) => typeof p.farsi === 'string' && p.farsi.trim().length > 0,
                          ).length
                          const totalCount = chPages.length
                          const statusBadge =
                            totalCount > 0 && doneCount >= totalCount
                              ? '✅ کامل'
                              : doneCount > 0
                                ? `🟡 ${formatFaNumber(doneCount)}/${formatFaNumber(totalCount)}`
                                : '⬜ ترجمه‌نشده'
                          return {
                            value: String(ch.order),
                            label: `${statusBadge} · ${ch.order}. ${ch.titleFa || ch.title}`,
                            subtitle: `ص ${formatFaNumber(chStart)} تا ${formatFaNumber(chEnd)}`,
                            keywords: `${ch.order} ${ch.title || ''} ${ch.titleFa || ''}`,
                          }
                        }),
                      ]}
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="epub-start-page"
                      className="block text-[11px] font-medium text-muted-foreground"
                    >
                      از صفحه
                    </label>
                    <Input
                      id="epub-start-page"
                      type="number"
                      min={1}
                      max={parsedBook.totalPages || 1}
                      value={startPage}
                      onChange={(e) => {
                        setSelectedChapterOrder('custom')
                        setStartPage(Math.max(1, Number(e.target.value) || 1))
                      }}
                      className="h-9 rounded-xl text-xs bz-tabular"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="epub-end-page"
                      className="block text-[11px] font-medium text-muted-foreground"
                    >
                      تا صفحه
                    </label>
                    <Input
                      id="epub-end-page"
                      type="number"
                      min={1}
                      max={parsedBook.totalPages || 1}
                      value={endPage}
                      onChange={(e) => {
                        setSelectedChapterOrder('custom')
                        setEndPage(Math.max(1, Number(e.target.value) || 1))
                      }}
                      className="h-9 rounded-xl text-xs bz-tabular"
                    />
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-col gap-1.5">
                      <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-foreground">
                        <input
                          type="checkbox"
                          checked={includeRules}
                          onChange={(e) => setIncludeRules(e.target.checked)}
                          className="h-4 w-4 rounded accent-primary"
                        />
                        <span>افزودن کامل قواعد ترجمه ادبی و تناظر پاراگراف‌ها</span>
                      </label>

                      {selectedContextImages.length > 0 && (
                        <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-foreground">
                          <input
                            type="checkbox"
                            checked={copyImagesWithPrompt}
                            onChange={(e) => setCopyImagesWithPrompt(e.target.checked)}
                            className="h-4 w-4 rounded accent-primary"
                          />
                          <span>
                            کپی هم‌زمان {formatFaNumber(selectedContextImages.length)} تصویر کانتکست همراه پرامپت
                          </span>
                        </label>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setShowPromptModal(true)}
                        disabled={!generatedAiPrompt}
                        className="h-9 gap-1.5 rounded-xl text-xs"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>مشاهده</span>
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleDownloadPrompt}
                        disabled={!generatedAiPrompt}
                        className="h-9 gap-1.5 rounded-xl text-xs"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>دانلود .txt</span>
                      </Button>
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border/70 bg-background px-2.5 py-1.5 text-[11px] text-muted-foreground">
                        <input
                          type="checkbox"
                          checked={preferAdjacentGeminiTab}
                          onChange={(e) => {
                            const checked = e.target.checked
                            setPreferAdjacentGeminiTab(checked)
                            if (!checked) {
                              geminiTabIdRef.current = ''
                              onGeminiTabIdChange?.('')
                            }
                          }}
                          className="h-3.5 w-3.5 accent-primary"
                        />
                        <span>فقط تب جمنای کنار ادمین</span>
                      </label>
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border/70 bg-background px-2.5 py-1.5 text-[11px] text-muted-foreground">
                        <input
                          type="checkbox"
                          checked={autoLoopGemini}
                          onChange={(e) => setAutoLoopGemini(e.target.checked)}
                          className="h-3.5 w-3.5 accent-primary"
                        />
                        <span>ادامه خودکار تا پایان</span>
                      </label>
                      <Button
                        type="button"
                        variant={runningGemini ? 'destructive' : 'outline'}
                        size="sm"
                        disabled={!runningGemini && !generatedAiPrompt}
                        onClick={async () => {
                          if (runningGemini) {
                            geminiLoopActiveRef.current = false
                            geminiAbortRef.current?.abort()
                            geminiAbortRef.current = null
                            setRunningGemini(false)
                            setStatusMessage({ type: 'error', text: 'اجرای خودکار Gemini Web متوقف شد.' })
                            return
                          }
                          if (!generatedAiPrompt) return
                          geminiLoopActiveRef.current = autoLoopGemini
                          const controller = new AbortController()
                          geminiAbortRef.current = controller
                          setRunningGemini(true)
                          try {
                            const data = await runGeminiAutomation(
                              {
                                prompt: generatedAiPrompt,
                                model: 'Helium',
                                timeoutSec: 0,
                                tabId: geminiTabIdRef.current || undefined,
                                preferAdjacentTab: preferAdjacentGeminiTab,
                                adminUrl: typeof window !== 'undefined' ? window.location.href : undefined,
                                imageUrls:
                                  copyImagesWithPrompt && selectedContextImages.length > 0
                                    ? selectedContextImages.map((img) => img.url).filter(Boolean)
                                    : [],
                              },
                              { signal: controller.signal },
                            )
                            if (data.tabId) {
                              geminiTabIdRef.current = String(data.tabId)
                              onGeminiTabIdChange?.(String(data.tabId))
                            }
                            if (data.raw) {
                              handleIngestPersianJson(String(data.raw))
                            } else {
                              geminiLoopActiveRef.current = false
                              setStatusMessage({ type: 'error', text: 'پاسخ خالی از Gemini Web دریافت شد.' })
                            }
                          } catch (err: any) {
                            geminiLoopActiveRef.current = false
                            if (err?.name === 'AbortError') return
                            setStatusMessage({
                              type: 'error',
                              text: err?.message || 'خطا در ارتباط با Gemini Web.',
                            })
                          } finally {
                            if (geminiAbortRef.current === controller) {
                              geminiAbortRef.current = null
                            }
                            setRunningGemini(false)
                          }
                        }}
                        className="h-9 gap-1.5 rounded-xl px-3 text-xs font-semibold"
                      >
                        {runningGemini ? (
                          <Square className="h-3.5 w-3.5 fill-current" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5 text-primary" />
                        )}
                        <span>{runningGemini ? 'توقف' : 'اجرا با Gemini Web'}</span>
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => void handleCopyPrompt()}
                        disabled={!generatedAiPrompt}
                        className="h-9 gap-1.5 rounded-xl px-4 text-xs font-semibold"
                      >
                        {copiedPrompt ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {copiedPrompt
                            ? 'کپی شد'
                            : copyImagesWithPrompt && selectedContextImages.length > 0
                              ? 'کپی پرامپت + تصاویر'
                              : 'کپی پرامپت'}
                        </span>
                      </Button>
                    </div>
                  </div>

                  {copyFeedback && (
                    <p className="rounded-lg border border-primary/25 bg-primary/5 px-3 py-1.5 text-[11px] font-medium text-primary">
                      {copyFeedback}
                    </p>
                  )}

                  {selectedContextImages.length > 0 && (
                    <div className="space-y-2.5 rounded-xl border border-border/60 bg-muted/20 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                          <ImageIcon className="h-3.5 w-3.5 text-primary" />
                          <span>
                            کانتکست بصری بازه انتخاب‌شده ({formatFaNumber(selectedContextImages.length)} تصویر)
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={copyingImages}
                            onClick={() => void handleCopyContextImagesSheet()}
                            className="h-7 gap-1 rounded-lg px-2.5 text-[11px]"
                            title="یک فایل PNG منظم از تمام تصاویر با برچسب Page و blockId برای Paste مستقیم در چت هوش مصنوعی"
                          >
                            {copyingImages ? (
                              <RefreshCw className="h-3 w-3 animate-spin" />
                            ) : (
                              <Layers className="h-3 w-3" />
                            )}
                            <span>کپی تصویر کانتکست</span>
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => void handleCopyTextOnly()}
                            className="h-7 gap-1 rounded-lg px-2.5 text-[11px]"
                          >
                            <Copy className="h-3 w-3" />
                            <span>کپی فقط متن</span>
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={zipBusy}
                            onClick={() => void handleDownloadContextZip()}
                            className="h-7 gap-1 rounded-lg px-2.5 text-[11px]"
                          >
                            <Archive className="h-3 w-3" />
                            <span>دانلود ZIP تصاویر</span>
                          </Button>
                        </div>
                      </div>

                      <div className="flex gap-2.5 overflow-x-auto pb-1">
                        {selectedContextImages.map((imgMeta) => {
                          const thumbKey = `${imgMeta.pageNumber}:${imgMeta.blockId}`
                          const isThumbCopied = copiedThumbKey === thumbKey
                          return (
                            <div
                              key={thumbKey}
                              className="flex w-36 shrink-0 flex-col justify-between rounded-lg border border-border/60 bg-background p-1.5 shadow-xs"
                            >
                              <div className="flex h-20 items-center justify-center overflow-hidden rounded bg-white p-1">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={imgMeta.url}
                                  alt={imgMeta.label}
                                  className="max-h-full max-w-full object-contain"
                                />
                              </div>
                              <div className="mt-1.5 space-y-1">
                                <div className="flex items-center justify-between gap-1 text-[10px]">
                                  <span className="font-semibold text-primary">
                                    ص {formatFaNumber(imgMeta.pageNumber)}
                                  </span>
                                  <span dir="ltr" className="truncate font-mono text-muted-foreground">
                                    {imgMeta.blockId}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => void handleCopySingleContextImage(imgMeta)}
                                    className="inline-flex h-6 flex-1 items-center justify-center gap-1 rounded border border-border/60 bg-muted/40 text-[10px] font-medium hover:bg-muted"
                                    title="کپی این تصویر در کلیپ‌بورد"
                                  >
                                    {isThumbCopied ? (
                                      <Check className="h-2.5 w-2.5 text-emerald-600" />
                                    ) : (
                                      <Copy className="h-2.5 w-2.5" />
                                    )}
                                    <span>{isThumbCopied ? 'کپی شد' : 'کپی عکس'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      downloadSingleContextImage(imgMeta, parsedBook?.slug || 'book')
                                    }
                                    className="inline-flex h-6 w-6 items-center justify-center rounded border border-border/60 bg-muted/40 hover:bg-muted"
                                    title="دانلود تصویر PNG"
                                    aria-label={`دانلود تصویر صفحه ${imgMeta.pageNumber}`}
                                  >
                                    <Download className="h-2.5 w-2.5" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* Step 3: Translation JSON Ingestion */}
            <Card id="epub-step-json" className="scroll-mt-24 rounded-2xl border-border/60 bg-card py-0 shadow-sm">
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b border-border/50 p-5">
                <div className="space-y-0.5">
                  <CardTitle className="text-sm font-bold text-foreground">
                    ورود ترجمه فارسی (JSON)
                  </CardTitle>
                  <CardDescription className="text-xs text-muted-foreground">
                    خروجی هوش مصنوعی را جای‌گذاری کنید یا چند فایل JSON را یکجا بارگذاری نمایید.
                  </CardDescription>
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
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => jsonBatchFilesRef.current?.click()}
                    className="h-8 gap-1.5 rounded-lg text-xs"
                  >
                    <FileUp className="h-3.5 w-3.5" />
                    <span>بارگذاری چند فایل</span>
                  </Button>
                </div>
              </CardHeader>

              <CardContent className="space-y-3 p-5">
                <label htmlFor="epub-fa-json-input" className="sr-only">
                  خروجی JSON ترجمه فارسی
                </label>
                <Textarea
                  id="epub-fa-json-input"
                  dir="ltr"
                  value={persianJsonInput}
                  onChange={(e) => setPersianJsonInput(e.target.value)}
                  onPaste={(e) => {
                    const pasted = e.clipboardData?.getData('text') || ''
                    if (!pasted.trim()) return
                    try {
                      const payload = parseAnyJsonPayload(pasted)
                      const list = Array.isArray(payload) ? payload : payload?.pages
                      const chaptersList = !Array.isArray(payload) ? payload?.chapters : undefined
                      if (
                        (Array.isArray(list) && list.length > 0) ||
                        (Array.isArray(chaptersList) && chaptersList.length > 0)
                      ) {
                        e.preventDefault()
                        handleIngestPersianJson(pasted)
                      }
                    } catch {
                      // Leave invalid paste as-is for manual editing
                    }
                  }}
                  rows={7}
                  placeholder='{ "pages": [ { "pageNumber": 1, "fa": "...", "blocks": { "c01-b0004": { "ocrLinesFa": ["..."] } } } ] }'
                  className="rounded-xl font-mono text-xs leading-relaxed"
                />

                <div className="flex justify-end">
                  <Button
                    type="button"
                    disabled={!persianJsonInput.trim()}
                    onClick={() => handleIngestPersianJson()}
                    className="h-9 gap-1.5 rounded-xl px-4 text-xs font-semibold"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>اعمال ترجمه‌ها روی کتاب</span>
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
        </div>
      )}

      {/* REAL READER MODAL */}
      {showReaderModal && readerBook && (
        <div
          className="fixed inset-0 z-[100015] flex items-center justify-center bg-black/60 p-2 backdrop-blur-sm sm:p-5"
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
                  syncParsedBook((prev: any) => (prev ? { ...prev, pages: nextPages } : prev)),
                onChaptersChange: (nextChapters: EditableChapter[]) =>
                  syncParsedBook((prev: any) => (prev ? { ...prev, chapters: nextChapters } : prev)),
                onSave: async (nextPages, nextChapters, meta) => {
                  syncParsedBook((prev: any) =>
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
                    message:
                      'تغییرات روی نسخه آماده ثبت اعمال شد. برای ذخیره در دیتابیس، دکمه ثبت نهایی را بزنید.',
                  }
                },
              }}
            />
          </div>
        </div>
      )}

      {/* Conflict Resolution Dialog */}
      <Dialog
        open={showConflictModal && conflicts.length > 0}
        onOpenChange={(open) => setShowConflictModal(open)}
      >
        <DialogContent
          dir="rtl"
          className="max-h-[88vh] overflow-y-auto rounded-2xl border-border/70 bg-card sm:max-w-4xl"
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <GitCompare className="h-5 w-5 text-primary" />
              <span>مقایسه تفاوت ترجمه‌ها ({formatFaNumber(conflicts.length)} صفحه)</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              برای هر صفحه نسخه قبلی یا جدید را انتخاب کنید.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-wrap gap-2">
            {conflicts.map((c, idx) => (
              <Button
                key={c.pageNumber}
                type="button"
                variant={activeConflictIdx === idx ? 'secondary' : 'outline'}
                size="sm"
                onClick={() => setActiveConflictIdx(idx)}
                className={cn(
                  'h-8 rounded-lg text-xs',
                  activeConflictIdx === idx && 'border border-primary/40 bg-primary/10 text-primary',
                )}
              >
                صفحه {formatFaNumber(c.pageNumber)}
                {c.action === 'keep'
                  ? ' · حفظ قبلی'
                  : c.action === 'overwrite'
                    ? ' · جایگزینی'
                    : ''}
              </Button>
            ))}
          </div>

          {conflicts[activeConflictIdx] && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-2 rounded-xl border border-border/60 bg-muted/40 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">ترجمه قبلی</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setConflicts((prev) =>
                        prev.map((item, i) =>
                          i === activeConflictIdx ? { ...item, action: 'keep' } : item,
                        ),
                      )
                    }
                    className={cn(
                      'h-7 rounded-md text-[11px]',
                      conflicts[activeConflictIdx].action === 'keep' &&
                        'border-primary/50 bg-primary/12 text-primary',
                    )}
                  >
                    حفظ این نسخه
                  </Button>
                </div>
                <p className="whitespace-pre-wrap text-xs leading-7 text-foreground">
                  {conflicts[activeConflictIdx].oldFarsi}
                </p>
              </div>

              <div className="space-y-2 rounded-xl border border-emerald-500/35 bg-emerald-500/5 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                    ترجمه جدید
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setConflicts((prev) =>
                        prev.map((item, i) =>
                          i === activeConflictIdx ? { ...item, action: 'overwrite' } : item,
                        ),
                      )
                    }
                    className={cn(
                      'h-7 rounded-md text-[11px]',
                      conflicts[activeConflictIdx].action === 'overwrite' &&
                        'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
                    )}
                  >
                    جایگزینی با این نسخه
                  </Button>
                </div>
                <p className="whitespace-pre-wrap text-xs leading-7 text-foreground">
                  {conflicts[activeConflictIdx].newFarsi}
                </p>
              </div>
            </div>
          )}

          <DialogFooter className="flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-4 sm:justify-between">
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleResolveConflicts('overwrite_all')}
                className="rounded-xl text-xs"
              >
                جایگزینی همه
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleResolveConflicts('keep_all')}
                className="rounded-xl text-xs"
              >
                حفظ همه قبلی‌ها
              </Button>
            </div>
            <Button
              type="button"
              size="sm"
              onClick={() => handleResolveConflicts()}
              className="rounded-xl px-4 text-xs font-semibold"
            >
              اعمال تصمیمات
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Generated Prompt Preview Dialog */}
      <Dialog open={showPromptModal} onOpenChange={setShowPromptModal}>
        <DialogContent
          dir="rtl"
          className="flex max-h-[85vh] flex-col rounded-2xl border-border/70 bg-card sm:max-w-4xl"
        >
          <DialogHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b border-border/50 pb-3 pe-6">
            <DialogTitle className="text-sm font-bold">
              پرامپت آماده ترجمه ({formatFaNumber(selectedPages.length)} صفحه)
            </DialogTitle>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleDownloadPrompt}
                className="h-8 gap-1.5 rounded-lg text-xs"
              >
                <Download className="h-3.5 w-3.5" />
                <span>دانلود</span>
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => void handleCopyPrompt()}
                className="h-8 gap-1.5 rounded-lg text-xs"
              >
                {copiedPrompt ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copiedPrompt ? 'کپی شد' : 'کپی پرامپت'}</span>
              </Button>
            </div>
          </DialogHeader>
          <pre className="flex-1 overflow-y-auto whitespace-pre-wrap rounded-xl border border-border/60 bg-muted/40 p-4 text-xs leading-7 text-foreground">
            {generatedAiPrompt}
          </pre>
        </DialogContent>
      </Dialog>
    </div>
  )
}
