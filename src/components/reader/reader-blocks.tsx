'use client';

import { Fragment, memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronDown,
  ChevronUp,
  Info,
  Maximize2,
  Quote as QuoteIcon,
  Sparkles,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type {
  InlineRun,
  OcrLineBox,
  ReaderBlock,
  ReaderTheme,
  ReadingPreferences,
} from '@/lib/reader/types';
import { THEME_STYLES } from '@/lib/reader/types';
import {
  countSpokenWords,
  getActiveWordInParagraph,
  isSpokenWord,
  ParagraphBlock,
} from '@/components/reader/reader-page-view';
import { useTTSWordSync } from '@/hooks/tts-provider';

interface ReaderBlocksProps {
  blocks: ReaderBlock[];
  prefs: ReadingPreferences;
  accent: string;
  chapterTitle?: string;
  pageIndex?: number;
  onMouseUp?: (e: React.MouseEvent) => void;
  onTouchEnd?: (e: React.TouchEvent) => void;
}

/** Map image presentation + theme -> exact CSS filter/blend so diagrams NEVER show white boxes. */
export function getDiagramImageStyle(
  block: Extract<ReaderBlock, { type: 'image' }>,
  theme: ReaderTheme,
): {
  imgStyle: React.CSSProperties;
  frameStyle: React.CSSProperties;
  frameClass: string;
} {
  const isDark = theme === 'dark' || theme === 'high-contrast';
  const s = THEME_STYLES[theme];

  // Transparent monochrome ink diagram: ink adopts each theme's exact paper palette!
  if (block.isTransparent && block.isMonochrome) {
    if (theme === 'high-contrast') {
      return {
        imgStyle: { filter: 'invert(1) contrast(1.08)' },
        frameStyle: {},
        frameClass: 'bg-transparent',
      };
    }
    if (theme === 'dark') {
      return {
        imgStyle: {
          filter: 'invert(0.91) sepia(0.14) saturate(0.65) brightness(1.04)',
          opacity: 0.94,
        },
        frameStyle: {},
        frameClass: 'bg-transparent',
      };
    }
    if (theme === 'sepia') {
      return {
        imgStyle: {
          filter: 'sepia(0.32) brightness(0.94) contrast(1.04)',
          mixBlendMode: 'multiply',
          opacity: 0.92,
        },
        frameStyle: {},
        frameClass: 'bg-transparent',
      };
    }
    return {
      imgStyle: { opacity: 0.92, mixBlendMode: 'multiply' },
      frameStyle: {},
      frameClass: 'bg-transparent',
    };
  }

  // Colored chart / non-transparent graphic with a light/white background
  if (block.presentation === 'diagram' && block.hasLightBg) {
    if (isDark) {
      // Soft muted parchment mat (never harsh blinding white!) preserves color meaning
      return {
        imgStyle: {
          mixBlendMode: 'multiply',
          opacity: 0.95,
        },
        frameStyle: {
          background: theme === 'high-contrast' ? '#ece8df' : '#dfd8ca',
          borderColor: s.border,
        },
        frameClass: 'rounded-2xl border p-3 sm:p-4 shadow-sm',
      };
    }
    return {
      imgStyle: {
        mixBlendMode: 'multiply',
        opacity: 0.95,
      },
      frameStyle: {},
      frameClass: 'bg-transparent',
    };
  }

  // Publisher logo (e.g. colophon/imprint)
  if (block.presentation === 'logo') {
    return {
      imgStyle: isDark
        ? { filter: 'invert(0.9) sepia(0.1)', opacity: 0.8 }
        : { mixBlendMode: 'multiply', opacity: 0.8 },
      frameStyle: {},
      frameClass: 'bg-transparent',
    };
  }

  // Full-color photo / artwork
  return {
    imgStyle: {},
    frameStyle: { borderColor: s.border },
    frameClass: 'overflow-hidden rounded-2xl border shadow-sm',
  };
}

function highlightTextSegment(
  text: string,
  state: { wordIdx: number },
  targetWordIdx: number,
  accent: string,
  keyPrefix: string,
): React.ReactNode {
  const tokens = text.split(/([—–]|\s+)/);
  return tokens.map((token, idx) => {
    if (/^\s*$/.test(token) || /^[—–]$/.test(token)) {
      return token;
    }
    const isWord = isSpokenWord(token);
    if (isWord) {
      state.wordIdx++;
    }
    if (!isWord || state.wordIdx !== targetWordIdx) {
      return token;
    }
    return (
      <span
        key={`${keyPrefix}-${idx}`}
        data-tts-active-word="true"
        className="inline rounded-md px-1 py-0.5 font-semibold transition-colors duration-100"
        style={{
          background: accent + '2e',
          color: accent,
          borderBottom: `2px solid ${accent}`,
        }}
      >
        {token}
      </span>
    );
  });
}

function RichRuns({
  runs,
  accent,
  onFootnoteClick,
  targetWordIdx = -1,
}: {
  runs: InlineRun[];
  accent: string;
  onFootnoteClick?: (refId: string) => void;
  targetWordIdx?: number;
}) {
  const wordState = { wordIdx: -1 };
  const renderText = (text: string, keyPrefix: string) =>
    targetWordIdx >= 0
      ? highlightTextSegment(text, wordState, targetWordIdx, accent, keyPrefix)
      : text;

  return (
    <>
      {runs.map((run, idx) => {
        const kp = `r${idx}`;
        switch (run.type) {
          case 'bold':
            return (
              <strong key={idx} className="font-bold">
                {renderText(run.text, kp)}
              </strong>
            );
          case 'italic':
            return (
              <em key={idx} className="italic">
                {renderText(run.text, kp)}
              </em>
            );
          case 'code':
            return (
              <code
                key={idx}
                className="rounded px-1.5 py-0.5 font-mono text-[0.86em]"
                style={{ background: accent + '1a', color: accent }}
              >
                {renderText(run.text, kp)}
              </code>
            );
          case 'sup':
            if (run.refId && onFootnoteClick) {
              return (
                <sup key={idx}>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onFootnoteClick(run.refId!);
                    }}
                    className="mx-0.5 inline-flex min-w-[1.2em] items-center justify-center rounded-full px-1 text-[0.72em] font-bold transition-opacity hover:opacity-80"
                    style={{
                      background: accent + '26',
                      color: accent,
                    }}
                    aria-label={`پانویس ${run.text}`}
                    title="نمایش پانویس"
                  >
                    {run.text}
                  </button>
                </sup>
              );
            }
            return (
              <sup key={idx} className="text-[0.74em]">
                {run.text}
              </sup>
            );
          case 'sub':
            return (
              <sub key={idx} className="text-[0.74em]">
                {run.text}
              </sub>
            );
          case 'link':
            return (
              <a
                key={idx}
                href={run.href}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="underline decoration-dotted underline-offset-4 transition-opacity hover:opacity-75"
                style={{ color: accent }}
              >
                {renderText(run.text, kp)}
              </a>
            );
          default:
            return <Fragment key={idx}>{renderText(run.text, kp)}</Fragment>;
        }
      })}
    </>
  );
}

/**
 * Lightweight TTS-synced wrapper for rich-run blocks (headings, formatted
 * paragraphs with bold/italic/footnotes, quotes) so word-by-word highlighting
 * NEVER skips blocks that contain inline styling or superscript markers.
 */
function TTSSyncedRichText({
  text,
  runs,
  accent,
  blockId,
  pageIndex,
  onFootnoteClick,
}: {
  text: string;
  runs?: InlineRun[];
  accent: string;
  blockId?: string;
  pageIndex?: number;
  onFootnoteClick?: (refId: string) => void;
}) {
  const tts = useTTSWordSync();

  const targetWordIdx = useMemo(() => {
    if ((!tts.isPlaying && !tts.isPaused) || !tts.currentText || !text) return -1;
    if (
      tts.activeContext?.pageIndex !== undefined &&
      pageIndex !== undefined &&
      tts.activeContext.pageIndex !== pageIndex
    ) {
      return -1;
    }
    if (tts.activeContext?.blockId && blockId && tts.activeContext.blockId !== blockId) {
      return -1;
    }
    const wordIdx = getActiveWordInParagraph(text, tts.currentText, tts.activeWordIndex);
    return wordIdx >= 0 && wordIdx < countSpokenWords(text) ? wordIdx : -1;
  }, [
    tts.isPlaying,
    tts.isPaused,
    tts.currentText,
    tts.activeWordIndex,
    tts.activeContext,
    pageIndex,
    blockId,
    text,
  ]);

  if (runs && runs.length > 0) {
    return (
      <RichRuns
        runs={runs}
        accent={accent}
        onFootnoteClick={onFootnoteClick}
        targetWordIdx={targetWordIdx}
      />
    );
  }
  if (targetWordIdx < 0) return <>{text}</>;
  const wordState = { wordIdx: -1 };
  return <>{highlightTextSegment(text, wordState, targetWordIdx, accent, 't')}</>;
}

/**
 * Invisible, pixel-aligned Live Text layer rendered over diagrams/images.
 *
 * Works identically across iOS Safari, Android Chrome, Desktop Chrome/Edge,
 * Firefox, and offline PWAs with 0 ms runtime latency and 0% server CPU load:
 *  - Precomputed percentage bounding boxes scale perfectly at every viewport width.
 *  - `ResizeObserver` measures exact rendered height so word font sizes track the
 *    drawn text pixels on every phone screen without relying on modern-only units.
 *  - Real HTML text nodes mean native mouse drag, mobile long-press selection,
 *    copy, dictionary lookup, vocabulary saving, TTS, and persistent highlights
 *    all work automatically via Bookzi's existing selection/highlight hooks.
 */
function OcrWordSpan({
  word,
  boxWidth,
  boxHeight,
}: {
  word: { text: string; x: number; y: number; w: number; h: number };
  boxWidth: number;
  boxHeight: number;
}) {
  const spanRef = useRef<HTMLSpanElement>(null);
  const [scaleX, setScaleX] = useState(1);

  const pxFont = boxHeight > 0 ? Math.max(8, (word.h / 100) * boxHeight * 0.92) : undefined;
  const targetPxW = boxWidth > 0 ? (word.w / 100) * boxWidth : 0;

  useLayoutEffect(() => {
    const el = spanRef.current;
    if (!el || targetPxW <= 0) return;
    // Measure natural glyph width (temporarily unscaled) so we stretch the
    // invisible span to match the exact drawn word width — PDF.js style!
    const naturalW = el.scrollWidth || el.getBoundingClientRect().width;
    if (naturalW > 0) {
      const ratio = targetPxW / naturalW;
      if (Number.isFinite(ratio) && ratio > 0.3 && ratio < 4) {
        setScaleX(ratio);
      }
    }
  }, [targetPxW, pxFont, word.text]);

  return (
    <span
      ref={spanRef}
      data-ocr-word="true"
      className="reader-ocr-word pointer-events-auto absolute inline-block cursor-text select-text whitespace-nowrap leading-none text-transparent"
      style={{
        left: `${word.x}%`,
        top: `${word.y}%`,
        height: `${word.h}%`,
        lineHeight: boxHeight > 0 ? `${(word.h / 100) * boxHeight}px` : 1,
        fontSize: pxFont ? `${pxFont}px` : `${Math.max(10, word.h * 0.9)}cqh`,
        transform: `scaleX(${scaleX})`,
        transformOrigin: 'left center',
        WebkitUserSelect: 'text',
        WebkitTouchCallout: 'default',
      }}
    >
      {word.text}
    </span>
  );
}

function OcrTextLayer({ lines, accent }: { lines: OcrLineBox[]; accent: string }) {
  const layerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const el = layerRef.current;
    if (!el) return;
    const update = () => setSize({ w: el.clientWidth || 0, h: el.clientHeight || 0 });
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  if (!lines || lines.length === 0) return null;

  return (
    <div
      ref={layerRef}
      dir="ltr"
      data-ocr-layer="true"
      className="reader-ocr-layer pointer-events-none absolute inset-0 select-text overflow-hidden"
      style={
        {
          '--ocr-sel-bg': `${accent}44`,
        } as React.CSSProperties
      }
    >
      {lines.map((line, lIdx) => (
        <div key={lIdx} className="contents" data-ocr-line={line.text}>
          {line.words.map((word, wIdx) => (
            <Fragment key={wIdx}>
              <OcrWordSpan word={word} boxWidth={size.w} boxHeight={size.h} />
              {wIdx < line.words.length - 1 && (
                <span
                  className="pointer-events-none select-text text-transparent"
                  style={{
                    position: 'absolute',
                    left: `${word.x + word.w}%`,
                    top: `${word.y}%`,
                    fontSize: '1px',
                  }}
                >
                  {' '}
                </span>
              )}
            </Fragment>
          ))}
        </div>
      ))}
    </div>
  );
}

function FigureBlock({
  block,
  prefs,
  accent,
  pageIndex,
  onMouseUp,
  onTouchEnd,
}: {
  block: Extract<ReaderBlock, { type: 'image' }>;
  prefs: ReadingPreferences;
  accent: string;
  pageIndex?: number;
  onMouseUp?: (e: React.MouseEvent) => void;
  onTouchEnd?: (e: React.TouchEvent) => void;
}) {
  const [zoomed, setZoomed] = useState(false);
  const [showGlossary, setShowGlossary] = useState(false);
  const s = THEME_STYLES[prefs.theme];
  const isFaPrimary = prefs.language === 'farsi';
  const primaryDir = isFaPrimary ? 'rtl' : 'ltr';
  const secondaryDir = isFaPrimary ? 'ltr' : 'rtl';

  // Close zoom lightbox immediately on Escape (capture phase beats focus mode)
  useEffect(() => {
    if (!zoomed) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setZoomed(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [zoomed]);

  // Pick single visual anchor styling (never duplicate the image!)
  const { imgStyle, frameStyle, frameClass } = useMemo(
    () => getDiagramImageStyle(block, prefs.theme),
    [block, prefs.theme],
  );

  // Above-image label & title (compact, never repeated clumsily)
  const labelPrimary = isFaPrimary
    ? block.figureLabelFa || block.figureLabel
    : block.figureLabel || block.figureLabelFa;
  const labelSecondary =
    prefs.showSubtitles && block.figureLabel && block.figureLabelFa
      ? isFaPrimary
        ? block.figureLabel
        : block.figureLabelFa
      : undefined;

  const titlePrimary = isFaPrimary
    ? block.titleFa || block.titleEn
    : block.titleEn || block.titleFa;
  const titleSecondary =
    prefs.showSubtitles && block.titleEn && block.titleFa
      ? isFaPrimary
        ? block.titleEn
        : block.titleFa
      : undefined;

  // Below-image caption & credit
  const capPrimary = isFaPrimary
    ? block.captionFa || block.captionEn
    : block.captionEn || block.captionFa;
  const capSecondary =
    prefs.showSubtitles && block.captionEn && block.captionFa
      ? isFaPrimary
        ? block.captionEn
        : block.captionFa
      : undefined;

  const creditPrimary = isFaPrimary
    ? block.creditFa || block.creditEn
    : block.creditEn || block.creditFa;

  // Side-by-side comparison labels (e.g. BEFORE | AFTER)
  const hasSideLabels = Boolean(block.sideLabelsEn && block.sideLabelsEn.length >= 2);
  const hasOcr = Boolean(block.ocrLines && block.ocrLines.length > 0);
  const isSmallLogo = block.presentation === 'logo';
  // On phones, diagrams always use full width so labels stay readable;
  // on desktop (sm+), respect the book's intended centered width.
  const desktopMaxWidth = isSmallLogo
    ? '140px'
    : block.maxWidthPct && block.maxWidthPct < 100
      ? `${Math.max(48, block.maxWidthPct)}%`
      : block.aspectRatio && block.aspectRatio < 0.9
        ? '76%'
        : '100%';

  return (
    <>
      <figure
        className={cn(
          'mx-auto my-8 flex w-full flex-col items-center sm:my-10 sm:max-w-[var(--fig-max)]',
          isSmallLogo ? 'my-5 max-w-[140px] opacity-80' : 'max-w-full',
        )}
        style={{ '--fig-max': desktopMaxWidth } as React.CSSProperties}
        onClick={(e) => e.stopPropagation()}
      >
        {/* ---- Text ABOVE the image (label badge + title + optional BEFORE/AFTER) ---- */}
        {(labelPrimary || titlePrimary) && (
          <div
            className="mb-3 flex w-full flex-col items-center gap-1.5 text-center"
            dir={primaryDir}
          >
            {labelPrimary && (
              <div
                className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold tracking-wide"
                style={{
                  borderColor: accent + '45',
                  background: accent + '14',
                  color: accent,
                }}
              >
                <span>{labelPrimary}</span>
                {labelSecondary && (
                  <>
                    <span className="opacity-45">·</span>
                    <span className="font-medium opacity-75" dir={secondaryDir}>
                      {labelSecondary}
                    </span>
                  </>
                )}
              </div>
            )}
            {titlePrimary && (
              <div className="space-y-0.5">
                <p className="text-[0.94em] font-bold tracking-tight" style={{ color: s.text }}>
                  {titlePrimary}
                </p>
                {titleSecondary && (
                  <p
                    className="text-[0.78em] opacity-70"
                    style={{ color: s.muted }}
                    dir={secondaryDir}
                  >
                    {titleSecondary}
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {/* Side-by-side spatial headers (e.g. BEFORE / AFTER matching left & right diagram halves) */}
        {hasSideLabels && (
          <div
            className="mb-2 grid w-full grid-cols-2 gap-4 px-2 text-center text-[0.76em] font-bold uppercase tracking-widest"
            dir="ltr"
            style={{ color: accent }}
          >
            {block.sideLabelsEn!.slice(0, 2).map((lbl, i) => {
              const faPair = block.sideLabelsFa?.[i];
              return (
                <div key={i} className="flex flex-col items-center">
                  <span>{lbl}</span>
                  {prefs.showSubtitles && faPair && (
                    <span
                      className="text-[0.95em] font-medium normal-case tracking-normal opacity-75"
                      dir="rtl"
                      style={{ color: s.muted }}
                    >
                      {faPair}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* ---- Single Shared Image Anchor (zero duplication + Live Text OCR overlay!) ---- */}
        <div
          className={cn(
            'group/fig relative w-full transition-transform duration-200',
            frameClass,
            !isSmallLogo && !hasOcr ? 'cursor-zoom-in' : '',
          )}
          style={frameStyle}
          role={!isSmallLogo && !hasOcr ? 'button' : undefined}
          tabIndex={!isSmallLogo && !hasOcr ? 0 : undefined}
          aria-label={
            !isSmallLogo && !hasOcr
              ? `بزرگ‌نمایی ${labelPrimary || block.alt || 'تصویر'}`
              : undefined
          }
          onClick={(e) => {
            if (isSmallLogo) return;
            // Never hijack click/drag when the user selected text inside a diagram!
            const sel = window.getSelection()?.toString().trim();
            if (sel) return;
            const target = e.target as HTMLElement;
            if (target.closest('[data-ocr-word="true"]')) return;
            setZoomed(true);
          }}
          onMouseUp={hasOcr ? onMouseUp : undefined}
          onTouchEnd={hasOcr ? onTouchEnd : undefined}
          onKeyDown={(e) => {
            if (!isSmallLogo && !hasOcr && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              setZoomed(true);
            }
          }}
        >
          {/* Tight relative box matches the exact image pixels so OCR % coords align 1:1 on every screen */}
          <div className="relative w-full">
            {/* eslint-disable-next-line @next/next/no-img-element -- Book assets may carry dynamic alpha filters & blend modes inside reader themes */}
            <img
              src={block.url}
              alt={block.alt || capPrimary || labelPrimary || ''}
              width={block.width}
              height={block.height}
              loading="lazy"
              decoding="async"
              draggable={false}
              className={cn(
                'pointer-events-none mx-auto block h-auto max-w-full select-none',
                isSmallLogo ? 'max-h-14 w-auto object-contain' : 'w-full object-contain',
              )}
              style={{
                ...imgStyle,
                WebkitTouchCallout: 'none',
              }}
            />
            {hasOcr && block.ocrLines && <OcrTextLayer lines={block.ocrLines} accent={accent} />}
          </div>
        </div>

        {/* Zoom trigger placed cleanly BELOW the bottom corner — NEVER overlaps chart pixels on desktop or phone! */}
        {!isSmallLogo && (
          <div className="mt-2.5 flex w-full justify-end px-0.5" dir="rtl">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setZoomed(true);
              }}
              aria-label={`بزرگ‌نمایی ${labelPrimary || block.alt || 'تصویر'}`}
              title="بزرگ‌نمایی نمودار"
              className="inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium opacity-75 transition-opacity hover:opacity-100 active:scale-95"
              style={{
                borderColor: s.border,
                background: accent + '0d',
                color: accent,
              }}
            >
              <Maximize2 className="h-3.5 w-3.5 shrink-0" />
              <span>بزرگ‌نمایی</span>
            </button>
          </div>
        )}

        {/* ---- Text BELOW the image (bilingual caption + optional credit + legend) ---- */}
        {(capPrimary || creditPrimary || (block.labels && block.labels.length > 0)) && (
          <figcaption className="mt-3 w-full space-y-2.5 px-1 sm:px-0">
            {capPrimary && (
              <p
                className="text-[0.82em] leading-[1.78] sm:text-[0.84em] sm:leading-relaxed"
                dir={primaryDir}
                style={{
                  color: s.muted,
                  textAlign: primaryDir === 'rtl' ? 'right' : 'left',
                  textWrap: 'pretty',
                }}
              >
                {capPrimary}
              </p>
            )}
            {capSecondary && (
              <div
                className="rounded-lg py-1.5 text-[0.82em] leading-relaxed"
                dir={secondaryDir}
                style={{
                  borderInlineStart: `3px solid ${accent}`,
                  paddingInlineStart: '0.75rem',
                  paddingInlineEnd: '0.5rem',
                  background: accent + '0c',
                  color: s.text,
                  opacity: 0.84,
                  textAlign: secondaryDir === 'rtl' ? 'right' : 'left',
                }}
              >
                {capSecondary}
              </div>
            )}
            {creditPrimary && (
              <p className="text-[0.72em] opacity-60" dir={primaryDir} style={{ color: s.muted }}>
                {creditPrimary}
              </p>
            )}

            {/* Collapsible legend for text baked inside raster diagrams */}
            {block.labels && block.labels.length > 0 && (
              <div className="pt-1" dir="rtl">
                <button
                  type="button"
                  onClick={() => setShowGlossary((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-opacity hover:opacity-80"
                  style={{
                    borderColor: s.border,
                    background: accent + '0e',
                    color: accent,
                  }}
                >
                  <span>راهنمای اصطلاحات نمودار</span>
                  {showGlossary ? (
                    <ChevronUp className="h-3 w-3" />
                  ) : (
                    <ChevronDown className="h-3 w-3" />
                  )}
                </button>
                {showGlossary && (
                  <div
                    className="mt-2 flex flex-wrap gap-1.5 rounded-xl border p-2.5"
                    style={{ borderColor: s.border, background: s.bg }}
                  >
                    {block.labels.map((pair, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px]"
                        style={{ borderColor: s.border, color: s.text }}
                      >
                        <span dir="ltr" className="font-mono opacity-80">
                          {pair.en}
                        </span>
                        {pair.fa && (
                          <>
                            <span className="opacity-40">←</span>
                            <span className="font-semibold" style={{ color: accent }}>
                              {pair.fa}
                            </span>
                          </>
                        )}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </figcaption>
        )}
      </figure>

      {/* ---- Fullscreen Theme-Aware Zoom Lightbox (portaled to document.body
           so reader's drop-shadow/overflow NEVER traps fixed positioning!) ---- */}
      {zoomed &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[99999] flex cursor-zoom-out items-center justify-center p-4 pt-16 sm:p-8 sm:pt-20 backdrop-blur-md"
            style={{ background: s.bg + 'f2', color: s.text }}
            role="dialog"
            aria-modal="true"
            aria-label={labelPrimary || block.alt || 'نمایش بزرگ تصویر'}
            onClick={(e) => {
              e.stopPropagation();
              // Clicking backdrop closes lightbox immediately
              if (window.getSelection()?.toString().trim()) return;
              setZoomed(false);
            }}
          >
            {/* Big, unmistakable fixed close button (works on touch & desktop) */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setZoomed(false);
              }}
              aria-label="بستن"
              className="fixed end-4 top-4 z-[100000] flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-bold shadow-lg transition-transform hover:scale-105 active:scale-95"
              style={{
                borderColor: s.border,
                background: s.bg,
                color: s.text,
              }}
            >
              <X className="h-5 w-5" />
              <span>بستن</span>
            </button>

            <div
              className="flex max-h-[86vh] max-w-5xl cursor-default flex-col items-center gap-4 overflow-auto rounded-2xl p-2"
              data-paragraph-index={pageIndex}
              data-block-id={block.id}
              onClick={(e) => e.stopPropagation()}
            >
              {(labelPrimary || titlePrimary) && (
                <p className="text-center text-sm font-bold" style={{ color: accent }}>
                  {[labelPrimary, titlePrimary].filter(Boolean).join(' · ')}
                </p>
              )}
              <div
                className={cn('relative max-w-full', frameClass)}
                style={frameStyle}
                onMouseUp={hasOcr ? onMouseUp : undefined}
                onTouchEnd={hasOcr ? onTouchEnd : undefined}
              >
                <div className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={block.url}
                    alt={block.alt || ''}
                    draggable={false}
                    className="pointer-events-none block max-h-[70vh] w-auto max-w-full select-none object-contain"
                    style={{ ...imgStyle, WebkitTouchCallout: 'none' }}
                  />
                  {hasOcr && block.ocrLines && (
                    <OcrTextLayer lines={block.ocrLines} accent={accent} />
                  )}
                </div>
              </div>
              {capPrimary && (
                <p
                  className="max-w-2xl text-center text-xs leading-relaxed opacity-85"
                  dir={primaryDir}
                  style={{ color: s.muted }}
                >
                  {capPrimary}
                </p>
              )}
              <p className="text-[11px] opacity-55" style={{ color: s.muted }}>
                برای بستن روی اطراف کلیک کنید یا کلید Esc را بزنید
              </p>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

function TableBlockView({
  block,
  prefs,
  accent,
}: {
  block: Extract<ReaderBlock, { type: 'table' }>;
  prefs: ReadingPreferences;
  accent: string;
}) {
  const s = THEME_STYLES[prefs.theme];
  const isFaPrimary = prefs.language === 'farsi';
  const primaryDir = isFaPrimary ? 'rtl' : 'ltr';
  const secondaryDir = isFaPrimary ? 'ltr' : 'rtl';

  const labelPrimary = isFaPrimary
    ? block.tableLabelFa || block.tableLabel
    : block.tableLabel || block.tableLabelFa;
  const titlePrimary = isFaPrimary
    ? block.titleFa || block.titleEn
    : block.titleEn || block.titleFa;
  const titleSecondary =
    prefs.showSubtitles && block.titleEn && block.titleFa
      ? isFaPrimary
        ? block.titleEn
        : block.titleFa
      : undefined;

  const capPrimary = isFaPrimary
    ? block.captionFa || block.captionEn
    : block.captionEn || block.captionFa;
  const capSecondary =
    prefs.showSubtitles && block.captionEn && block.captionFa
      ? isFaPrimary
        ? block.captionEn
        : block.captionFa
      : undefined;

  return (
    <div
      className="my-8 overflow-hidden rounded-2xl border"
      style={{
        borderColor: s.border,
        background: accent + '06',
      }}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Table Header Bar */}
      {(labelPrimary || titlePrimary) && (
        <div
          className="flex flex-col gap-1 border-b px-4 py-3 text-center"
          style={{ borderColor: s.border, background: accent + '12' }}
          dir={primaryDir}
        >
          {labelPrimary && (
            <span
              className="text-[10px] font-bold tracking-widest opacity-80"
              style={{ color: accent }}
            >
              {labelPrimary}
            </span>
          )}
          {titlePrimary && (
            <h4 className="text-[0.88em] font-bold tracking-tight" style={{ color: s.text }}>
              {titlePrimary}
            </h4>
          )}
          {titleSecondary && (
            <p className="text-[0.76em] opacity-70" style={{ color: s.muted }} dir={secondaryDir}>
              {titleSecondary}
            </p>
          )}
        </div>
      )}

      {/* Variant A: Grouped Card-Table (e.g. Four Laws summary / Habits Scorecard / Examples) */}
      {block.sections && block.sections.length > 0 ? (
        <div className="divide-y" style={{ borderColor: s.border }}>
          {block.sections.map((sec, idx) => {
            const hPrimary = isFaPrimary ? sec.headingFa || sec.headingEn : sec.headingEn;
            const hSecondary =
              prefs.showSubtitles && sec.headingFa && sec.headingEn
                ? isFaPrimary
                  ? sec.headingEn
                  : sec.headingFa
                : undefined;
            const items = isFaPrimary && sec.itemsFa?.length ? sec.itemsFa : sec.itemsEn;
            const secItemsSecondary =
              prefs.showSubtitles && sec.itemsFa?.length
                ? isFaPrimary
                  ? sec.itemsEn
                  : sec.itemsFa
                : undefined;
            const itemRuns = !isFaPrimary ? sec.itemsRunsEn : sec.itemsRunsFa;

            return (
              <div key={idx} className="p-4" style={{ borderColor: s.border }}>
                {hPrimary && (
                  <div className="mb-2.5 flex flex-wrap items-baseline gap-2" dir={primaryDir}>
                    <span className="text-[0.84em] font-bold" style={{ color: accent }}>
                      {hPrimary}
                    </span>
                    {hSecondary && (
                      <span
                        className="text-[0.74em] opacity-65"
                        dir={secondaryDir}
                        style={{ color: s.muted }}
                      >
                        ({hSecondary})
                      </span>
                    )}
                  </div>
                )}
                <ul className="space-y-2" dir={primaryDir}>
                  {items.map((item, i) => (
                    <li key={i} className="text-[0.86em] leading-relaxed" style={{ color: s.text }}>
                      <div className="flex items-start gap-2">
                        <span
                          aria-hidden="true"
                          className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full"
                          style={{ background: accent }}
                        />
                        <div className="space-y-1">
                          <p>
                            {itemRuns?.[i] ? <RichRuns runs={itemRuns[i]} accent={accent} /> : item}
                          </p>
                          {secItemsSecondary?.[i] && (
                            <p
                              className="text-[0.9em] opacity-75"
                              dir={secondaryDir}
                              style={{ color: s.muted }}
                            >
                              {secItemsSecondary[i]}
                            </p>
                          )}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      ) : (
        /* Variant B: Classic Responsive Grid Table */
        <div className="overflow-x-auto" dir={primaryDir}>
          <table className="w-full min-w-[460px] border-collapse text-[0.84em]">
            {block.headersEn && block.headersEn.length > 0 && (
              <thead>
                <tr style={{ background: accent + '16' }}>
                  {block.headersEn.map((hdr, colIdx) => {
                    const faHdr = block.headersFa?.[colIdx];
                    const main = isFaPrimary ? faHdr || hdr : hdr;
                    const sub =
                      prefs.showSubtitles && faHdr ? (isFaPrimary ? hdr : faHdr) : undefined;
                    return (
                      <th
                        key={colIdx}
                        className="border-b px-3.5 py-2.5 text-start font-bold"
                        style={{ borderColor: s.border, color: accent }}
                      >
                        <div>{main}</div>
                        {sub && (
                          <div className="text-[0.84em] font-normal opacity-70" dir={secondaryDir}>
                            {sub}
                          </div>
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>
            )}
            <tbody>
              {block.rowsEn.map((row, rIdx) => (
                <tr
                  key={rIdx}
                  style={{
                    background: rIdx % 2 === 1 ? accent + '08' : 'transparent',
                  }}
                >
                  {row.map((cell, cIdx) => {
                    const faCell = block.rowsFa?.[rIdx]?.[cIdx];
                    const main = isFaPrimary ? faCell || cell : cell;
                    const sub =
                      prefs.showSubtitles && faCell ? (isFaPrimary ? cell : faCell) : undefined;
                    return (
                      <td
                        key={cIdx}
                        className="border-b px-3.5 py-2.5 align-top leading-relaxed last:border-b-0"
                        style={{ borderColor: s.border + '99', color: s.text }}
                      >
                        <div>{main}</div>
                        {sub && (
                          <div
                            className="mt-1 text-[0.88em] opacity-75"
                            dir={secondaryDir}
                            style={{ color: s.muted }}
                          >
                            {sub}
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Table Footer Caption */}
      {(capPrimary || block.creditEn) && (
        <div
          className="space-y-1 border-t px-4 py-2.5 text-[0.8em]"
          style={{ borderColor: s.border, color: s.muted }}
          dir={primaryDir}
        >
          {capPrimary && <p>{capPrimary}</p>}
          {capSecondary && (
            <p className="opacity-75" dir={secondaryDir}>
              {capSecondary}
            </p>
          )}
          {block.creditEn && <p className="text-[0.86em] opacity-60">{block.creditEn}</p>}
        </div>
      )}
    </div>
  );
}

export const ReaderBlocksView = memo(function ReaderBlocksView({
  blocks,
  prefs,
  accent,
  chapterTitle,
  pageIndex,
  onMouseUp,
  onTouchEnd,
}: ReaderBlocksProps) {
  const s = THEME_STYLES[prefs.theme];
  const isFaPrimary = prefs.language === 'farsi';
  const primaryDir = isFaPrimary ? 'rtl' : 'ltr';
  const secondaryDir = isFaPrimary ? 'ltr' : 'rtl';
  const [activeFootnoteId, setActiveFootnoteId] = useState<string | null>(null);

  // Detect Epigraph / dictionary-definition opener pages (e.g. Atomic Habits'
  // "a·tom·ic / əˈtämik / 1. ... 2. ..." & "hab·it / ˈhabət / 1. ...")
  const isEpigraph = useMemo(() => {
    if (chapterTitle && /epigraph/i.test(chapterTitle)) return true;
    return false;
  }, [chapterTitle]);

  const epigraphEntries = useMemo(() => {
    if (!isEpigraph) return null;
    const entries: Array<{ word: string; phonetic?: string; defs: string[] }> = [];
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      if (b.type === 'paragraph' && b.english.includes('·') && b.english.length < 40) {
        const next = blocks[i + 1];
        const nextNext = blocks[i + 2];
        const phonetic =
          next &&
          next.type === 'paragraph' &&
          next.english.length < 40 &&
          !next.english.includes(' ')
            ? next.english
            : undefined;
        const listBlk = phonetic ? nextNext : next;
        const defs = listBlk && listBlk.type === 'list' ? listBlk.itemsEn : [];
        entries.push({ word: b.english, phonetic, defs });
        i += (phonetic ? 1 : 0) + (listBlk && listBlk.type === 'list' ? 1 : 0);
      }
    }
    return entries.length > 0 ? entries : null;
  }, [isEpigraph, blocks]);

  const footnotes = useMemo(
    () =>
      blocks.filter((b): b is Extract<ReaderBlock, { type: 'footnote' }> => b.type === 'footnote'),
    [blocks],
  );
  const bodyBlocks = useMemo(() => blocks.filter((b) => b.type !== 'footnote'), [blocks]);

  const handleFootnoteClick = (refId: string) => {
    setActiveFootnoteId((prev) => (prev === refId ? null : refId));
  };

  if (epigraphEntries) {
    return (
      <div
        className="my-10 rounded-3xl border px-6 py-8 sm:px-10 sm:py-10"
        style={{
          borderColor: accent + '35',
          background: accent + '08',
        }}
        onMouseUp={onMouseUp}
        onTouchEnd={onTouchEnd}
      >
        <div className="mb-7 flex flex-col items-center gap-1.5 text-center" dir="rtl">
          <span
            className="inline-flex items-center gap-1.5 rounded-full border px-3 py-0.5 text-[11px] font-bold"
            style={{ borderColor: accent + '45', background: accent + '14', color: accent }}
          >
            <Sparkles className="h-3 w-3" />
            <span>دیباچه · تعریف واژه‌های کلیدی عنوان کتاب</span>
          </span>
        </div>
        <div className="divide-y" style={{ borderColor: s.border }} dir="ltr" lang="en">
          {epigraphEntries.map((entry, idx) => (
            <div key={idx} className="py-5 first:pt-0 last:pb-0" style={{ borderColor: s.border }}>
              <div className="mb-2 flex flex-wrap items-baseline gap-3">
                <h3
                  className="text-2xl font-extrabold tracking-tight sm:text-3xl"
                  style={{ color: accent }}
                >
                  {entry.word}
                </h3>
                {entry.phonetic && (
                  <span
                    className="rounded-md px-2 py-0.5 font-mono text-sm opacity-80"
                    style={{ background: accent + '14', color: s.muted }}
                  >
                    /{entry.phonetic}/
                  </span>
                )}
              </div>
              {entry.defs.length > 0 && (
                <ol
                  className="list-decimal space-y-1.5 ps-5 text-[0.95em] leading-relaxed"
                  style={{ color: s.text }}
                >
                  {entry.defs.map((d, dIdx) => (
                    <li key={dIdx}>{d}</li>
                  ))}
                </ol>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div
      className="space-y-5"
      style={{
        fontSize: `${prefs.fontSize}px`,
        lineHeight: prefs.lineHeight,
        letterSpacing: `${prefs.letterSpacing}em`,
        color: 'inherit',
      }}
      onMouseUp={onMouseUp}
      onTouchEnd={onTouchEnd}
    >
      {bodyBlocks.map((block) => {
        switch (block.type) {
          case 'heading': {
            const Tag = block.level === 1 ? 'h2' : block.level === 2 ? 'h3' : 'h4';
            const sizeDelta = block.level === 1 ? 8 : block.level === 2 ? 5 : 2;
            const mainText = isFaPrimary ? block.farsi || block.english : block.english;
            const subText =
              prefs.showSubtitles && block.farsi
                ? isFaPrimary
                  ? block.english
                  : block.farsi
                : undefined;

            return (
              <div key={block.id} data-block-id={block.id} className="pt-3" dir={primaryDir}>
                <Tag
                  className="font-bold tracking-tight"
                  style={{
                    fontSize: `${prefs.fontSize + sizeDelta}px`,
                    lineHeight: 1.35,
                    color: block.level <= 2 ? accent : s.text,
                  }}
                >
                  <TTSSyncedRichText
                    text={mainText}
                    runs={!isFaPrimary ? block.runsEn : block.runsFa}
                    accent={accent}
                    blockId={block.id}
                    pageIndex={pageIndex}
                    onFootnoteClick={handleFootnoteClick}
                  />
                </Tag>
                {subText && (
                  <p
                    className="mt-1.5 text-[0.84em] opacity-75"
                    dir={secondaryDir}
                    style={{
                      borderInlineStart: `3px solid ${accent}`,
                      paddingInlineStart: '0.75rem',
                      color: s.muted,
                    }}
                  >
                    {subText}
                  </p>
                )}
              </div>
            );
          }

          case 'paragraph': {
            // Keep Bookzi's sentence-aligned bilingual ParagraphBlock whenever
            // Persian translation exists OR there are no rich inline runs.
            const hasSpecialRuns =
              (!isFaPrimary && block.runsEn && block.runsEn.some((r) => r.type !== 'text')) ||
              (isFaPrimary && block.runsFa && block.runsFa.some((r) => r.type !== 'text'));

            if (!hasSpecialRuns || (block.farsi && block.farsi.trim().length > 0)) {
              return (
                <div key={block.id} data-block-id={block.id}>
                  <ParagraphBlock
                    item={{
                      english: block.english,
                      farsi: block.farsi || '',
                      type: 'text',
                    }}
                    prefs={prefs}
                    accent={accent}
                    pageIndex={pageIndex}
                    blockId={block.id}
                  />
                </div>
              );
            }

            return (
              <p
                key={block.id}
                data-block-id={block.id}
                dir={primaryDir}
                className="text-inherit"
                style={{
                  textAlign: primaryDir === 'rtl' ? 'right' : 'justify',
                  lineHeight: prefs.lineHeight,
                }}
              >
                <TTSSyncedRichText
                  text={isFaPrimary ? block.farsi || block.english : block.english}
                  runs={isFaPrimary ? block.runsFa : block.runsEn}
                  accent={accent}
                  blockId={block.id}
                  pageIndex={pageIndex}
                  onFootnoteClick={handleFootnoteClick}
                />
              </p>
            );
          }

          case 'image':
            return (
              <FigureBlock
                key={block.id}
                block={block}
                prefs={prefs}
                accent={accent}
                pageIndex={pageIndex}
                onMouseUp={onMouseUp}
                onTouchEnd={onTouchEnd}
              />
            );

          case 'table':
            return <TableBlockView key={block.id} block={block} prefs={prefs} accent={accent} />;

          case 'quote': {
            const mainText = isFaPrimary ? block.farsi || block.english : block.english;
            const subText =
              prefs.showSubtitles && block.farsi
                ? isFaPrimary
                  ? block.english
                  : block.farsi
                : undefined;
            const attrMain = isFaPrimary
              ? block.attributionFa || block.attributionEn
              : block.attributionEn || block.attributionFa;
            return (
              <blockquote
                key={block.id}
                data-block-id={block.id}
                className="my-7 rounded-2xl border px-5 py-4"
                dir={primaryDir}
                style={{
                  borderColor: s.border,
                  borderInlineStartWidth: '4px',
                  borderInlineStartColor: accent,
                  background: accent + '0a',
                }}
              >
                <QuoteIcon
                  aria-hidden="true"
                  className="mb-2 h-5 w-5 opacity-60"
                  style={{ color: accent }}
                />
                <p className="italic leading-relaxed" style={{ color: s.text }}>
                  <TTSSyncedRichText
                    text={mainText}
                    accent={accent}
                    blockId={block.id}
                    pageIndex={pageIndex}
                  />
                </p>
                {subText && (
                  <p
                    className="mt-2.5 text-[0.86em] opacity-80"
                    dir={secondaryDir}
                    style={{ color: s.muted }}
                  >
                    {subText}
                  </p>
                )}
                {attrMain && (
                  <footer
                    className="mt-2.5 text-[0.78em] font-semibold opacity-75"
                    style={{ color: accent }}
                  >
                    — {attrMain}
                  </footer>
                )}
              </blockquote>
            );
          }

          case 'list': {
            const ListTag = block.ordered ? 'ol' : 'ul';
            const mainItems = isFaPrimary && block.itemsFa?.length ? block.itemsFa : block.itemsEn;
            const subItems =
              prefs.showSubtitles && block.itemsFa?.length
                ? isFaPrimary
                  ? block.itemsEn
                  : block.itemsFa
                : undefined;
            const runsList = !isFaPrimary ? block.itemsRunsEn : block.itemsRunsFa;
            return (
              <div key={block.id} className="my-4" dir={primaryDir}>
                <ListTag
                  className={cn('space-y-2.5 ps-6', block.ordered ? 'list-decimal' : 'list-disc')}
                >
                  {mainItems.map((it, idx) => (
                    <li key={idx} className="leading-relaxed" style={{ color: s.text }}>
                      <span className="block">
                        {runsList?.[idx] ? (
                          <RichRuns
                            runs={runsList[idx]}
                            accent={accent}
                            onFootnoteClick={handleFootnoteClick}
                          />
                        ) : (
                          it
                        )}
                      </span>
                      {subItems?.[idx] && (
                        <span
                          className="mt-1 block text-[0.86em] opacity-78"
                          dir={secondaryDir}
                          style={{ color: s.muted }}
                        >
                          {subItems[idx]}
                        </span>
                      )}
                    </li>
                  ))}
                </ListTag>
              </div>
            );
          }

          case 'callout': {
            const titleMain = isFaPrimary
              ? block.titleFa || block.titleEn
              : block.titleEn || block.titleFa;
            const mainItems = isFaPrimary && block.itemsFa?.length ? block.itemsFa : block.itemsEn;
            const subItems =
              prefs.showSubtitles && block.itemsFa?.length
                ? isFaPrimary
                  ? block.itemsEn
                  : block.itemsFa
                : undefined;
            return (
              <aside
                key={block.id}
                className="my-8 rounded-2xl border p-5"
                dir={primaryDir}
                style={{
                  borderColor: accent + '40',
                  background: accent + '0f',
                }}
              >
                <div className="mb-3 flex items-center gap-2 font-bold" style={{ color: accent }}>
                  {block.variant === 'summary' ? (
                    <Sparkles className="h-4 w-4 shrink-0" />
                  ) : (
                    <Info className="h-4 w-4 shrink-0" />
                  )}
                  <span className="text-[0.9em]">{titleMain || 'نکات کلیدی'}</span>
                </div>
                <ul className="space-y-2.5 text-[0.9em] leading-relaxed">
                  {mainItems.map((it, idx) => (
                    <li key={idx} className="flex items-start gap-2.5" style={{ color: s.text }}>
                      <span
                        aria-hidden="true"
                        className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full"
                        style={{ background: accent }}
                      />
                      <div>
                        <p>{it}</p>
                        {subItems?.[idx] && (
                          <p
                            className="mt-1 text-[0.88em] opacity-75"
                            dir={secondaryDir}
                            style={{ color: s.muted }}
                          >
                            {subItems[idx]}
                          </p>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </aside>
            );
          }

          case 'code':
            return (
              <pre
                key={block.id}
                dir="ltr"
                className="my-6 overflow-x-auto rounded-xl border p-4 font-mono text-[0.82em] leading-relaxed"
                style={{
                  borderColor: s.border,
                  background: accent + '0c',
                  color: s.text,
                }}
              >
                <code>{block.content}</code>
              </pre>
            );

          case 'divider':
            return (
              <div
                key={block.id}
                aria-hidden="true"
                className="my-8 flex items-center justify-center gap-3 opacity-45"
                style={{ color: accent }}
              >
                {block.style === 'line' ? (
                  <span className="h-px w-28" style={{ background: accent }} />
                ) : (
                  <>
                    <span className="h-1 w-1 rounded-full" style={{ background: accent }} />
                    <span className="h-1.5 w-1.5 rounded-full" style={{ background: accent }} />
                    <span className="h-1 w-1 rounded-full" style={{ background: accent }} />
                  </>
                )}
              </div>
            );

          default:
            return null;
        }
      })}

      {/* Footnotes tray (expanded automatically when a superscript pill is clicked) */}
      {footnotes.length > 0 && (
        <div
          className="mt-8 space-y-2 border-t pt-4 text-[0.8em]"
          style={{ borderColor: s.border, color: s.muted }}
          dir={primaryDir}
          onClick={(e) => e.stopPropagation()}
        >
          {footnotes.map((fn) => {
            const isHighlighted = activeFootnoteId === fn.refId;
            const textMain = isFaPrimary ? fn.farsi || fn.english : fn.english;
            const textSub =
              prefs.showSubtitles && fn.farsi ? (isFaPrimary ? fn.english : fn.farsi) : undefined;
            return (
              <div
                key={fn.id}
                className="flex items-start gap-2 rounded-lg px-2.5 py-1.5 transition-colors"
                style={isHighlighted ? { background: accent + '1c', color: s.text } : undefined}
              >
                <span className="font-bold" style={{ color: accent }}>
                  {fn.label}
                </span>
                <div className="space-y-0.5 leading-relaxed">
                  <p>{textMain}</p>
                  {textSub && (
                    <p className="opacity-75" dir={secondaryDir}>
                      {textSub}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
});
