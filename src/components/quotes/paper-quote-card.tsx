'use client';

import * as React from 'react';
import { BookCover } from '@/components/books/book-cover';
import type { BookListItem } from '@/lib/data';
import {
  type PaperStyle,
  type AspectRatio,
  type HighlightMarker,
  PAPER_STYLES,
  HIGHLIGHT_MARKERS,
} from '@/lib/quotes';
import { isPersianText, resolveBookTitle } from '@/lib/reader/bilingual-pair';
import { toPersianDigits } from '@/lib/typography';
import { cn } from '@/lib/utils';
import { BookOpen, Check, Pencil, Quote as QuoteIcon, Sparkles, X } from 'lucide-react';

export interface PaperQuoteCardProps {
  quote: {
    id: string;
    text: string;
    textFa?: string;
    bookTitle?: string;
    bookAuthor?: string;
    chapter?: string;
    pageNumber?: number;
    bookSlug?: string;
  };
  book?: BookListItem;
  paperStyle?: PaperStyle;
  aspectRatio?: AspectRatio;
  highlightMarker?: HighlightMarker;
  languageMode?: 'bilingual' | 'en' | 'fa';
  fontSizeScale?: number;
  showWatermark?: boolean;
  /** Enables inline pencil Quick Edit controls on EN/FA quote text. */
  editable?: boolean;
  /** Callback when the user finishes editing the English text inline. */
  onEditEn?: (value: string) => void;
  /** Callback when the user finishes editing the Persian text inline. */
  onEditFa?: (value: string) => void;
  /** When true, hides all editor chrome so exported images stay clean. */
  isExporting?: boolean;
  className?: string;
}

const BACKDROP_GRADIENTS: Record<
  HighlightMarker,
  {
    background: string;
    glowColor: string;
    watermarkColor: string;
    isLight: boolean;
  }
> = {
  none: {
    // Elegant luxury luminous white/platinum gradient when no highlight is chosen
    background: 'linear-gradient(135deg, #ffffff 0%, #f8fafc 45%, #e2e8f0 100%)',
    glowColor: 'rgba(255, 255, 255, 0.9)',
    watermarkColor: '#475569',
    isLight: true,
  },
  amber: {
    background:
      'radial-gradient(circle at 50% 30%, rgba(245, 158, 11, 0.28) 0%, rgba(28, 22, 16, 0.96) 65%, #0c0a09 100%)',
    glowColor: '#f59e0b',
    watermarkColor: 'rgba(255, 255, 255, 0.75)',
    isLight: false,
  },
  emerald: {
    background:
      'radial-gradient(circle at 50% 30%, rgba(16, 185, 129, 0.28) 0%, rgba(12, 28, 22, 0.96) 65%, #06120e 100%)',
    glowColor: '#10b981',
    watermarkColor: 'rgba(255, 255, 255, 0.75)',
    isLight: false,
  },
  rose: {
    background:
      'radial-gradient(circle at 50% 30%, rgba(244, 63, 94, 0.28) 0%, rgba(32, 14, 20, 0.96) 65%, #100609 100%)',
    glowColor: '#f43f5e',
    watermarkColor: 'rgba(255, 255, 255, 0.75)',
    isLight: false,
  },
  sky: {
    background:
      'radial-gradient(circle at 50% 30%, rgba(14, 165, 233, 0.28) 0%, rgba(14, 24, 38, 0.96) 65%, #060d16 100%)',
    glowColor: '#0ea5e9',
    watermarkColor: 'rgba(255, 255, 255, 0.75)',
    isLight: false,
  },
  purple: {
    background:
      'radial-gradient(circle at 50% 30%, rgba(168, 85, 247, 0.28) 0%, rgba(26, 16, 36, 0.96) 65%, #0e0616 100%)',
    glowColor: '#a855f7',
    watermarkColor: 'rgba(255, 255, 255, 0.75)',
    isLight: false,
  },
};

export const PaperQuoteCard = React.forwardRef<HTMLDivElement, PaperQuoteCardProps>(
  (
    {
      quote,
      book,
      paperStyle = 'kraft-torn',
      aspectRatio = 'auto',
      highlightMarker = 'amber',
      languageMode = 'bilingual',
      fontSizeScale = 1,
      showWatermark = true,
      editable = false,
      onEditEn,
      onEditFa,
      isExporting = false,
      className,
    },
    ref,
  ) => {
    const [editingField, setEditingField] = React.useState<'en' | 'fa' | null>(null);
    const [draftValue, setDraftValue] = React.useState('');
    const textareaRef = React.useRef<HTMLTextAreaElement>(null);

    React.useEffect(() => {
      if (editingField && textareaRef.current) {
        const el = textareaRef.current;
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
        el.style.height = 'auto';
        el.style.height = `${el.scrollHeight}px`;
      }
    }, [editingField]);

    React.useEffect(() => {
      if (isExporting && editingField) {
        setEditingField(null);
      }
    }, [isExporting, editingField]);

    const startEditing = (field: 'en' | 'fa', currentValue: string) => {
      setDraftValue(currentValue);
      setEditingField(field);
    };

    const commitEdit = () => {
      if (!editingField) return;
      const trimmed = draftValue.trim();
      if (editingField === 'en') onEditEn?.(trimmed);
      else onEditFa?.(trimmed);
      setEditingField(null);
    };

    const cancelEdit = () => {
      setEditingField(null);
      setDraftValue('');
    };

    const showEditControls = editable && !isExporting;
    const config = PAPER_STYLES[paperStyle] || PAPER_STYLES['kraft-torn'];
    const marker = HIGHLIGHT_MARKERS.find((m) => m.id === highlightMarker) || HIGHLIGHT_MARKERS[0];

    const backdrop = BACKDROP_GRADIENTS[highlightMarker] || BACKDROP_GRADIENTS.amber;

    const rawText = quote.text?.trim() || '';
    const rawTextFa = quote.textFa?.trim() || '';
    const rawIsPureFa = isPersianText(rawText) && !/[A-Za-z]/.test(rawText);
    const enText = rawIsPureFa ? '' : rawText;
    const faText = rawTextFa || (rawIsPureFa ? rawText : '');

    const hasEn = languageMode !== 'fa' && Boolean(enText);
    const hasFa = languageMode !== 'en' && Boolean(faText);

    // Compute text length to calculate smart auto-scaling factor
    const totalChars = (hasEn ? enText.length : 0) + (hasFa ? faText.length : 0);
    const isBilingual = hasEn && hasFa;

    // Smart adaptive scale factor — generous and bold
    let autoScale = 1;
    if (aspectRatio === 'square') {
      if (totalChars > 220 || (isBilingual && totalChars > 150)) autoScale = 0.84;
      else if (totalChars > 140 || (isBilingual && totalChars > 90)) autoScale = 0.92;
      else autoScale = 1.0;
    } else if (aspectRatio === 'banner') {
      if (totalChars > 220 || (isBilingual && totalChars > 150)) autoScale = 0.8;
      else if (totalChars > 140 || (isBilingual && totalChars > 90)) autoScale = 0.88;
      else autoScale = 0.96;
    } else if (aspectRatio === 'story') {
      if (totalChars > 320) autoScale = 0.9;
      else if (totalChars > 200) autoScale = 0.98;
      else autoScale = 1.06;
    } else {
      // auto
      autoScale = 1.05;
    }

    const effectiveScale = fontSizeScale * autoScale;

    // Canvas Frame aspect styling — uncompromised design dimensions for HD preview & export
    const frameClasses = cn(
      'relative flex flex-col items-center overflow-hidden transition-all duration-300 rounded-2xl shadow-2xl shrink-0 my-auto',
      {
        'w-[380px] h-[675px] max-w-[380px] min-h-[675px] p-5 justify-between':
          aspectRatio === 'story',
        'w-[440px] h-[440px] max-w-[440px] min-h-[440px] p-5 justify-center':
          aspectRatio === 'square',
        'w-[580px] h-[326px] max-w-[580px] min-h-[326px] p-2.5 justify-center':
          aspectRatio === 'banner',
        'w-[440px] min-h-[320px] max-w-[440px] p-5 justify-center': aspectRatio === 'auto',
      },
      className,
    );

    // Paper inner container style
    const isNotebook = paperStyle === 'notebook';
    const resolvedBookTitle = resolveBookTitle(quote.bookTitle, quote.bookSlug, book);
    const resolvedBookAuthor = quote.bookAuthor || book?.author || '';
    const titleIsFa = isPersianText(resolvedBookTitle);
    const authorIsFa = isPersianText(resolvedBookAuthor);

    return (
      <div
        ref={ref}
        dir="rtl"
        className={frameClasses}
        data-quote-card="true"
        style={{
          background: backdrop.background,
          color: backdrop.isLight ? '#0f172a' : '#ffffff',
        }}
      >
        {/* Subtle background glow matching highlight color */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-25 blur-3xl"
          style={{
            background: `radial-gradient(circle at 50% 50%, ${backdrop.glowColor}, transparent 70%)`,
          }}
        />

        {/* Top Story Header in 9:16 vertical mode */}
        {aspectRatio === 'story' && (
          <div
            className="relative z-10 w-full flex items-center justify-between px-2 pt-0.5 pb-2 text-xs font-medium opacity-80 shrink-0 whitespace-nowrap select-none"
            style={{ color: backdrop.watermarkColor }}
          >
            <div className="flex items-center gap-1 font-bold whitespace-nowrap">
              <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>کوت روز</span>
            </div>
            <span className="text-[11px] opacity-75 font-semibold whitespace-nowrap" dir="ltr">
              bookzi.ir
            </span>
          </div>
        )}

        {/* Paper Element Wrapper */}
        <div className="relative w-full transition-all duration-300 select-none z-10 my-auto shadow-2xl rounded-xl sm:rounded-2xl">
          {/* Main Paper Body with Clean Aesthetic Styling */}
          <div
            className={cn(
              'relative z-10 flex flex-col w-full overflow-hidden transition-colors duration-300 rounded-xl sm:rounded-2xl border shadow-xl',
              {
                'p-5 sm:p-6 pl-10 sm:pl-12': isNotebook,
                'p-5 sm:p-6': !isNotebook,
              },
            )}
            style={{
              backgroundColor: config.previewColor,
              color: config.textColor,
              borderColor: config.borderColor,
              backgroundImage: isNotebook
                ? 'repeating-linear-gradient(transparent, transparent 24px, rgba(148,163,184,0.35) 25px)'
                : undefined,
            }}
          >
            {/* Lined Notebook Margin & Holes */}
            {isNotebook && (
              <>
                <div
                  aria-hidden="true"
                  className="absolute top-0 bottom-0 left-8 sm:left-9 w-[1.5px] bg-rose-400/60"
                />
                <div
                  aria-hidden="true"
                  className="absolute left-2.5 sm:left-3 top-5 h-3.5 w-3.5 rounded-full bg-stone-900/90 shadow-inner"
                />
                <div
                  aria-hidden="true"
                  className="absolute left-2.5 sm:left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 rounded-full bg-stone-900/90 shadow-inner"
                />
                <div
                  aria-hidden="true"
                  className="absolute left-2.5 sm:left-3 bottom-5 h-3.5 w-3.5 rounded-full bg-stone-900/90 shadow-inner"
                />
              </>
            )}

            {/* Paper Content Header */}
            <div className="relative z-10 flex items-center justify-between gap-3 mb-2.5 pb-2 border-b border-black/10 dark:border-white/10">
              <div className="flex items-center gap-2">
                <QuoteIcon
                  className="h-4 w-4 sm:h-4.5 sm:w-4.5 opacity-75 shrink-0"
                  style={{ color: config.textColor }}
                />
                <span
                  className="text-xs font-extrabold tracking-wider uppercase opacity-80"
                  style={{ color: config.textColor }}
                >
                  برشی از کتاب
                </span>
              </div>
              {quote.pageNumber && (
                <span
                  className="text-xs font-semibold opacity-70"
                  style={{ color: config.subTextColor }}
                >
                  صفحه {toPersianDigits(quote.pageNumber)}
                </span>
              )}
            </div>

            {/* Main Quote Text Body */}
            <div className="relative z-10 space-y-2.5 my-2">
              {hasEn && (
                <div className="group/en relative">
                  {editingField === 'en' && showEditControls ? (
                    <div data-export-ignore="true" className="space-y-1.5">
                      <textarea
                        ref={textareaRef}
                        dir="ltr"
                        aria-label="ویرایش مستقیم متن انگلیسی"
                        value={draftValue}
                        onChange={(e) => {
                          setDraftValue(e.target.value);
                          e.currentTarget.style.height = 'auto';
                          e.currentTarget.style.height = `${e.currentTarget.scrollHeight}px`;
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            e.preventDefault();
                            cancelEdit();
                          } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                            e.preventDefault();
                            commitEdit();
                          }
                        }}
                        onBlur={commitEdit}
                        rows={2}
                        className="w-full resize-none rounded-lg border border-gold-500/70 bg-black/5 p-2 font-serif font-medium text-left outline-none focus:ring-2 focus:ring-gold-500/40"
                        style={{
                          fontSize: `${1.12 * effectiveScale}rem`,
                          lineHeight: 1.5,
                          color: config.textColor,
                        }}
                      />
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            cancelEdit();
                          }}
                          aria-label="انصراف از ویرایش"
                          className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-black/10 text-current hover:bg-rose-500/20"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            commitEdit();
                          }}
                          aria-label="ثبت ویرایش انگلیسی"
                          className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-gold-500 text-white hover:bg-gold-600"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="relative flex items-start gap-1.5">
                      <blockquote
                        dir="ltr"
                        className="flex-1 font-serif font-medium leading-relaxed tracking-normal transition-all text-left"
                        style={{
                          fontSize: `${1.22 * effectiveScale}rem`,
                          lineHeight: 1.55,
                          color: config.textColor,
                          textAlign: 'left',
                        }}
                      >
                        <span
                          className="rounded-[3px] px-1 py-[1px] box-decoration-clone"
                          style={{
                            backgroundColor: marker.bg,
                            boxShadow: marker.id !== 'none' ? `0 0 0 2.5px ${marker.bg}` : undefined,
                          }}
                        >
                          “{enText}”
                        </span>
                      </blockquote>
                      {showEditControls && onEditEn && (
                        <button
                          type="button"
                          data-export-ignore="true"
                          onClick={(e) => {
                            e.stopPropagation();
                            startEditing('en', enText);
                          }}
                          title="ویرایش متن انگلیسی"
                          aria-label="ویرایش متن انگلیسی"
                          className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-black/10 bg-black/5 opacity-60 transition-opacity hover:opacity-100 focus:opacity-100 dark:border-white/15 dark:bg-white/10"
                          style={{ color: config.textColor }}
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {hasFa && (
                <div className="group/fa relative">
                  {editingField === 'fa' && showEditControls ? (
                    <div data-export-ignore="true" className="space-y-1.5">
                      <textarea
                        ref={textareaRef}
                        dir="rtl"
                        aria-label="ویرایش مستقیم متن فارسی"
                        value={draftValue}
                        onChange={(e) => {
                          setDraftValue(e.target.value);
                          e.currentTarget.style.height = 'auto';
                          e.currentTarget.style.height = `${e.currentTarget.scrollHeight}px`;
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            e.preventDefault();
                            cancelEdit();
                          } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                            e.preventDefault();
                            commitEdit();
                          }
                        }}
                        onBlur={commitEdit}
                        rows={2}
                        className="w-full resize-none rounded-lg border border-gold-500/70 bg-black/5 p-2 font-semibold text-right outline-none focus:ring-2 focus:ring-gold-500/40"
                        style={{
                          fontSize: `${0.98 * effectiveScale}rem`,
                          lineHeight: 1.55,
                          color: hasEn ? config.subTextColor : config.textColor,
                        }}
                      />
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            cancelEdit();
                          }}
                          aria-label="انصراف از ویرایش"
                          className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-black/10 text-current hover:bg-rose-500/20"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            commitEdit();
                          }}
                          aria-label="ثبت ویرایش فارسی"
                          className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-gold-500 text-white hover:bg-gold-600"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="relative flex items-start gap-1.5">
                      <p
                        dir="rtl"
                        className="flex-1 leading-relaxed font-semibold transition-all text-right"
                        style={{
                          fontSize: `${1.04 * effectiveScale}rem`,
                          lineHeight: 1.6,
                          color: hasEn ? config.subTextColor : config.textColor,
                          textAlign: 'right',
                        }}
                      >
                        {faText}
                      </p>
                      {showEditControls && onEditFa && (
                        <button
                          type="button"
                          data-export-ignore="true"
                          onClick={(e) => {
                            e.stopPropagation();
                            startEditing('fa', faText);
                          }}
                          title="ویرایش متن فارسی"
                          aria-label="ویرایش متن فارسی"
                          className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-black/10 bg-black/5 opacity-60 transition-opacity hover:opacity-100 focus:opacity-100 dark:border-white/15 dark:bg-white/10"
                          style={{ color: config.textColor }}
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Book Attribution Footer */}
            <div className="relative z-10 mt-3.5 pt-3 border-t border-black/10 dark:border-white/10 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {book ? (
                  <div className="h-10 w-7.5 shrink-0 overflow-hidden rounded-[3px] shadow-xs ring-1 ring-black/15">
                    <BookCover
                      title={book.title}
                      author={book.author}
                      from={book.coverFrom}
                      imageUrl={book.coverImageUrl || book.coverImage || undefined}
                      blurhash={book.coverBlurhash || undefined}
                      to={book.coverTo}
                      accent={book.coverAccent}
                      size="sm"
                    />
                  </div>
                ) : (
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg opacity-80 border border-black/5"
                    style={{ background: 'rgba(0,0,0,0.05)' }}
                  >
                    <BookOpen className="h-4 w-4" style={{ color: config.textColor }} />
                  </span>
                )}
                <div className="min-w-0">
                  <p
                    className={cn(
                      'font-extrabold text-xs sm:text-sm leading-tight truncate',
                      titleIsFa ? 'text-right' : 'text-left',
                    )}
                    dir={titleIsFa ? 'rtl' : 'ltr'}
                    style={{ color: config.textColor }}
                  >
                    {resolvedBookTitle}
                  </p>
                  <p
                    className={cn(
                      'text-xs opacity-75 truncate mt-0.5',
                      authorIsFa ? 'text-right' : 'text-left',
                    )}
                    dir={authorIsFa ? 'rtl' : 'ltr'}
                    style={{ color: config.subTextColor }}
                  >
                    {resolvedBookAuthor}
                    {quote.chapter ? ` · ${quote.chapter}` : ''}
                  </p>
                </div>
              </div>

              {showWatermark && (
                <div className="flex items-center gap-1 opacity-60 shrink-0">
                  <span
                    className="text-[10px] sm:text-xs font-bold tracking-tight uppercase"
                    style={{ color: config.textColor }}
                  >
                    Bookzi
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Bottom Story Footer Watermark */}
        {aspectRatio === 'story' && showWatermark && (
          <div
            className="relative z-10 w-full flex items-center justify-center pt-3 pb-1 shrink-0 select-none"
            style={{ color: backdrop.watermarkColor }}
          >
            <div className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap text-xs font-semibold tracking-wide">
              <BookOpen className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />
              <span className="whitespace-nowrap font-bold">بوکزی</span>
              <span className="opacity-50" aria-hidden="true">
                -
              </span>
              <span
                dir="ltr"
                className="whitespace-nowrap font-medium text-[11px] tracking-normal opacity-90"
              >
                bookzi.ir
              </span>
            </div>
          </div>
        )}
      </div>
    );
  },
);

PaperQuoteCard.displayName = 'PaperQuoteCard';
