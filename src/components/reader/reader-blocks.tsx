'use client';

import { Fragment, memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronDown,
  ChevronUp,
  Info,
  Languages,
  Loader2,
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
import { hasUntranslatedBlockContent } from '@/lib/reader/page-meta';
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
  bookSlug?: string;
  pageNumber?: number;
  priority?: boolean;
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

export interface OverlayColors {
  background: string;
  color: string;
}

function relativeLuminance(r: number, g: number, b: number): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

/**
 * Pure helper computing crisp, theme-harmonized background and ink colors for
 * an in-place Persian OCR label box.
 * - Transparent diagrams always use the active reader paper background/text so
 *   labels blend invisibly with zero double-inversion artifacts.
 * - Opaque images use the perimeter-sampled RGB color (falling back to theme
 *   paper) and pick dark or light Persian ink based on WCAG relative luminance.
 */
export function computeOverlayColors(
  sampledRgb: [number, number, number] | null,
  theme: ReaderTheme,
  isTransparent?: boolean,
  isLightBgMat?: boolean,
): OverlayColors {
  const s = THEME_STYLES[theme];
  if (isTransparent || !sampledRgb) {
    if (!isTransparent && isLightBgMat && (theme === 'dark' || theme === 'high-contrast')) {
      const matBg = theme === 'high-contrast' ? '#ece8df' : '#dfd8ca';
      return { background: matBg, color: '#241d15' };
    }
    return { background: s.bg, color: s.text };
  }

  let [r, g, b] = sampledRgb;
  // Blend with the dark-mode parchment mat color when diagrams sit inside a muted mat
  if (isLightBgMat && (theme === 'dark' || theme === 'high-contrast')) {
    const mat = theme === 'high-contrast' ? [236, 232, 223] : [223, 216, 202];
    r = Math.round((r * mat[0]) / 255);
    g = Math.round((g * mat[1]) / 255);
    b = Math.round((b * mat[2]) / 255);
  }

  const lum = relativeLuminance(r, g, b);
  return {
    background: `rgb(${r}, ${g}, ${b})`,
    color: lum > 0.42 ? '#1f1912' : '#f6f3ec',
  };
}

/**
 * Pure heuristic sizing Persian OCR text cleanly inside its bounding box
 * (allowing up to 2 wrapped lines so longer Persian translations stay readable).
 */
export function computeFittedOcrFontSize(
  text: string,
  boxWidthPx: number,
  boxHeightPx: number,
): number {
  const len = Math.max(1, text.trim().length);
  if (boxWidthPx <= 0 || boxHeightPx <= 0) return 11;
  // Single-line fit estimate (Persian glyph avg width ~0.52em)
  const oneLineSize = boxWidthPx / (len * 0.56);
  const maxOneLine = boxHeightPx * 0.76;
  const candidateOneLine = Math.min(oneLineSize, maxOneLine);
  if (candidateOneLine >= 10) {
    return Math.round(Math.min(22, candidateOneLine) * 10) / 10;
  }
  // Two-line wrap fallback
  const twoLineSize = Math.min((boxWidthPx * 1.9) / (len * 0.58), (boxHeightPx * 0.92) / 1.95);
  return Math.round(Math.max(8, Math.min(18, twoLineSize)) * 10) / 10;
}

/**
 * Sample perimeter pixels of each OCR bounding box from a loaded HTMLImageElement
 * so opaque chart/photo replacement boxes blend seamlessly with their local
 * background without capturing dark text glyphs inside the box center.
 */
function sampleOcrRegionBackgrounds(
  imgEl: HTMLImageElement,
  lines: OcrLineBox[],
): Array<[number, number, number] | null> {
  if (!imgEl.complete || !imgEl.naturalWidth || !imgEl.naturalHeight) {
    return lines.map(() => null);
  }
  try {
    const scale = Math.min(1, 640 / imgEl.naturalWidth);
    const cw = Math.max(1, Math.round(imgEl.naturalWidth * scale));
    const ch = Math.max(1, Math.round(imgEl.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return lines.map(() => null);
    ctx.drawImage(imgEl, 0, 0, cw, ch);
    const imgData = ctx.getImageData(0, 0, cw, ch).data;

    return lines.map((line) => {
      if (!line.fa?.trim()) return null;
      const x0 = Math.max(0, Math.floor((line.x / 100) * cw) - 2);
      const y0 = Math.max(0, Math.floor((line.y / 100) * ch) - 2);
      const x1 = Math.min(cw - 1, Math.ceil(((line.x + line.w) / 100) * cw) + 2);
      const y1 = Math.min(ch - 1, Math.ceil(((line.y + line.h) / 100) * ch) + 2);

      const rs: number[] = [];
      const gs: number[] = [];
      const bs: number[] = [];

      const pushPixel = (px: number, py: number) => {
        const idx = (py * cw + px) * 4;
        if (imgData[idx + 3] < 40) return;
        rs.push(imgData[idx]);
        gs.push(imgData[idx + 1]);
        bs.push(imgData[idx + 2]);
      };

      const stepX = Math.max(1, Math.floor((x1 - x0) / 12));
      for (let x = x0; x <= x1; x += stepX) {
        pushPixel(x, y0);
        pushPixel(x, y1);
      }
      const stepY = Math.max(1, Math.floor((y1 - y0) / 6));
      for (let y = y0; y <= y1; y += stepY) {
        pushPixel(x0, y);
        pushPixel(x1, y);
      }
      if (rs.length === 0) return null;
      rs.sort((a, b) => a - b);
      gs.sort((a, b) => a - b);
      bs.sort((a, b) => a - b);
      const mid = Math.floor(rs.length / 2);
      return [rs[mid], gs[mid], bs[mid]];
    });
  } catch {
    return lines.map(() => null);
  }
}

/**
 * In-place Google-Lens-style Persian OCR overlay drawn directly over the exact
 * bounding boxes of translated diagram lines. Hovering reveals the original
 * English line, and text remains selectable/copyable without opening the lightbox.
 */
function OcrPersianOverlay({
  lines,
  theme,
  isTransparent,
  isLightBgMat,
  sampledColors,
}: {
  lines: OcrLineBox[];
  theme: ReaderTheme;
  isTransparent?: boolean;
  isLightBgMat?: boolean;
  sampledColors: Array<[number, number, number] | null>;
}) {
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

  const hasAnyFa = lines.some((l) => l.fa?.trim());
  if (!hasAnyFa) return null;

  return (
    <div
      ref={layerRef}
      data-ocr-fa-layer="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      {lines.map((line, idx) => {
        const fa = line.fa?.trim();
        if (!fa) return null;

        const padX = 0.35;
        const padY = 0.35;
        const left = Math.max(0, line.x - padX);
        const top = Math.max(0, line.y - padY);
        const width = Math.min(100 - left, line.w + padX * 2);
        const height = Math.min(100 - top, line.h + padY * 2);

        const boxPxW = size.w > 0 ? (width / 100) * size.w : 0;
        const boxPxH = size.h > 0 ? (height / 100) * size.h : 0;
        const fontSize = computeFittedOcrFontSize(fa, boxPxW, boxPxH);
        const colors = computeOverlayColors(
          sampledColors[idx] ?? null,
          theme,
          isTransparent,
          isLightBgMat,
        );

        return (
          <div
            key={idx}
            dir="rtl"
            lang="fa"
            data-ocr-fa="true"
            title={line.text}
            className="pointer-events-auto absolute flex cursor-text select-text items-center justify-center overflow-hidden rounded-[2px] px-[2px] text-center font-medium leading-[1.15]"
            style={{
              left: `${left}%`,
              top: `${top}%`,
              width: `${width}%`,
              height: `${height}%`,
              background: colors.background,
              color: colors.color,
              fontSize: `${fontSize}px`,
              fontFamily: "var(--font-vazirmatn), 'Vazirmatn', 'IRANSansX', system-ui, sans-serif",
            }}
          >
            <span className="line-clamp-2 break-words">{fa}</span>
          </div>
        );
      })}
    </div>
  );
}

function getCachedBlockPatch(bookSlug: string, pageNumber: number, blockId: string): ReaderBlock | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(`bz-ai-blk:${bookSlug}:${pageNumber}:${blockId}`);
    if (!raw) return null;
    return JSON.parse(raw) as ReaderBlock;
  } catch {
    return null;
  }
}

function setCachedBlockPatch(bookSlug: string, pageNumber: number, block: ReaderBlock): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(
      `bz-ai-blk:${bookSlug}:${pageNumber}:${block.id}`,
      JSON.stringify(block),
    );
  } catch {
    // ignore quota errors
  }
}

function FigureBlock({
  block: propBlock,
  prefs,
  accent,
  pageIndex,
  bookSlug,
  pageNumber,
  priority,
  onMouseUp,
  onTouchEnd,
}: {
  block: Extract<ReaderBlock, { type: 'image' }>;
  prefs: ReadingPreferences;
  accent: string;
  pageIndex?: number;
  bookSlug?: string;
  pageNumber?: number;
  priority?: boolean;
  onMouseUp?: (e: React.MouseEvent) => void;
  onTouchEnd?: (e: React.TouchEvent) => void;
}) {
  const [zoomed, setZoomed] = useState(false);
  const [showGlossary, setShowGlossary] = useState(false);
  const [aiBlock, setAiBlock] = useState<Extract<ReaderBlock, { type: 'image' }> | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [sampledColors, setSampledColors] = useState<Array<[number, number, number] | null>>([]);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const block = aiBlock || propBlock;

  useEffect(() => {
    setAiBlock(null);
    setAiError(null);
    if (bookSlug && pageNumber && hasUntranslatedBlockContent(propBlock)) {
      const hit = getCachedBlockPatch(bookSlug, pageNumber, propBlock.id);
      if (hit && hit.type === 'image') setAiBlock(hit);
    }
  }, [bookSlug, pageNumber, propBlock]);

  const s = THEME_STYLES[prefs.theme];
  const isFaPrimary = prefs.language === 'farsi';
  const primaryDir = isFaPrimary ? 'rtl' : 'ltr';
  const secondaryDir = isFaPrimary ? 'ltr' : 'rtl';
  const showPersianOverlay = prefs.showSubtitles || isFaPrimary;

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
  const creditSecondary =
    prefs.showSubtitles && block.creditEn && block.creditFa
      ? isFaPrimary
        ? block.creditEn
        : block.creditFa
      : undefined;

  // Side-by-side comparison labels (e.g. BEFORE | AFTER)
  const hasSideLabels = Boolean(block.sideLabelsEn && block.sideLabelsEn.length >= 2);
  const hasOcr = Boolean(block.ocrLines && block.ocrLines.length > 0);
  const isSmallLogo = block.presentation === 'logo';
  const isLightBgMat = block.presentation === 'diagram' && block.hasLightBg && !block.isTransparent;

  const untranslatedOcrLines = useMemo(() => {
    if (!block.ocrLines) return [];
    if (!showPersianOverlay) return block.ocrLines;
    return block.ocrLines.filter((l) => !l.fa?.trim());
  }, [block.ocrLines, showPersianOverlay]);

  const resolvedAlt = isFaPrimary
    ? block.altFa || block.alt || capPrimary || labelPrimary || ''
    : block.alt || capPrimary || labelPrimary || '';

  const needsAiTranslate = Boolean(
    bookSlug &&
      pageNumber &&
      showPersianOverlay &&
      !isSmallLogo &&
      hasUntranslatedBlockContent(block),
  );

  useEffect(() => {
    if (
      !showPersianOverlay ||
      !hasOcr ||
      block.isTransparent ||
      !block.ocrLines?.some((l) => l.fa?.trim())
    ) {
      return;
    }
    const imgEl = imgRef.current;
    if (imgEl && imgEl.complete && imgEl.naturalWidth > 0) {
      setSampledColors(sampleOcrRegionBackgrounds(imgEl, block.ocrLines));
    }
  }, [showPersianOverlay, hasOcr, block.isTransparent, block.ocrLines, block.url]);

  const handleOnDemandTranslate = async () => {
    if (!bookSlug || !pageNumber || aiBusy) return;
    setAiBusy(true);
    setAiError(null);
    try {
      const res = await fetch('/api/ai/translate-block', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookSlug, pageNumber, blockId: block.id }),
      });
      const data = await res.json();
      if (!res.ok || !data?.block) {
        throw new Error(data?.error || 'ترجمه هوشمند در دسترس نیست.');
      }
      if (data.block.type === 'image') {
        setAiBlock(data.block);
        setCachedBlockPatch(bookSlug, pageNumber, data.block);
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'خطا در ترجمه هوشمند.');
    } finally {
      setAiBusy(false);
    }
  };

  // On phones, diagrams stay legible at full width;
  // on desktop (sm+), respect custom maxWidthPct (18..100%) and alignment/float settings.
  const clampedPct =
    typeof block.maxWidthPct === 'number' && Number.isFinite(block.maxWidthPct)
      ? Math.max(18, Math.min(100, Math.round(block.maxWidthPct)))
      : null;

  const resolvedAlign = !isSmallLogo ? block.align || 'center' : 'center';
  const isFloated = resolvedAlign === 'float-left' || resolvedAlign === 'float-right';

  const desktopMaxWidth = isSmallLogo
    ? '140px'
    : clampedPct !== null
      ? `${clampedPct}%`
      : isFloated
        ? '46%'
        : block.aspectRatio && block.aspectRatio < 0.9
          ? '76%'
          : '100%';

  const spacingClass = isSmallLogo
    ? 'my-5 opacity-80'
    : isFloated
      ? 'my-5 sm:mt-1 sm:mb-4'
      : block.spacing === 'compact'
        ? 'my-4 sm:my-5'
        : block.spacing === 'relaxed'
          ? 'my-10 sm:my-14'
          : 'my-7 sm:my-9';

  const alignClass = isFloated
    ? resolvedAlign === 'float-left'
      ? 'sm:float-left sm:mr-6 sm:w-[var(--fig-max)]'
      : 'sm:float-right sm:ml-6 sm:w-[var(--fig-max)]'
    : resolvedAlign === 'left'
      ? 'sm:ml-0 sm:mr-auto sm:max-w-[var(--fig-max)]'
      : resolvedAlign === 'right'
        ? 'sm:mr-0 sm:ml-auto sm:max-w-[var(--fig-max)]'
        : 'mx-auto sm:max-w-[var(--fig-max)]';

  const resolvedFrameClass =
    block.showFrame === false ? 'bg-transparent border-0 shadow-none p-0' : frameClass;
  const resolvedFrameStyle = block.showFrame === false ? {} : frameStyle;

  return (
    <>
      <figure
        className={cn(
          'flex w-full flex-col items-center',
          spacingClass,
          alignClass,
          isSmallLogo ? 'max-w-[140px]' : 'max-w-full',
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
            resolvedFrameClass,
            !isSmallLogo && !hasOcr ? 'cursor-zoom-in' : '',
          )}
          style={resolvedFrameStyle}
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
            if (target.closest('[data-ocr-word="true"], [data-ocr-fa="true"]')) return;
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
              ref={imgRef}
              src={block.url}
              alt={resolvedAlt}
              width={block.width}
              height={block.height}
              loading={priority ? 'eager' : 'lazy'}
              fetchPriority={priority ? 'high' : undefined}
              decoding={priority ? 'sync' : 'async'}
              draggable={false}
              onLoad={(e) => {
                if (!block.isTransparent && block.ocrLines?.length) {
                  setSampledColors(sampleOcrRegionBackgrounds(e.currentTarget, block.ocrLines));
                }
              }}
              className={cn(
                'pointer-events-none mx-auto block h-auto max-w-full select-none',
                isSmallLogo ? 'max-h-14 w-auto object-contain' : 'w-full object-contain',
              )}
              style={{
                ...imgStyle,
                WebkitTouchCallout: 'none',
              }}
            />
            {hasOcr && untranslatedOcrLines.length > 0 && (
              <OcrTextLayer lines={untranslatedOcrLines} accent={accent} />
            )}
            {showPersianOverlay && hasOcr && block.ocrLines && (
              <OcrPersianOverlay
                lines={block.ocrLines}
                theme={prefs.theme}
                isTransparent={block.isTransparent}
                isLightBgMat={isLightBgMat}
                sampledColors={sampledColors}
              />
            )}
          </div>
        </div>

        {/* Action strip cleanly BELOW the image — NEVER overlaps chart pixels */}
        {!isSmallLogo && (
          <div className="mt-2.5 flex w-full flex-wrap items-center justify-end gap-2 px-0.5" dir="rtl">
            {needsAiTranslate && (
              <button
                type="button"
                disabled={aiBusy}
                onClick={(e) => {
                  e.stopPropagation();
                  void handleOnDemandTranslate();
                }}
                title="ترجمه هوشمند متن و برچسب‌های این نمودار"
                className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-opacity hover:opacity-100 disabled:opacity-55"
                style={{
                  borderColor: accent + '45',
                  background: accent + '10',
                  color: accent,
                }}
              >
                {aiBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                ) : (
                  <Languages className="h-3.5 w-3.5 shrink-0" />
                )}
                <span>{aiBusy ? 'در حال ترجمه...' : 'ترجمه هوشمند'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setZoomed(true);
              }}
              aria-label={`بزرگ‌نمایی ${labelPrimary || resolvedAlt || 'تصویر'}`}
              title="بزرگ‌نمایی نمودار"
              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-opacity hover:opacity-85 active:scale-95"
              style={{
                borderColor: s.border,
                background: 'transparent',
                color: s.muted,
              }}
            >
              <Maximize2 className="h-3.5 w-3.5 shrink-0" />
              <span>بزرگ‌نمایی</span>
            </button>
          </div>
        )}
        {aiError && (
          <p
            className="mt-1.5 w-full text-right text-[11px]"
            dir="rtl"
            style={{
              color:
                prefs.theme === 'dark' || prefs.theme === 'high-contrast' ? '#fca5a5' : '#b4432a',
            }}
          >
            {aiError}
          </p>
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
              <div className="space-y-0.5 text-[0.72em] opacity-70" style={{ color: s.muted }}>
                <p dir={primaryDir}>{creditPrimary}</p>
                {creditSecondary && (
                  <p dir={secondaryDir} className="opacity-80">
                    {creditSecondary}
                  </p>
                )}
              </div>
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
                    alt={resolvedAlt}
                    draggable={false}
                    className="pointer-events-none block max-h-[70vh] w-auto max-w-full select-none object-contain"
                    style={{ ...imgStyle, WebkitTouchCallout: 'none' }}
                  />
                  {hasOcr && untranslatedOcrLines.length > 0 && (
                    <OcrTextLayer lines={untranslatedOcrLines} accent={accent} />
                  )}
                  {showPersianOverlay && hasOcr && block.ocrLines && (
                    <OcrPersianOverlay
                      lines={block.ocrLines}
                      theme={prefs.theme}
                      isTransparent={block.isTransparent}
                      isLightBgMat={isLightBgMat}
                      sampledColors={sampledColors}
                    />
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
              {capSecondary && (
                <p
                  className="max-w-2xl rounded-lg px-3 py-1.5 text-center text-xs leading-relaxed"
                  dir={secondaryDir}
                  style={{
                    background: accent + '12',
                    color: s.text,
                    opacity: 0.9,
                  }}
                >
                  {capSecondary}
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
  block: propBlock,
  prefs,
  accent,
  bookSlug,
  pageNumber,
}: {
  block: Extract<ReaderBlock, { type: 'table' }>;
  prefs: ReadingPreferences;
  accent: string;
  bookSlug?: string;
  pageNumber?: number;
}) {
  const [aiBlock, setAiBlock] = useState<Extract<ReaderBlock, { type: 'table' }> | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const block = aiBlock || propBlock;

  useEffect(() => {
    setAiBlock(null);
    setAiError(null);
    if (bookSlug && pageNumber && hasUntranslatedBlockContent(propBlock)) {
      const hit = getCachedBlockPatch(bookSlug, pageNumber, propBlock.id);
      if (hit && hit.type === 'table') setAiBlock(hit);
    }
  }, [bookSlug, pageNumber, propBlock]);

  const s = THEME_STYLES[prefs.theme];
  const isFaPrimary = prefs.language === 'farsi';
  const primaryDir = isFaPrimary ? 'rtl' : 'ltr';
  const secondaryDir = isFaPrimary ? 'ltr' : 'rtl';
  const needsAiTranslate = Boolean(
    bookSlug &&
      pageNumber &&
      (prefs.showSubtitles || isFaPrimary) &&
      hasUntranslatedBlockContent(block),
  );

  const handleOnDemandTranslate = async () => {
    if (!bookSlug || !pageNumber || aiBusy) return;
    setAiBusy(true);
    setAiError(null);
    try {
      const res = await fetch('/api/ai/translate-block', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookSlug, pageNumber, blockId: block.id }),
      });
      const data = await res.json();
      if (!res.ok || !data?.block) {
        throw new Error(data?.error || 'ترجمه هوشمند جدول در دسترس نیست.');
      }
      if (data.block.type === 'table') {
        setAiBlock(data.block);
        setCachedBlockPatch(bookSlug, pageNumber, data.block);
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'خطا در ترجمه هوشمند جدول.');
    } finally {
      setAiBusy(false);
    }
  };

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

  const creditPrimary = isFaPrimary
    ? block.creditFa || block.creditEn
    : block.creditEn || block.creditFa;
  const creditSecondary =
    prefs.showSubtitles && block.creditEn && block.creditFa
      ? isFaPrimary
        ? block.creditEn
        : block.creditFa
      : undefined;

  return (
    <div
      className="clear-both my-8 overflow-hidden rounded-2xl border"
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

      {/* Table Footer Caption & Credit + optional on-demand translate */}
      {(capPrimary || creditPrimary || needsAiTranslate || aiError) && (
        <div
          className="space-y-1.5 border-t px-4 py-2.5 text-[0.8em]"
          style={{ borderColor: s.border, color: s.muted }}
          dir={primaryDir}
        >
          {capPrimary && <p>{capPrimary}</p>}
          {capSecondary && (
            <p className="opacity-75" dir={secondaryDir}>
              {capSecondary}
            </p>
          )}
          {creditPrimary && <p className="text-[0.86em] opacity-65">{creditPrimary}</p>}
          {creditSecondary && (
            <p className="text-[0.82em] opacity-55" dir={secondaryDir}>
              {creditSecondary}
            </p>
          )}
          {needsAiTranslate && (
            <div className="flex justify-end pt-1" dir="rtl">
              <button
                type="button"
                disabled={aiBusy}
                onClick={() => void handleOnDemandTranslate()}
                className="inline-flex min-h-7 items-center gap-1.5 rounded-lg border px-2.5 py-0.5 text-[11px] font-medium disabled:opacity-55"
                style={{
                  borderColor: accent + '45',
                  background: accent + '10',
                  color: accent,
                }}
              >
                {aiBusy ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Languages className="h-3 w-3" />
                )}
                <span>{aiBusy ? 'در حال ترجمه...' : 'ترجمه هوشمند جدول'}</span>
              </button>
            </div>
          )}
          {aiError && (
            <p
              className="text-right text-[11px]"
              dir="rtl"
              style={{
                color:
                  prefs.theme === 'dark' || prefs.theme === 'high-contrast' ? '#fca5a5' : '#b4432a',
              }}
            >
              {aiError}
            </p>
          )}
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
  bookSlug,
  pageNumber,
  priority,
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
    const entries: Array<{
      wordEn: string;
      wordFa?: string;
      phonetic?: string;
      defsEn: string[];
      defsFa?: string[];
    }> = [];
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
        const defsEn = listBlk && listBlk.type === 'list' ? listBlk.itemsEn : [];
        const defsFa = listBlk && listBlk.type === 'list' ? listBlk.itemsFa : undefined;
        entries.push({
          wordEn: b.english,
          wordFa: b.farsi?.trim() || undefined,
          phonetic,
          defsEn,
          defsFa,
        });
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
  const firstImageIndex = useMemo(
    () => (priority ? bodyBlocks.findIndex((b) => b.type === 'image') : -1),
    [priority, bodyBlocks],
  );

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
        <div className="divide-y" style={{ borderColor: s.border }} dir={primaryDir}>
          {epigraphEntries.map((entry, idx) => {
            const wordMain = isFaPrimary ? entry.wordFa || entry.wordEn : entry.wordEn;
            const wordSub =
              prefs.showSubtitles && entry.wordFa
                ? isFaPrimary
                  ? entry.wordEn
                  : entry.wordFa
                : undefined;
            const defsMain =
              isFaPrimary && entry.defsFa?.length ? entry.defsFa : entry.defsEn;
            const defsSub =
              prefs.showSubtitles && entry.defsFa?.length
                ? isFaPrimary
                  ? entry.defsEn
                  : entry.defsFa
                : undefined;
            return (
              <div key={idx} className="py-5 first:pt-0 last:pb-0" style={{ borderColor: s.border }}>
                <div className="mb-2 flex flex-wrap items-baseline gap-3">
                  <h3
                    className="text-2xl font-extrabold tracking-tight sm:text-3xl"
                    style={{ color: accent }}
                  >
                    {wordMain}
                  </h3>
                  {entry.phonetic && (
                    <span
                      dir="ltr"
                      className="rounded-md px-2 py-0.5 font-mono text-sm opacity-80"
                      style={{ background: accent + '14', color: s.muted }}
                    >
                      /{entry.phonetic}/
                    </span>
                  )}
                </div>
                {wordSub && (
                  <p className="mb-2 text-sm font-semibold opacity-75" dir={secondaryDir} style={{ color: s.muted }}>
                    {wordSub}
                  </p>
                )}
                {defsMain.length > 0 && (
                  <ol
                    className="list-decimal space-y-2 ps-5 text-[0.95em] leading-relaxed"
                    style={{ color: s.text }}
                  >
                    {defsMain.map((d, dIdx) => (
                      <li key={dIdx}>
                        <span>{d}</span>
                        {defsSub?.[dIdx] && (
                          <span
                            className="mt-1 block text-[0.86em] opacity-75"
                            dir={secondaryDir}
                            style={{ color: s.muted }}
                          >
                            {defsSub[dIdx]}
                          </span>
                        )}
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div
      className="flow-root space-y-5"
      style={{
        fontSize: `${prefs.fontSize}px`,
        lineHeight: prefs.lineHeight,
        letterSpacing: `${prefs.letterSpacing}em`,
        color: 'inherit',
      }}
      onMouseUp={onMouseUp}
      onTouchEnd={onTouchEnd}
    >
      {bodyBlocks.map((block, blockIdx) => {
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
              <div key={block.id} data-block-id={block.id} className="clear-both pt-3" dir={primaryDir}>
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
            // Render bare scene-break markers (`*`, `* * *`, `***`) as a clean
            // ornamental divider instead of showing a literal asterisk in the text.
            if (/^(?:\*\s*){1,5}$/.test(block.english.trim())) {
              return (
                <div
                  key={block.id}
                  aria-hidden="true"
                  className="clear-both my-8 flex items-center justify-center gap-3 opacity-45"
                  style={{ color: accent }}
                >
                  <span className="h-1 w-1 rounded-full" style={{ background: accent }} />
                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: accent }} />
                  <span className="h-1 w-1 rounded-full" style={{ background: accent }} />
                </div>
              );
            }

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
                      a: block.a,
                    }}
                    prefs={prefs}
                    accent={accent}
                    pageIndex={pageIndex}
                    blockId={block.id}
                    pId={block.id}
                  />
                </div>
              );
            }

            const mainRichText = isFaPrimary ? block.farsi?.trim() || block.english : block.english;
            const subRichText =
              prefs.showSubtitles && block.farsi?.trim()
                ? isFaPrimary
                  ? block.english
                  : block.farsi.trim()
                : undefined;

            return (
              <div key={block.id} data-block-id={block.id}>
                <p
                  dir={primaryDir}
                  className="text-inherit"
                  style={{
                    textAlign: primaryDir === 'rtl' ? 'right' : 'justify',
                    lineHeight: prefs.lineHeight,
                  }}
                >
                  <TTSSyncedRichText
                    text={mainRichText}
                    runs={isFaPrimary ? block.runsFa : block.runsEn}
                    accent={accent}
                    blockId={block.id}
                    pageIndex={pageIndex}
                    onFootnoteClick={handleFootnoteClick}
                  />
                </p>
                {subRichText && (
                  <p
                    className="mt-2 text-[0.88em] opacity-80"
                    dir={secondaryDir}
                    style={{
                      borderInlineStart: `3px solid ${accent}`,
                      paddingInlineStart: '0.85rem',
                      lineHeight: prefs.lineHeight,
                      color: 'inherit',
                    }}
                  >
                    {subRichText}
                  </p>
                )}
              </div>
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
                bookSlug={bookSlug}
                pageNumber={pageNumber}
                priority={Boolean(priority && blockIdx === firstImageIndex)}
                onMouseUp={onMouseUp}
                onTouchEnd={onTouchEnd}
              />
            );

          case 'table':
            return (
              <TableBlockView
                key={block.id}
                block={block}
                prefs={prefs}
                accent={accent}
                bookSlug={bookSlug}
                pageNumber={pageNumber}
              />
            );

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
                className="clear-both my-8 flex items-center justify-center gap-3 opacity-45"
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
          className="clear-both mt-8 space-y-2 border-t pt-4 text-[0.8em]"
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
