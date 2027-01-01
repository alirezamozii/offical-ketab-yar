'use client';

/**
 * use-reader-xp — owns reading-time tracking, streak ticking, and the
 * page-read XP award + server progress write.
 *
 * Responsibilities (split out of the god-hook):
 *   • `useReadingSessionTimer` — per-session elapsed-seconds counter +
 *     time-based XP flush every 60s (already visibility-aware; lives in
 *     its own module).
 *   • The 15s `recordReadingTick` streak interval — **with a
 *     `document.visibilityState === 'visible'` guard** so reading-time
 *     XP and streak credit don't accrue while the tab is in the
 *     background. This was a P0 correctness bug in the god-hook (audit
 *     03 §3.1).
 *   • On paragraph change (after the initial restore), POST to
 *     `/api/reading/progress` + award XP for newly-read paragraphs +
 *     the one-time completion bonus. **All fetches are wrapped in an
 *     AbortController** that's aborted on unmount or when a new
 *     paragraph change supersedes the in-flight request.
 *
 * Refs (`restoredRef`, `lastAwardedParagraphRef`,
 * `completionAwardedRef`) are owned by `use-reader-scroll.ts` and
 * passed in — they're shared because the load-on-mount effect that
 * sets them lives in the scroll hook (next to the restore-scroll
 * behaviour).
 */

import { recordReadingTick } from '@/hooks/reader/use-reading-streak';
import { useReadingSessionTimer } from '@/hooks/reader/use-reading-session-timer';
import { MAX_SKIP_DELTA_PAGES } from '@/lib/gamification';
import { postXP } from '@/lib/xp-events';
import { getStorageKey } from '@/lib/storage-keys';
import { mergeLocalProgress } from '@/hooks/reader/use-local-progress';
import { calculateReadingPercent } from '@/lib/reader/progress';
import { addBookToCollection, removeBookFromCollection } from '@/lib/collections';
import type { ReaderBook } from '@/lib/reader/types';
import { recordReadingDay } from '@/lib/goals';
import { useEffect, useRef, type MutableRefObject } from 'react';

interface UseReaderXpOptions {
  book: ReaderBook;
  totalPages: number;
  currentParagraph: number;
  scrollPercent: number;
  /** Shared with use-reader-scroll.ts — true once the saved position is restored. */
  restoredRef: MutableRefObject<boolean>;
  /** Shared with use-reader-scroll.ts — highest paragraph index already counted. */
  lastAwardedParagraphRef: MutableRefObject<number>;
  /** Shared with use-reader-scroll.ts — whether the completion bonus is awarded. */
  completionAwardedRef: MutableRefObject<boolean>;
}

export function useReaderXp({
  book,
  totalPages,
  currentParagraph,
  scrollPercent,
  restoredRef,
  lastAwardedParagraphRef,
  completionAwardedRef,
}: UseReaderXpOptions) {
  const { seconds: sessionSeconds, minutes: sessionMinutes } = useReadingSessionTimer({
    bookSlug: book.slug,
    bookTitle: book.title,
  });

  // AbortController for the in-flight progress POST. Aborted on unmount
  // and when a new paragraph change supersedes. (The XP POST goes through
  // `postXP` which doesn't accept a signal — that's fine because the
  // `lastAwardedParagraphRef` dedup already prevents double-awards at the
  // request level.)
  const progressAbortRef = useRef<AbortController | null>(null);
  const lastReadingSecondsRef = useRef<number>(0);
  /**
   * Pending XP awards waiting for the debounce timer. Accumulated in a ref so
   * rapid paragraph changes / unmount don't drop earned XP (the timer effect
   * cleanup clears the timeout on every paragraph change).
   */
  const pendingAwardsRef = useRef<
    Array<{ slug: string; pages: number; completion: boolean }>
  >([]);

  const flushPendingAwards = () => {
    const items = pendingAwardsRef.current;
    if (items.length === 0) return;
    pendingAwardsRef.current = [];
    let first = true;
    for (const item of items) {
      let elapsed = 0;
      if (first) {
        const curActive = sessionSecondsRef.current;
        elapsed = Math.max(0, Math.min(120, curActive - lastReadingSecondsRef.current));
        lastReadingSecondsRef.current = curActive;
        first = false;
      }
      try {
        // `postXP` queues the event locally on network failure; swallow the
        // rejection so offline play never surfaces an error.
        void postXP({
          source: 'reading',
          pagesRead: item.pages,
          activeSeconds: elapsed,
          completedBook: item.completion,
          bookSlug: item.slug,
        }).catch(() => {});
      } catch {
        // ignore
      }
    }
  };

  // Keep latest active session seconds accessible inside the paragraph-change
  // effect without re-running the effect on every tick.
  const sessionSecondsRef = useRef<number>(sessionSeconds);
  useEffect(() => {
    sessionSecondsRef.current = sessionSeconds;
  }, [sessionSeconds]);

  // Reset per-book elapsed tracker when switching books.
  useEffect(() => {
    lastReadingSecondsRef.current = 0;
  }, [book.slug]);

  // ---- XP award + server progress on paragraph change ----
  // Writes the consolidated ProgressEntry to `ky_progress[slug]` (including
  // `scrollPercent` + `lastReadAt`) so the scroll-save effect and this one
  // share the same single source of truth. Uses `mergeLocalProgress` to
  // avoid clobbering `scrollPercent` from a recent scroll tick.
  //
  // NOTE: the deps array intentionally omits `scrollPercent` (matching the
  // original god-hook behaviour) so this effect only fires on paragraph
  // change, not on every scroll tick. The scroll-save effect in
  // `use-reader-scroll.ts` handles per-scroll writes. The stale-closure
  // read of `scrollPercent` here is a pre-existing quirk that doesn't
  // affect correctness (the value is only used in the localStorage merge,
  // which the scroll-save effect overwrites with the fresh value within
  // ~400ms).
  useEffect(() => {
    if (!book.slug || !restoredRef.current) return;
    const isCompleted = currentParagraph >= totalPages - 1 && scrollPercent >= 99;
    const percent = calculateReadingPercent({
      currentPage: currentParagraph,
      totalPages,
      scrollPercent,
      isCompleted,
    });
    mergeLocalProgress(book.slug, {
      currentPage: currentParagraph,
      totalPages,
      percent,
      scrollPercent,
      ts: Date.now(),
      lastReadAt: Date.now(),
    });

    // Only award XP for SEQUENTIAL forward reading (anti-skip guard).
    // If the user jumps > MAX_SKIP_DELTA_PAGES at once (chapter click, slider
    // drag, or fast scroll past a chapter), advance the cursor WITHOUT
    // awarding XP for the skipped pages.
    const last = lastAwardedParagraphRef.current;
    const delta = currentParagraph - last;
    let pagesToAward = 0;
    let awardCompletion = false;
    if (delta > 0) {
      lastAwardedParagraphRef.current = currentParagraph;
      if (delta <= MAX_SKIP_DELTA_PAGES) {
        pagesToAward = delta;
        const now = new Date();
        recordReadingDay({
          date: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`,
          pagesDelta: pagesToAward,
        });
      }
      if (currentParagraph >= totalPages - 1 && !completionAwardedRef.current) {
        awardCompletion = true;
        completionAwardedRef.current = true;
        try {
          localStorage.setItem(getStorageKey('bookComplete', book.slug), '1');
          addBookToCollection('default-completed', book.slug);
          removeBookFromCollection('default-reading', book.slug);
        } catch {}
        // Dispatch a CustomEvent so the BookCompletionCelebration component
        // (rendered in the reader) can show a confetti + congratulations modal.
        window.dispatchEvent(
          new CustomEvent('ky:book-completed', {
            detail: {
              bookSlug: book.slug,
              bookTitle: book.title,
              bookLevel: book.level,
            },
          }),
        );
      }
    }

    if (pagesToAward > 0 || awardCompletion) {
      pendingAwardsRef.current.push({
        slug: book.slug,
        pages: pagesToAward,
        completion: awardCompletion,
      });
    }

    // Abort the previous in-flight progress request before issuing a new one.
    progressAbortRef.current?.abort();
    const progressCtrl = new AbortController();
    progressAbortRef.current = progressCtrl;

    const id = window.setTimeout(() => {
      // XP is awarded independently of the progress POST so offline reading
      // still earns XP (queued locally and replayed on reconnect).
      flushPendingAwards();
      void fetch('/api/reading/progress', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          bookSlug: book.slug,
          // The API stores 1-based pages; the reader tracks a 0-based
          // paragraph index. Convert here so cross-device sync is exact.
          currentPage: currentParagraph + 1,
          totalPages: Math.max(1, totalPages),
          percent,
        }),
        signal: progressCtrl.signal,
      }).catch(() => {
        // Local progress remains available and is pushed on reconnect.
      });
    }, 800);
    return () => {
      window.clearTimeout(id);
    };
    // H-20: `scrollPercent` is intentionally omitted from the deps array —
    // it changes on every scroll tick (~60fps), which would re-fire this
    // effect on every frame and flood the server with progress POSTs. The
    // effect only needs to fire on `currentParagraph` change; the latest
    // `scrollPercent` is read as a stale closure value and written to
    // localStorage here, then overwritten by the per-scroll save effect in
    // `use-reader-scroll.ts` within ~400ms. Pre-existing behaviour, now
    // explicitly silenced for the linter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    currentParagraph,
    book.slug,
    book.title,
    totalPages,
    book.level,
    completionAwardedRef,
    lastAwardedParagraphRef,
    restoredRef,
  ]);

  // ---- Reading-time tracking (for streak) ----
  // **visibilityState guard (P0):** the original god-hook awarded a streak
  // tick every 15s regardless of whether the tab was visible — meaning a
  // user could game their streak by leaving a book open in a background
  // tab. We now (a) check `document.visibilityState === 'visible'` inside
  // the interval callback AND (b) listen for `visibilitychange` so the
  // tick is paused entirely when the tab is hidden (no wasted CPU).
  useEffect(() => {
    let id: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      if (id != null) return;
      id = setInterval(() => {
        if (document.visibilityState !== 'visible') return;
        recordReadingTick(15); // 15s per tick
      }, 15 * 1000);
    };
    const stop = () => {
      if (id != null) {
        clearInterval(id);
        id = null;
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        stop();
      } else {
        start();
      }
    };
    if (typeof document === 'undefined') return;
    if (document.visibilityState === 'visible') start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      stop();
    };
  }, []);

  // ---- Abort in-flight progress POST + flush pending XP on unmount ----
  useEffect(() => {
    return () => {
      progressAbortRef.current?.abort();
      flushPendingAwards();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- flush helper only reads refs
  }, []);

  return {
    sessionSeconds,
    sessionMinutes,
  };
}
