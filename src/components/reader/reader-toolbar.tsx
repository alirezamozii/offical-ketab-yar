'use client';

import { Button } from '@/components/ui/button';

import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { useReader } from '@/components/reader/reader-context';
import { useReaderAdmin } from '@/components/reader/reader-admin-context';
import { useBookVocabCount } from '@/hooks/reader/use-book-vocab-count';
import { HIGHLIGHT_SWATCHES } from '@/lib/reader/rich-inline-format';
import { formatSessionTime } from '@/hooks/reader/use-reading-session-timer';
import { toPersianDigits, type ReaderTheme } from '@/lib/reader/types';
import {
  Bold,
  BookMarked,
  BookOpen,
  ChevronRight,
  Clock,
  Coffee,
  Contrast,
  Eye,
  Focus,
  Heading2,
  Highlighter,
  Italic,
  Languages,
  LayoutDashboard,
  List as ListIcon,
  Maximize2,
  Minimize2,
  PencilLine,
  Quote,
  Redo2,
  Save,
  Search,
  MessageSquare,
  Minus,
  Moon,
  MoreHorizontal,
  Plus,
  Settings,
  Share2,
  Sun,
  Type,
  Undo2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * The top toolbar of the reader: back link, session timer, progress %,
 * font A-/A+ buttons, theme toggle, share, and the row of icon buttons
 * (chapters, language, subtitles, highlights, AI chat, settings, focus
 * mode). Animates in/out with the rest of the chrome when `chromeVisible`
 * toggles.
 *
 * Mobile (`md:hidden`): an extra "more" button (MoreHorizontal) opens a
 * bottom Sheet exposing the 7 tools that are hidden on phone-width
 * viewports — chapters, highlights, AI chat, font A-/A+, theme cycle,
 * TTS, share. The desktop toolbar (`hidden md:flex`) is unchanged.
 */
export function ReaderToolbar() {
  const {
    book,
    themeStyle,
    displayPercent,
    sessionSeconds,
    prefs,
    update,
    currentLanguage,
    highlights,
    setShowChapters,
    setShowSearch,
    setShowSettings,
    setShowHighlights,
    setShowDictionary,
    setShowChat,
    toggleFocusMode,
    chromeVisible,
    cycleTheme,
    increaseFontSize,
    decreaseFontSize,
    handleShare,
  } = useReader();

  const admin = useReaderAdmin();
  const vocabCount = useBookVocabCount(book.slug);
  const [moreOpen, setMoreOpen] = useState(false);
  const deferredActionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const langHoldRef = useRef<number | null>(null);
  const langPeekingRef = useRef(false);
  const langOrigRef = useRef<'english' | 'farsi'>('english');
  const subHoldRef = useRef<number | null>(null);
  const subPeekingRef = useRef(false);
  const subOrigRef = useRef(true);

  const startLangPeek = () => {
    langPeekingRef.current = false;
    langOrigRef.current = currentLanguage;
    if (langHoldRef.current) window.clearTimeout(langHoldRef.current);
    langHoldRef.current = window.setTimeout(() => {
      langPeekingRef.current = true;
      update('language', langOrigRef.current === 'english' ? 'farsi' : 'english');
    }, 240);
  };
  const endLangPeek = () => {
    if (langHoldRef.current) {
      window.clearTimeout(langHoldRef.current);
      langHoldRef.current = null;
    }
    if (langPeekingRef.current) {
      update('language', langOrigRef.current);
    }
  };

  const startSubPeek = () => {
    subPeekingRef.current = false;
    subOrigRef.current = prefs.showSubtitles;
    if (subHoldRef.current) window.clearTimeout(subHoldRef.current);
    subHoldRef.current = window.setTimeout(() => {
      subPeekingRef.current = true;
      update('showSubtitles', !subOrigRef.current);
    }, 240);
  };
  const endSubPeek = () => {
    if (subHoldRef.current) {
      window.clearTimeout(subHoldRef.current);
      subHoldRef.current = null;
    }
    if (subPeekingRef.current) {
      update('showSubtitles', subOrigRef.current);
    }
  };

  useEffect(() => {
    return () => {
      if (deferredActionTimerRef.current) {
        clearTimeout(deferredActionTimerRef.current);
      }
    };
  }, []);

  const runAfterSheetClose = useCallback((fn: () => void) => {
    setMoreOpen(false);
    if (deferredActionTimerRef.current) {
      clearTimeout(deferredActionTimerRef.current);
    }
    deferredActionTimerRef.current = setTimeout(() => {
      deferredActionTimerRef.current = null;
      fn();
    }, 120);
  }, []);

  const themeLabel =
    prefs.theme === 'light'
      ? 'روز'
      : prefs.theme === 'sepia'
        ? 'سپیا'
        : prefs.theme === 'paper'
          ? 'دفتر'
          : prefs.theme === 'dark'
            ? 'شب'
            : 'کنتراست بالا';

  // Dedicated, uncluttered Edit Mode toolbar — prevents overlapping with Reader controls
  if (admin?.mode === 'edit') {
    const formatBtns = [
      { kind: 'bold', label: 'ضخیم (Ctrl+B)', icon: Bold },
      { kind: 'italic', label: 'مورب (Ctrl+I)', icon: Italic },
      { kind: 'heading', label: 'تیتر', icon: Heading2 },
      { kind: 'quote', label: 'نقل‌قول', icon: Quote },
      { kind: 'highlight', label: 'برجسته', icon: Highlighter },
      { kind: 'vocab', label: 'واژه کلیدی', icon: BookMarked },
    ] as const;

    return (
      <header
        className={cn(
          admin.embedded ? 'sticky inset-x-0 top-0 z-30' : 'fixed inset-x-0 top-0 z-40',
          'flex h-14 shrink-0 items-center border-b backdrop-blur-sm shadow-xs pt-safe',
        )}
        style={{
          background: `color-mix(in srgb, ${themeStyle.bg} 95%, transparent)`,
          borderColor: themeStyle.border,
          color: themeStyle.text,
        }}
      >
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-2 px-3 sm:px-4">
          {/* Start: Back/Close + Title + Read/Edit switcher */}
          <div className="flex min-w-0 items-center gap-2">
            {admin.onClose ? (
              <button
                type="button"
                onClick={admin.onClose}
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg px-1.5 transition-opacity hover:opacity-70"
                aria-label="بستن کتاب‌خوان"
                title="بستن کتاب‌خوان"
              >
                <X className="h-4 w-4 shrink-0" />
              </button>
            ) : (
              <a
                href={admin.backHref || `/books/${book.slug}`}
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg px-1.5 transition-opacity hover:opacity-70"
                aria-label={admin.backLabel || 'بازگشت'}
                title={admin.backLabel || 'بازگشت'}
              >
                <ChevronRight className="h-4 w-4 shrink-0" />
              </a>
            )}

            <span className="hidden max-w-[140px] truncate text-xs font-bold sm:inline lg:max-w-[200px]">
              {admin.title || book.title}
            </span>

            <div
              role="tablist"
              aria-label="تغییر حالت کتاب‌خوان"
              className="flex h-8 shrink-0 items-center rounded-lg border p-0.5"
              style={{
                borderColor: themeStyle.border,
                background: `color-mix(in srgb, ${themeStyle.text} 4%, ${themeStyle.bg})`,
              }}
            >
              <button
                type="button"
                role="tab"
                aria-selected={false}
                onClick={() => admin.setMode('read')}
                className="inline-flex h-full items-center gap-1 rounded-md px-2 text-xs font-semibold opacity-75 transition-opacity hover:opacity-100"
                style={{ color: themeStyle.text }}
              >
                <Eye className="h-3.5 w-3.5" />
                <span className="hidden xs:inline sm:inline">مطالعه</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={true}
                onClick={() => admin.setMode('edit')}
                className="inline-flex h-full items-center gap-1 rounded-md px-2 text-xs font-semibold shadow-xs"
                style={{ background: themeStyle.accent, color: themeStyle.accentFg }}
              >
                <PencilLine className="h-3.5 w-3.5" />
                <span className="hidden xs:inline sm:inline">ویرایش</span>
              </button>
            </div>
          </div>

          {/* Center: Formatting + Highlight colors + Undo/Redo (desktop) */}
          <div
            role="toolbar"
            aria-label="ابزارهای قالب‌بندی متن"
            className="hidden shrink-0 items-center gap-0.5 rounded-lg border px-1.5 py-0.5 md:flex"
            style={{
              borderColor: `color-mix(in srgb, ${themeStyle.border} 80%, transparent)`,
              background: `color-mix(in srgb, ${themeStyle.text} 3%, ${themeStyle.bg})`,
            }}
          >
            {formatBtns.map((btn) => {
              const Icon = btn.icon;
              return (
                <button
                  key={btn.kind}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => admin.applyFormat(btn.kind)}
                  title={btn.label}
                  aria-label={btn.label}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-black/8 dark:hover:bg-white/10"
                  style={{ color: themeStyle.text }}
                >
                  <Icon className="h-3.5 w-3.5" />
                </button>
              );
            })}
            <span
              aria-hidden="true"
              className="mx-1 h-4 w-px opacity-20"
              style={{ background: themeStyle.text }}
            />
            <div
              role="group"
              aria-label="رنگ هایلایت"
              className="inline-flex items-center gap-1 px-0.5"
            >
              {HIGHLIGHT_SWATCHES.map((swatch) => (
                <button
                  key={swatch.id}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => admin.applyFormat('highlight', swatch.id)}
                  title={`هایلایت ${swatch.label}`}
                  aria-label={`هایلایت ${swatch.label}`}
                  className="h-3.5 w-3.5 rounded-full border border-black/20 transition-transform hover:scale-125 dark:border-white/30"
                  style={{ backgroundColor: swatch.dot }}
                />
              ))}
            </div>
            <span
              aria-hidden="true"
              className="mx-1 h-4 w-px opacity-20"
              style={{ background: themeStyle.text }}
            />
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={admin.undo}
              disabled={!admin.canUndo}
              title="واگرد (Ctrl+Z)"
              aria-label="واگرد"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-black/8 disabled:opacity-35 dark:hover:bg-white/10"
              style={{ color: themeStyle.text }}
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={admin.redo}
              disabled={!admin.canRedo}
              title="بازگردانی (Ctrl+Y)"
              aria-label="بازگردانی"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-black/8 disabled:opacity-35 dark:hover:bg-white/10"
              style={{ color: themeStyle.text }}
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* End: Language + Subtitle toggle + Save + Fullscreen */}
          <div className="flex shrink-0 items-center gap-1">
            <ReaderIconButton
              onClick={() =>
                update('language', currentLanguage === 'english' ? 'farsi' : 'english')
              }
              label={`تغییر زبان اصلی متن (فعلی: ${currentLanguage === 'english' ? 'انگلیسی' : 'فارسی'})`}
              className="h-8 px-2"
            >
              <Languages className="h-3.5 w-3.5" />
              <span className="text-[11px] font-bold">
                {currentLanguage === 'english' ? 'EN' : 'FA'}
              </span>
            </ReaderIconButton>

            <ReaderIconButton
              onClick={() => update('showSubtitles', !prefs.showSubtitles)}
              label="نمایش/مخفی کردن ترجمه"
              active={prefs.showSubtitles}
              accent={themeStyle.accent}
              className="h-8 px-2"
            >
              <Type className="h-3.5 w-3.5" />
              <span className="hidden text-xs font-medium lg:inline">ترجمه</span>
            </ReaderIconButton>

            <button
              type="button"
              onClick={() => void admin.saveNow()}
              disabled={admin.isSaving || !admin.isDirty}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-opacity disabled:opacity-45"
              style={{ background: themeStyle.accent, color: themeStyle.accentFg }}
            >
              <Save className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {admin.isSaving ? 'در حال ذخیره...' : admin.isDirty ? 'ذخیره' : 'ذخیره شده'}
              </span>
            </button>

            {admin.embedded && (
              <button
                type="button"
                onClick={admin.toggleFullscreen}
                title={admin.isFullscreen ? 'خروج از تمام‌صفحه (Esc)' : 'تمام‌صفحه'}
                aria-label={admin.isFullscreen ? 'خروج از تمام‌صفحه' : 'تمام‌صفحه'}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors hover:bg-black/5 dark:hover:bg-white/10"
                style={{ borderColor: themeStyle.border, color: themeStyle.text }}
              >
                {admin.isFullscreen ? (
                  <Minimize2 className="h-3.5 w-3.5" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" />
                )}
              </button>
            )}
          </div>
        </div>
      </header>
    );
  }

  return (
    <>
      <header
        className={cn(
          admin?.embedded ? 'sticky inset-x-0 top-0 z-30' : 'fixed inset-x-0 top-0 z-40',
          'flex h-16 shrink-0 items-center border-b backdrop-blur-sm shadow-sm pt-safe transition-[transform,opacity] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-[transform,opacity]',
          chromeVisible
            ? 'translate-y-0 opacity-100'
            : '-translate-y-full opacity-0 pointer-events-none',
        )}
        style={{
          background: `color-mix(in srgb, ${themeStyle.bg} 94%, transparent)`,
          borderColor: themeStyle.border,
        }}
      >
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-1 px-2 sm:gap-2 sm:px-4">
          <div className="flex min-w-0 items-center gap-1 sm:gap-2">
            {admin?.onClose ? (
              <button
                type="button"
                onClick={admin.onClose}
                className="flex min-w-0 items-center gap-1.5 transition-opacity hover:opacity-70"
                aria-label="بستن کتاب‌خوان"
              >
                <X className="h-5 w-5 shrink-0" />
                <span className="flex min-w-0 flex-col text-right">
                  <span className="ms-1 max-w-[120px] truncate text-sm font-bold sm:max-w-xs">
                    {admin.title || book.title}
                  </span>
                  {book.author && (
                    <span
                      className="ms-1 max-w-[120px] truncate text-[10px] opacity-90 font-medium sm:max-w-xs"
                      dir="auto"
                    >
                      {book.author}
                    </span>
                  )}
                </span>
              </button>
            ) : (
              <a
                href={admin?.backHref || `/books/${book.slug}`}
                className="flex min-w-0 items-center gap-1.5 transition-opacity hover:opacity-70"
              >
                <ChevronRight className="h-5 w-5 shrink-0" />
                <span className="flex min-w-0 flex-col leading-tight">
                  <span
                    dir="auto"
                    className="ms-0.5 max-w-[115px] truncate text-left text-[13.5px] font-bold sm:ms-1 sm:max-w-xs sm:text-sm"
                  >
                    {admin?.title || book.title}
                  </span>
                  {book.author && (
                    <span
                      className="ms-0.5 max-w-[115px] truncate text-[10px] font-medium opacity-85 sm:ms-1 sm:max-w-xs sm:text-[11px] sm:opacity-90"
                      dir="auto"
                    >
                      {book.author}
                    </span>
                  )}
                </span>
              <span
                className="hidden items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold md:inline-flex tabular-nums"
                style={{
                  background: themeStyle.accent + '15',
                  color: themeStyle.muted,
                }}
                title="زمان مطالعه این جلسه"
              >
                <Clock className="h-3 w-3" />
                {formatSessionTime(sessionSeconds)}
              </span>
            </a>
            )}

            {/* ---- TOC / Chapters: Direct book navigation next to title ---- */}
            <ReaderIconButton
              onClick={() => {
                setShowChapters((v) => !v);
                setShowSettings(false);
                setShowHighlights(false);
              }}
              label="فهرست فصل‌ها"
              accent={themeStyle.accent}
              ariaKeyshortcuts="C"
              className="inline-flex"
            >
              <ListIcon className="size-5" />
              <span className="hidden xl:inline text-xs font-medium">فصل‌ها</span>
            </ReaderIconButton>

            {/* ---- In-book Search: Quick lookup across English & Persian ---- */}
            <ReaderIconButton
              onClick={() => {
                setShowSearch((v) => !v);
                setShowChapters(false);
                setShowSettings(false);
                setShowHighlights(false);
              }}
              label="جستجو در متن کتاب (کلید / یا Ctrl+F)"
              accent={themeStyle.accent}
              ariaKeyshortcuts="/"
              className="inline-flex"
            >
              <Search className="size-5" />
              <span className="hidden xl:inline text-xs font-medium">جستجو</span>
            </ReaderIconButton>
          </div>

          {/* ---- Admin Read/Edit Switcher (only shown to authenticated admins) ---- */}
          {admin && (
            <div className="flex shrink-0 items-center gap-1.5">
              <div
                role="tablist"
                aria-label="تغییر حالت کتاب‌خوان"
                className="flex h-9 items-center rounded-lg border p-0.5"
                style={{
                  borderColor: themeStyle.border,
                  background: `color-mix(in srgb, ${themeStyle.text} 4%, ${themeStyle.bg})`,
                }}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={true}
                  onClick={() => admin.setMode('read')}
                  className="inline-flex h-full items-center gap-1 rounded-md px-2.5 text-xs font-semibold shadow-xs transition-colors"
                  style={{ background: themeStyle.accent, color: themeStyle.accentFg }}
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>مطالعه</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={false}
                  onClick={() => admin.setMode('edit')}
                  className="inline-flex h-full items-center gap-1 rounded-md px-2.5 text-xs font-semibold opacity-70 transition-colors hover:opacity-100"
                  style={{ color: themeStyle.text }}
                >
                  <PencilLine className="h-3.5 w-3.5" />
                  <span>ویرایش</span>
                </button>
              </div>

              {admin.isDirty && (
                <button
                  type="button"
                  onClick={() => void admin.saveNow()}
                  disabled={admin.isSaving}
                  className="hidden h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-opacity disabled:opacity-45 sm:inline-flex"
                  style={{ background: themeStyle.accent, color: themeStyle.accentFg }}
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{admin.isSaving ? 'در حال ذخیره...' : 'ذخیره'}</span>
                </button>
              )}

              {admin.embedded && (
                <button
                  type="button"
                  onClick={admin.toggleFullscreen}
                  title={admin.isFullscreen ? 'خروج از تمام‌صفحه (Esc)' : 'تمام‌صفحه در همین پنجره'}
                  aria-label={admin.isFullscreen ? 'خروج از تمام‌صفحه' : 'تمام‌صفحه در همین پنجره'}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border transition-colors hover:bg-black/5 dark:hover:bg-white/10"
                  style={{ borderColor: themeStyle.border, color: themeStyle.text }}
                >
                  {admin.isFullscreen ? (
                    <Minimize2 className="h-3.5 w-3.5" />
                  ) : (
                    <Maximize2 className="h-3.5 w-3.5" />
                  )}
                </button>
              )}

              {!admin.embedded && admin.backHref && (
                <a
                  href={admin.backHref}
                  title={admin.backLabel}
                  aria-label={admin.backLabel}
                  className="hidden h-9 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/10 lg:inline-flex"
                  style={{ borderColor: themeStyle.border, color: themeStyle.text }}
                >
                  <LayoutDashboard className="h-3.5 w-3.5" />
                  <span>{admin.backLabel}</span>
                </a>
              )}
            </div>
          )}

          {/* ---- Actions & Tools Area (Categorized Clusters) ---- */}
          <div className="flex items-center gap-1 sm:gap-1.5">
            {/* Cluster 1: Language & Translation (tap = toggle, hold = temporary peek!) */}
            <div className="flex items-center gap-0.5">
              <ReaderIconButton
                onPointerDown={startLangPeek}
                onPointerUp={endLangPeek}
                onPointerLeave={endLangPeek}
                onPointerCancel={endLangPeek}
                onClick={() => {
                  if (langPeekingRef.current) {
                    langPeekingRef.current = false;
                    return;
                  }
                  update('language', currentLanguage === 'english' ? 'farsi' : 'english');
                }}
                label={`${currentLanguage === 'english' ? 'EN' : 'FA'} — تغییر زبان متن (نگه‌داشتن: پیش‌نمایش موقت)`}
                ariaKeyshortcuts="L"
                className="h-9 px-2.5"
              >
                <Languages className="h-4 w-4" />
                <span className="text-xs font-bold tracking-wider">
                  {currentLanguage === 'english' ? 'EN' : 'FA'}
                </span>
              </ReaderIconButton>

              <ReaderIconButton
                onPointerDown={startSubPeek}
                onPointerUp={endSubPeek}
                onPointerLeave={endSubPeek}
                onPointerCancel={endSubPeek}
                onClick={() => {
                  if (subPeekingRef.current) {
                    subPeekingRef.current = false;
                    return;
                  }
                  update('showSubtitles', !prefs.showSubtitles);
                }}
                label="زیرنویس ترجمه فارسی (نگه‌داشتن: پیش‌نمایش موقت)"
                active={prefs.showSubtitles}
                accent={themeStyle.accent}
                ariaKeyshortcuts="T"
                className="h-9 px-2"
              >
                <Type className="h-4 w-4" />
                <span className="hidden lg:inline text-xs font-medium">ترجمه</span>
              </ReaderIconButton>
            </div>

            {/* Divider */}
            <div
              className="hidden sm:block h-4 w-px opacity-25 mx-0.5"
              style={{ background: themeStyle.text }}
            />

            {/* Cluster 2: Study & AI Companion */}
            <div className="hidden md:flex items-center gap-0.5">
              <ReaderIconButton
                onClick={() => {
                  setShowHighlights((v) => !v);
                  setShowSettings(false);
                }}
                label="نشان‌ها و هایلایت‌ها"
                accent={themeStyle.accent}
                ariaKeyshortcuts="H"
                className="h-9 w-9 p-0 justify-center"
              >
                <Highlighter className="h-4 w-4" />
                {highlights.length > 0 && (
                  <span
                    className="absolute -end-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold shadow-sm"
                    style={{ background: themeStyle.accent, color: themeStyle.accentFg }}
                  >
                    {toPersianDigits(highlights.length)}
                  </span>
                )}
              </ReaderIconButton>

              <ReaderIconButton
                onClick={() => {
                  setShowDictionary((v) => !v);
                  setShowSettings(false);
                  setShowHighlights(false);
                  setShowChapters(false);
                }}
                label={
                  vocabCount > 0
                    ? `دیکشنری و واژه‌نامه (${toPersianDigits(vocabCount)} واژه ذخیره شده — کلید D)`
                    : 'دیکشنری و واژه‌نامه (کلید D)'
                }
                accent={themeStyle.accent}
                ariaKeyshortcuts="D"
                className="h-9 w-9 p-0 justify-center"
              >
                <BookOpen className="h-4 w-4" />
                {vocabCount > 0 && (
                  <span
                    className="absolute -end-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold shadow-sm"
                    style={{ background: themeStyle.accent, color: themeStyle.accentFg }}
                  >
                    {toPersianDigits(vocabCount)}
                  </span>
                )}
              </ReaderIconButton>

              <ReaderIconButton
                onClick={() => setShowChat((v) => !v)}
                label="دستیار هوش مصنوعی"
                accent={themeStyle.accent}
                ariaKeyshortcuts="A"
                className="h-9 w-9 p-0 justify-center"
              >
                <MessageSquare className="h-4 w-4" />
              </ReaderIconButton>
            </div>

            {/* Divider */}
            <div
              className="hidden md:block h-4 w-px opacity-25 mx-0.5"
              style={{ background: themeStyle.text }}
            />

            {/* Cluster 3: Display, Typography & Appearance */}
            <div className="hidden sm:flex items-center gap-1">
              {/* Tactile Keycap Font Stepper (Fixed LTR order: [ A- ] [ A+ ]) */}
              <div className="flex h-9 items-center gap-1.5" dir="ltr">
                <button
                  type="button"
                  onClick={decreaseFontSize}
                  title="کاهش اندازه قلم (A-)"
                  aria-label="کاهش اندازه قلم"
                  className="flex h-8 w-9 items-center justify-center rounded-lg border text-xs font-bold transition-all active:translate-y-[1.5px] active:shadow-none"
                  style={{
                    borderColor: themeStyle.border,
                    background: themeStyle.bg,
                    color: themeStyle.text,
                    boxShadow: `0 2px 0 ${themeStyle.border}`,
                  }}
                >
                  <span>A-</span>
                </button>
                <button
                  type="button"
                  onClick={increaseFontSize}
                  title="افزایش اندازه قلم (A+)"
                  aria-label="افزایش اندازه قلم"
                  className="flex h-8 w-9 items-center justify-center rounded-lg border text-xs font-bold transition-all active:translate-y-[1.5px] active:shadow-none"
                  style={{
                    borderColor: themeStyle.border,
                    background: themeStyle.bg,
                    color: themeStyle.text,
                    boxShadow: `0 2px 0 ${themeStyle.border}`,
                  }}
                >
                  <span>A+</span>
                </button>
              </div>

              <ReaderIconButton
                onClick={cycleTheme}
                label={`تغییر تم (فعلی: ${themeLabel})`}
                accent={themeStyle.accent}
                ariaKeyshortcuts="Shift+T"
                className="h-9 w-9 p-0 justify-center"
              >
                <Contrast className="h-4 w-4" />
              </ReaderIconButton>

              <ReaderIconButton
                onClick={() => {
                  setShowSettings((v) => !v);
                  setShowHighlights(false);
                }}
                label="تنظیمات مطالعه"
                accent={themeStyle.accent}
                ariaKeyshortcuts="S"
                className="h-9 w-9 p-0 justify-center"
              >
                <Settings className="size-5" />
              </ReaderIconButton>
            </div>

            {/* Divider */}
            <div
              className="hidden md:block h-4 w-px opacity-25 mx-0.5"
              style={{ background: themeStyle.text }}
            />

            {/* Quick Theme Switcher directly accessible on mobile (single button) */}
            <ReaderIconButton
              onClick={cycleTheme}
              label={`تغییر تم (فعلی: ${themeLabel})`}
              accent={themeStyle.accent}
              className="sm:hidden inline-flex h-9 w-9 p-0 justify-center"
            >
              <Contrast className="size-5" />
            </ReaderIconButton>

            {/* Cluster 4: Utility & Mode Actions */}
            <div className="flex items-center gap-0.5">
              <ReaderIconButton
                onClick={handleShare}
                label="اشتراک‌گذاری"
                accent={themeStyle.accent}
                className="hidden md:inline-flex h-9 w-9 p-0 justify-center"
              >
                <Share2 className="size-5" />
              </ReaderIconButton>

              <ReaderIconButton
                onClick={toggleFocusMode}
                label="حالت تمرکز (تمام‌صفحه)"
                accent={themeStyle.accent}
                ariaKeyshortcuts="F"
                className="inline-flex h-9 w-9 p-0 justify-center"
              >
                <Focus className="size-5" />
              </ReaderIconButton>

              {/* Mobile unified settings trigger */}
              <Button
                variant="ghost"
                size="icon"
                onClick={() => {
                  setShowSettings((v) => !v);
                  setShowChapters(false);
                  setShowHighlights(false);
                  setShowDictionary(false);
                  setShowSearch(false);
                }}
                aria-label="تنظیمات"
                title="تنظیمات"
                className="md:hidden h-9 w-9 [&_svg]:size-5"
              >
                <Settings className="size-5" />
              </Button>
            </div>
          </div>
        </div>
      </header>

      {/* ---- Mobile overflow Sheet — Categorized for optimal touch UX ---- */}
      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent
          side="bottom"
          showCloseButton={false}
          className="gap-0 rounded-t-3xl border-t p-0 pb-safe shadow-2xl overflow-hidden"
          style={{
            background: themeStyle.bg,
            color: themeStyle.text,
            borderColor: themeStyle.border,
          }}
        >
          <SheetTitle className="sr-only">ابزارهای مطالعه</SheetTitle>
          <SheetDescription className="sr-only">
            دسترسی به فصل‌ها، نشان‌ها، دیکشنری، جستجو، هوش مصنوعی، تنظیمات قلم، تم و امکانات دیگر.
          </SheetDescription>

          {/* Top Handle / Pill indicator */}
          <div className="flex justify-center pt-2.5 pb-1">
            <div
              className="h-1.5 w-12 rounded-full opacity-35"
              style={{ background: themeStyle.accent }}
            />
          </div>

          {/* Header */}
          <div
            className="flex shrink-0 items-center justify-between border-b px-5 py-2.5"
            style={{ borderColor: themeStyle.border }}
          >
            <h2 className="text-sm font-bold">ابزارهای مطالعه و تنظیمات</h2>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setMoreOpen(false)}
              aria-label="بستن"
              className="h-7 w-7 rounded-full"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>

          <div className="space-y-3 p-4">
            {/* Section 1: Appearance & Typography */}
            <div
              className="space-y-2.5 rounded-2xl border p-3"
              style={{ borderColor: themeStyle.border, background: themeStyle.bg }}
            >
              {/* Balanced 2-Column Row: Font Size Stepper + Font Family Picker */}
              <div className="grid grid-cols-2 gap-2">
                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-semibold opacity-80">اندازه قلم</span>
                  <div
                    className="flex h-9 items-center justify-between rounded-xl border px-1"
                    style={{ borderColor: themeStyle.border }}
                    dir="ltr"
                  >
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={decreaseFontSize}
                      className="h-7 w-7 rounded-lg p-0 font-bold"
                      aria-label="کاهش اندازه قلم"
                      title="کاهش اندازه قلم"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </Button>
                    <span className="text-xs font-bold tabular-nums">
                      {toPersianDigits(prefs.fontSize)}
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={increaseFontSize}
                      className="h-7 w-7 rounded-lg p-0 font-bold"
                      aria-label="افزایش اندازه قلم"
                      title="افزایش اندازه قلم"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-semibold opacity-80">قلم متن</span>
                  <div
                    className="grid h-9 grid-cols-3 gap-0.5 rounded-xl border p-0.5"
                    style={{ borderColor: themeStyle.border }}
                  >
                    {(
                      [
                        { id: 'vazirmatn', label: 'وزیر' },
                        { id: 'serif', label: 'سریف' },
                        { id: 'sans', label: 'سنز' },
                      ] as const
                    ).map((f) => {
                      const active = prefs.fontFamily === f.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => update('fontFamily', f.id)}
                          className={cn(
                            'rounded-lg text-[11px] font-semibold transition-all',
                            active ? 'shadow-xs' : 'opacity-70 hover:opacity-100',
                          )}
                          style={
                            active
                              ? { background: themeStyle.accent + '22', color: themeStyle.accent }
                              : { color: themeStyle.text }
                          }
                        >
                          {f.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Theme Selector */}
              <div className="grid grid-cols-5 gap-1.5">
                {[
                  {
                    id: 'light',
                    label: 'روز',
                    icon: Sun,
                    bg: '#faf8f3',
                    text: '#2a2a2a',
                    border: '#e4dcc8',
                  },
                  {
                    id: 'sepia',
                    label: 'سپیا',
                    icon: Coffee,
                    bg: '#f4ecd8',
                    text: '#5b4636',
                    border: '#d9ccb0',
                  },
                  {
                    id: 'paper',
                    label: 'دفتر',
                    icon: BookOpen,
                    bg: '#fbfaf4',
                    text: '#1f5368',
                    border: '#c2d1d8',
                  },
                  {
                    id: 'dark',
                    label: 'شب',
                    icon: Moon,
                    bg: '#1a1814',
                    text: '#e8e4dc',
                    border: '#3d3830',
                  },
                  {
                    id: 'high-contrast',
                    label: 'کنتراست',
                    icon: Contrast,
                    bg: '#000000',
                    text: '#ffd54a',
                    border: '#666666',
                  },
                ].map((t) => {
                  const isActive = prefs.theme === t.id;
                  const Icon = t.icon;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => update('theme', t.id as ReaderTheme)}
                      className={cn(
                        'flex flex-col items-center justify-center gap-1 rounded-xl border py-2 px-1 text-[10.5px] transition-transform active:scale-95',
                        isActive ? 'font-bold shadow-xs' : 'opacity-80 hover:opacity-100',
                      )}
                      style={{
                        background: t.bg,
                        color: t.text,
                        borderColor: isActive ? themeStyle.accent : t.border,
                        ...(isActive ? { boxShadow: `0 0 0 2px ${themeStyle.accent}55` } : {}),
                      }}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{t.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Section 2: Quick Study Tools (3-column balanced grid) */}
            <div className="rounded-2xl border p-2" style={{ borderColor: themeStyle.border }}>
              <div className="grid grid-cols-3 gap-1">
                <MoreToolButton
                  icon={<ListIcon className="h-5 w-5" />}
                  label="فصل‌ها"
                  onClick={() =>
                    runAfterSheetClose(() => {
                      setShowChapters(true);
                      setShowSettings(false);
                      setShowHighlights(false);
                      setShowDictionary(false);
                      setShowSearch(false);
                    })
                  }
                  accent={themeStyle.accent}
                />
                <MoreToolButton
                  icon={<Highlighter className="h-5 w-5" />}
                  label="نشان‌ها"
                  badge={highlights.length > 0 ? toPersianDigits(highlights.length) : undefined}
                  onClick={() =>
                    runAfterSheetClose(() => {
                      setShowHighlights(true);
                      setShowSettings(false);
                      setShowChapters(false);
                      setShowDictionary(false);
                      setShowSearch(false);
                    })
                  }
                  accent={themeStyle.accent}
                  accentFg={themeStyle.accentFg}
                />
                <MoreToolButton
                  icon={<BookOpen className="h-5 w-5" />}
                  label="دیکشنری"
                  badge={vocabCount > 0 ? toPersianDigits(vocabCount) : undefined}
                  onClick={() =>
                    runAfterSheetClose(() => {
                      setShowDictionary(true);
                      setShowSettings(false);
                      setShowHighlights(false);
                      setShowChapters(false);
                      setShowSearch(false);
                    })
                  }
                  accent={themeStyle.accent}
                  accentFg={themeStyle.accentFg}
                />
                <MoreToolButton
                  icon={<Search className="h-5 w-5" />}
                  label="جستجو"
                  onClick={() =>
                    runAfterSheetClose(() => {
                      setShowSearch(true);
                      setShowChapters(false);
                      setShowSettings(false);
                      setShowHighlights(false);
                      setShowDictionary(false);
                    })
                  }
                  accent={themeStyle.accent}
                />
                <MoreToolButton
                  icon={<MessageSquare className="h-5 w-5" />}
                  label="هوش مصنوعی"
                  onClick={() => runAfterSheetClose(() => setShowChat(true))}
                  accent={themeStyle.accent}
                />
                <MoreToolButton
                  icon={<Focus className="h-5 w-5" />}
                  label="حالت تمرکز"
                  onClick={() => runAfterSheetClose(() => toggleFocusMode())}
                  accent={themeStyle.accent}
                />
              </div>
            </div>

            {/* Section 3: Settings & Share (2-column balanced row) */}
            <div className="grid grid-cols-2 gap-2 pt-0.5">
              <button
                type="button"
                onClick={() =>
                  runAfterSheetClose(() => {
                    setShowSettings(true);
                    setShowHighlights(false);
                    setShowChapters(false);
                    setShowDictionary(false);
                    setShowSearch(false);
                  })
                }
                className="flex items-center justify-center gap-2 rounded-xl border py-2.5 px-3 transition-colors hover:bg-black/5 dark:hover:bg-white/5 active:scale-98"
                style={{ borderColor: themeStyle.border }}
              >
                <Settings className="h-4 w-4" style={{ color: themeStyle.accent }} />
                <span className="text-xs font-semibold">تنظیمات کامل</span>
              </button>

              <button
                type="button"
                onClick={() => runAfterSheetClose(() => handleShare())}
                className="flex items-center justify-center gap-2 rounded-xl border py-2.5 px-3 transition-colors hover:bg-black/5 dark:hover:bg-white/5 active:scale-98"
                style={{ borderColor: themeStyle.border }}
              >
                <Share2 className="h-4 w-4" style={{ color: themeStyle.accent }} />
                <span className="text-xs font-semibold">اشتراک‌گذاری</span>
              </button>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

/**
 * Mobile overflow tool button — large tap target (≥44×44), icon on top,
 * label below. Used in the bottom Sheet triggered by the MoreHorizontal
 * button on phone-width viewports.
 */
function MoreToolButton({
  icon,
  label,
  onClick,
  accent,
  accentFg,
  badge,
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  accent?: string;
  accentFg?: string;
  badge?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="relative flex flex-col items-center justify-center gap-1 rounded-xl border border-transparent py-2 px-1 text-center transition-colors hover:bg-black/5 dark:hover:bg-white/5 active:scale-95"
      aria-label={label}
    >
      <span
        className="flex h-10 w-10 items-center justify-center rounded-full transition-transform"
        style={accent ? { background: accent + '1a', color: accent } : undefined}
      >
        {icon}
      </span>
      <span className="text-xs font-medium leading-tight">{label}</span>
      {badge && (
        <span
          className="absolute end-2 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold shadow-xs"
          style={accent ? { background: accent, color: accentFg || '#fff' } : undefined}
        >
          {badge}
        </span>
      )}
    </button>
  );
}

/**
 * Compact ghost button used throughout the reader toolbar. Supports an
 * `active` state (tinted background) and an optional `ariaKeyshortcuts`
 * for discoverability via the `?` help overlay.
 */
export function ReaderIconButton({
  children,
  onClick,
  onPointerDown,
  onPointerUp,
  onPointerLeave,
  onPointerCancel,
  label,
  active,
  accent,
  ariaKeyshortcuts,
  className,
}: {
  children: ReactNode;
  onClick: () => void;
  onPointerDown?: () => void;
  onPointerUp?: () => void;
  onPointerLeave?: () => void;
  onPointerCancel?: () => void;
  label: string;
  active?: boolean;
  accent?: string;
  ariaKeyshortcuts?: string;
  className?: string;
}) {
  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={onClick}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerLeave={onPointerLeave}
      onPointerCancel={onPointerCancel}
      title={label}
      aria-label={label}
      aria-keyshortcuts={ariaKeyshortcuts}
      className={cn(
        'relative h-9 rounded-lg gap-1.5 px-2 transition-colors [&_svg]:size-5',
        className,
      )}
      style={active && accent ? { background: accent + '22', color: accent } : undefined}
    >
      {children}
    </Button>
  );
}
