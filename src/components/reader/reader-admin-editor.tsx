'use client'

import React, { useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  AlignJustify,
  ArrowDown,
  ArrowUp,
  Bold,
  BookMarked,
  BookPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Heading2,
  Highlighter,
  Italic,
  Merge,
  Plus,
  Quote,
  Redo2,
  Rows3,
  Save,
  Scissors,
  Trash2,
  Undo2,
  X,
} from 'lucide-react'
import { useReader } from '@/components/reader/reader-context'
import { useReaderAdmin } from '@/components/reader/reader-admin-context'
import { ReaderAdminBlocksEditor } from '@/components/reader/reader-admin-blocks-editor'
import { WysiwygEditableBlock } from '@/components/reader/wysiwyg-editable-block'
import {
  checkParagraphParity,
  formatFaNumber,
  getCefrLabelFa,
  type InlineFormatKind,
} from '@/lib/admin-helpers'
import { HIGHLIGHT_SWATCHES } from '@/lib/reader/rich-inline-format'

const PAGE_TYPE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'text', label: 'متن' },
  { value: 'heading', label: 'تیتر' },
  { value: 'quote', label: 'نقل‌قول' },
  { value: 'list', label: 'فهرست' },
  { value: 'callout', label: 'نکته' },
  { value: 'image', label: 'تصویر' },
  { value: 'table', label: 'جدول' },
  { value: 'divider', label: 'جداکننده' },
]

type EditorLayoutMode = 'stacked' | 'full'

function splitParagraphs(text: string | null | undefined): string[] {
  if (!text || !text.trim()) return []
  return text.split(/\n{2,}/).map((p) => p.replace(/^\n+|\n+$/g, ''))
}

function joinParagraphs(list: string[]): string {
  const cleaned = list.slice()
  while (cleaned.length > 0 && !cleaned[cleaned.length - 1].trim()) {
    cleaned.pop()
  }
  return cleaned.join('\n\n')
}

function getCaretCharOffset(container: HTMLElement): number {
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) {
    return (container.textContent || '').length
  }
  const range = selection.getRangeAt(0)
  if (!container.contains(range.startContainer)) {
    return (container.textContent || '').length
  }
  const preRange = range.cloneRange()
  preRange.selectNodeContents(container)
  preRange.setEnd(range.startContainer, range.startOffset)
  return preRange.toString().length
}

/**
 * True in-place WYSIWYG Reader Editor.
 * Default layout matches the real Bookzi site Reader 1:1 — vertically stacked
 * paragraphs with the exact same typography, column width, margins, and subtle
 * left accent bar for the translation (no boxed cards, no side-by-side grid!).
 * Hover or focus a paragraph to reveal quiet reorder / merge / insert / delete controls.
 */
export function ReaderAdminEditor() {
  const { prefs, themeStyle, columnMaxWidth, marginStyle, fontFamilyCss } = useReader()
  const admin = useReaderAdmin()
  const isDarkTheme = prefs.theme === 'dark' || prefs.theme === 'high-contrast'
  const [layoutMode, setLayoutMode] = useState<EditorLayoutMode>('stacked')
  const [activePageIndex, setActivePageIndex] = useState(0)
  const [jumpInput, setJumpInput] = useState('1')
  const activeFieldRef = useRef<{
    pageIndex: number
    lang: 'english' | 'farsi'
    el: HTMLElement
  } | null>(null)
  const restoredSlugRef = useRef<string>('')

  const rawBookSlug = admin?.bookSlug || ''
  const rawTotalPages = admin?.pages.length ?? 0
  const storageKey = rawBookSlug ? `bookzi:admin-edit-page:${rawBookSlug}` : ''

  // Restore last-edited page once per book so admins resume right where they left off.
  useEffect(() => {
    if (!storageKey || rawTotalPages === 0 || restoredSlugRef.current === storageKey) return
    restoredSlugRef.current = storageKey
    try {
      const saved = window.localStorage.getItem(storageKey)
      if (!saved) {
        setActivePageIndex(0)
        setJumpInput('1')
        return
      }
      const parsed = parseInt(saved, 10)
      if (Number.isFinite(parsed) && parsed >= 0) {
        const clamped = Math.min(parsed, rawTotalPages - 1)
        setActivePageIndex(clamped)
        setJumpInput(String(clamped + 1))
      }
    } catch {
      // localStorage unavailable
    }
  }, [storageKey, rawTotalPages])

  if (!admin) return null

  const {
    pages,
    chapters,
    title,
    level,
    setTitle,
    setLevel,
    updatePage,
    addPageAfter,
    duplicatePage,
    deletePage,
    movePage,
    splitPageAt,
    addChapter,
    updateChapter,
    deleteChapter,
    applyFormat,
    registerActiveField,
    syncVersion,
    canUndo,
    canRedo,
    undo,
    redo,
    isDirty,
    isSaving,
    saveNow,
    saveMessage,
    clearSaveMessage,
  } = admin

  const showBoth = prefs.showSubtitles
  const englishFirst = prefs.language !== 'farsi'
  const primaryLang: 'english' | 'farsi' = englishFirst ? 'english' : 'farsi'
  const secondaryLang: 'english' | 'farsi' = englishFirst ? 'farsi' : 'english'

  const hoverBtnClass = 'hover:bg-black/8 dark:hover:bg-white/10'

  const totalPages = pages.length
  const safePageIndex = totalPages > 0 ? Math.min(Math.max(activePageIndex, 0), totalPages - 1) : 0

  const goToPageIndex = (nextIdx: number) => {
    if (totalPages === 0) return
    const clamped = Math.min(Math.max(nextIdx, 0), totalPages - 1)
    setActivePageIndex(clamped)
    setJumpInput(String(clamped + 1))
    if (storageKey) {
      try {
        window.localStorage.setItem(storageKey, String(clamped))
      } catch {
        // localStorage unavailable
      }
    }
  }

  const handleSplitClick = (index: number) => {
    const active = activeFieldRef.current
    if (active && active.pageIndex === index && active.el) {
      const offset =
        active.el instanceof HTMLTextAreaElement
          ? (active.el.selectionStart ?? active.el.value.length)
          : getCaretCharOffset(active.el)
      splitPageAt(index, active.lang, offset)
      return
    }
    const page = pages[index]
    splitPageAt(index, 'english', Math.floor((page?.english?.length || 0) / 2))
  }

  const updateParagraphPair = (
    pageIndex: number,
    pairIndex: number,
    lang: 'english' | 'farsi',
    nextVal: string,
  ) => {
    const page = pages[pageIndex]
    if (!page) return
    const enParas = splitParagraphs(page.english)
    const faParas = splitParagraphs(page.farsi)
    const len = Math.max(enParas.length, faParas.length, pairIndex + 1)
    while (enParas.length < len) enParas.push('')
    while (faParas.length < len) faParas.push('')
    if (lang === 'english') {
      enParas[pairIndex] = nextVal
    } else {
      faParas[pairIndex] = nextVal
    }
    updatePage(pageIndex, {
      english: joinParagraphs(enParas),
      farsi: joinParagraphs(faParas),
    })
  }

  const insertPairAfter = (pageIndex: number, pairIndex: number) => {
    const page = pages[pageIndex]
    if (!page) return
    const enParas = splitParagraphs(page.english)
    const faParas = splitParagraphs(page.farsi)
    const len = Math.max(enParas.length, faParas.length, pairIndex + 1)
    while (enParas.length < len) enParas.push('')
    while (faParas.length < len) faParas.push('')
    enParas.splice(pairIndex + 1, 0, '')
    faParas.splice(pairIndex + 1, 0, '')
    updatePage(pageIndex, {
      english: enParas.join('\n\n'),
      farsi: faParas.join('\n\n'),
    })
  }

  const deletePair = (pageIndex: number, pairIndex: number) => {
    const page = pages[pageIndex]
    if (!page) return
    const enParas = splitParagraphs(page.english)
    const faParas = splitParagraphs(page.farsi)
    const len = Math.max(enParas.length, faParas.length)
    if (len <= 1) return
    while (enParas.length < len) enParas.push('')
    while (faParas.length < len) faParas.push('')
    enParas.splice(pairIndex, 1)
    faParas.splice(pairIndex, 1)
    updatePage(pageIndex, {
      english: joinParagraphs(enParas),
      farsi: joinParagraphs(faParas),
    })
  }

  const movePair = (pageIndex: number, fromIdx: number, toIdx: number) => {
    const page = pages[pageIndex]
    if (!page) return
    const enParas = splitParagraphs(page.english)
    const faParas = splitParagraphs(page.farsi)
    const len = Math.max(enParas.length, faParas.length)
    if (toIdx < 0 || toIdx >= len || fromIdx === toIdx) return
    while (enParas.length < len) enParas.push('')
    while (faParas.length < len) faParas.push('')
    const [enItem] = enParas.splice(fromIdx, 1)
    const [faItem] = faParas.splice(fromIdx, 1)
    enParas.splice(toIdx, 0, enItem)
    faParas.splice(toIdx, 0, faItem)
    updatePage(pageIndex, {
      english: joinParagraphs(enParas),
      farsi: joinParagraphs(faParas),
    })
  }

  const mergePairWithNext = (pageIndex: number, pairIndex: number) => {
    const page = pages[pageIndex]
    if (!page) return
    const enParas = splitParagraphs(page.english)
    const faParas = splitParagraphs(page.farsi)
    const len = Math.max(enParas.length, faParas.length)
    if (pairIndex < 0 || pairIndex + 1 >= len) return
    while (enParas.length < len) enParas.push('')
    while (faParas.length < len) faParas.push('')
    const enMerged = [enParas[pairIndex].trim(), enParas[pairIndex + 1].trim()]
      .filter(Boolean)
      .join(' ')
    const faMerged = [faParas[pairIndex].trim(), faParas[pairIndex + 1].trim()]
      .filter(Boolean)
      .join(' ')
    enParas.splice(pairIndex, 2, enMerged)
    faParas.splice(pairIndex, 2, faMerged)
    updatePage(pageIndex, {
      english: joinParagraphs(enParas),
      farsi: joinParagraphs(faParas),
    })
  }

  const mobileFormatButtons: Array<{
    kind: InlineFormatKind
    label: string
    icon: React.ComponentType<{ className?: string }>
  }> = [
    { kind: 'bold', label: 'ضخیم', icon: Bold },
    { kind: 'italic', label: 'مورب', icon: Italic },
    { kind: 'heading', label: 'تیتر', icon: Heading2 },
    { kind: 'quote', label: 'نقل‌قول', icon: Quote },
    { kind: 'highlight', label: 'برجسته', icon: Highlighter },
    { kind: 'vocab', label: 'واژه کلیدی', icon: BookMarked },
  ]

  return (
    <div
      className="mx-auto w-full pb-28 transition-[max-width,padding] duration-200"
      style={{
        maxWidth: columnMaxWidth || '46rem',
        paddingLeft: marginStyle?.paddingX || '1.25rem',
        paddingRight: marginStyle?.paddingX || '1.25rem',
        fontFamily: fontFamilyCss,
      }}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      {/* Mobile-only compact formatting + highlight swatch bar */}
      <div
        className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 md:hidden"
        style={{
          background: `color-mix(in srgb, ${themeStyle.bg} 95%, transparent)`,
          borderColor: themeStyle.border,
          color: themeStyle.text,
        }}
      >
        <div className="flex flex-wrap items-center gap-0.5">
          {mobileFormatButtons.map((btn) => {
            const Icon = btn.icon
            return (
              <button
                key={btn.kind}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applyFormat(btn.kind)}
                aria-label={btn.label}
                className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${hoverBtnClass}`}
              >
                <Icon className="h-3.5 w-3.5" />
              </button>
            )
          })}
          <div className="mx-1 flex items-center gap-1">
            {HIGHLIGHT_SWATCHES.map((swatch) => (
              <button
                key={swatch.id}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applyFormat('highlight', swatch.id)}
                title={`هایلایت ${swatch.label}`}
                aria-label={`هایلایت ${swatch.label}`}
                className="h-4 w-4 rounded-full border border-black/15 dark:border-white/25"
                style={{ backgroundColor: swatch.dot }}
              />
            ))}
          </div>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={undo}
            disabled={!canUndo}
            aria-label="واگرد"
            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg disabled:opacity-35 ${hoverBtnClass}`}
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={redo}
            disabled={!canRedo}
            aria-label="بازگردانی"
            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg disabled:opacity-35 ${hoverBtnClass}`}
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => void saveNow()}
          disabled={isSaving || !isDirty}
          className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold disabled:opacity-45"
          style={{ background: themeStyle.accent, color: themeStyle.accentFg }}
        >
          <Save className="h-3.5 w-3.5" />
          <span>{isSaving ? '...' : isDirty ? 'ذخیره' : 'ذخیره'}</span>
        </button>
      </div>

      {/* Save Feedback */}
      {saveMessage && (
        <div
          role="status"
          className="mb-5 flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium"
          style={{
            borderColor:
              saveMessage.type === 'success' ? 'hsl(145 45% 42% / 0.4)' : 'hsl(4 70% 50% / 0.4)',
            background:
              saveMessage.type === 'success' ? 'hsl(145 35% 42% / 0.12)' : 'hsl(4 70% 50% / 0.12)',
            color: themeStyle.text,
          }}
        >
          <span className="flex items-center gap-2">
            {saveMessage.type === 'success' ? (
              <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <AlertCircle className="h-4 w-4 text-red-600 dark:text-red-400" />
            )}
            {saveMessage.text}
          </span>
          <button
            type="button"
            onClick={clearSaveMessage}
            aria-label="بستن پیام"
            className="opacity-70 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Compact pagination + layout switcher bar — only 1 page mounts for zero lag */}
      <div
        className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2"
        style={{
          borderColor: `color-mix(in srgb, ${themeStyle.border} 85%, transparent)`,
          background: `color-mix(in srgb, ${themeStyle.text} 2.5%, ${themeStyle.bg})`,
        }}
      >
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            disabled={totalPages === 0 || safePageIndex <= 0}
            onClick={() => goToPageIndex(safePageIndex - 1)}
            aria-label="صفحه قبلی"
            className={`inline-flex h-7 w-7 items-center justify-center rounded-lg border transition-colors disabled:opacity-35 ${hoverBtnClass}`}
            style={{ borderColor: themeStyle.border, color: themeStyle.text }}
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              const parsed = parseInt(jumpInput, 10)
              if (Number.isFinite(parsed) && parsed >= 1) {
                goToPageIndex(parsed - 1)
              } else {
                setJumpInput(String(safePageIndex + 1))
              }
            }}
            className="inline-flex items-center gap-1.5"
          >
            <span style={{ color: themeStyle.muted }}>صفحه</span>
            <input
              type="number"
              min={1}
              max={Math.max(1, totalPages)}
              value={totalPages > 0 ? jumpInput : '0'}
              onChange={(e) => setJumpInput(e.target.value)}
              onBlur={() => {
                const parsed = parseInt(jumpInput, 10)
                if (Number.isFinite(parsed) && parsed >= 1) {
                  goToPageIndex(parsed - 1)
                } else {
                  setJumpInput(String(safePageIndex + 1))
                }
              }}
              aria-label="پرش به شماره صفحه"
              className="h-7 w-14 rounded-lg border bg-transparent px-1.5 text-center text-xs font-bold bz-tabular outline-none"
              style={{ borderColor: themeStyle.border, color: themeStyle.text }}
            />
            <span className="bz-tabular" style={{ color: themeStyle.muted }}>
              از {formatFaNumber(totalPages)}
            </span>
          </form>

          <button
            type="button"
            disabled={totalPages === 0 || safePageIndex >= totalPages - 1}
            onClick={() => goToPageIndex(safePageIndex + 1)}
            aria-label="صفحه بعدی"
            className={`inline-flex h-7 w-7 items-center justify-center rounded-lg border transition-colors disabled:opacity-35 ${hoverBtnClass}`}
            style={{ borderColor: themeStyle.border, color: themeStyle.text }}
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>

          {chapters.length > 0 && (
            <select
              value=""
              onChange={(e) => {
                const targetPageNum = Number(e.target.value)
                if (!targetPageNum) return
                const idx = pages.findIndex((p) => p.pageNumber >= targetPageNum)
                if (idx >= 0) goToPageIndex(idx)
              }}
              aria-label="پرش به فصل"
              className="ms-1 h-7 max-w-[160px] rounded-lg border px-2 text-[11px] outline-none"
              style={{
                borderColor: themeStyle.border,
                background: themeStyle.bg,
                color: themeStyle.text,
                colorScheme: isDarkTheme ? 'dark' : 'light',
              }}
            >
              <option value="" style={{ background: themeStyle.bg, color: themeStyle.text }}>
                پرش به فصل...
              </option>
              {chapters.map((ch, cIdx) => (
                <option
                  key={`jump-ch-${cIdx}`}
                  value={ch.startPage}
                  style={{ background: themeStyle.bg, color: themeStyle.text }}
                >
                  {ch.titleFa || ch.title} (ص {formatFaNumber(ch.startPage)})
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => {
              const target = totalPages > 0 ? safePageIndex : -1
              addPageAfter(target)
              goToPageIndex(target + 1)
            }}
            title="افزودن صفحه جدید بعد از این صفحه"
            aria-label="افزودن صفحه جدید"
            className={`ms-1 inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition-colors ${hoverBtnClass}`}
            style={{ borderColor: themeStyle.border, color: themeStyle.text }}
          >
            <Plus className="h-3 w-3" />
            <span>صفحه جدید</span>
          </button>
        </div>

        <div
          role="group"
          aria-label="نحوه نمایش ویرایشگر"
          className="inline-flex items-center rounded-lg border p-0.5"
          style={{
            borderColor: themeStyle.border,
            background: `color-mix(in srgb, ${themeStyle.text} 3%, ${themeStyle.bg})`,
          }}
        >
          <button
            type="button"
            onClick={() => setLayoutMode('stacked')}
            aria-pressed={layoutMode === 'stacked'}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors"
            style={
              layoutMode === 'stacked'
                ? { background: themeStyle.accent, color: themeStyle.accentFg }
                : { color: themeStyle.text }
            }
          >
            <Rows3 className="h-3 w-3" />
            <span>مثل سایت</span>
          </button>
          <button
            type="button"
            onClick={() => setLayoutMode('full')}
            aria-pressed={layoutMode === 'full'}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors"
            style={
              layoutMode === 'full'
                ? { background: themeStyle.accent, color: themeStyle.accentFg }
                : { color: themeStyle.text }
            }
          >
            <AlignJustify className="h-3 w-3" />
            <span>متن کامل</span>
          </button>
        </div>
      </div>

      {/* Collapsible metadata & chapters bar */}
      <details
        className="mb-8 rounded-xl border"
        style={{
          borderColor: `color-mix(in srgb, ${themeStyle.border} 75%, transparent)`,
          background: `color-mix(in srgb, ${themeStyle.text} 2%, ${themeStyle.bg})`,
        }}
      >
        <summary
          className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-2 text-xs font-medium"
          style={{ color: themeStyle.text }}
        >
          <span>مشخصات و فصل‌ها ({formatFaNumber(chapters.length)})</span>
          <span className="text-[11px] opacity-60">عنوان، سطح و فهرست فصل‌ها</span>
        </summary>

        <div className="space-y-4 border-t p-4" style={{ borderColor: themeStyle.border }}>
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-[200px] flex-1">
              <label
                htmlFor="reader-admin-book-title"
                className="mb-1 block text-[11px] font-medium"
                style={{ color: themeStyle.muted }}
              >
                عنوان کتاب
              </label>
              <input
                id="reader-admin-book-title"
                type="text"
                dir="ltr"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-lg border bg-transparent px-3 py-1.5 text-sm font-semibold focus:outline-none"
                style={{ borderColor: themeStyle.border, color: themeStyle.text }}
              />
            </div>
            <div className="w-36">
              <label
                htmlFor="reader-admin-book-level"
                className="mb-1 block text-[11px] font-medium"
                style={{ color: themeStyle.muted }}
              >
                سطح زبان
              </label>
              <select
                id="reader-admin-book-level"
                value={level}
                onChange={(e) => setLevel(e.target.value)}
                className="w-full rounded-lg border px-2.5 py-1.5 text-xs font-medium focus:outline-none"
                style={{
                  borderColor: themeStyle.border,
                  background: themeStyle.bg,
                  color: themeStyle.text,
                  colorScheme: isDarkTheme ? 'dark' : 'light',
                }}
              >
                {['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].map((lvl) => (
                  <option
                    key={lvl}
                    value={lvl}
                    style={{ background: themeStyle.bg, color: themeStyle.text }}
                  >
                    {getCefrLabelFa(lvl)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2 border-t pt-3" style={{ borderColor: themeStyle.border }}>
            {chapters.map((ch, cIdx) => (
              <div key={`${ch.slug || 'ch'}-${cIdx}`} className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  min={1}
                  value={ch.startPage}
                  onChange={(e) =>
                    updateChapter(cIdx, { startPage: Math.max(1, Number(e.target.value) || 1) })
                  }
                  aria-label={`شماره صفحه شروع فصل ${cIdx + 1}`}
                  className="w-16 rounded-lg border bg-transparent px-2 py-1 text-xs bz-tabular"
                  style={{ borderColor: themeStyle.border, color: themeStyle.text }}
                  title="صفحه شروع"
                />
                <input
                  type="text"
                  dir="ltr"
                  value={ch.title}
                  onChange={(e) => updateChapter(cIdx, { title: e.target.value })}
                  placeholder="عنوان انگلیسی فصل"
                  aria-label={`عنوان انگلیسی فصل ${cIdx + 1}`}
                  className="min-w-[150px] flex-1 rounded-lg border bg-transparent px-2.5 py-1 text-xs"
                  style={{ borderColor: themeStyle.border, color: themeStyle.text }}
                />
                <input
                  type="text"
                  dir="rtl"
                  value={ch.titleFa}
                  onChange={(e) => updateChapter(cIdx, { titleFa: e.target.value })}
                  placeholder="عنوان فارسی فصل"
                  aria-label={`عنوان فارسی فصل ${cIdx + 1}`}
                  className="min-w-[150px] flex-1 rounded-lg border bg-transparent px-2.5 py-1 text-xs"
                  style={{ borderColor: themeStyle.border, color: themeStyle.text }}
                />
                <button
                  type="button"
                  onClick={() => deleteChapter(cIdx)}
                  title="حذف فصل"
                  aria-label={`حذف فصل ${cIdx + 1}`}
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-lg opacity-60 transition hover:opacity-100 ${hoverBtnClass}`}
                  style={{ color: themeStyle.text }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => addChapter(pages.length ? Math.max(1, pages[0].pageNumber) : 1)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${hoverBtnClass}`}
              style={{ borderColor: themeStyle.border, color: themeStyle.text }}
            >
              <BookPlus className="h-3.5 w-3.5" />
              <span>افزودن فصل</span>
            </button>
          </div>
        </div>
      </details>

      {/* Active Page ONLY — keeps DOM tiny for zero-lag editing even on 400-page books */}
      <div className="space-y-8">
        {pages.slice(safePageIndex, safePageIndex + 1).map((page) => {
          const index = safePageIndex
          const parity = checkParagraphParity(page.english, page.farsi)
          const startingChapter = chapters.find((ch) => ch.startPage === page.pageNumber)
          const enParas = splitParagraphs(page.english)
          const faParas = splitParagraphs(page.farsi)
          const hasProseText = Boolean(page.english?.trim() || page.farsi?.trim())
          const hasNonProseBlocks = Boolean(
            page.meta &&
              typeof page.meta === 'object' &&
              Array.isArray((page.meta as any).blocks) &&
              (page.meta as any).blocks.some(
                (b: any) =>
                  b?.type &&
                  !['divider', 'code', 'heading', 'paragraph'].includes(b.type) &&
                  !(b.type === 'image' && (b.presentation === 'logo' || b.presentation === 'divider')),
              ),
          )
          const pairCount = Math.max(enParas.length, faParas.length, 1)

          const renderFullBlock = (lang: 'english' | 'farsi', isSecondary: boolean) => (
            <div
              className={isSecondary ? 'mt-2.5' : ''}
              style={
                isSecondary
                  ? {
                      borderInlineStart: `3px solid ${themeStyle.accent}`,
                      paddingInlineStart: '0.85rem',
                    }
                  : undefined
              }
            >
              <WysiwygEditableBlock
                value={lang === 'english' ? page.english : page.farsi}
                syncVersion={syncVersion}
                onChange={(val) => updatePage(index, { [lang]: val })}
                onFocusElement={(el) => {
                  activeFieldRef.current = { pageIndex: index, lang, el }
                  registerActiveField(index, lang, el)
                }}
                onShortcutFormat={(kind) => applyFormat(kind)}
                onShortcutSave={() => void saveNow()}
                onShortcutUndo={undo}
                onShortcutRedo={redo}
                dir={lang === 'english' ? 'ltr' : 'rtl'}
                accent={themeStyle.accent}
                placeholder={
                  lang === 'english'
                    ? 'متن انگلیسی...'
                    : 'ترجمه فارسی...'
                }
                ariaLabel={`${lang === 'english' ? 'متن انگلیسی' : 'ترجمه فارسی'} صفحه ${page.pageNumber}`}
                className="-mx-1.5 w-[calc(100%+0.75rem)] rounded-md px-1.5 py-0.5 outline-none transition-colors hover:bg-black/[0.02] focus:bg-black/[0.03] dark:hover:bg-white/[0.03] dark:focus:bg-white/[0.04]"
                style={{
                  color: themeStyle.text,
                  opacity: isSecondary ? 0.8 : 1,
                  fontSize: isSecondary
                    ? `${Math.round(prefs.fontSize * 0.88)}px`
                    : `${prefs.fontSize}px`,
                  lineHeight: prefs.lineHeight,
                  letterSpacing: `${prefs.letterSpacing}em`,
                }}
              />
            </div>
          )

          return (
            <section
              key={`edit-page-${index}`}
              data-edit-page-index={index}
              dir={primaryLang === 'farsi' ? 'rtl' : 'ltr'}
              className="group/page border-b pb-9"
              style={{ borderColor: `color-mix(in srgb, ${themeStyle.border} 55%, transparent)` }}
            >
              {startingChapter && (
                <div className="mb-4 space-y-0.5">
                  <div
                    className="font-bold tracking-tight"
                    dir={startingChapter.titleFa ? 'rtl' : 'ltr'}
                    style={{
                      color: themeStyle.accent,
                      fontSize: `${prefs.fontSize + 4}px`,
                      lineHeight: 1.35,
                    }}
                  >
                    {startingChapter.titleFa || startingChapter.title}
                  </div>
                  {startingChapter.titleFa && startingChapter.title && (
                    <div
                      className="text-xs font-medium opacity-75"
                      dir="ltr"
                      style={{ color: themeStyle.muted }}
                    >
                      {startingChapter.title}
                    </div>
                  )}
                </div>
              )}

              {/* Subtle page divider metadata & controls */}
              <div
                dir="rtl"
                className="mb-4 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                style={{ color: themeStyle.muted }}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold bz-tabular" style={{ color: themeStyle.text }}>
                    صفحه {formatFaNumber(page.pageNumber)}
                  </span>
                  <span className="opacity-40">·</span>
                  <select
                    value={page.type || 'text'}
                    onChange={(e) => updatePage(index, { type: e.target.value })}
                    aria-label={`نوع صفحه ${page.pageNumber}`}
                    className="rounded bg-transparent py-0.5 text-[11px] outline-none hover:underline"
                    style={{
                      color: themeStyle.muted,
                      colorScheme: isDarkTheme ? 'dark' : 'light',
                    }}
                  >
                    {PAGE_TYPE_OPTIONS.map((opt) => (
                      <option
                        key={opt.value}
                        value={opt.value}
                        style={{ color: themeStyle.text, background: themeStyle.bg }}
                      >
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  {!parity.isMissingTranslation && !parity.isMatched && (
                    <span className="bz-tabular text-amber-700 dark:text-amber-400">
                      · {formatFaNumber(parity.englishCount)}/{formatFaNumber(parity.farsiCount)}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-0.5 opacity-80 transition-opacity group-hover/page:opacity-100">
                  <button
                    type="button"
                    disabled={index === 0}
                    onClick={() => {
                      movePage(index, index - 1)
                      goToPageIndex(index - 1)
                    }}
                    title="انتقال صفحه به قبل"
                    aria-label={`انتقال صفحه ${page.pageNumber} به قبل`}
                    className={`inline-flex h-6 w-6 items-center justify-center rounded disabled:opacity-25 ${hoverBtnClass}`}
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={index === pages.length - 1}
                    onClick={() => {
                      movePage(index, index + 1)
                      goToPageIndex(index + 1)
                    }}
                    title="انتقال صفحه به بعد"
                    aria-label={`انتقال صفحه ${page.pageNumber} به بعد`}
                    className={`inline-flex h-6 w-6 items-center justify-center rounded disabled:opacity-25 ${hoverBtnClass}`}
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSplitClick(index)}
                    title="تقسیم صفحه در مکان‌نما"
                    aria-label={`تقسیم صفحه ${page.pageNumber}`}
                    className={`inline-flex h-6 w-6 items-center justify-center rounded ${hoverBtnClass}`}
                  >
                    <Scissors className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      duplicatePage(index)
                      goToPageIndex(index + 1)
                    }}
                    title="تکثیر صفحه"
                    aria-label={`تکثیر صفحه ${page.pageNumber}`}
                    className={`inline-flex h-6 w-6 items-center justify-center rounded ${hoverBtnClass}`}
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      addPageAfter(index)
                      goToPageIndex(index + 1)
                    }}
                    title="افزودن صفحه بعدی"
                    aria-label={`افزودن صفحه پس از ${page.pageNumber}`}
                    className={`inline-flex h-6 w-6 items-center justify-center rounded ${hoverBtnClass}`}
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={pages.length <= 1}
                    onClick={() => {
                      deletePage(index)
                      goToPageIndex(Math.max(0, Math.min(index, pages.length - 2)))
                    }}
                    title="حذف صفحه"
                    aria-label={`حذف صفحه ${page.pageNumber}`}
                    className="inline-flex h-6 w-6 items-center justify-center rounded text-red-600 hover:bg-red-500/15 disabled:opacity-25 dark:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {!hasProseText && hasNonProseBlocks ? (
                <div className="mb-2 flex justify-start" dir="rtl">
                  <button
                    type="button"
                    onClick={() => updatePage(index, { english: ' ', farsi: '' })}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium opacity-75 transition-opacity hover:opacity-100 ${hoverBtnClass}`}
                    style={{ borderColor: themeStyle.border, color: themeStyle.muted }}
                  >
                    <Plus className="h-3 w-3" />
                    <span>افزودن متن پاراگراف به این صفحه</span>
                  </button>
                </div>
              ) : layoutMode === 'stacked' ? (
                /* ─── True Read-Mode Vertical Stacked Editing (exact site layout!) ─── */
                <div className="space-y-6">
                  {Array.from({ length: pairCount }, (_, pIdx) => {
                    const enText = enParas[pIdx] ?? ''
                    const faText = faParas[pIdx] ?? ''
                    const primaryText = primaryLang === 'english' ? enText : faText
                    const secondaryText = secondaryLang === 'english' ? enText : faText
                    const primaryDir: 'ltr' | 'rtl' = primaryLang === 'farsi' ? 'rtl' : 'ltr'
                    const secondaryDir: 'ltr' | 'rtl' = secondaryLang === 'farsi' ? 'rtl' : 'ltr'

                    return (
                      <div
                        key={`p-${index}-${pIdx}`}
                        className="group/pair relative"
                      >
                        {/* Whisper-quiet hover/focus paragraph controls */}
                        <div
                          dir="rtl"
                          className="pointer-events-none absolute -top-5 end-0 z-10 flex items-center gap-0.5 rounded-md border px-1 py-0.5 opacity-0 shadow-xs transition-opacity group-hover/pair:pointer-events-auto group-hover/pair:opacity-100 group-focus-within/pair:pointer-events-auto group-focus-within/pair:opacity-100"
                          style={{
                            background: themeStyle.bg,
                            borderColor: themeStyle.border,
                            color: themeStyle.muted,
                          }}
                        >
                          <button
                            type="button"
                            disabled={pIdx === 0}
                            onClick={() => movePair(index, pIdx, pIdx - 1)}
                            title="بالا"
                            aria-label={`انتقال پاراگراف ${pIdx + 1} به بالا`}
                            className={`inline-flex h-5 w-5 items-center justify-center rounded disabled:opacity-25 ${hoverBtnClass}`}
                          >
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            disabled={pIdx === pairCount - 1}
                            onClick={() => movePair(index, pIdx, pIdx + 1)}
                            title="پایین"
                            aria-label={`انتقال پاراگراف ${pIdx + 1} به پایین`}
                            className={`inline-flex h-5 w-5 items-center justify-center rounded disabled:opacity-25 ${hoverBtnClass}`}
                          >
                            <ArrowDown className="h-3 w-3" />
                          </button>
                          {pIdx < pairCount - 1 && (
                            <button
                              type="button"
                              onClick={() => mergePairWithNext(index, pIdx)}
                              title="ادغام با بعدی"
                              aria-label={`ادغام پاراگراف ${pIdx + 1} با بعدی`}
                              className={`inline-flex h-5 w-5 items-center justify-center rounded ${hoverBtnClass}`}
                            >
                              <Merge className="h-3 w-3" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => insertPairAfter(index, pIdx)}
                            title="پاراگراف جدید"
                            aria-label={`افزودن پاراگراف پس از ${pIdx + 1}`}
                            className={`inline-flex h-5 w-5 items-center justify-center rounded ${hoverBtnClass}`}
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            disabled={pairCount <= 1}
                            onClick={() => deletePair(index, pIdx)}
                            title="حذف پاراگراف"
                            aria-label={`حذف پاراگراف ${pIdx + 1}`}
                            className="inline-flex h-5 w-5 items-center justify-center rounded text-red-600 hover:bg-red-500/15 disabled:opacity-25 dark:text-red-400"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>

                        {/* Primary Paragraph — exact Reader typography */}
                        <WysiwygEditableBlock
                          value={primaryText}
                          syncVersion={syncVersion}
                          onChange={(val) => updateParagraphPair(index, pIdx, primaryLang, val)}
                          onFocusElement={(el) => {
                            activeFieldRef.current = { pageIndex: index, lang: primaryLang, el }
                            registerActiveField(index, primaryLang, el)
                          }}
                          onShortcutFormat={(kind) => applyFormat(kind)}
                          onShortcutSave={() => void saveNow()}
                          onShortcutUndo={undo}
                          onShortcutRedo={redo}
                          dir={primaryDir}
                          accent={themeStyle.accent}
                          placeholder={primaryLang === 'english' ? 'متن انگلیسی...' : 'متن فارسی...'}
                          ariaLabel={`صفحه ${page.pageNumber} پاراگراف ${pIdx + 1} اصلی`}
                          className="-mx-1.5 w-[calc(100%+0.75rem)] rounded-md px-1.5 py-0.5 outline-none transition-colors hover:bg-black/[0.02] focus:bg-black/[0.03] dark:hover:bg-white/[0.03] dark:focus:bg-white/[0.04]"
                          style={{
                            color: themeStyle.text,
                            fontSize: `${prefs.fontSize}px`,
                            lineHeight: prefs.lineHeight,
                            letterSpacing: `${prefs.letterSpacing}em`,
                          }}
                        />

                        {/* Secondary Translation — stacked directly beneath, exact accent left bar */}
                        {showBoth && (
                          <div
                            className="mt-2.5"
                            dir={secondaryDir}
                            style={{
                              borderInlineStart: `3px solid ${themeStyle.accent}`,
                              paddingInlineStart: '0.85rem',
                            }}
                          >
                            <WysiwygEditableBlock
                              value={secondaryText}
                              syncVersion={syncVersion}
                              onChange={(val) => updateParagraphPair(index, pIdx, secondaryLang, val)}
                              onFocusElement={(el) => {
                                activeFieldRef.current = { pageIndex: index, lang: secondaryLang, el }
                                registerActiveField(index, secondaryLang, el)
                              }}
                              onShortcutFormat={(kind) => applyFormat(kind)}
                              onShortcutSave={() => void saveNow()}
                              onShortcutUndo={undo}
                              onShortcutRedo={redo}
                              dir={secondaryDir}
                              accent={themeStyle.accent}
                              placeholder={
                                secondaryLang === 'farsi' ? 'ترجمه فارسی...' : 'English text...'
                              }
                              ariaLabel={`صفحه ${page.pageNumber} پاراگراف ${pIdx + 1} ترجمه`}
                              className="-mx-1.5 w-[calc(100%+0.75rem)] rounded-md px-1.5 py-0.5 outline-none transition-colors hover:bg-black/[0.02] focus:bg-black/[0.03] dark:hover:bg-white/[0.03] dark:focus:bg-white/[0.04]"
                              style={{
                                color: themeStyle.text,
                                opacity: 0.8,
                                fontSize: `${Math.round(prefs.fontSize * 0.88)}px`,
                                lineHeight: prefs.lineHeight,
                                letterSpacing: `${prefs.letterSpacing}em`,
                              }}
                            />
                          </div>
                        )}
                      </div>
                    )
                  })}

                  <button
                    type="button"
                    onClick={() => insertPairAfter(index, pairCount - 1)}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium opacity-0 transition-opacity hover:opacity-100 focus-visible:opacity-100 group-hover/page:opacity-65 ${hoverBtnClass}`}
                    style={{ color: themeStyle.muted }}
                  >
                    <Plus className="h-3 w-3" />
                    <span>افزودن پاراگراف</span>
                  </button>
                </div>
              ) : (
                /* ─── Full-Page Stacked Layout ─── */
                <div>
                  {englishFirst ? (
                    <>
                      {renderFullBlock('english', false)}
                      {showBoth && renderFullBlock('farsi', true)}
                    </>
                  ) : (
                    <>
                      {renderFullBlock('farsi', false)}
                      {showBoth && renderFullBlock('english', true)}
                    </>
                  )}
                </div>
              )}

              {/* Structured Visual Blocks & In-Place OCR Translation Editor */}
              <ReaderAdminBlocksEditor
                pageNumber={page.pageNumber}
                meta={page.meta}
                pageEnglish={page.english}
                pageFarsi={page.farsi}
                bookTitle={title}
                bookLevel={level}
                readerTheme={prefs.theme}
                themeStyle={themeStyle}
                onChangeMeta={(nextMeta) => updatePage(index, { meta: nextMeta })}
              />
            </section>
          )
        })}

        {pages.length > 1 && (
          <div className="flex items-center justify-between pt-2 text-xs">
            <button
              type="button"
              disabled={safePageIndex <= 0}
              onClick={() => {
                goToPageIndex(safePageIndex - 1)
                window.scrollTo({ top: 0, behavior: 'smooth' })
              }}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 font-medium transition-colors disabled:opacity-35 ${hoverBtnClass}`}
              style={{ borderColor: themeStyle.border, color: themeStyle.text }}
            >
              <ChevronRight className="h-4 w-4" />
              <span>صفحه قبلی</span>
            </button>
            <span className="bz-tabular" style={{ color: themeStyle.muted }}>
              {formatFaNumber(safePageIndex + 1)} / {formatFaNumber(totalPages)}
            </span>
            <button
              type="button"
              disabled={safePageIndex >= totalPages - 1}
              onClick={() => {
                goToPageIndex(safePageIndex + 1)
                window.scrollTo({ top: 0, behavior: 'smooth' })
              }}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 font-medium transition-colors disabled:opacity-35 ${hoverBtnClass}`}
              style={{ borderColor: themeStyle.border, color: themeStyle.text }}
            >
              <span>صفحه بعدی</span>
              <ChevronLeft className="h-4 w-4" />
            </button>
          </div>
        )}

        {pages.length === 0 && (
          <div
            className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed py-12 text-center"
            style={{ borderColor: themeStyle.border }}
          >
            <p className="text-sm font-semibold">هنوز صفحه‌ای در این کتاب وجود ندارد.</p>
            <button
              type="button"
              onClick={() => {
                addPageAfter(-1)
                goToPageIndex(0)
              }}
              className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold"
              style={{ background: themeStyle.accent, color: themeStyle.accentFg }}
            >
              <Plus className="h-4 w-4" />
              <span>ساخت اولین صفحه</span>
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
