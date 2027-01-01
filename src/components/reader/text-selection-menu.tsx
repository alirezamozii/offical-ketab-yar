'use client';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { motion } from 'framer-motion';
import {
  BookOpen,
  BookmarkPlus,
  Bug,
  Copy,
  MessageSquare,
  Palette,
  Share2,
  Volume2,
} from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  HIGHLIGHT_LABELS,
  HIGHLIGHT_SWATCHES,
  THEME_STYLES,
  type Highlight,
  type ReaderTheme,
} from '@/lib/reader/types';

interface TextSelectionMenuProps {
  position: { x: number; y: number };
  theme: ReaderTheme;
  selectedText: string;
  previewText?: string;
  previewDir?: 'ltr' | 'rtl';
  onHighlight: (color: Highlight['color']) => void;
  onShowDictionary?: () => void;
  onAddToVocabulary?: () => void;
  onCopy?: () => void;
  onShare?: () => void;
  onQuoteStudio?: () => void;
  onSpeak?: () => void;
  onReportMismatch?: () => void;
  onAIChat: () => void;
  onClose: () => void;
}

const SWATCH_COLORS: Highlight['color'][] = ['yellow', 'orange', 'gold', 'green', 'pink', 'blue'];

/**
 * Symmetrical, X-free floating selection toolbar.
 *
 * Visual layout (zero asymmetry, zero overflow on any screen):
 *  - Row 1: 6 evenly distributed large highlight swatches (flush edge-to-edge).
 *  - Hairline divider.
 *  - Row 2: Evenly distributed action icons matching the exact same horizontal bounds.
 *  - No close "X" button — clicking/tapping anywhere outside or pressing Escape
 *    dismisses it automatically.
 */
// fallow-ignore-next-line complexity
export function TextSelectionMenu({
  position,
  theme,
  previewText,
  previewDir = 'rtl',
  onHighlight,
  onShowDictionary,
  onAddToVocabulary,
  onCopy,
  onShare,
  onQuoteStudio,
  onSpeak,
  onReportMismatch,
  onAIChat,
  onClose,
}: TextSelectionMenuProps) {
  const dark = theme === 'dark' || theme === 'high-contrast';
  const s = THEME_STYLES[theme] || THEME_STYLES.light;
  const menuBg =
    theme === 'high-contrast'
      ? '#0a0a0a'
      : theme === 'dark'
        ? '#26231d'
        : theme === 'sepia'
          ? '#faf3e4'
          : '#ffffff';
  const menuBorder =
    theme === 'high-contrast'
      ? '#ffffff'
      : theme === 'dark'
        ? '#4a4236'
        : theme === 'sepia'
          ? '#c9b38d'
          : theme === 'paper'
            ? '#b9cbd3'
            : '#ded5c0';
  const iconColors =
    theme === 'high-contrast'
      ? {
          speak: '#7dd3fc',
          dict: '#fde68a',
          vocab: '#c4b5fd',
          copy: '#6ee7b7',
          quote: '#f9a8d4',
          share: '#93c5fd',
          bug: '#fda4af',
          ai: '#ffd54a',
        }
      : theme === 'dark'
        ? {
            speak: '#7dd3fc',
            dict: '#dec9aa',
            vocab: '#c4b5fd',
            copy: '#6ee7b7',
            quote: '#f0b88f',
            share: '#93c5fd',
            bug: '#fda4af',
            ai: '#facc15',
          }
        : theme === 'paper'
          ? {
              speak: '#1f5368',
              dict: '#2b6cb0',
              vocab: '#6b46c1',
              copy: '#047857',
              quote: '#9f2c2c',
              share: '#0369a1',
              bug: '#be123c',
              ai: '#b45309',
            }
          : {
              speak: '#2b6777',
              dict: '#734d26',
              vocab: '#6d4c7d',
              copy: '#1b6b50',
              quote: '#9c4a35',
              share: '#3b6491',
              bug: '#a8324a',
              ai: '#8a5a1b',
            };
  const menuRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ left: number; top: number }>(() => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 768;
    const estW = Math.min(308, vw - 24);
    const estH = 104;
    return {
      left: Math.max(12, Math.min(vw - estW - 12, position.x - estW / 2)),
      top: Math.max(12, Math.min(vh - estH - 12, position.y)),
    };
  });

  // Measure real rendered box dimensions and clamp strictly inside the viewport
  // so selecting text at any extreme edge/corner never clips a single button.
  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el || typeof window === 'undefined') return;
    const pad = 12;
    const vw = window.visualViewport?.width ?? window.innerWidth;
    const vh = window.visualViewport?.height ?? window.innerHeight;
    const w = el.offsetWidth;
    const h = el.offsetHeight;

    const clampedLeft = Math.max(pad, Math.min(vw - w - pad, position.x - w / 2));
    let top = position.y;
    if (top + h > vh - pad) {
      top = Math.max(pad, position.y - h - 18);
    }
    const clampedTop = Math.max(pad, Math.min(vh - h - pad, top));
    setCoords({ left: clampedLeft, top: clampedTop });
  }, [position.x, position.y]);

  // Dismiss cleanly when clicking/tapping anywhere outside or pressing Escape.
  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      const el = menuRef.current;
      if (el && !el.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [onClose]);

  const dividerClass = '';

  const actionCount =
    (onSpeak ? 1 : 0) +
    (onShowDictionary ? 1 : 0) +
    (onAddToVocabulary ? 1 : 0) +
    (onCopy ? 1 : 0) +
    (onQuoteStudio ? 1 : 0) +
    (onShare ? 1 : 0) +
    (onReportMismatch ? 1 : 0) +
    1; // AI Chat

  return (
    <motion.div
      ref={menuRef}
      initial={{ opacity: 0, scale: 0.94, y: 6 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.94, y: 6 }}
      transition={{ duration: 0.14, ease: 'easeOut' }}
      dir="rtl"
      onMouseDown={(e) => e.preventDefault()}
      className="no-select fixed z-[100020] flex w-[308px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-2xl border p-2 shadow-2xl backdrop-blur-sm"
      style={{
        left: `${coords.left}px`,
        top: `${coords.top}px`,
        background: menuBg,
        borderColor: menuBorder,
        color: s.text,
        '--primary': s.accent,
        '--border': menuBorder,
        '--accent': dark ? 'rgba(255,255,255,0.1)' : `${s.accent}18`,
        '--accent-foreground': s.text,
      } as React.CSSProperties}
    >
      {previewText && (
        <div
          className="mx-1.5 mb-1.5 border-b pb-1.5"
          style={{ borderColor: menuBorder }}
        >
          <p
            dir={previewDir}
            className={cn(
              'line-clamp-2 overflow-hidden text-[11px] leading-relaxed opacity-80',
              previewDir === 'rtl' ? 'text-right' : 'text-left',
            )}
          >
            {previewText}
          </p>
        </div>
      )}
      {/* Row 1: 6 highlight swatches — perfectly centered & evenly spaced across full width */}
      <div className="grid w-full grid-cols-6 place-items-center">
        {SWATCH_COLORS.map((color) => {
          const sw = HIGHLIGHT_SWATCHES[color];
          return (
            <button
              key={color}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onHighlight(color);
              }}
              aria-label={`هایلایت ${HIGHLIGHT_LABELS[color]}`}
              title={`هایلایت ${HIGHLIGHT_LABELS[color]}`}
              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl transition-colors hover:bg-black/6 active:scale-95 dark:hover:bg-white/10"
            >
              <span
                className="block h-6 w-6 rounded-full border-2 shadow-sm transition-transform duration-150 hover:scale-110"
                style={{ background: sw.bg, borderColor: sw.border }}
              />
            </button>
          );
        })}
      </div>

      {/* Symmetrical hairline divider */}
      <div className={cn('mx-1.5 my-1.5 h-px', dividerClass)} aria-hidden="true" />

      {/* Row 2: Action icons — identical vertical rhythm & balanced full-width grid */}
      <div
        className="grid w-full place-items-center"
        style={{ gridTemplateColumns: `repeat(${actionCount}, minmax(0, 1fr))` }}
      >
        {onSpeak && (
          <IconButton onClick={onSpeak} label="پخش صدای متن انتخاب‌شده">
            <Volume2 className="h-[19px] w-[19px]" style={{ color: iconColors.speak }} />
          </IconButton>
        )}
        {onShowDictionary && (
          <IconButton onClick={onShowDictionary} label="دیکشنری">
            <BookOpen className="h-[19px] w-[19px]" style={{ color: iconColors.dict }} />
          </IconButton>
        )}
        {onAddToVocabulary && (
          <IconButton onClick={onAddToVocabulary} label="افزودن به واژگان">
            <BookmarkPlus className="h-[19px] w-[19px]" style={{ color: iconColors.vocab }} />
          </IconButton>
        )}
        {onCopy && (
          <IconButton onClick={onCopy} label="کپی">
            <Copy className="h-[19px] w-[19px]" style={{ color: iconColors.copy }} />
          </IconButton>
        )}
        {onQuoteStudio && (
          <IconButton onClick={onQuoteStudio} label="ساخت کارت کوت">
            <Palette className="h-[19px] w-[19px]" style={{ color: iconColors.quote }} />
          </IconButton>
        )}
        {onShare && (
          <IconButton onClick={onShare} label="اشتراک‌گذاری">
            <Share2 className="h-[19px] w-[19px]" style={{ color: iconColors.share }} />
          </IconButton>
        )}
        {onReportMismatch && (
          <IconButton onClick={onReportMismatch} label="کپی گزارش خطای هایلایت (موقت)">
            <Bug className="h-[18px] w-[18px]" style={{ color: iconColors.bug }} />
          </IconButton>
        )}
        <IconButton onClick={onAIChat} label="پرسش از AI">
          <MessageSquare className="h-[19px] w-[19px]" style={{ color: iconColors.ai }} />
          <span
            aria-hidden="true"
            className="absolute end-1.5 top-1.5 h-1.5 w-1.5 rounded-full"
            style={{ background: iconColors.ai }}
          />
        </IconButton>
      </div>
    </motion.div>
  );
}

function IconButton({
  children,
  onClick,
  label,
}: {
  children: React.ReactNode;
  onClick: (e: React.MouseEvent) => void;
  label: string;
}) {
  return (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      onClick={(e) => {
        e.stopPropagation();
        onClick(e);
      }}
      className="relative h-10 w-10 shrink-0 cursor-pointer rounded-xl transition-colors hover:bg-black/6 active:scale-95 dark:hover:bg-white/10"
      title={label}
      aria-label={label}
    >
      {children}
    </Button>
  );
}
