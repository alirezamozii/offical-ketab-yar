'use client';

/**
 * ReaderAudioControls — toolbar button that toggles TTS playback for the
 * current reader page or selected text.
 *
 * Renders three visual states:
 *   • Idle     → Volume2 icon, "گوش دادن" tooltip.
 *   • Loading  → Loader2 spinner (animated).
 *   • Playing  → Square icon + animated gold/amber AudioWaveBars.
 *
 * Intelligent Reading Position:
 *   1. If text is currently selected, plays ONLY the selected passage.
 *   2. If no text is selected, detects the exact paragraph currently visible
 *      at the reading line (scroll position) and starts playback from that
 *      point forward, without having to regenerate from the page start.
 *
 * Consumes the shared reader TTS context — must be rendered inside a
 * `<TTSProvider>`.
 */

import { Button } from '@/components/ui/button';
import { AudioWaveBars } from '@/components/reader/audio-wave-bars';
import { useReader } from '@/components/reader/reader-context';
import { useTTSContext } from '@/hooks/tts-provider';
import {
  extractReadablePageBlocks,
  inferTTSNavMode,
  inferTTSPhraseSize,
  locateSelectionInBlocks,
} from '@/lib/reader/tts-navigation';
import { useRef, useState } from 'react';
import { Loader2, Square, Volume2 } from 'lucide-react';
import { cn } from '@/lib/utils';

interface ReaderAudioControlsProps {
  /** Override the text to speak (defaults to visible scroll text). */
  text?: string;
  /** Override the language (defaults to the reader's current language). */
  lang?: 'en' | 'fa';
  /** Optional className for the button. */
  className?: string;
}

export function ReaderAudioControls({ text, lang, className }: ReaderAudioControlsProps) {
  const tts = useTTSContext();
  const { currentLanguage, currentParagraph, themeStyle, selectedText, selectedLocation, book } =
    useReader();
  const holdTimerRef = useRef<number | null>(null);
  const longPressedRef = useRef(false);
  const [continuousHint, setContinuousHint] = useState(false);

  const clearHold = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  const startFromCurrentPage = (continuous = false) => {
    const blocks = extractReadablePageBlocks(book.pages[currentParagraph], currentLanguage);
    const textToSpeak = blocks.map((b) => b.text).join('\n\n');
    if (!textToSpeak) return;
    const langToSpeak: 'en' | 'fa' = lang ?? (currentLanguage === 'farsi' ? 'fa' : 'en');
    if (typeof window !== 'undefined') {
      (window as unknown as { __bookziContinuousTTS?: boolean }).__bookziContinuousTTS = continuous;
    }
    if (continuous) {
      navigator.vibrate?.(35);
      setContinuousHint(true);
      window.setTimeout(() => setContinuousHint(false), 2000);
    }
    void tts.speak(textToSpeak, langToSpeak, undefined, {
      pageIndex: currentParagraph,
      navMode: 'page',
      paragraphIdx: 0,
    });
  };

  const handleClick = () => {
    if (longPressedRef.current) {
      longPressedRef.current = false;
      return;
    }
    if (tts.isPlaying || tts.isPaused) {
      if (typeof window !== 'undefined') {
        (window as unknown as { __bookziContinuousTTS?: boolean }).__bookziContinuousTTS = false;
      }
      tts.stop();
      return;
    }

    // Always inspect the LIVE DOM selection so we NEVER accidentally speak
    // a stale selection after the user clicked away to deselect.
    const liveSelection =
      typeof window !== 'undefined' ? (window.getSelection()?.toString() ?? '').trim() : '';
    const activeSelection = liveSelection || '';
    const pageIndex = activeSelection
      ? (selectedLocation?.pageIndex ?? currentParagraph)
      : currentParagraph;
    const page = book.pages[pageIndex];
    let textToSpeak = '';
    let langToSpeak: 'en' | 'fa' = lang ?? (currentLanguage === 'farsi' ? 'fa' : 'en');
    let contextToPass: Parameters<typeof tts.speak>[3];

    // 1. If explicit override text OR a live selection exists, infer intent (word vs phrase/paragraph)
    if (text) {
      textToSpeak = text.trim();
      const isFa = /[\u0600-\u06FF]/.test(textToSpeak);
      langToSpeak = lang ?? (isFa ? 'fa' : 'en');
      const navMode = inferTTSNavMode(textToSpeak);
      const blocks = extractReadablePageBlocks(page, isFa ? 'farsi' : 'english');
      const located = locateSelectionInBlocks(blocks, textToSpeak, selectedLocation?.blockId);
      contextToPass = {
        ...selectedLocation,
        pageIndex,
        navMode,
        blockId: selectedLocation?.blockId ?? located.blockId,
        paragraphIdx: located.paragraphIdx,
        wordCursor: located.wordCursor,
        phraseSize: navMode === 'phrase' ? inferTTSPhraseSize(textToSpeak) : undefined,
      };
    } else if (activeSelection.length > 0) {
      textToSpeak = activeSelection;
      const isFa = /[\u0600-\u06FF]/.test(textToSpeak);
      langToSpeak = isFa ? 'fa' : 'en';
      const navMode = inferTTSNavMode(textToSpeak);
      const blocks = extractReadablePageBlocks(page, isFa ? 'farsi' : 'english');
      const located = locateSelectionInBlocks(blocks, textToSpeak, selectedLocation?.blockId);
      contextToPass = {
        ...selectedLocation,
        pageIndex,
        navMode,
        blockId: selectedLocation?.blockId ?? located.blockId,
        paragraphIdx: located.paragraphIdx,
        wordCursor: located.wordCursor,
        phraseSize: navMode === 'phrase' ? inferTTSPhraseSize(textToSpeak) : undefined,
      };
    } else {
      // 2. When nothing is live-selected, ALWAYS read the current page from the beginning!
      const blocks = extractReadablePageBlocks(book.pages[currentParagraph], currentLanguage);
      textToSpeak = blocks.map((b) => b.text).join('\n\n');
      contextToPass = {
        pageIndex: currentParagraph,
        navMode: 'page',
        paragraphIdx: 0,
      };
    }

    if (!textToSpeak) return;
    void tts.speak(textToSpeak, langToSpeak, undefined, contextToPass);
  };

  const isBusy = tts.isLoading || tts.isPlaying || tts.isPaused;
  const isSelected = Boolean(selectedText && selectedText.trim().length > 0);

  const label = tts.isLoading
    ? 'در حال آماده‌سازی صدا...'
    : tts.isPlaying
      ? 'توقف پخش'
      : tts.isPaused
        ? 'ادامه پخش'
        : isSelected
          ? 'شنیدن متن انتخاب‌شده'
          : 'شنیدن این صفحه از ابتدا';

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      onMouseDown={(e) => e.preventDefault()}
      onPointerDown={() => {
        if (tts.isPlaying || tts.isPaused) return;
        longPressedRef.current = false;
        clearHold();
        holdTimerRef.current = window.setTimeout(() => {
          longPressedRef.current = true;
          startFromCurrentPage(true);
        }, 480);
      }}
      onPointerUp={clearHold}
      onPointerLeave={clearHold}
      onPointerCancel={clearHold}
      onClick={handleClick}
      title={continuousHint ? 'پخش پیوسته کل کتاب فعال شد' : `${label} (نگه‌داشتن: خواندن پیوسته کل کتاب)`}
      aria-label={label}
      aria-pressed={tts.isPlaying}
      className={cn('relative size-11 shrink-0', className)}
      style={isBusy && themeStyle.accent ? { background: themeStyle.accent + '22' } : undefined}
    >
      {tts.isLoading ? (
        <Loader2
          aria-hidden="true"
          className="h-4 w-4 animate-spin"
          style={{ color: themeStyle.accent }}
        />
      ) : tts.isPlaying ? (
        <span className="flex items-center gap-1.5">
          <Square
            aria-hidden="true"
            className="h-3 w-3 fill-current"
            style={{ color: themeStyle.accent }}
          />
          <AudioWaveBars active={tts.isPlaying} count={3} className="h-3.5" />
        </span>
      ) : (
        <Volume2 aria-hidden="true" className="h-4 w-4" />
      )}
    </Button>
  );
}
