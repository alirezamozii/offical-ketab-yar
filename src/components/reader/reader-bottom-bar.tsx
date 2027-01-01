'use client';

import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { AudioWaveBars } from '@/components/reader/audio-wave-bars';
import { ReaderAudioControls } from '@/components/reader/reader-audio-controls';
import { chapterSegments, currentChapterIndex } from '@/components/reader/chapter-utils';
import { useReader } from '@/components/reader/reader-context';
import { useTTSContext } from '@/hooks/tts-provider';
import { extractReadablePageBlocks, extractSpokenWords } from '@/lib/reader/tts-navigation';
import { useReaderSettingsStore } from '@/lib/store/reader-settings-store';
import { toPersianDigits } from '@/lib/reader/types';
import { cn } from '@/lib/utils';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Pause,
  Play,
  Square,
  Volume2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const SPEEDS = [0.25, 0.5, 1, 1.25, 1.5, 2];

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${toPersianDigits(m)}:${toPersianDigits(s).padStart(2, '۰')}`;
}

/**
 * Unified bottom control bar of the reader:
 *  1. Navigation Mode (default): Prev/next paragraph buttons, chapter slider/dots,
 *     reading progress, remaining time, auto-scroll toggle.
 *  2. Audio Mode (when TTS is active): Seamlessly morphs into a dedicated audio player
 *     with play/pause, time progress, speed control, stop, and previous/next paragraph navigation.
 */
export function ReaderBottomBar() {
  const {
    book,
    themeStyle,
    currentLanguage,
    currentParagraph,
    totalPages,
    displayPercent,
    remainingMinutes,
    sessionMinutes,
    isLastPage,
    scrollToParagraph,
    chromeVisible,
    setShowChapters,
    setShowSettings,
    setShowHighlights,
  } = useReader();

  // Real printed page numbers from the DB (pageNumber can start above 1,
  // e.g. 3..84) — never display the array index for these.
  const realPage = book.pages[currentParagraph]?.pageNumber ?? currentParagraph + 1;
  const lastRealPage = book.pages[book.pages.length - 1]?.pageNumber ?? totalPages;

  // Live ticking MM:SS session timer for the mobile bottom bar
  const [mobileSeconds, setMobileSeconds] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => {
      setMobileSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const tts = useTTSContext();
  const audioSpeed = useReaderSettingsStore((state) => state.audioSpeed);
  const setAudioSpeed = useReaderSettingsStore((state) => state.setAudioSpeed);

  // Local drag & direct page-jump state (eliminates slider lag completely!)
  const [dragPage, setDragPage] = useState<number | null>(null);
  const [editingPage, setEditingPage] = useState(false);
  const [pageInput, setPageInput] = useState('');
  const pageInputRef = useRef<HTMLInputElement>(null);

  const effectiveIdx = dragPage ?? currentParagraph;
  const effectiveRealPage = book.pages[effectiveIdx]?.pageNumber ?? effectiveIdx + 1;
  const effectivePercent =
    dragPage !== null && totalPages > 1
      ? Math.min(100, Math.max(0, Math.round((dragPage / (totalPages - 1)) * 100)))
      : displayPercent;

  // Chapter segments for the nav dropdown; empty when the book has no chapters.
  const chapters = useMemo(() => chapterSegments(book), [book]);
  const chapterIdx = currentChapterIndex(chapters, effectiveIdx);
  const activeChapter = chapterIdx >= 0 ? chapters[chapterIdx] : undefined;

  const commitPageJump = () => {
    const cleaned = pageInput.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).trim();
    const num = parseInt(cleaned, 10);
    setEditingPage(false);
    if (!Number.isFinite(num)) return;
    // Match exact printed pageNumber first, then fall back to clamped 1-based index
    const exactIdx = book.pages.findIndex((p) => p.pageNumber === num);
    const targetIdx = exactIdx >= 0 ? exactIdx : Math.max(0, Math.min(totalPages - 1, num - 1));
    scrollToParagraph(targetIdx, 'auto');
  };

  const isRtl = currentLanguage === 'farsi';
  const readingDir = isRtl ? 'rtl' : 'ltr';
  const isLiveAudio = Boolean(tts.currentText || tts.isPlaying || tts.isPaused || tts.isLoading);
  const [stickyAudioBar, setStickyAudioBar] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  const [userFreeScroll, setUserFreeScroll] = useState(false);
  const bottomBarRef = useRef<HTMLDivElement>(null);
  const lastAutoScrollAtRef = useRef(0);
  const isAudioActive = isLiveAudio || stickyAudioBar;
  const navMode = tts.activeContext?.navMode ?? 'page';
  const prevEndedCountRef = useRef(tts.endedCount);
  const lastModeRef = useRef(navMode);

  useEffect(() => {
    if (isLiveAudio) {
      setStickyAudioBar(true);
    }
  }, [isLiveAudio]);

  useEffect(() => {
    if (tts.activeContext?.navMode) {
      lastModeRef.current = tts.activeContext.navMode;
    }
  }, [tts.activeContext?.navMode]);

  // Helper: computes the REAL unobscured reading band between the top toolbar
  // and bottom audio bar so text hiding behind either bar counts as off-screen!
  const getSafeViewportBand = useCallback(() => {
    const headerEl = document.querySelector('header');
    const headerBottom = headerEl ? headerEl.getBoundingClientRect().bottom : 68;
    const footerEl = bottomBarRef.current;
    const footerTop = footerEl ? footerEl.getBoundingClientRect().top : window.innerHeight - 132;
    const safeTop = Math.max(56, headerBottom) + 24;
    const safeBottom = Math.min(window.innerHeight - 80, footerTop) - 32;
    return {
      safeTop,
      safeBottom: Math.max(safeTop + 120, safeBottom),
    };
  }, []);

  // Gentle, proportional smooth scroll that places `targetEl` comfortably in
  // the upper third of the visible band (never behind top or bottom bars).
  const scrollTargetIntoSafeBand = useCallback(
    (targetEl: Element, forceCenter = false) => {
      const scrollEl = targetEl.closest('.overflow-y-auto') as HTMLElement | null;
      if (!scrollEl) return;
      const { safeTop, safeBottom } = getSafeViewportBand();
      const visibleH = Math.max(120, safeBottom - safeTop);
      const rect = targetEl.getBoundingClientRect();

      // Comfortable inner margin so we scroll smoothly *before* the line ducks behind the bottom bar
      const comfortTop = safeTop + (forceCenter ? 0 : 12);
      const comfortBottom = safeBottom - (forceCenter ? 0 : 28);
      if (rect.top >= comfortTop && rect.bottom <= comfortBottom) return;

      const now = Date.now();
      if (!forceCenter && now - lastAutoScrollAtRef.current < 480) return;
      lastAutoScrollAtRef.current = now;

      const desiredY = safeTop + visibleH * 0.28;
      const delta = rect.top - desiredY;
      const targetTop = Math.max(0, scrollEl.scrollTop + delta);
      scrollEl.scrollTo({ top: targetTop, behavior: 'smooth' });
    },
    [getSafeViewportBand],
  );

  // Detect manual user scrolling (wheel / touchmove) while audio plays -> switch
  // cleanly into free-scroll mode so we never fight the user!
  useEffect(() => {
    if (!isAudioActive) {
      setUserFreeScroll(false);
      return;
    }
    const markFreeScroll = () => {
      setUserFreeScroll(true);
    };
    window.addEventListener('wheel', markFreeScroll, { passive: true });
    window.addEventListener('touchmove', markFreeScroll, { passive: true });
    return () => {
      window.removeEventListener('wheel', markFreeScroll);
      window.removeEventListener('touchmove', markFreeScroll);
    };
  }, [isAudioActive]);

  // Re-engage auto-follow automatically whenever a new audio session or step starts
  useEffect(() => {
    setUserFreeScroll(false);
    lastAutoScrollAtRef.current = 0;
  }, [tts.activeContext?.pageIndex, tts.activeContext?.blockId, tts.activeContext?.wordCursor]);

  // Follow the exact active word being spoken (respects top/bottom bars + free-scroll pause!)
  useEffect(() => {
    if (userFreeScroll) return;
    if (!tts.isPlaying && !tts.isLoading) return;
    const ctx = tts.activeContext;
    if (!ctx) return;

    const raf = window.requestAnimationFrame(() => {
      const activeWordEl = document.querySelector('[data-tts-active-word="true"]');
      if (activeWordEl) {
        scrollTargetIntoSafeBand(activeWordEl, false);
        return;
      }
      // On initial start / loading before the first WordBoundary arrives, glide straight to the block/page start
      const fallbackEl =
        (ctx.blockId
          ? document.querySelector(`[data-block-id="${CSS.escape(ctx.blockId)}"]`)
          : null) ??
        (ctx.pageIndex !== undefined
          ? document.querySelector(`[data-paragraph-index="${ctx.pageIndex}"]`)
          : null);
      if (fallbackEl) {
        scrollTargetIntoSafeBand(fallbackEl, true);
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [
    userFreeScroll,
    tts.isPlaying,
    tts.isLoading,
    tts.activeWordIndex,
    tts.activeContext,
    scrollTargetIntoSafeBand,
  ]);

  const handleStopAudio = useCallback(() => {
    setStickyAudioBar(false);
    tts.stop();
  }, [tts]);

  const speakPageAt = useCallback(
    (pageIdx: number) => {
      const clamped = Math.max(0, Math.min(totalPages - 1, pageIdx));
      const blocks = extractReadablePageBlocks(book.pages[clamped], currentLanguage);
      const text = blocks.map((b) => b.text).join('\n\n');
      if (!text) return;
      const isFa = /[\u0600-\u06FF]/.test(text);
      scrollToParagraph(clamped, 'auto');
      void tts.speak(text, isFa ? 'fa' : 'en', undefined, {
        pageIndex: clamped,
        navMode: 'page',
        paragraphIdx: 0,
      });
    },
    [book.pages, currentLanguage, scrollToParagraph, totalPages, tts],
  );

  // When whole-page playback naturally finishes, auto-advance to the next page and read it!
  // In word/phrase mode, keep the audio bar open in ready state so Next/Prev steps cleanly.
  useEffect(() => {
    if (tts.endedCount === prevEndedCountRef.current) return;
    prevEndedCountRef.current = tts.endedCount;
    if (lastModeRef.current !== 'page') {
      setStickyAudioBar(true);
      return;
    }
    const basePage = tts.activeContext?.pageIndex ?? currentParagraph;
    if (basePage < totalPages - 1) {
      speakPageAt(basePage + 1);
    } else {
      setStickyAudioBar(false);
    }
  }, [tts.endedCount, tts.activeContext?.pageIndex, currentParagraph, totalPages, speakPageAt]);

  // Pattern-aware Prev / Next stepping while in audio mode:
  //  - word   -> previous / next spoken word
  //  - phrase -> previous / next paragraph / block
  //  - page   -> previous / next page (auto-reads aloud immediately!)
  const stepAudio = useCallback(
    (direction: 'prev' | 'next') => {
      const delta = direction === 'next' ? 1 : -1;
      const ctx = tts.activeContext;
      const mode = ctx?.navMode ?? lastModeRef.current ?? 'page';
      const basePage = ctx?.pageIndex ?? currentParagraph;

      if (mode === 'page') {
        const target = Math.max(0, Math.min(totalPages - 1, basePage + delta));
        if (target !== basePage || !tts.isPlaying) {
          speakPageAt(target);
        }
        return;
      }

      if (mode === 'paragraph') {
        const curBlocks = extractReadablePageBlocks(book.pages[basePage], currentLanguage);
        let targetPage = basePage;
        let targetPara = (ctx?.paragraphIdx ?? 0) + delta;
        let targetBlocks = curBlocks;

        if (targetPara >= targetBlocks.length) {
          if (basePage >= totalPages - 1) return;
          targetPage = basePage + 1;
          targetBlocks = extractReadablePageBlocks(book.pages[targetPage], currentLanguage);
          targetPara = 0;
          scrollToParagraph(targetPage, 'auto');
        } else if (targetPara < 0) {
          if (basePage <= 0) return;
          targetPage = basePage - 1;
          targetBlocks = extractReadablePageBlocks(book.pages[targetPage], currentLanguage);
          targetPara = Math.max(0, targetBlocks.length - 1);
          scrollToParagraph(targetPage, 'auto');
        }

        const block = targetBlocks[targetPara];
        if (!block?.text) return;
        const isFa = /[\u0600-\u06FF]/.test(block.text);
        void tts.speak(block.text, isFa ? 'fa' : 'en', undefined, {
          pageIndex: targetPage,
          blockId: block.blockId,
          navMode: 'paragraph',
          paragraphIdx: targetPara,
          wordCursor: 0,
        });
        return;
      }

      if (mode === 'phrase') {
        const stepSize = Math.max(2, Math.min(8, ctx?.phraseSize ?? 3));
        const curBlocks = extractReadablePageBlocks(book.pages[basePage], currentLanguage);
        let targetPage = basePage;
        let targetPara = ctx?.paragraphIdx ?? 0;
        let targetBlocks = curBlocks;
        let targetWords = extractSpokenWords(targetBlocks[targetPara]?.text);
        let targetStart = (ctx?.wordCursor ?? 0) + delta * stepSize;

        if (targetStart >= targetWords.length) {
          // Only move to the NEXT paragraph AFTER the current paragraph is finished!
          targetPara += 1;
          if (targetPara >= targetBlocks.length) {
            if (targetPage >= totalPages - 1) return;
            targetPage += 1;
            targetBlocks = extractReadablePageBlocks(book.pages[targetPage], currentLanguage);
            targetPara = 0;
            scrollToParagraph(targetPage, 'auto');
          }
          targetWords = extractSpokenWords(targetBlocks[targetPara]?.text);
          targetStart = 0;
        } else if (targetStart < 0) {
          if ((ctx?.wordCursor ?? 0) > 0) {
            // Finish the beginning of the current paragraph first instead of skipping it!
            targetStart = 0;
          } else {
            targetPara -= 1;
            if (targetPara < 0) {
              if (targetPage <= 0) return;
              targetPage -= 1;
              targetBlocks = extractReadablePageBlocks(book.pages[targetPage], currentLanguage);
              targetPara = Math.max(0, targetBlocks.length - 1);
              scrollToParagraph(targetPage, 'auto');
            }
            targetWords = extractSpokenWords(targetBlocks[targetPara]?.text);
            targetStart = Math.max(0, targetWords.length - stepSize);
          }
        }

        const chunkText = targetWords
          .slice(targetStart, targetStart + stepSize)
          .join(' ')
          .trim();
        if (!chunkText) return;
        const isFa = /[\u0600-\u06FF]/.test(chunkText);
        void tts.speak(chunkText, isFa ? 'fa' : 'en', undefined, {
          pageIndex: targetPage,
          blockId: targetBlocks[targetPara]?.blockId,
          navMode: 'phrase',
          paragraphIdx: targetPara,
          wordCursor: targetStart,
          phraseSize: stepSize,
        });
        return;
      }

      // Word mode: step word-by-word inside current block, then seamlessly roll to adjacent block/page
      const curBlocks = extractReadablePageBlocks(book.pages[basePage], currentLanguage);
      let targetPage = basePage;
      let targetPara = ctx?.paragraphIdx ?? 0;
      let targetBlocks = curBlocks;
      let targetWords = extractSpokenWords(targetBlocks[targetPara]?.text);
      let targetWordIdx = (ctx?.wordCursor ?? 0) + delta;

      while (targetWordIdx < 0 || targetWordIdx >= targetWords.length) {
        if (targetWordIdx >= targetWords.length) {
          targetPara += 1;
          if (targetPara >= targetBlocks.length) {
            if (targetPage >= totalPages - 1) return;
            targetPage += 1;
            targetBlocks = extractReadablePageBlocks(book.pages[targetPage], currentLanguage);
            targetPara = 0;
            scrollToParagraph(targetPage, 'auto');
          }
          targetWords = extractSpokenWords(targetBlocks[targetPara]?.text);
          targetWordIdx = 0;
        } else {
          targetPara -= 1;
          if (targetPara < 0) {
            if (targetPage <= 0) return;
            targetPage -= 1;
            targetBlocks = extractReadablePageBlocks(book.pages[targetPage], currentLanguage);
            targetPara = Math.max(0, targetBlocks.length - 1);
            scrollToParagraph(targetPage, 'auto');
          }
          targetWords = extractSpokenWords(targetBlocks[targetPara]?.text);
          targetWordIdx = Math.max(0, targetWords.length - 1);
        }
        if (targetBlocks.length === 0) return;
      }

      const word = targetWords[targetWordIdx];
      if (!word) return;
      const isFa = /[\u0600-\u06FF]/.test(word);
      void tts.speak(word, isFa ? 'fa' : 'en', undefined, {
        pageIndex: targetPage,
        blockId: targetBlocks[targetPara]?.blockId,
        navMode: 'word',
        paragraphIdx: targetPara,
        wordCursor: targetWordIdx,
      });
    },
    [
      book.pages,
      currentLanguage,
      currentParagraph,
      scrollToParagraph,
      speakPageAt,
      totalPages,
      tts,
    ],
  );

  const modeBadgeLabel =
    navMode === 'word'
      ? 'کلمه'
      : navMode === 'phrase'
        ? `عبارت (${toPersianDigits(tts.activeContext?.phraseSize ?? 3)})`
        : navMode === 'paragraph'
          ? 'پاراگراف'
          : 'صفحه';
  const prevAudioLabel =
    navMode === 'word'
      ? 'کلمه قبل'
      : navMode === 'phrase'
        ? 'عبارت قبل'
        : navMode === 'paragraph'
          ? 'پاراگراف قبل'
          : 'صفحه قبل';
  const nextAudioLabel =
    navMode === 'word'
      ? 'کلمه بعد'
      : navMode === 'phrase'
        ? 'عبارت بعد'
        : navMode === 'paragraph'
          ? 'پاراگراف بعد'
          : 'صفحه بعد';

  // Intercept keyboard ArrowLeft / ArrowRight while audio mode is active so
  // keyboard arrows obey the exact same learned word / paragraph / page pattern
  // instead of blindly jumping to the next/prev page without speaking!
  useEffect(() => {
    if (!isAudioActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.closest('input, textarea, select, [contenteditable="true"]') ||
          target.getAttribute('role') === 'slider')
      ) {
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        e.stopPropagation();
        stepAudio(isRtl ? 'next' : 'prev');
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        e.stopPropagation();
        stepAudio(isRtl ? 'prev' : 'next');
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isAudioActive, isRtl, stepAudio]);

  const replayCurrentAudioUnit = useCallback(() => {
    if (tts.isPlaying) {
      tts.pause();
      return;
    }
    if (tts.isPaused && tts.currentText) {
      tts.resume();
      return;
    }
    const ctx = tts.activeContext;
    const mode = ctx?.navMode ?? lastModeRef.current ?? 'page';
    const basePage = ctx?.pageIndex ?? currentParagraph;
    if (mode === 'page') {
      speakPageAt(basePage);
      return;
    }
    const blocks = extractReadablePageBlocks(book.pages[basePage], currentLanguage);
    const paraIdx = Math.max(0, Math.min(blocks.length - 1, ctx?.paragraphIdx ?? 0));
    const block = blocks[paraIdx];
    if (!block?.text) return;
    if (mode === 'paragraph') {
      const isFa = /[\u0600-\u06FF]/.test(block.text);
      void tts.speak(block.text, isFa ? 'fa' : 'en', undefined, {
        pageIndex: basePage,
        blockId: block.blockId,
        navMode: 'paragraph',
        paragraphIdx: paraIdx,
        wordCursor: 0,
      });
      return;
    }
    const words = extractSpokenWords(block.text);
    if (mode === 'phrase') {
      const stepSize = Math.max(2, Math.min(8, ctx?.phraseSize ?? 3));
      const start = Math.max(0, Math.min(words.length - 1, ctx?.wordCursor ?? 0));
      const chunkText = words
        .slice(start, start + stepSize)
        .join(' ')
        .trim();
      if (!chunkText) return;
      const isFa = /[\u0600-\u06FF]/.test(chunkText);
      void tts.speak(chunkText, isFa ? 'fa' : 'en', undefined, {
        pageIndex: basePage,
        blockId: block.blockId,
        navMode: 'phrase',
        paragraphIdx: paraIdx,
        wordCursor: start,
        phraseSize: stepSize,
      });
      return;
    }
    const wordIdx = Math.max(0, Math.min(words.length - 1, ctx?.wordCursor ?? 0));
    const word = words[wordIdx];
    if (!word) return;
    const isFa = /[\u0600-\u06FF]/.test(word);
    void tts.speak(word, isFa ? 'fa' : 'en', undefined, {
      pageIndex: basePage,
      blockId: block.blockId,
      navMode: 'word',
      paragraphIdx: paraIdx,
      wordCursor: wordIdx,
    });
  }, [book.pages, currentLanguage, currentParagraph, speakPageAt, tts]);

  const cycleSpeed = () => {
    const currentIndex = SPEEDS.findIndex((s) => Math.abs(s - audioSpeed) < 0.05);
    const nextIndex = (currentIndex + 1) % SPEEDS.length;
    setAudioSpeed(SPEEDS[nextIndex]);
  };

  const bottomBar = (
      <div
        ref={bottomBarRef}
        className={cn(
          'no-select pointer-events-auto fixed inset-x-0 bottom-0 border-t backdrop-blur-sm pb-safe shadow-lg transition-[transform,opacity] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-[transform,opacity]',
          isAudioActive ? 'z-[100040]' : 'z-[100025]',
          chromeVisible || isLiveAudio
            ? 'translate-y-0 opacity-100'
            : 'translate-y-full opacity-0 pointer-events-none',
        )}
        style={{
          background: `color-mix(in srgb, ${themeStyle.bg} 94%, transparent)`,
          borderColor: themeStyle.border,
          color: themeStyle.text,
          '--background': themeStyle.bg,
          '--foreground': themeStyle.text,
          '--primary': themeStyle.accent,
          '--primary-foreground': themeStyle.accentFg,
          '--border': themeStyle.border,
          '--muted': themeStyle.border,
          '--muted-foreground': themeStyle.muted,
          '--ring': themeStyle.accent,
        } as React.CSSProperties}
      >
        <div className="mx-auto max-w-3xl px-3 py-2.5 sm:px-5 sm:py-3">
          <>
            {isAudioActive ? (
              /* =========================================================
                   AUDIO PLAYER MODE (هنگام فعال بودن گوینده صوتی)
                   ========================================================= */
              <div key="audio-mode" className="space-y-2">
                {/* Interactive Audio progress bar with click / scrub / keyboard support */}
                <div
                  dir={readingDir}
                  className="group relative cursor-pointer py-1.5 touch-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
                  tabIndex={0}
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    if (rect.width <= 0) return;
                    const clickX = e.clientX - rect.left;
                    const ratio = isRtl ? 1 - clickX / rect.width : clickX / rect.width;
                    tts.seekPercent(Math.max(0, Math.min(1, ratio)), true);
                  }}
                  onKeyDown={(e) => {
                    const step = 0.05;
                    const cur = tts.progress || 0;
                    if (e.key === 'ArrowLeft') {
                      e.preventDefault();
                      tts.seekPercent(cur + (isRtl ? step : -step), true);
                    } else if (e.key === 'ArrowRight') {
                      e.preventDefault();
                      tts.seekPercent(cur + (isRtl ? -step : step), true);
                    } else if (e.key === 'Home') {
                      e.preventDefault();
                      tts.seekPercent(0, true);
                    } else if (e.key === 'End') {
                      e.preventDefault();
                      tts.seekPercent(1, true);
                    }
                  }}
                  role="slider"
                  aria-label="جابه‌جایی در زمان پخش صدا"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round((tts.progress || 0) * 100)}
                >
                  <div
                    className="h-1.5 w-full overflow-hidden rounded-full transition-all group-hover:h-2"
                    style={{ background: themeStyle.border }}
                  >
                    <div
                      className="h-full rounded-full transition-[width] duration-75"
                      style={{
                        width: `${Math.max(0, Math.min(100, (tts.progress || 0) * 100))}%`,
                        background: themeStyle.accent,
                      }}
                    />
                  </div>
                </div>

                {/* Audio meta row */}
                <div className="flex items-center justify-between text-[11px]">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="shrink-0 rounded-full border px-2 py-0.5 text-[10.5px] font-bold leading-none"
                      style={{
                        borderColor: themeStyle.accent + '44',
                        background: themeStyle.accent + '14',
                        color: themeStyle.accent,
                      }}
                    >
                      صوت صفحه {toPersianDigits(realPage)}
                      {modeBadgeLabel && modeBadgeLabel !== 'صفحه' ? ` · ${modeBadgeLabel}` : ''}
                    </span>
                    {userFreeScroll && (tts.isPlaying || tts.isLoading) && (
                      <button
                        type="button"
                        onClick={() => {
                          setUserFreeScroll(false);
                          lastAutoScrollAtRef.current = 0;
                          const el =
                            document.querySelector('[data-tts-active-word="true"]') ??
                            (tts.activeContext?.blockId
                              ? document.querySelector(
                                  `[data-block-id="${CSS.escape(tts.activeContext.blockId)}"]`,
                                )
                              : null) ??
                            (tts.activeContext?.pageIndex !== undefined
                              ? document.querySelector(
                                  `[data-paragraph-index="${tts.activeContext.pageIndex}"]`,
                                )
                              : null);
                          if (el) scrollTargetIntoSafeBand(el, true);
                        }}
                        className="shrink-0 cursor-pointer rounded-full border px-2 py-0.5 text-[10px] font-bold leading-none transition-opacity hover:opacity-85 active:scale-95"
                        style={{
                          borderColor: themeStyle.accent,
                          background: themeStyle.accent,
                          color: themeStyle.accentFg,
                        }}
                        title="بازگشت به کلمه در حال پخش و فعال‌سازی همراهی خودکار"
                      >
                        همراهی با متن
                      </button>
                    )}
                    {tts.currentText && (
                      <span
                        className="hidden max-w-[200px] truncate text-[11px] opacity-70 italic sm:inline md:max-w-xs"
                        dir="auto"
                        title={tts.currentText}
                      >
                        «{tts.currentText}»
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0 tabular-nums font-medium opacity-80">
                    <span dir="ltr" className="tabular-nums">
                      {formatTime(tts.elapsedSec)} / {formatTime(tts.durationSec)}
                    </span>
                    {tts.isPlaying && <AudioWaveBars count={3} className="h-3" />}
                    <Volume2 className="h-3.5 w-3.5" style={{ color: themeStyle.accent }} />
                  </div>
                </div>

                {/* Audio controls row — switches direction with book reading language */}
                <div
                  dir={readingDir}
                  className="flex items-center justify-between gap-1.5 sm:gap-2"
                >
                  {/* Prev (pattern-aware: word / paragraph / page) */}
                  <Button
                    variant="ghost"
                    onClick={() => stepAudio('prev')}
                    disabled={navMode === 'page' && currentParagraph === 0}
                    size="icon"
                    aria-label={prevAudioLabel}
                    title={prevAudioLabel}
                    className="size-11 shrink-0"
                  >
                    {isRtl ? <ArrowRight className="h-4 w-4" /> : <ArrowLeft className="h-4 w-4" />}
                  </Button>

                  {/* Main Audio Controls Center */}
                  <div className="flex items-center gap-2 sm:gap-3">
                    {/* Stop & return to reading mode */}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={handleStopAudio}
                      className="size-10 shrink-0 rounded-full hover:bg-black/5 dark:hover:bg-white/5"
                      title="توقف پخش و بازگشت به نوار ناوبری"
                      aria-label="توقف پخش"
                    >
                      <Square className="h-4 w-4" />
                    </Button>

                    {/* Play / Pause / Loading button */}
                    <Button
                      type="button"
                      size="icon"
                      className="size-11 shrink-0 rounded-full shadow-md transition-transform hover:scale-105 active:scale-95"
                      style={{
                        background: themeStyle.accent,
                        color: themeStyle.accentFg,
                      }}
                      onClick={replayCurrentAudioUnit}
                      aria-label={tts.isPlaying ? 'توقف موقت پخش' : 'پخش / ادامه پخش'}
                      disabled={tts.isLoading}
                    >
                      {tts.isLoading ? (
                        <span
                          className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
                          aria-hidden="true"
                        />
                      ) : tts.isPlaying ? (
                        <Pause className="h-5 w-5 fill-current" />
                      ) : (
                        <Play className="h-5 w-5 fill-current ms-0.5" />
                      )}
                    </Button>

                    {/* Speed toggle */}
                    <button
                      type="button"
                      onClick={cycleSpeed}
                      className="flex h-9 shrink-0 items-center justify-center rounded-xl border px-2.5 text-xs font-bold tabular-nums transition-transform active:scale-95 hover:opacity-90 shadow-sm"
                      style={{
                        borderColor: themeStyle.accent + '44',
                        background: themeStyle.accent + '18',
                        color: themeStyle.accent,
                      }}
                      title="تغییر سرعت پخش"
                      aria-label={`تغییر سرعت پخش، سرعت فعلی ${audioSpeed} برابر`}
                    >
                      {toPersianDigits(audioSpeed)}×
                    </button>
                  </div>

                  {/* Next (pattern-aware: word / paragraph / page) */}
                  <Button
                    variant="ghost"
                    onClick={() => stepAudio('next')}
                    disabled={navMode === 'page' && currentParagraph === totalPages - 1}
                    size="icon"
                    aria-label={nextAudioLabel}
                    title={nextAudioLabel}
                    className="size-11 shrink-0"
                  >
                    {isRtl ? <ArrowLeft className="h-4 w-4" /> : <ArrowRight className="h-4 w-4" />}
                  </Button>
                </div>
              </div>
            ) : (
              /* =========================================================
                   READING NAVIGATION MODE (حالت عادی ناوبری و مطالعه)
                   ========================================================= */
              <div key="nav-mode" className="space-y-1.5">
                {/* Single Clean Meta Info Header — never breaks or collides on long titles */}
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex min-w-0 items-center gap-1.5 justify-self-start">
                    {activeChapter ? (
                      <button
                        type="button"
                        onClick={() => {
                          setShowChapters(true);
                          setShowSettings(false);
                          setShowHighlights(false);
                        }}
                        className="flex min-w-0 max-w-[115px] cursor-pointer flex-col text-start leading-tight transition-opacity hover:opacity-75 sm:max-w-[200px]"
                        aria-label={`باز کردن فهرست فصل‌ها — ${activeChapter.title}`}
                        title={activeChapter.title}
                      >
                        <span
                          className="block w-full truncate text-[11px] font-bold"
                          dir={/[\u0600-\u06FF]/.test(activeChapter.title) ? 'rtl' : 'ltr'}
                          style={{ color: themeStyle.accent }}
                        >
                          {activeChapter.title}
                        </span>
                        {activeChapter.titleFa && activeChapter.titleFa !== activeChapter.title && (
                          <span
                            className="block w-full truncate text-[9.5px] font-medium opacity-75"
                            dir={/[\u0600-\u06FF]/.test(activeChapter.titleFa) ? 'rtl' : 'ltr'}
                          >
                            {activeChapter.titleFa}
                          </span>
                        )}
                      </button>
                    ) : null}
                    <span
                      className="inline-flex md:hidden shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10.5px] font-bold tabular-nums"
                      style={{ background: themeStyle.accent + '18', color: themeStyle.muted }}
                      title="زمان مطالعه این جلسه"
                    >
                      <Clock className="h-3 w-3 shrink-0" />
                      <span>{formatTime(Math.max(mobileSeconds, sessionMinutes * 60))}</span>
                    </span>
                  </div>
                  {/* End zone: Remaining time + Percent badge */}
                  <div
                    className="flex shrink-0 items-center gap-2 text-[11px] font-medium whitespace-nowrap sm:gap-2.5"
                    style={{ color: themeStyle.text }}
                  >
                    {remainingMinutes > 0 && (
                      <span
                        className="inline-flex items-center gap-1 whitespace-nowrap text-[10.5px] opacity-80"
                        title="زمان تخمینی باقی‌مانده"
                      >
                        {toPersianDigits(remainingMinutes)} دقیقه باقی‌مانده
                      </span>
                    )}
                    <span
                      suppressHydrationWarning
                      className="rounded-full px-2 py-0.5 text-[11px] tabular-nums font-bold whitespace-nowrap"
                      style={{ background: themeStyle.accent + '22', color: themeStyle.accent }}
                    >
                      {`${toPersianDigits(effectivePercent)}٪`}
                    </span>
                  </div>
                </div>

                {/* Navigation & Progress Slider — follows book reading language (LTR for EN, RTL for FA!) */}
                <div dir={readingDir} className="flex items-center gap-1.5 sm:gap-2">
                  <Button
                    variant="ghost"
                    onClick={() => scrollToParagraph(Math.max(currentParagraph - 1, 0), 'smooth')}
                    disabled={currentParagraph === 0}
                    size="icon"
                    aria-label="صفحه قبل"
                    aria-keyshortcuts={isRtl ? '→ Shift+Space' : '← Shift+Space'}
                    title={isRtl ? 'صفحه قبل (→ یا Shift+Space)' : 'صفحه قبل (← یا Shift+Space)'}
                    className="size-11 shrink-0"
                  >
                    {isRtl ? <ArrowRight className="h-4 w-4" /> : <ArrowLeft className="h-4 w-4" />}
                  </Button>
                  <div className="min-w-0 flex-1" dir={readingDir}>
                    <Slider
                      dir={readingDir}
                      value={[effectiveIdx]}
                      max={Math.max(totalPages - 1, 1)}
                      step={1}
                      onValueChange={(v) => setDragPage(v[0])}
                      onValueCommit={(v) => {
                        setDragPage(null);
                        scrollToParagraph(v[0], 'auto');
                      }}
                      aria-label="جابه‌جایی بین صفحه‌ها"
                    />
                  </div>
                  {isLastPage && dragPage === null ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => scrollToParagraph(0, 'smooth')}
                      className="shrink-0 gap-1.5 px-3"
                      style={{
                        background: themeStyle.accent + '22',
                        color: themeStyle.accent,
                      }}
                      aria-label="پایان مطالعه — بازگشت به ابتدا"
                      title="پایان مطالعه"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span className="hidden text-xs font-bold sm:inline">پایان مطالعه</span>
                    </Button>
                  ) : (
                    <Button
                      variant="ghost"
                      onClick={() =>
                        scrollToParagraph(Math.min(currentParagraph + 1, totalPages - 1), 'smooth')
                      }
                      disabled={currentParagraph === totalPages - 1}
                      size="icon"
                      aria-label="صفحه بعد"
                      aria-keyshortcuts={isRtl ? '← Space' : '→ Space'}
                      title={isRtl ? 'صفحه بعد (← یا Space)' : 'صفحه بعد (→ یا Space)'}
                      className="size-11 shrink-0"
                    >
                      {isRtl ? (
                        <ArrowLeft className="h-4 w-4" />
                      ) : (
                        <ArrowRight className="h-4 w-4" />
                      )}
                    </Button>
                  )}
                  {/* Audio Listen Trigger Button (انتقال صوت از بالا به نوار پایین) */}
                  <ReaderAudioControls className="size-11 shrink-0" />
                </div>

                {/* Centered page indicator right below the slider */}
                <div className="flex justify-center -mt-1 text-[11px]" style={{ color: themeStyle.text }}>
                  {editingPage ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        commitPageJump();
                      }}
                      className="inline-flex items-center gap-1"
                    >
                      <span className="opacity-75">صفحه</span>
                      <input
                        ref={pageInputRef}
                        type="text"
                        inputMode="numeric"
                        value={pageInput}
                        onChange={(e) => setPageInput(e.target.value)}
                        onBlur={commitPageJump}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') setEditingPage(false);
                        }}
                        autoFocus
                        aria-label="شماره صفحه دلخواه"
                        className="h-6 w-12 rounded-md border bg-transparent px-1 text-center text-xs font-bold tabular-nums outline-none focus:ring-1"
                        style={{ borderColor: themeStyle.accent, color: themeStyle.accent }}
                      />
                      <span className="opacity-75">از {toPersianDigits(lastRealPage)}</span>
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setPageInput(String(effectiveRealPage));
                        setEditingPage(true);
                      }}
                      title="برای رفتن به صفحه دلخواه کلیک کنید"
                      className="rounded-md px-2 py-0.5 tabular-nums font-bold transition-colors hover:bg-black/5 dark:hover:bg-white/10 whitespace-nowrap"
                      style={{ color: themeStyle.accent }}
                    >
                      صفحه {toPersianDigits(effectiveRealPage)} از {toPersianDigits(lastRealPage)}
                    </button>
                  )}
                </div>
              </div>
            )}
          </>
        </div>
      </div>
  );

  // Portal to <body> so the audio player stays above any open overlay
  // (e.g. the dictionary dialog) while still sharing the reader's TTS state.
  return mounted ? createPortal(bottomBar, document.body) : bottomBar;
}
