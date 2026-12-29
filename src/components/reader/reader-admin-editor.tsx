'use client'

import React, { useRef, useState } from 'react'
import {
  AlertCircle,
  AlignJustify,
  ArrowDown,
  ArrowUp,
  Bold,
  BookMarked,
  BookPlus,
  Check,
  Columns2,
  Copy,
  Heading2,
  Highlighter,
  Italic,
  Merge,
  Plus,
  Quote,
  Redo2,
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

type EditorLayoutMode = 'paired' | 'full'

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
 * True WYSIWYG inline Reader editor.
 * - Default mode is paired paragraph-by-paragraph (EN <-> FA aligned row by row)
 *   so editors immediately see which Persian paragraph matches each English paragraph.
 * - Editors can toggle to full-page mode whenever they want to paste or reformat a whole page.
 * - Every edit flows through the unified Undo/Redo snapshot history (pages, chapters, title, level).
 */
export function ReaderAdminEditor() {
  const { prefs, themeStyle, columnMaxWidth, marginStyle, fontFamilyCss } = useReader()
  const admin = useReaderAdmin()
  const [layoutMode, setLayoutMode] = useState<EditorLayoutMode>('paired')
  const activeFieldRef = useRef<{
    pageIndex: number
    lang: 'english' | 'farsi'
    el: HTMLElement
  } | null>(null)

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

  const matchedCount = pages.filter(
    (p) => checkParagraphParity(p.english, p.farsi).isMatched,
  ).length
  const translatedCount = pages.filter((p) => (p.farsi || '').trim().length > 0).length

  const hoverBtnClass = 'hover:bg-black/8 dark:hover:bg-white/10'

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

  const effectiveMaxWidth =
    layoutMode === 'paired' && showBoth ? '64rem' : columnMaxWidth || '48rem'

  return (
    <div
      className="mx-auto w-full pb-28 transition-[max-width,padding] duration-200"
      style={{
        maxWidth: effectiveMaxWidth,
        paddingLeft: marginStyle?.paddingX || '1.25rem',
        paddingRight: marginStyle?.paddingX || '1.25rem',
        fontFamily: fontFamilyCss,
      }}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      {/* Mobile-only compact formatting bar (desktop lives in top ReaderToolbar) */}
      <div
        className="mb-4 flex flex-wrap items-center justify-between gap-1.5 rounded-xl border px-2.5 py-1.5 md:hidden"
        style={{
          background: `color-mix(in srgb, ${themeStyle.bg} 94%, transparent)`,
          borderColor: themeStyle.border,
          color: themeStyle.text,
        }}
      >
        <div className="flex items-center gap-0.5">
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
          <button
            type="button"
            onClick={undo}
            disabled={!canUndo}
            aria-label="واگرد"
            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors disabled:opacity-35 ${hoverBtnClass}`}
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={!canRedo}
            aria-label="بازگردانی"
            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors disabled:opacity-35 ${hoverBtnClass}`}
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
          <span>{isSaving ? '...' : isDirty ? 'ذخیره' : 'ذخیره شده'}</span>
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

      {/* Editor Controls Bar: Metadata summary + Layout Mode Toggle */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs" style={{ color: themeStyle.muted }}>
          <span className="font-bold" style={{ color: themeStyle.text }}>
            {formatFaNumber(pages.length)} صفحه
          </span>
          <span>·</span>
          <span>{formatFaNumber(translatedCount)} ترجمه‌شده</span>
          <span>·</span>
          <span>{formatFaNumber(matchedCount)} هم‌تراز</span>
          {!showBoth && (
            <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:text-amber-300">
              ترجمه در نوار بالا خاموش است
            </span>
          )}
        </div>

        {/* Paired paragraph vs full-page mode switch */}
        <div
          role="group"
          aria-label="نحوه نمایش ویرایشگر"
          className="inline-flex items-center rounded-xl border p-0.5"
          style={{
            borderColor: themeStyle.border,
            background: `color-mix(in srgb, ${themeStyle.text} 4%, ${themeStyle.bg})`,
          }}
        >
          <button
            type="button"
            onClick={() => setLayoutMode('paired')}
            aria-pressed={layoutMode === 'paired'}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors"
            style={
              layoutMode === 'paired'
                ? { background: themeStyle.accent, color: themeStyle.accentFg }
                : { color: themeStyle.text }
            }
          >
            <Columns2 className="h-3.5 w-3.5" />
            <span>پاراگراف‌به‌پاراگراف</span>
          </button>
          <button
            type="button"
            onClick={() => setLayoutMode('full')}
            aria-pressed={layoutMode === 'full'}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors"
            style={
              layoutMode === 'full'
                ? { background: themeStyle.accent, color: themeStyle.accentFg }
                : { color: themeStyle.text }
            }
          >
            <AlignJustify className="h-3.5 w-3.5" />
            <span>متن کامل صفحه</span>
          </button>
        </div>
      </div>

      {/* Collapsible metadata & chapters bar */}
      <details
        className="mb-6 rounded-xl border"
        style={{
          borderColor: themeStyle.border,
          background: `color-mix(in srgb, ${themeStyle.text} 2.2%, ${themeStyle.bg})`,
        }}
      >
        <summary
          className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
          style={{ color: themeStyle.text }}
        >
          <span className="font-semibold">
            مشخصات کتاب و فصل‌ها ({formatFaNumber(chapters.length)})
          </span>
          <span className="bz-tabular text-[11px]" style={{ color: themeStyle.muted }}>
            عنوان، سطح و فهرست فصل‌ها (پشتیبانی کامل از Ctrl+Z)
          </span>
        </summary>

        <div className="space-y-4 border-t p-4" style={{ borderColor: themeStyle.border }}>
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-[200px] flex-1">
              <label
                htmlFor="reader-admin-book-title"
                className="mb-1 block text-[11px] font-semibold"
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
                className="w-full rounded-lg border bg-transparent px-3 py-2 text-sm font-semibold focus:outline-none focus:ring-2"
                style={{ borderColor: themeStyle.border, color: themeStyle.text }}
              />
            </div>
            <div className="w-36">
              <label
                htmlFor="reader-admin-book-level"
                className="mb-1 block text-[11px] font-semibold"
                style={{ color: themeStyle.muted }}
              >
                سطح زبان
              </label>
              <select
                id="reader-admin-book-level"
                value={level}
                onChange={(e) => setLevel(e.target.value)}
                className="w-full rounded-lg border px-2.5 py-2 text-sm font-medium focus:outline-none"
                style={{
                  borderColor: themeStyle.border,
                  background: themeStyle.bg,
                  color: themeStyle.text,
                }}
              >
                {['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].map((lvl) => (
                  <option key={lvl} value={lvl}>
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
                  className="w-16 rounded-lg border bg-transparent px-2 py-1.5 text-xs bz-tabular"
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
                  className="min-w-[160px] flex-1 rounded-lg border bg-transparent px-2.5 py-1.5 text-xs"
                  style={{ borderColor: themeStyle.border, color: themeStyle.text }}
                />
                <input
                  type="text"
                  dir="rtl"
                  value={ch.titleFa}
                  onChange={(e) => updateChapter(cIdx, { titleFa: e.target.value })}
                  placeholder="عنوان فارسی فصل"
                  aria-label={`عنوان فارسی فصل ${cIdx + 1}`}
                  className="min-w-[160px] flex-1 rounded-lg border bg-transparent px-2.5 py-1.5 text-xs"
                  style={{ borderColor: themeStyle.border, color: themeStyle.text }}
                />
                <button
                  type="button"
                  onClick={() => deleteChapter(cIdx)}
                  title="حذف فصل"
                  aria-label={`حذف فصل ${cIdx + 1}`}
                  className={`inline-flex h-8 w-8 items-center justify-center rounded-lg opacity-65 transition hover:opacity-100 ${hoverBtnClass}`}
                  style={{ color: themeStyle.text }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => addChapter(pages.length ? Math.max(1, pages[0].pageNumber) : 1)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${hoverBtnClass}`}
              style={{ borderColor: themeStyle.border, color: themeStyle.text }}
            >
              <BookPlus className="h-3.5 w-3.5" />
              <span>افزودن فصل</span>
            </button>
          </div>
        </div>
      </details>

      {/* Pages */}
      <div className="space-y-8">
        {pages.map((page, index) => {
          const parity = checkParagraphParity(page.english, page.farsi)
          const startingChapter = chapters.find((ch) => ch.startPage === page.pageNumber)
          const enParas = splitParagraphs(page.english)
          const faParas = splitParagraphs(page.farsi)
          const pairCount = Math.max(enParas.length, faParas.length, 1)

          const renderFullBlock = (lang: 'english' | 'farsi', isSecondary: boolean) => (
            <div
              className={isSecondary ? 'mt-3 transition-colors' : ''}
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
                    ? 'متن انگلیسی صفحه را اینجا بنویسید...'
                    : 'ترجمه روان و دقیق فارسی را اینجا بنویسید...'
                }
                ariaLabel={`${lang === 'english' ? 'متن انگلیسی' : 'ترجمه فارسی'} صفحه ${page.pageNumber}`}
                className="w-full rounded-lg border border-transparent px-2.5 py-2 outline-none transition-colors hover:border-current/15 focus:border-current/25"
                style={{
                  color: themeStyle.text,
                  opacity: isSecondary ? 0.88 : 1,
                  fontSize: isSecondary
                    ? `${Math.round(prefs.fontSize * 0.9)}px`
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
              className="group/page border-b pb-7 transition-colors"
              style={{ borderColor: `color-mix(in srgb, ${themeStyle.border} 80%, transparent)` }}
            >
              {startingChapter && (
                <div className="mb-3 text-sm font-bold" style={{ color: themeStyle.accent }}>
                  {startingChapter.titleFa || startingChapter.title}
                </div>
              )}

              {/* Page Meta & Actions Header */}
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-[11px]" style={{ color: themeStyle.muted }}>
                  <span className="font-bold bz-tabular" style={{ color: themeStyle.text }}>
                    صفحه {formatFaNumber(page.pageNumber)}
                  </span>
                  <span>·</span>
                  <select
                    value={page.type || 'text'}
                    onChange={(e) => updatePage(index, { type: e.target.value })}
                    aria-label={`نوع صفحه ${page.pageNumber}`}
                    className="rounded-md border px-1.5 py-0.5 text-[11px] font-medium"
                    style={{
                      borderColor: themeStyle.border,
                      background: themeStyle.bg,
                      color: themeStyle.text,
                    }}
                  >
                    {PAGE_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <span
                    className={`bz-tabular rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      parity.isMissingTranslation
                        ? 'bg-black/5 dark:bg-white/10'
                        : parity.isMatched
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                    }`}
                  >
                    {parity.isMissingTranslation
                      ? 'بدون ترجمه'
                      : parity.isMatched
                        ? `${formatFaNumber(parity.englishCount)} پاراگراف هم‌تراز`
                        : `${formatFaNumber(parity.englishCount)} EN / ${formatFaNumber(parity.farsiCount)} FA — ناهم‌تراز`}
                  </span>
                </div>

                <div className="flex items-center gap-0.5 opacity-80 transition-opacity group-hover/page:opacity-100">
                  <button
                    type="button"
                    disabled={index === 0}
                    onClick={() => movePage(index, index - 1)}
                    title="انتقال به بالا"
                    aria-label={`انتقال صفحه ${page.pageNumber} به بالا`}
                    className={`inline-flex h-7 w-7 items-center justify-center rounded-md opacity-75 transition hover:opacity-100 disabled:opacity-25 ${hoverBtnClass}`}
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={index === pages.length - 1}
                    onClick={() => movePage(index, index + 1)}
                    title="انتقال به پایین"
                    aria-label={`انتقال صفحه ${page.pageNumber} به پایین`}
                    className={`inline-flex h-7 w-7 items-center justify-center rounded-md opacity-75 transition hover:opacity-100 disabled:opacity-25 ${hoverBtnClass}`}
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSplitClick(index)}
                    title="تقسیم صفحه در محل مکان‌نما"
                    aria-label={`تقسیم صفحه ${page.pageNumber}`}
                    className={`inline-flex h-7 w-7 items-center justify-center rounded-md opacity-75 transition hover:opacity-100 ${hoverBtnClass}`}
                  >
                    <Scissors className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => duplicatePage(index)}
                    title="تکثیر صفحه"
                    aria-label={`تکثیر صفحه ${page.pageNumber}`}
                    className={`inline-flex h-7 w-7 items-center justify-center rounded-md opacity-75 transition hover:opacity-100 ${hoverBtnClass}`}
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => addPageAfter(index)}
                    title="افزودن صفحه بعدی"
                    aria-label={`افزودن صفحه پس از صفحه ${page.pageNumber}`}
                    className={`inline-flex h-7 w-7 items-center justify-center rounded-md opacity-75 transition hover:opacity-100 ${hoverBtnClass}`}
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={pages.length <= 1}
                    onClick={() => deletePage(index)}
                    title="حذف صفحه"
                    aria-label={`حذف صفحه ${page.pageNumber}`}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md text-red-600 opacity-80 transition hover:bg-red-500/15 hover:opacity-100 disabled:opacity-25 dark:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {layoutMode === 'paired' ? (
                /* ─── Paired Paragraph-by-Paragraph Editing ─── */
                <div className="space-y-3">
                  {Array.from({ length: pairCount }, (_, pIdx) => {
                    const enText = enParas[pIdx] ?? ''
                    const faText = faParas[pIdx] ?? ''
                    const enMissing = !enText.trim() && faText.trim().length > 0
                    const faMissing = enText.trim().length > 0 && !faText.trim()

                    const pairCardBorder =
                      enMissing || faMissing
                        ? 'hsl(32 80% 50% / 0.5)'
                        : `color-mix(in srgb, ${themeStyle.border} 90%, transparent)`

                    const enEditor = (
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider">
                          <span style={{ color: themeStyle.muted }}>EN</span>
                          {enMissing && (
                            <span className="text-amber-700 dark:text-amber-400">
                              متن انگلیسی خالی
                            </span>
                          )}
                        </div>
                        <WysiwygEditableBlock
                          value={enText}
                          syncVersion={syncVersion}
                          onChange={(val) => updateParagraphPair(index, pIdx, 'english', val)}
                          onFocusElement={(el) => {
                            activeFieldRef.current = { pageIndex: index, lang: 'english', el }
                            registerActiveField(index, 'english', el)
                          }}
                          onShortcutFormat={(kind) => applyFormat(kind)}
                          onShortcutSave={() => void saveNow()}
                          onShortcutUndo={undo}
                          onShortcutRedo={redo}
                          dir="ltr"
                          accent={themeStyle.accent}
                          placeholder={`پاراگراف ${formatFaNumber(pIdx + 1)} انگلیسی...`}
                          ariaLabel={`صفحه ${page.pageNumber} پاراگراف ${pIdx + 1} انگلیسی`}
                          className="w-full rounded-lg border border-transparent px-2.5 py-2 outline-none transition-colors hover:border-current/15 focus:border-current/30"
                          style={{
                            color: themeStyle.text,
                            background: `color-mix(in srgb, ${themeStyle.text} 2.5%, transparent)`,
                            fontSize: `${Math.max(13, prefs.fontSize - 1)}px`,
                            lineHeight: prefs.lineHeight,
                            letterSpacing: `${prefs.letterSpacing}em`,
                          }}
                        />
                      </div>
                    )

                    const faEditor = (
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center justify-between text-[10px] font-bold">
                          <span style={{ color: themeStyle.muted }}>FA</span>
                          {faMissing && (
                            <span className="text-amber-700 dark:text-amber-400">
                              ترجمه خالی
                            </span>
                          )}
                        </div>
                        <WysiwygEditableBlock
                          value={faText}
                          syncVersion={syncVersion}
                          onChange={(val) => updateParagraphPair(index, pIdx, 'farsi', val)}
                          onFocusElement={(el) => {
                            activeFieldRef.current = { pageIndex: index, lang: 'farsi', el }
                            registerActiveField(index, 'farsi', el)
                          }}
                          onShortcutFormat={(kind) => applyFormat(kind)}
                          onShortcutSave={() => void saveNow()}
                          onShortcutUndo={undo}
                          onShortcutRedo={redo}
                          dir="rtl"
                          accent={themeStyle.accent}
                          placeholder={`ترجمه پاراگراف ${formatFaNumber(pIdx + 1)} فارسی...`}
                          ariaLabel={`صفحه ${page.pageNumber} پاراگراف ${pIdx + 1} فارسی`}
                          className="w-full rounded-lg border border-transparent px-2.5 py-2 outline-none transition-colors hover:border-current/15 focus:border-current/30"
                          style={{
                            color: themeStyle.text,
                            background: `color-mix(in srgb, ${themeStyle.accent} 6%, transparent)`,
                            fontSize: `${Math.max(13, prefs.fontSize - 1)}px`,
                            lineHeight: prefs.lineHeight,
                            letterSpacing: `${prefs.letterSpacing}em`,
                          }}
                        />
                      </div>
                    )

                    return (
                      <div
                        key={`p-${index}-${pIdx}`}
                        className="group/pair rounded-xl border p-3 transition-colors"
                        style={{
                          borderColor: pairCardBorder,
                          background: `color-mix(in srgb, ${themeStyle.text} 2%, ${themeStyle.bg})`,
                        }}
                      >
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <span
                            className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold bz-tabular"
                            style={{
                              background: `color-mix(in srgb, ${themeStyle.accent} 16%, transparent)`,
                              color: themeStyle.accent,
                            }}
                          >
                            پاراگراف {formatFaNumber(pIdx + 1)}
                          </span>

                          <div className="flex items-center gap-0.5 opacity-75 transition-opacity group-hover/pair:opacity-100">
                            <button
                              type="button"
                              disabled={pIdx === 0}
                              onClick={() => movePair(index, pIdx, pIdx - 1)}
                              title="انتقال پاراگراف به بالا"
                              aria-label={`انتقال پاراگراف ${pIdx + 1} به بالا`}
                              className={`inline-flex h-6 w-6 items-center justify-center rounded-md disabled:opacity-25 ${hoverBtnClass}`}
                            >
                              <ArrowUp className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              disabled={pIdx === pairCount - 1}
                              onClick={() => movePair(index, pIdx, pIdx + 1)}
                              title="انتقال پاراگراف به پایین"
                              aria-label={`انتقال پاراگراف ${pIdx + 1} به پایین`}
                              className={`inline-flex h-6 w-6 items-center justify-center rounded-md disabled:opacity-25 ${hoverBtnClass}`}
                            >
                              <ArrowDown className="h-3 w-3" />
                            </button>
                            {pIdx < pairCount - 1 && (
                              <button
                                type="button"
                                onClick={() => mergePairWithNext(index, pIdx)}
                                title="ادغام با پاراگراف بعدی"
                                aria-label={`ادغام پاراگراف ${pIdx + 1} با بعدی`}
                                className={`inline-flex h-6 w-6 items-center justify-center rounded-md ${hoverBtnClass}`}
                              >
                                <Merge className="h-3 w-3" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => insertPairAfter(index, pIdx)}
                              title="افزودن جفت پاراگراف جدید در زیر"
                              aria-label={`افزودن پاراگراف پس از ${pIdx + 1}`}
                              className={`inline-flex h-6 w-6 items-center justify-center rounded-md ${hoverBtnClass}`}
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              disabled={pairCount <= 1}
                              onClick={() => deletePair(index, pIdx)}
                              title="حذف این پاراگراف"
                              aria-label={`حذف پاراگراف ${pIdx + 1}`}
                              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-red-600 hover:bg-red-500/15 disabled:opacity-25 dark:text-red-400"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>

                        {showBoth ? (
                          <div className="grid gap-3 md:grid-cols-2">
                            {englishFirst ? (
                              <>
                                {enEditor}
                                {faEditor}
                              </>
                            ) : (
                              <>
                                {faEditor}
                                {enEditor}
                              </>
                            )}
                          </div>
                        ) : englishFirst ? (
                          enEditor
                        ) : (
                          faEditor
                        )}
                      </div>
                    )
                  })}

                  <button
                    type="button"
                    onClick={() => insertPairAfter(index, pairCount - 1)}
                    className={`inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed py-2 text-xs font-semibold transition-colors ${hoverBtnClass}`}
                    style={{ borderColor: themeStyle.border, color: themeStyle.muted }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>افزودن پاراگراف جدید به صفحه {formatFaNumber(page.pageNumber)}</span>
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

              {/* Structured Blocks & In-Place OCR Translation Editor */}
              <ReaderAdminBlocksEditor
                pageNumber={page.pageNumber}
                meta={page.meta}
                bookTitle={title}
                bookLevel={level}
                themeStyle={themeStyle}
                onChangeMeta={(nextMeta) => updatePage(index, { meta: nextMeta })}
              />
            </section>
          )
        })}

        {pages.length === 0 && (
          <div
            className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed py-12 text-center"
            style={{ borderColor: themeStyle.border }}
          >
            <p className="text-sm font-semibold">هنوز صفحه‌ای در این کتاب وجود ندارد.</p>
            <button
              type="button"
              onClick={() => addPageAfter(-1)}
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
