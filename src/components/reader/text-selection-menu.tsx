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

  const dividerClass = dark
    ? theme === 'high-contrast'
      ? 'bg-white/25'
      : 'bg-gold-500/25'
    : 'bg-gold-500/20';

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
      className={cn(
        'no-select fixed z-[100020] flex w-[308px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-2xl border p-2 shadow-2xl backdrop-blur-sm',
        dark
          ? theme === 'high-contrast'
            ? 'border-white bg-black/95 text-white'
            : 'border-gold-500/50 bg-[#1c1712]/96 text-amber-50'
          : 'border-gold-400/80 bg-[#fffaf0]/97 text-[#2c2218]',
      )}
      style={{
        left: `${coords.left}px`,
        top: `${coords.top}px`,
      }}
    >
      {previewText && (
        <div
          className={cn(
            'mx-1.5 mb-1.5 border-b pb-1.5',
            dark ? 'border-gold-500/20' : 'border-gold-500/15',
          )}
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
            <Volume2
              className={cn('h-[19px] w-[19px]', dark ? 'text-amber-400' : 'text-amber-700')}
            />
          </IconButton>
        )}
        {onShowDictionary && (
          <IconButton onClick={onShowDictionary} label="دیکشنری">
            <BookOpen
              className={cn('h-[19px] w-[19px]', dark ? 'text-gold-400' : 'text-gold-700')}
            />
          </IconButton>
        )}
        {onAddToVocabulary && (
          <IconButton onClick={onAddToVocabulary} label="افزودن به واژگان">
            <BookmarkPlus
              className={cn('h-[19px] w-[19px]', dark ? 'text-gold-400' : 'text-gold-700')}
            />
          </IconButton>
        )}
        {onCopy && (
          <IconButton onClick={onCopy} label="کپی">
            <Copy
              className={cn('h-[19px] w-[19px]', dark ? 'text-emerald-400' : 'text-emerald-700')}
            />
          </IconButton>
        )}
        {onQuoteStudio && (
          <IconButton onClick={onQuoteStudio} label="ساخت کارت کوت">
            <Palette
              className={cn('h-[19px] w-[19px]', dark ? 'text-amber-400' : 'text-amber-700')}
            />
          </IconButton>
        )}
        {onShare && (
          <IconButton onClick={onShare} label="اشتراک‌گذاری">
            <Share2 className={cn('h-[19px] w-[19px]', dark ? 'text-gold-400' : 'text-gold-700')} />
          </IconButton>
        )}
        {onReportMismatch && (
          <IconButton onClick={onReportMismatch} label="کپی گزارش خطای هایلایت (موقت)">
            <Bug className={cn('h-[18px] w-[18px]', dark ? 'text-rose-400' : 'text-rose-600')} />
          </IconButton>
        )}
        <IconButton onClick={onAIChat} label="پرسش از AI">
          <MessageSquare
            className={cn('h-[19px] w-[19px]', dark ? 'text-amber-400' : 'text-gold-700')}
          />
          <span
            aria-hidden="true"
            className="absolute end-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-gold-500"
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
