'use client'

import React, { useEffect, useRef } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Bold,
  BookMarked,
  Check,
  Copy,
  Heading2,
  Highlighter,
  Italic,
  Plus,
  Quote,
  Redo2,
  Scissors,
  Trash2,
  Undo2,
  AlertCircle,
  BookPlus,
  Save,
  X,
} from 'lucide-react'
import { useReader } from '@/components/reader/reader-context'
import { useReaderAdmin } from '@/components/reader/reader-admin-context'
import { ReaderAdminBlocksEditor } from '@/components/reader/reader-admin-blocks-editor'
import { checkParagraphParity, formatFaNumber, getCefrLabelFa, type InlineFormatKind } from '@/lib/admin-helpers'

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

function AutoResizeTextarea({
  value,
  onChange,
  onFocus,
  dir,
  placeholder,
  className,
  style,
  inputRef,
  ariaLabel,
}: {
  value: string
  onChange: (val: string) => void
  onFocus: () => void
  dir: 'ltr' | 'rtl'
  placeholder: string
  className?: string
  style?: React.CSSProperties
  inputRef: (el: HTMLTextAreaElement | null) => void
  ariaLabel: string
}) {
  const localRef = useRef<HTMLTextAreaElement | null>(null)

  useEffect(() => {
    const el = localRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.max(84, el.scrollHeight)}px`
  }, [value])

  return (
    <textarea
      ref={(el) => {
        localRef.current = el
        inputRef(el)
      }}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onFocus={onFocus}
      dir={dir}
      placeholder={placeholder}
      aria-label={ariaLabel}
      className={className}
      style={style}
      rows={3}
    />
  )
}

export function ReaderAdminEditor() {
  const { prefs, themeStyle, columnMaxWidth, marginStyle, fontFamilyCss } = useReader()
  const admin = useReaderAdmin()
  const activeFieldRef = useRef<{ pageIndex: number; lang: 'english' | 'farsi'; el: HTMLTextAreaElement } | null>(null)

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

  const formatButtons: Array<{ kind: InlineFormatKind; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { kind: 'bold', label: 'ضخیم', icon: Bold },
    { kind: 'italic', label: 'مورب', icon: Italic },
    { kind: 'heading', label: 'تیتر', icon: Heading2 },
    { kind: 'quote', label: 'نقل‌قول', icon: Quote },
    { kind: 'highlight', label: 'برجسته', icon: Highlighter },
    { kind: 'vocab', label: 'واژه کلیدی', icon: BookMarked },
  ]

  const matchedCount = pages.filter((p) => checkParagraphParity(p.english, p.farsi).isMatched).length
  const translatedCount = pages.filter((p) => (p.farsi || '').trim().length > 0).length

  const handleSplitClick = (index: number) => {
    const active = activeFieldRef.current
    if (active && active.pageIndex === index && active.el) {
      splitPageAt(index, active.lang, active.el.selectionStart ?? active.el.value.length)
      return
    }
    const page = pages[index]
    splitPageAt(index, 'english', Math.floor((page?.english?.length || 0) / 2))
  }

  return (
    <div
      className="mx-auto w-full pb-28 transition-[max-width,padding] duration-200"
      style={{
        maxWidth: showBoth ? '68rem' : columnMaxWidth || '48rem',
        paddingLeft: marginStyle?.paddingX || '1.25rem',
        paddingRight: marginStyle?.paddingX || '1.25rem',
        fontFamily: fontFamilyCss,
      }}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      {/* Inline Sticky Formatting Toolbar — native to the Reader's exact theme */}
      <div
        className="sticky top-2 z-20 mb-6 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 shadow-sm backdrop-blur-md"
        style={{
          background: `color-mix(in srgb, ${themeStyle.bg} 92%, transparent)`,
          borderColor: themeStyle.border,
          color: themeStyle.text,
        }}
      >
        <div className="flex flex-wrap items-center gap-1" role="toolbar" aria-label="ابزارهای قالب‌بندی متن">
          {formatButtons.map((btn) => {
            const Icon = btn.icon
            return (
              <button
                key={btn.kind}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applyFormat(btn.kind)}
                title={btn.label}
                aria-label={btn.label}
                className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium transition-colors hover:bg-black/8 dark:hover:bg-white/10"
                style={{ color: themeStyle.text }}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">{btn.label}</span>
              </button>
            )
          })}

          <span
            aria-hidden="true"
            className="mx-1 h-4 w-px opacity-25"
            style={{ background: themeStyle.text }}
          />

          <button
            type="button"
            onClick={undo}
            disabled={!canUndo}
            title="واگرد"
            aria-label="واگرد"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-black/8 disabled:opacity-35"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={!canRedo}
            title="بازگردانی"
            aria-label="بازگردانی"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-black/8 disabled:opacity-35"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="bz-tabular" style={{ color: themeStyle.muted }}>
            {formatFaNumber(pages.length)} صفحه · {formatFaNumber(translatedCount)} ترجمه‌شده ·{' '}
            {formatFaNumber(matchedCount)} هم‌تراز
          </span>

          <button
            type="button"
            onClick={() => addPageAfter(pages.length - 1)}
            className="inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors hover:bg-black/5"
            style={{ borderColor: themeStyle.border, color: themeStyle.text }}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>صفحه جدید</span>
          </button>

          <button
            type="button"
            onClick={() => void saveNow()}
            disabled={isSaving || !isDirty}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-opacity disabled:opacity-45"
            style={{ background: themeStyle.accent, color: '#fdfaf3' }}
          >
            <Save className="h-3.5 w-3.5" />
            <span>{isSaving ? 'در حال ذخیره...' : isDirty ? 'ذخیره تغییرات' : 'ذخیره شده'}</span>
          </button>
        </div>
      </div>

      {/* Save Feedback */}
      {saveMessage && (
        <div
          role="status"
          className="mb-5 flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium"
          style={{
            borderColor: saveMessage.type === 'success' ? 'hsl(145 45% 42% / 0.4)' : 'hsl(4 70% 50% / 0.4)',
            background: saveMessage.type === 'success' ? 'hsl(145 35% 42% / 0.12)' : 'hsl(4 70% 50% / 0.12)',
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

      {/* Compact Book Header Fields */}
      <div
        className="mb-6 flex flex-wrap items-end gap-3 rounded-xl border p-4"
        style={{
          borderColor: themeStyle.border,
          background: `color-mix(in srgb, ${themeStyle.text} 3%, ${themeStyle.bg})`,
        }}
      >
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

      {/* Chapters Overview (compact inline editor) */}
      <details
        className="mb-6 rounded-xl border"
        style={{
          borderColor: themeStyle.border,
          background: `color-mix(in srgb, ${themeStyle.text} 2.5%, ${themeStyle.bg})`,
        }}
      >
        <summary
          className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-xs font-semibold"
          style={{ color: themeStyle.text }}
        >
          <span>مدیریت فصل‌ها ({formatFaNumber(chapters.length)})</span>
          <span className="text-[11px] font-normal" style={{ color: themeStyle.muted }}>
            کلیک برای باز و بسته کردن
          </span>
        </summary>
        <div className="space-y-2 border-t px-4 py-3" style={{ borderColor: themeStyle.border }}>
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
      </details>

      {/* Pages Editor — sits right in the Reader's exact flow */}
      <div className="space-y-6">
        {pages.map((page, index) => {
          const parity = checkParagraphParity(page.english, page.farsi)
          const startingChapter = chapters.find((ch) => ch.startPage === page.pageNumber)

          const englishEditor = (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[11px]" style={{ color: themeStyle.muted }}>
                <span className="font-semibold">متن اصلی (انگلیسی)</span>
                <span className="bz-tabular">{formatFaNumber(parity.englishCount)} پاراگراف</span>
              </div>
              <AutoResizeTextarea
                value={page.english}
                onChange={(val) => updatePage(index, { english: val })}
                onFocus={() => {
                  const node = activeFieldRef.current?.el
                  if (node) registerActiveField(index, 'english', node)
                }}
                inputRef={(el) => {
                  if (el) {
                    el.onfocus = () => {
                      activeFieldRef.current = { pageIndex: index, lang: 'english', el }
                      registerActiveField(index, 'english', el)
                    }
                  }
                }}
                dir="ltr"
                placeholder="متن انگلیسی صفحه را اینجا وارد کنید..."
                ariaLabel={`متن انگلیسی صفحه ${page.pageNumber}`}
                className="w-full resize-none rounded-xl border bg-transparent p-3.5 leading-relaxed focus:outline-none focus:ring-2"
                style={{
                  borderColor: themeStyle.border,
                  color: themeStyle.text,
                  fontSize: `${Math.max(14, Math.min(22, prefs.fontSize - 1))}px`,
                  lineHeight: prefs.lineHeight,
                }}
              />
            </div>
          )

          const farsiEditor = (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[11px]" style={{ color: themeStyle.muted }}>
                <span className="font-semibold">ترجمه فارسی</span>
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
                  {formatFaNumber(parity.farsiCount)} پاراگراف
                  {!parity.isMatched && !parity.isMissingTranslation
                    ? ' · ناهم‌تراز'
                    : parity.isMissingTranslation
                      ? ' · بدون ترجمه'
                      : ' · هم‌تراز'}
                </span>
              </div>
              <AutoResizeTextarea
                value={page.farsi}
                onChange={(val) => updatePage(index, { farsi: val })}
                onFocus={() => {
                  const node = activeFieldRef.current?.el
                  if (node) registerActiveField(index, 'farsi', node)
                }}
                inputRef={(el) => {
                  if (el) {
                    el.onfocus = () => {
                      activeFieldRef.current = { pageIndex: index, lang: 'farsi', el }
                      registerActiveField(index, 'farsi', el)
                    }
                  }
                }}
                dir="rtl"
                placeholder="ترجمه روان و دقیق فارسی را اینجا بنویسید..."
                ariaLabel={`ترجمه فارسی صفحه ${page.pageNumber}`}
                className="w-full resize-none rounded-xl border bg-transparent p-3.5 leading-relaxed focus:outline-none focus:ring-2"
                style={{
                  borderColor: themeStyle.border,
                  color: themeStyle.text,
                  fontSize: `${Math.max(14, Math.min(22, prefs.fontSize - 1))}px`,
                  lineHeight: prefs.lineHeight,
                }}
              />
            </div>
          )

          return (
            <section
              key={`edit-page-${index}`}
              data-edit-page-index={index}
              className="rounded-2xl border p-4 transition-colors sm:p-5"
              style={{
                borderColor: themeStyle.border,
                background: `color-mix(in srgb, ${themeStyle.text} 1.8%, ${themeStyle.bg})`,
              }}
            >
              {startingChapter && (
                <div
                  className="mb-3 border-b pb-2 text-xs font-bold"
                  style={{ borderColor: themeStyle.border, color: themeStyle.accent }}
                >
                  {startingChapter.titleFa || startingChapter.title}
                </div>
              )}

              {/* Page Header Row */}
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 text-xs">
                  <span className="font-bold bz-tabular" style={{ color: themeStyle.text }}>
                    صفحه {formatFaNumber(page.pageNumber)}
                  </span>
                  <span style={{ color: themeStyle.muted }}>·</span>
                  <select
                    value={page.type || 'text'}
                    onChange={(e) => updatePage(index, { type: e.target.value })}
                    aria-label={`نوع صفحه ${page.pageNumber}`}
                    className="rounded-md border px-2 py-0.5 text-[11px] font-medium"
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
                </div>

                {/* Page Action Strip */}
                <div className="flex items-center gap-0.5">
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

              {/* Content Editors — side-by-side when bilingual subtitles are enabled */}
              {showBoth ? (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  {englishFirst ? (
                    <>
                      {englishEditor}
                      {farsiEditor}
                    </>
                  ) : (
                    <>
                      {farsiEditor}
                      {englishEditor}
                    </>
                  )}
                </div>
              ) : englishFirst ? (
                englishEditor
              ) : (
                farsiEditor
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
