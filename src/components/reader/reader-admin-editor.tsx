'use client'

import React, { useRef } from 'react'
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Bold,
  BookMarked,
  BookPlus,
  Check,
  Copy,
  Heading2,
  Highlighter,
  Italic,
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
 * - Formatting & save actions live inside the SAME top ReaderToolbar (no duplicate bar).
 * - When translation (`showSubtitles`) is ON, Primary and Secondary languages stack
 *   VERTICALLY (زیر هم) in the exact same typography and cadence as Read Mode.
 * - Live contentEditable rendering hides raw markdown tokens (`**`, `*`, `==`, `[[`).
 */
export function ReaderAdminEditor() {
  const { prefs, themeStyle, columnMaxWidth, marginStyle, fontFamilyCss } = useReader()
  const admin = useReaderAdmin()
  const activeFieldRef = useRef<{ pageIndex: number; lang: 'english' | 'farsi'; el: HTMLElement } | null>(null)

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

  const matchedCount = pages.filter((p) => checkParagraphParity(p.english, p.farsi).isMatched).length
  const translatedCount = pages.filter((p) => (p.farsi || '').trim().length > 0).length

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
        maxWidth: columnMaxWidth || '48rem',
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
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg hover:bg-black/8"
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
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg disabled:opacity-35"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={!canRedo}
            aria-label="بازگردانی"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg disabled:opacity-35"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => void saveNow()}
          disabled={isSaving || !isDirty}
          className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold disabled:opacity-45"
          style={{ background: themeStyle.accent, color: '#fdfaf3' }}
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

      {/* Subtle collapsible metadata & chapters bar */}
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
            {formatFaNumber(pages.length)} صفحه · {formatFaNumber(translatedCount)} ترجمه‌شده ·{' '}
            {formatFaNumber(matchedCount)} هم‌تراز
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
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg opacity-65 transition-opacity hover:opacity-100"
                  style={{ color: themeStyle.text }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => addChapter(pages.length ? Math.max(1, pages[0].pageNumber) : 1)}
              className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-black/5"
              style={{ borderColor: themeStyle.border, color: themeStyle.text }}
            >
              <BookPlus className="h-3.5 w-3.5" />
              <span>افزودن فصل</span>
            </button>
          </div>
        </div>
      </details>

      {/* Pages — true inline WYSIWYG flow matching Read Mode EXACTLY */}
      <div className="space-y-8">
        {pages.map((page, index) => {
          const parity = checkParagraphParity(page.english, page.farsi)
          const startingChapter = chapters.find((ch) => ch.startPage === page.pageNumber)

          const englishBlock = (isSecondary: boolean) => (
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
                value={page.english}
                syncVersion={syncVersion}
                onChange={(val) => updatePage(index, { english: val })}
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
                placeholder="متن انگلیسی صفحه را اینجا بنویسید..."
                ariaLabel={`متن انگلیسی صفحه ${page.pageNumber}`}
                className="w-full rounded-lg border border-transparent px-2.5 py-2 outline-none transition-colors hover:border-current/10 focus:border-current/20"
                style={{
                  color: themeStyle.text,
                  opacity: isSecondary ? 0.85 : 1,
                  fontSize: isSecondary ? `${Math.round(prefs.fontSize * 0.88)}px` : `${prefs.fontSize}px`,
                  lineHeight: prefs.lineHeight,
                  letterSpacing: `${prefs.letterSpacing}em`,
                }}
              />
            </div>
          )

          const farsiBlock = (isSecondary: boolean) => (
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
                value={page.farsi}
                syncVersion={syncVersion}
                onChange={(val) => updatePage(index, { farsi: val })}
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
                placeholder="ترجمه روان و دقیق فارسی را اینجا بنویسید..."
                ariaLabel={`ترجمه فارسی صفحه ${page.pageNumber}`}
                className="w-full rounded-lg border border-transparent px-2.5 py-2 outline-none transition-colors hover:border-current/10 focus:border-current/20"
                style={{
                  color: themeStyle.text,
                  opacity: isSecondary ? 0.84 : 1,
                  fontSize: isSecondary ? `${Math.round(prefs.fontSize * 0.88)}px` : `${prefs.fontSize}px`,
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
              style={{ borderColor: `color-mix(in srgb, ${themeStyle.border} 75%, transparent)` }}
            >
              {startingChapter && (
                <div
                  className="mb-3 text-sm font-bold"
                  style={{ color: themeStyle.accent }}
                >
                  {startingChapter.titleFa || startingChapter.title}
                </div>
              )}

              {/* Minimal Page Meta & Actions Header */}
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[11px]" style={{ color: themeStyle.muted }}>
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
                    className="bz-tabular font-medium"
                    style={{
                      color: parity.isMissingTranslation
                        ? themeStyle.muted
                        : parity.isMatched
                          ? 'hsl(145 45% 36%)'
                          : 'hsl(32 75% 42%)',
                    }}
                  >
                    {parity.isMissingTranslation
                      ? 'بدون ترجمه'
                      : parity.isMatched
                        ? `${formatFaNumber(parity.englishCount)} پاراگراف هم‌تراز`
                        : `${formatFaNumber(parity.englishCount)} EN / ${formatFaNumber(parity.farsiCount)} FA`}
                  </span>
                </div>

                <div className="flex items-center gap-0.5 opacity-75 transition-opacity group-hover/page:opacity-100">
                  <button
                    type="button"
                    disabled={index === 0}
                    onClick={() => movePage(index, index - 1)}
                    title="انتقال به بالا"
                    aria-label={`انتقال صفحه ${page.pageNumber} به بالا`}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md opacity-70 transition hover:bg-black/8 hover:opacity-100 disabled:opacity-25"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={index === pages.length - 1}
                    onClick={() => movePage(index, index + 1)}
                    title="انتقال به پایین"
                    aria-label={`انتقال صفحه ${page.pageNumber} به پایین`}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md opacity-70 transition hover:bg-black/8 hover:opacity-100 disabled:opacity-25"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSplitClick(index)}
                    title="تقسیم صفحه در محل مکان‌نما"
                    aria-label={`تقسیم صفحه ${page.pageNumber}`}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md opacity-70 transition hover:bg-black/8 hover:opacity-100"
                  >
                    <Scissors className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => duplicatePage(index)}
                    title="تکثیر صفحه"
                    aria-label={`تکثیر صفحه ${page.pageNumber}`}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md opacity-70 transition hover:bg-black/8 hover:opacity-100"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => addPageAfter(index)}
                    title="افزودن صفحه بعدی"
                    aria-label={`افزودن صفحه پس از صفحه ${page.pageNumber}`}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md opacity-70 transition hover:bg-black/8 hover:opacity-100"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={pages.length <= 1}
                    onClick={() => deletePage(index)}
                    title="حذف صفحه"
                    aria-label={`حذف صفحه ${page.pageNumber}`}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md text-red-600/80 opacity-75 transition hover:bg-red-500/10 hover:opacity-100 disabled:opacity-25 dark:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Stacked Vertical Layout — identical to Read Mode (NO side-by-side 2-column grid!) */}
              <div>
                {englishFirst ? (
                  <>
                    {englishBlock(false)}
                    {showBoth && farsiBlock(true)}
                  </>
                ) : (
                  <>
                    {farsiBlock(false)}
                    {showBoth && englishBlock(true)}
                  </>
                )}
              </div>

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
              style={{ background: themeStyle.accent, color: '#fdfaf3' }}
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
