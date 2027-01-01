'use client';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHandle,
  DrawerTitle,
} from '@/components/ui/drawer';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { useIsMobile } from '@/hooks/use-mobile';
import {
  ChevronDown,
  Copy,
  Download,
  FileText,
  Highlighter,
  Palette,
  Pencil,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { chapterSegments, currentChapterIndex } from '@/components/reader/chapter-utils';
import {
  isPersianText,
  normalizeBilingualQuote,
  readerBookToListItem,
  resolveBilingualCounterpart,
  resolveBookTitle,
} from '@/lib/reader/bilingual-pair';
import { buildQuoteDraftPayload } from '@/lib/reader/quote-draft';
import type { Highlight, ReaderBook, ReaderTheme } from '@/lib/reader/types';
import { cn } from '@/lib/utils';
import {
  HIGHLIGHT_COLORS,
  HIGHLIGHT_LABELS,
  THEME_STYLES,
  toPersianDigits,
} from '@/lib/reader/types';
import { QuoteStudioModal } from '@/components/quotes/quote-studio-modal';

interface HighlightsPanelProps {
  highlights: Highlight[];
  currentPage: number;
  theme: ReaderTheme;
  book?: ReaderBook;
  bookTitle?: string;
  bookAuthor?: string;
  bookSlug?: string;
  /** ID of the highlight whose inline note editor is open (or null). */
  editingHighlightId: string | null;
  /** Open the inline note editor for a highlight. */
  onEditNote: (id: string | null) => void;
  /** Persist a (possibly empty) note on a highlight. */
  onSaveNote: (id: string, note: string) => void;
  /** Change color of an existing highlight. */
  onUpdateColor?: (id: string, color: Highlight['color']) => void;
  /** Manually adjust extracted counterpart quote text. */
  onUpdateSpans?: (id: string, patch: { enText?: string; faText?: string }) => void;
  open: boolean;
  onClose: () => void;
  onDelete: (id: string) => void;
  onClearAll: () => void;
  onCopy: (text: string) => void;
  onJumpToPage: (page: number, highlightId?: string) => void;
  /** Real printed page number per paragraph index (DB pageNumber). */
  pageNumbers?: number[];
}

const COLOR_FILTERS: Highlight['color'][] = ['yellow', 'orange', 'gold', 'green', 'pink', 'blue'];

export function HighlightsPanel({
  highlights,
  currentPage,
  theme,
  book,
  bookTitle,
  bookAuthor,
  bookSlug,
  editingHighlightId,
  onEditNote,
  onSaveNote,
  onUpdateColor,
  onUpdateSpans,
  open,
  onClose,
  onDelete,
  onClearAll,
  onCopy,
  onJumpToPage,
  pageNumbers,
}: HighlightsPanelProps) {
  const s = THEME_STYLES[theme];
  const isMobile = useIsMobile();
  // Highlight `page` is a paragraph (array) index; the printed page number
  // comes from the book's pages so it matches the reader + DB (pageNumber
  // can start above 1).
  const realPageOf = (idx: number) => pageNumbers?.[idx] ?? idx + 1;
  const [query, setQuery] = useState('');
  const [activeColor, setActiveColor] = useState<Highlight['color'] | null>(null);
  const [draftNote, setDraftNote] = useState('');
  const [draftMirror, setDraftMirror] = useState('');
  const [studioOpen, setStudioOpen] = useState(false);
  const [selectedHighlight, setSelectedHighlight] = useState<Highlight | null>(null);
  const [collapsedChapters, setCollapsedChapters] = useState<Set<string>>(() => new Set());

  const chapters = useMemo(() => (book ? chapterSegments(book) : []), [book]);

  const sorted = useMemo(
    () =>
      [...highlights].sort((a, b) =>
        a.page !== b.page ? a.page - b.page : a.timestamp - b.timestamp,
      ),
    [highlights],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sorted.filter((h) => {
      if (activeColor && h.color !== activeColor) return false;
      if (!q) return true;
      return (
        h.text.toLowerCase().includes(q) ||
        (h.mirrorText ?? '').toLowerCase().includes(q) ||
        (h.note ?? '').toLowerCase().includes(q)
      );
    });
  }, [sorted, query, activeColor]);

  // Organize highlights automatically into Chapter -> Page reading order
  const groupedByChapter = useMemo(() => {
    type PageBucket = { pageIdx: number; pageNumber: number; items: Highlight[] };
    type ChapterBucket = {
      key: string;
      number?: number;
      title?: string;
      titleFa?: string;
      count: number;
      pages: PageBucket[];
      isCurrentChapter: boolean;
    };

    const currentChIdx = chapters.length > 0 ? currentChapterIndex(chapters, currentPage) : -1;
    const chapterMap = new Map<string, ChapterBucket>();
    const chapterOrder: string[] = [];

    for (const h of filtered) {
      const chIdx = chapters.length > 0 ? currentChapterIndex(chapters, h.page) : -1;
      const ch = chIdx >= 0 ? chapters[chIdx] : undefined;
      const key = ch ? ch.id || `${ch.slug}-${chIdx}` : '__pages__';

      let bucket = chapterMap.get(key);
      if (!bucket) {
        bucket = {
          key,
          number: ch ? chIdx + 1 : undefined,
          title: ch?.title,
          titleFa: ch?.titleFa,
          count: 0,
          pages: [],
          isCurrentChapter: chIdx >= 0 && chIdx === currentChIdx,
        };
        chapterMap.set(key, bucket);
        chapterOrder.push(key);
      }
      bucket.count++;

      let pageBucket = bucket.pages[bucket.pages.length - 1];
      if (!pageBucket || pageBucket.pageIdx !== h.page) {
        pageBucket = {
          pageIdx: h.page,
          pageNumber: h.pageNumber ?? pageNumbers?.[h.page] ?? h.page + 1,
          items: [],
        };
        bucket.pages.push(pageBucket);
      }
      pageBucket.items.push(h);
    }

    const result: ChapterBucket[] = [];
    for (const k of chapterOrder) {
      const b = chapterMap.get(k);
      if (b) result.push(b);
    }
    return result;
  }, [filtered, chapters, currentPage, pageNumbers]);

  const toggleChapterGroup = (key: string) => {
    setCollapsedChapters((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleExport = (format: 'text' | 'json') => {
    if (highlights.length === 0) return;
    let blob: Blob;
    let filename: string;
    if (format === 'json') {
      blob = new Blob([JSON.stringify(highlights, null, 2)], {
        type: 'application/json',
      });
      filename = 'highlights.json';
    } else {
      const lines = highlights.map(
        (h) =>
          `• [${HIGHLIGHT_LABELS[h.color]}] صفحه ${realPageOf(h.page)}\n  ${h.text}${
            h.mirrorText ? `\n  ${h.mirrorText}` : ''
          }${h.note ? `\n  یادداشت: ${h.note}` : ''}`,
      );
      blob = new Blob([lines.join('\n\n')], { type: 'text/plain' });
      filename = 'highlights.txt';
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Keep original return removed (wrapped in panelInner below)
  const _startSheet = true;
  void _startSheet;

  const panelInner = (
    <div className="flex min-h-0 flex-1 flex-col">
          {/* Header */}
          <div
            className="flex shrink-0 items-center justify-between border-b px-5 py-4"
            style={{ borderColor: s.border }}
          >
            <div className="flex items-center gap-2">
              <Highlighter className="h-5 w-5" style={{ color: s.accent }} />
              <h2 className="text-lg font-bold" aria-hidden>
                هایلایت‌ها
              </h2>
              <span
                className="rounded-full px-2 py-0.5 text-xs font-bold"
                style={{ background: s.accent + '22', color: s.accent }}
              >
                {toPersianDigits(highlights.length)}
              </span>
            </div>
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="icon"
                className="h-11 w-11"
                onClick={() => handleExport('text')}
                aria-label="صادرات متنی"
                title="صادرات متنی"
                disabled={highlights.length === 0}
              >
                <FileText className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-11 w-11"
                onClick={() => handleExport('json')}
                aria-label="صادرات JSON"
                title="صادرات JSON"
                disabled={highlights.length === 0}
              >
                <Download className="h-4 w-4" />
              </Button>
              <Button variant="ghost" size="icon" onClick={onClose} aria-label="بستن">
                <X className="h-5 w-5" />
              </Button>
            </div>
          </div>

          {/* ---- Search + color filter ---- */}
          <div
            className="flex shrink-0 flex-col gap-2 border-b px-4 py-3"
            style={{ borderColor: s.border }}
          >
            <div className="relative">
              <Search
                className="pointer-events-none absolute start-2.5 top-1/2 h-4 w-4 -translate-y-1/2 opacity-50"
                aria-hidden
              />
              <Input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="جستجو در هایلایت‌ها…"
                className="ps-8"
                aria-label="جستجو در هایلایت‌ها"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActiveColor(null)}
                className="rounded-full px-2 py-1 text-[11px] font-bold transition-colors tap-target"
                style={
                  activeColor === null
                    ? { background: s.accent + '22', color: s.accent }
                    : { color: s.muted }
                }
                aria-pressed={activeColor === null}
              >
                همه
              </button>
              {COLOR_FILTERS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setActiveColor((prev) => (prev === c ? null : c))}
                  className="flex items-center gap-1 rounded-full px-2 py-1 text-[11px] transition-transform hover:scale-105 tap-target"
                  style={{
                    background: activeColor === c ? HIGHLIGHT_COLORS[c] : 'transparent',
                    border: `1px solid ${HIGHLIGHT_COLORS[c]}`,
                  }}
                  aria-pressed={activeColor === c}
                  aria-label={`فیلتر رنگ ${HIGHLIGHT_LABELS[c]}`}
                  title={HIGHLIGHT_LABELS[c]}
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ background: HIGHLIGHT_COLORS[c] }}
                  />
                </button>
              ))}
            </div>
          </div>

          <div
            className="flex-1 space-y-3 overflow-y-auto scroll-warm px-4 py-4 pb-safe"
            style={{ maxHeight: 'calc(100dvh - 16rem)' }}
          >
            {filtered.length === 0 && (
              <div className="py-12 text-center opacity-60">
                <Highlighter className="mx-auto mb-3 h-10 w-10 opacity-50" />
                <p className="text-sm">
                  {highlights.length === 0 ? 'هنوز هایلایتی ثبت نشده.' : 'نتیجه‌ای یافت نشد.'}
                </p>
                <p className="mt-1 text-xs opacity-70">
                  {highlights.length === 0
                    ? 'متنی را انتخاب کنید و رنگ هایلایت را بزنید.'
                    : 'عبارت یا رنگ دیگری را امتحان کنید.'}
                </p>
              </div>
            )}

            {groupedByChapter.map((group) => {
              const hasHeader = Boolean(group.title);
              const isCollapsed = hasHeader && collapsedChapters.has(group.key);
              const chapterVars = {
                '--hl-hover-bg': s.accent + '1c',
                '--hl-hover-border': s.accent + '66',
                borderColor: group.isCurrentChapter ? s.accent : s.border,
                background: group.isCurrentChapter ? s.accent + '16' : s.accent + '0c',
              } as React.CSSProperties;

              return (
                <section key={group.key} className="space-y-2.5">
                  {hasHeader && (
                    <button
                      type="button"
                      onClick={() => toggleChapterGroup(group.key)}
                      aria-expanded={!isCollapsed}
                      className="flex w-full cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-2 text-start transition-[colors,border-color,background-color] duration-150 hover:border-[var(--hl-hover-border)] hover:bg-[var(--hl-hover-bg)]"
                      style={chapterVars}
                    >
                      <span
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[11px] font-bold"
                        style={{
                          background: group.isCurrentChapter ? s.accent : s.accent + '20',
                          color: group.isCurrentChapter ? s.accentFg : s.accent,
                        }}
                      >
                        {group.number !== undefined ? toPersianDigits(group.number) : '•'}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span
                          className="block truncate text-xs font-bold"
                          dir="ltr"
                          lang="en"
                          style={{ color: group.isCurrentChapter ? s.accent : s.text }}
                        >
                          {group.title}
                        </span>
                        {group.titleFa && group.titleFa !== group.title && (
                          <span
                            className="block truncate text-[10px] opacity-75"
                            dir="rtl"
                            style={{ color: s.muted }}
                          >
                            {group.titleFa}
                          </span>
                        )}
                      </span>
                      <span
                        className="shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums"
                        style={{ background: s.accent + '1c', color: s.accent }}
                      >
                        {toPersianDigits(group.count)}
                      </span>
                      <ChevronDown
                        className={cn(
                          'h-3.5 w-3.5 shrink-0 transition-transform duration-200',
                          !isCollapsed && 'rotate-180',
                        )}
                        style={{ color: s.muted }}
                      />
                    </button>
                  )}

                  {!isCollapsed && (
                    <div
                      className={cn('space-y-3', hasHeader && 'ms-2 border-s-2 ps-2.5')}
                      style={
                        hasHeader
                          ? { borderColor: group.isCurrentChapter ? s.accent + '55' : s.border }
                          : undefined
                      }
                    >
                      {group.pages.map((pb) => {
                        const isCurrentPg = pb.pageIdx === currentPage;
                        return (
                          <div key={pb.pageIdx} className="space-y-1.5">
                            {/* Page sub-header */}
                            <div className="flex items-center justify-between px-1">
                              <span
                                className="inline-flex items-center gap-1.5 text-[11px] font-bold tabular-nums"
                                style={{ color: isCurrentPg ? s.accent : s.muted }}
                              >
                                <span
                                  className="h-1.5 w-1.5 rounded-full"
                                  style={{ background: isCurrentPg ? s.accent : s.border }}
                                />
                                صفحه {toPersianDigits(pb.pageNumber)}
                              </span>
                              <span
                                className="text-[10px] opacity-60 tabular-nums"
                                style={{ color: s.muted }}
                              >
                                {toPersianDigits(pb.items.length)} مورد
                              </span>
                            </div>

                            {pb.items.map((h) => {
                              const isEditing = editingHighlightId === h.id;
                              const cardVars = {
                                '--hl-card-hover-bg': s.accent + '14',
                                '--hl-card-hover-border': s.accent + '66',
                                borderColor: isCurrentPg ? s.accent + '55' : s.border,
                                background: isCurrentPg ? s.accent + '0f' : 'transparent',
                              } as React.CSSProperties;

                              const hlHex = HIGHLIGHT_COLORS[h.color];
                              return (
                                <div
                                  key={h.id}
                                  className="rounded-xl border border-s-[3.5px] p-3 shadow-xs transition-all duration-150 hover:border-[var(--hl-card-hover-border)]"
                                  style={{
                                    ...cardVars,
                                    borderInlineStartColor: hlHex,
                                    background: `${hlHex}14`,
                                  }}
                                >
                                  <div className="mb-2 flex items-center justify-between gap-2">
                                    <span
                                      className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold"
                                      style={{
                                        background: `${hlHex}33`,
                                        color: s.text,
                                      }}
                                    >
                                      <span
                                        className="h-2 w-2 rounded-full"
                                        style={{ background: hlHex }}
                                      />
                                      {HIGHLIGHT_LABELS[h.color]}
                                      {h.isCustomAdjusted && (
                                        <span className="text-[10px] opacity-70">• اصلاح‌شده</span>
                                      )}
                                    </span>
                                    <div className="flex items-center gap-1">
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-8 w-8 rounded-lg opacity-75 hover:opacity-100"
                                        style={{ color: s.text }}
                                        onClick={() => {
                                          if (isEditing) {
                                            onSaveNote(h.id, draftNote);
                                            if (onUpdateSpans && draftMirror.trim()) {
                                              const isFaSrc =
                                                h.sourceLang === 'fa' || isPersianText(h.text);
                                              onUpdateSpans(
                                                h.id,
                                                isFaSrc
                                                  ? { enText: draftMirror.trim() }
                                                  : { faText: draftMirror.trim() },
                                              );
                                            }
                                            onEditNote(null);
                                          } else {
                                            setDraftNote(h.note ?? '');
                                            const existingMirror =
                                              h.sourceLang === 'fa'
                                                ? (h.enText ?? h.mirrorText ?? '')
                                                : (h.faText ?? h.mirrorText ?? '');
                                            setDraftMirror(existingMirror);
                                            onEditNote(h.id);
                                          }
                                        }}
                                        aria-label={isEditing ? 'ذخیره یادداشت' : 'افزودن یادداشت'}
                                        title={isEditing ? 'ذخیره یادداشت' : 'یادداشت'}
                                      >
                                        <Pencil className="h-3.5 w-3.5" />
                                      </Button>
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-8 w-8 rounded-lg opacity-80 hover:opacity-100"
                                        style={{ color: s.accent }}
                                        onClick={() => {
                                          setSelectedHighlight(h);
                                          setStudioOpen(true);
                                        }}
                                        aria-label="ساخت کارت استوری"
                                        title="ساخت کارت استوری"
                                      >
                                        <Palette className="h-3.5 w-3.5" />
                                      </Button>
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-8 w-8 rounded-lg opacity-75 hover:opacity-100"
                                        style={{ color: s.text }}
                                        onClick={() => onCopy(h.text)}
                                        aria-label="کپی"
                                      >
                                        <Copy className="h-3.5 w-3.5" />
                                      </Button>
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-8 w-8 rounded-lg text-red-500 opacity-80 hover:text-red-600 hover:opacity-100"
                                        onClick={() => onDelete(h.id)}
                                        aria-label="حذف"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </Button>
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => onJumpToPage(h.page, h.id)}
                                    className="block w-full cursor-pointer rounded-lg p-1 text-start transition-opacity hover:opacity-85"
                                    aria-label="پرش به این هایلایت در متن"
                                  >
                                    <span
                                      className={cn(
                                        'line-clamp-3 block rounded-md px-2 py-1 text-sm font-medium leading-relaxed',
                                        isPersianText(
                                          h.enText && h.sourceLang === 'en' ? h.enText : h.text,
                                        )
                                          ? 'text-right'
                                          : 'text-left',
                                      )}
                                      style={{ background: `${hlHex}38` }}
                                      dir={
                                        isPersianText(
                                          h.enText && h.sourceLang === 'en' ? h.enText : h.text,
                                        )
                                          ? 'rtl'
                                          : 'ltr'
                                      }
                                    >
                                      {h.sourceLang === 'en' && h.enText
                                        ? h.enText
                                        : h.sourceLang === 'fa' && h.faText
                                          ? h.faText
                                          : h.text}
                                    </span>
                                    {/* Counterpart phrase(s) — subtle tinted translation below */}
                                    {(h.sourceLang === 'fa'
                                      ? h.enText || h.mirrorText
                                      : h.faText || h.mirrorText) && (
                                      <span
                                        className={cn(
                                          'mt-1.5 line-clamp-3 block px-2 text-xs leading-relaxed opacity-80',
                                          isPersianText(
                                            (h.sourceLang === 'fa' ? h.enText : h.faText) ||
                                              h.mirrorText ||
                                              '',
                                          )
                                            ? 'text-right'
                                            : 'text-left',
                                        )}
                                        dir={
                                          isPersianText(
                                            (h.sourceLang === 'fa' ? h.enText : h.faText) ||
                                              h.mirrorText ||
                                              '',
                                          )
                                            ? 'rtl'
                                            : 'ltr'
                                        }
                                      >
                                        {(h.sourceLang === 'fa' ? h.enText : h.faText) ||
                                          h.mirrorText}
                                      </span>
                                    )}
                                  </button>

                                  {/* ---- Existing note (read view) ---- */}
                                  {h.note && !isEditing && (
                                    <div
                                      className="mt-2 rounded-lg border px-2.5 py-1.5 text-xs leading-relaxed opacity-80"
                                      style={{
                                        borderColor: s.border,
                                        background: s.accent + '0e',
                                      }}
                                      dir="auto"
                                    >
                                      <span className="mb-0.5 block text-[10px] font-bold opacity-60">
                                        یادداشت
                                      </span>
                                      {h.note}
                                    </div>
                                  )}

                                  {/* ---- Inline note, color & translation editor ---- */}
                                  {isEditing && (
                                    <div className="overflow-hidden motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-1 duration-200">
                                      {onUpdateColor && (
                                        <div className="mt-2 flex items-center gap-1.5">
                                          {COLOR_FILTERS.map((c) => (
                                            <button
                                              key={c}
                                              type="button"
                                              onClick={() => onUpdateColor(h.id, c)}
                                              aria-label={`تغییر رنگ به ${HIGHLIGHT_LABELS[c]}`}
                                              className="h-5 w-5 rounded-full border transition-transform hover:scale-110"
                                              style={{
                                                background: HIGHLIGHT_COLORS[c],
                                                borderColor:
                                                  h.color === c ? s.accent : 'transparent',
                                                borderWidth: h.color === c ? 2 : 1,
                                              }}
                                            />
                                          ))}
                                        </div>
                                      )}
                                      {onUpdateSpans && (
                                        <textarea
                                          value={draftMirror}
                                          onChange={(e) => setDraftMirror(e.target.value)}
                                          placeholder="اصلاح محدوده/متن ترجمه متناظر…"
                                          dir="auto"
                                          rows={2}
                                          className="mt-2 w-full resize-none rounded-lg border bg-transparent px-2.5 py-1.5 text-xs leading-relaxed outline-none focus-visible:ring-1"
                                          style={{ borderColor: s.border }}
                                          aria-label="اصلاح متن ترجمه متناظر"
                                        />
                                      )}
                                      <textarea
                                        value={draftNote}
                                        onChange={(e) => setDraftNote(e.target.value)}
                                        placeholder="یادداشت خود را بنویسید…"
                                        dir="auto"
                                        rows={2}
                                        className="mt-2 w-full resize-none rounded-lg border bg-transparent px-2.5 py-1.5 text-xs leading-relaxed outline-none focus-visible:ring-1"
                                        style={{ borderColor: s.border }}
                                        aria-label="ویرایش یادداشت"
                                      />
                                      <div className="mt-1 flex justify-end gap-1.5">
                                        <Button
                                          size="sm"
                                          variant="ghost"
                                          className="h-9 px-2 text-xs"
                                          onClick={() => {
                                            onEditNote(null);
                                          }}
                                        >
                                          لغو
                                        </Button>
                                        <Button
                                          size="sm"
                                          className="h-9 px-3 text-xs"
                                          style={{
                                            background: s.accent,
                                            color: s.accentFg,
                                          }}
                                          onClick={() => {
                                            onSaveNote(h.id, draftNote);
                                            if (onUpdateSpans && draftMirror.trim()) {
                                              const isFaSrc =
                                                h.sourceLang === 'fa' || isPersianText(h.text);
                                              onUpdateSpans(
                                                h.id,
                                                isFaSrc
                                                  ? { enText: draftMirror.trim() }
                                                  : { faText: draftMirror.trim() },
                                              );
                                            }
                                            onEditNote(null);
                                          }}
                                        >
                                          ذخیره
                                        </Button>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })}
          </div>

          {/* ---- Footer: clear-all ---- */}
          {highlights.length > 0 && (
            <div
              className="flex shrink-0 items-center justify-between border-t px-4 py-3"
              style={{ borderColor: s.border }}
            >
              <span className="text-[11px] opacity-60">
                {toPersianDigits(highlights.length)} هایلایت
              </span>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-9 gap-1.5 px-2 text-xs text-red-500 hover:text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    حذف همه
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>حذف همه هایلایت‌ها؟</AlertDialogTitle>
                    <AlertDialogDescription>
                      این عمل قابل بازگشت نیست. همهٔ هایلایت‌ها و یادداشت‌های این کتاب پاک خواهد شد.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>انصراف</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={onClearAll}
                      className="bg-red-600 text-white hover:bg-red-700"
                    >
                      حذف همه
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          )}
    </div>
  );

  return (
    <>
      {isMobile ? (
        <Drawer
          open={open}
          onOpenChange={(o) => {
            if (!o) onClose();
          }}
        >
          <DrawerContent
            data-reader-theme={theme}
            className="flex flex-col gap-0 overflow-hidden rounded-t-3xl border-t pb-safe"
            style={
              {
                background: s.bg,
                color: s.text,
                borderColor: s.border,
                '--background': s.bg,
                '--foreground': s.text,
                '--primary': s.accent,
                '--primary-foreground': s.accentFg,
                '--border': s.border,
                '--muted-foreground': s.muted,
                '--ring': s.accent,
              } as React.CSSProperties
            }
          >
            <DrawerHandle className="opacity-40" style={{ background: s.accent }} />
            <DrawerTitle className="sr-only">هایلایت‌ها</DrawerTitle>
            <DrawerDescription className="sr-only">
              فهرست متن‌های هایلایت‌شده با یادداشت‌ها — برای پرش به متن اصلی روی هر آیتم کلیک کنید.
            </DrawerDescription>
            {panelInner}
          </DrawerContent>
        </Drawer>
      ) : (
        <Sheet
          open={open}
          onOpenChange={(o) => {
            if (!o) onClose();
          }}
        >
          <SheetContent
            data-reader-theme={theme}
            side="left"
            showCloseButton={false}
            className="gap-0 border-s-2 p-0 sm:max-w-md"
            style={
              {
                background: s.bg,
                color: s.text,
                borderColor: s.border,
                '--background': s.bg,
                '--foreground': s.text,
                '--primary': s.accent,
                '--primary-foreground': s.accentFg,
                '--border': s.border,
                '--muted-foreground': s.muted,
                '--ring': s.accent,
              } as React.CSSProperties
            }
          >
            <SheetTitle className="sr-only">هایلایت‌ها</SheetTitle>
            <SheetDescription className="sr-only">
              فهرست متن‌های هایلایت‌شده با یادداشت‌ها — برای پرش به متن اصلی روی هر آیتم کلیک کنید.
            </SheetDescription>
            {panelInner}
          </SheetContent>
        </Sheet>
      )}

      {/* Quote Studio Modal — rendered as sibling (not nested inside SheetContent)
        so its overlay and focus trap never conflict with the Highlights Sheet. */}
      {(() => {
        if (!selectedHighlight) {
          return (
            <QuoteStudioModal
              open={studioOpen}
              onOpenChange={setStudioOpen}
              book={book ? readerBookToListItem(book) : undefined}
              quote={null}
            />
          );
        }
        const hl = selectedHighlight;
        const selIsFa = isPersianText(hl.text);
        const slug = bookSlug || book?.slug;
        const draftPayload = book
          ? buildQuoteDraftPayload({
              book,
              pageIndex: hl.page,
              selectedText: hl.text,
              primaryLang: selIsFa ? 'farsi' : 'english',
              itemIndex: hl.itemIndex,
              pairIds: hl.pairIds,
              mirrorText: hl.mirrorText,
              note: hl.note,
              bookTitle: bookTitle ?? hl.bookTitle,
              bookAuthor: bookAuthor || hl.bookAuthor || book?.author || '',
            })
          : null;
        const resolvedMirror =
          hl.mirrorText ||
          (book
            ? resolveBilingualCounterpart({
                book,
                pageIndex: hl.page,
                selectedText: hl.text,
                primaryLang: selIsFa ? 'farsi' : 'english',
                itemIndex: hl.itemIndex,
                pairIds: hl.pairIds,
              })
            : undefined);
        const { text, textFa } = normalizeBilingualQuote({
          text: hl.text,
          mirrorText: resolvedMirror,
          note: hl.note,
        });
        return (
          <QuoteStudioModal
            open={studioOpen}
            onOpenChange={setStudioOpen}
            book={book ? readerBookToListItem(book) : undefined}
            draftPayload={draftPayload}
            quote={{
              id: hl.id,
              text: draftPayload?.phrase.en ?? text,
              textFa: draftPayload?.phrase.fa ?? textFa,
              bookSlug: slug,
              bookTitle:
                draftPayload?.meta.bookTitle ??
                resolveBookTitle(bookTitle ?? hl.bookTitle, slug, book),
              bookAuthor:
                draftPayload?.meta.author || bookAuthor || hl.bookAuthor || book?.author || '',
              chapter: draftPayload?.meta.chapter,
              pageNumber: hl.pageNumber ?? realPageOf(hl.page),
              highlightColor: hl.color,
            }}
          />
        );
      })()}
    </>
  );
}
