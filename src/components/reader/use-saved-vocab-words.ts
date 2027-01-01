'use client';

import { useEffect, useRef, useState } from 'react';
import { getOfflineVocab } from '@/lib/offline-vocab';

/**
 * Tracks the user's saved vocabulary words (lowercased) and exposes `justAddedWord`
 * for 1.8 seconds whenever a new word is added from the reader dictionary.
 */
export function useSavedVocabWords() {
  const [words, setWords] = useState<Set<string>>(() => {
    if (typeof window === 'undefined') return new Set();
    return new Set(
      getOfflineVocab()
        .map((w) => (typeof w?.word === 'string' ? w.word.trim().toLowerCase() : ''))
        .filter(Boolean),
    );
  });
  const [justAddedWord, setJustAddedWord] = useState<string | null>(null);
  const prevWordsRef = useRef<Set<string>>(words);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const sync = () => {
      const next = new Set(
        getOfflineVocab()
          .map((w) => (typeof w?.word === 'string' ? w.word.trim().toLowerCase() : ''))
          .filter(Boolean),
      );
      let newlyAdded: string | null = null;
      for (const w of next) {
        if (!prevWordsRef.current.has(w)) {
          newlyAdded = w;
          break;
        }
      }
      prevWordsRef.current = next;
      setWords(next);

      if (newlyAdded) {
        setJustAddedWord(newlyAdded);
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => {
          setJustAddedWord(null);
        }, 1800);
      }
    };

    sync();
    window.addEventListener('ky:vocab-changed', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('ky:vocab-changed', sync);
      window.removeEventListener('storage', sync);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  return { savedWords: words, justAddedWord };
}
