'use client';

import {
  getOfflineVocab,
  mergeVocabLists,
  VOCAB_CHANGED_EVENT,
} from '@/lib/offline-vocab';
import { useCallback, useEffect, useRef, useState } from 'react';

interface MinimalVocabItem {
  word: string;
  bookSlug?: string | null;
}

/**
 * Live count of saved vocabulary words for a specific book.
 * - Merges `/api/vocabulary?bookSlug=...` with local offline entries (`bz:offline:vocab:v1`)
 *   so the reader toolbar badge is accurate both online and offline.
 * - Deferred to browser idle time on initial mount so it never competes with hydration/LCP.
 * - Instantly re-syncs whenever `ky:vocab-changed` fires or localStorage updates across tabs.
 */
export function useBookVocabCount(bookSlug?: string): number {
  const [count, setCount] = useState(0);
  const abortRef = useRef<AbortController | null>(null);

  const computeLocal = useCallback((): MinimalVocabItem[] => {
    if (!bookSlug) return [];
    const all = getOfflineVocab();
    return all
      .filter((w) => (w.bookSlug || '') === bookSlug)
      .map((w) => ({ word: w.word, bookSlug: w.bookSlug }));
  }, [bookSlug]);

  const refresh = useCallback(async () => {
    if (!bookSlug) {
      setCount(0);
      return;
    }

    const localWords = computeLocal();
    // Show offline count immediately with zero network wait.
    if (localWords.length > 0) {
      setCount((prev) => Math.max(prev, localWords.length));
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setCount(localWords.length);
      return;
    }

    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    try {
      const res = await fetch(
        `/api/vocabulary?bookSlug=${encodeURIComponent(bookSlug)}`,
        { cache: 'no-store', signal: ctrl.signal },
      );
      if (!res.ok) {
        setCount(localWords.length);
        return;
      }
      const data = (await res.json()) as unknown;
      if (Array.isArray(data)) {
        const apiWords = data
          .filter((item): item is MinimalVocabItem => Boolean(item && typeof item === 'object' && 'word' in item))
          .map((item) => ({ word: String(item.word || ''), bookSlug: item.bookSlug ?? bookSlug }));
        setCount(mergeVocabLists(apiWords, localWords).length);
      } else {
        setCount(localWords.length);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setCount(localWords.length);
    }
  }, [bookSlug, computeLocal]);

  useEffect(() => {
    if (!bookSlug) return;

    // Seed immediately from localStorage (zero network cost)
    setCount(computeLocal().length);

    let idleId: number | undefined;
    let timerId: ReturnType<typeof setTimeout> | undefined;
    const kickOff = () => {
      void refresh();
    };
    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      idleId = (
        window as Window & {
          requestIdleCallback: (cb: () => void, opts?: { timeout?: number }) => number;
        }
      ).requestIdleCallback(kickOff, { timeout: 2000 });
    } else {
      timerId = setTimeout(kickOff, 600);
    }

    const onVocabChanged = (ev: Event) => {
      const detail = (ev as CustomEvent<{ bookSlug?: string }>).detail;
      if (!detail?.bookSlug || detail.bookSlug === bookSlug) {
        void refresh();
      }
    };
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === 'bz:offline:vocab:v1') {
        void refresh();
      }
    };

    window.addEventListener(VOCAB_CHANGED_EVENT, onVocabChanged);
    window.addEventListener('storage', onStorage);

    return () => {
      if (idleId !== undefined && 'cancelIdleCallback' in window) {
        (
          window as Window & { cancelIdleCallback: (id: number) => void }
        ).cancelIdleCallback(idleId);
      }
      if (timerId !== undefined) clearTimeout(timerId);
      abortRef.current?.abort();
      window.removeEventListener(VOCAB_CHANGED_EVENT, onVocabChanged);
      window.removeEventListener('storage', onStorage);
    };
  }, [bookSlug, computeLocal, refresh]);

  return count;
}
