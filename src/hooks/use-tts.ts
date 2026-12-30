'use client';

/**
 * useTTS — client hook for text-to-speech playback.
 *
 * Calls the `/api/tts` API route (server-side, where z-ai-web-dev-sdk is
 * imported) to generate WAV audio, then plays it through an HTMLAudioElement.
 *
 * Features:
 *   • `speak(text, lang?)` — generate + play. If something is already
 *     playing, it stops the previous playback first.
 *   • `stop()` — stops current playback (does not clear the cache).
 *   • `pause()` / `resume()` — soft pause/resume of the current clip.
 *   • `isPlaying` — true while audio is actively playing.
 *   • `isLoading` — true while a network request is in flight.
 *   • `error` — last error string (Persian) or null.
 *   • `progress` — playback progress 0..1 (for floating-player UIs).
 *   • `durationSec` / `elapsedSec` — current clip length + position.
 *   • `currentText` — the text currently being read (for "now reading" UIs).
 *
 * Audio blobs are cached in a `Map<cacheKey, Blob>` keyed by `${lang}|${text}`
 * so repeat plays don't re-hit the network. Cache is bounded to 32 entries
 * (LRU-ish: oldest evicted on overflow) to keep memory predictable.
 *
 * Errors are surfaced via `sonner` toast with Persian copy.
 *
 * Lifecycle: on unmount the audio element is paused + its `src` revoked.
 *
 * `TTSProvider` + `useTTSContext()` are provided so multiple UIs in the
 * same tree (e.g. toolbar button + floating bottom bar) can share a single
 * playback instance. The vocabulary dialog/cards call `useTTS()` directly
 * since their playback is independent of the reader's.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useReaderSettingsStore } from '@/lib/store/reader-settings-store';
import { getOfflineTtsAudio, saveOfflineTtsAudio } from '@/lib/offline-cache';
import {
  computeSafeLookahead,
  splitAdaptiveChunks,
  type TTSNavMode,
} from '@/lib/reader/tts-navigation';
import { toast } from 'sonner';

export type TTSLang = 'en' | 'fa';

export interface TTSPlaybackContext {
  pageIndex?: number;
  blockId?: string;
  pairId?: string;
  startWordIndex?: number;
  navMode?: TTSNavMode;
  paragraphIdx?: number;
  wordCursor?: number;
  /** Number of words per step when `navMode === 'phrase'` (e.g. 3-word stepping inside a paragraph). */
  phraseSize?: number;
}

export interface WordBoundary {
  part: string;
  start: number; // in ms
  end: number; // in ms
}

export interface UseTTSReturn {
  speak: (
    text: string,
    lang?: TTSLang,
    speedOverride?: number,
    context?: TTSPlaybackContext,
  ) => Promise<void>;
  stop: () => void;
  pause: () => void;
  resume: () => void;
  seek: (timeSec: number, autoPlay?: boolean) => void;
  seekPercent: (ratio: number, autoPlay?: boolean) => void;
  isPlaying: boolean;
  isPaused: boolean;
  isLoading: boolean;
  error: string | null;
  progress: number;
  durationSec: number;
  elapsedSec: number;
  currentText: string;
  /** Contextual location (e.g. page index or sentence pair ID) for reading sync. */
  activeContext: TTSPlaybackContext | null;
  /** 1-based index of the chunk currently playing (for multi-chunk playback). */
  chunkIndex: number;
  /** Total chunks in the current playback queue (1 for short texts). */
  totalChunks: number;
  /** Exact millisecond-aligned word boundaries from the neural engine. */
  wordBoundaries: WordBoundary[];
  /** Index of the word actively being read (-1 if none/idle). */
  activeWordIndex: number;
  /** Monotonically increases ONLY when playback naturally finishes all queued chunks. */
  endedCount: number;
}

const MAX_CACHE_ENTRIES = 32;

// The /api/tts route caps input at 500 chars per request. Long passages
// (a full reader page) start with a fast-start ~180-char chunk so audio begins
// almost immediately, then continue with steady 480-char chunks using an
// adaptive rolling lookahead buffer.
const FIRST_CHUNK_MAX_CHARS = 180;
const MAX_CHUNK_CHARS = 480;

function cacheKey(text: string, lang: TTSLang, voice: string, speed: number) {
  return `${lang}|${voice}|${speed}|${text}`;
}

function resolveVoiceForLang(lang: TTSLang): string {
  const { enVoiceId, faVoiceId, voiceId } = useReaderSettingsStore.getState();
  if (lang === 'fa') {
    return faVoiceId || (voiceId.startsWith('fa') ? voiceId : 'fa-IR-DilaraNeural');
  }
  return enVoiceId || (voiceId.startsWith('en') ? voiceId : 'en-US-AndrewMultilingualNeural');
}

interface CachedAudio {
  blob: Blob;
  wordBoundaries: WordBoundary[];
}

/**
 * Decode Base64-encoded JSON word boundaries using UTF-8 (never raw Latin-1 atob)
 * so Persian/non-ASCII tokens never suffer mojibake.
 */
export function decodeWordBoundariesHeader(wbHeader: string | null): WordBoundary[] {
  if (!wbHeader) return [];
  try {
    let decoded: string;
    if (typeof window !== 'undefined' && typeof TextDecoder !== 'undefined') {
      const binary = atob(wbHeader);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      decoded = new TextDecoder('utf-8').decode(bytes);
    } else {
      decoded = Buffer.from(wbHeader, 'base64').toString('utf-8');
    }
    const parsed = JSON.parse(decoded);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Split `text` into chunks ≤ `maxChars`, preferring sentence boundaries.
 * Falls back to word boundaries, then to hard character splits. Always
 * returns at least one chunk (the trimmed text itself) for non-empty input.
 */
export function splitIntoChunks(text: string, maxChars = MAX_CHUNK_CHARS): string[] {
  const clean = text.trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const chunks: string[] = [];
  // Include trailing unpunctuated text via (?:[.!?؟!\n]+\s*|$) so the tail is never dropped.
  const sentences = clean.match(/[^.!?؟!\n]+(?:[.!?؟!\n]+\s*|$)/g) || [clean];
  let cur = '';

  const pushLongSegment = (seg: string) => {
    const words = seg.trim().split(/\s+/);
    let w = '';
    for (const word of words) {
      if (!word) continue;
      if (word.length > maxChars) {
        if (w.trim()) {
          chunks.push(w.trim());
          w = '';
        }
        for (let i = 0; i < word.length; i += maxChars) {
          chunks.push(word.slice(i, i + maxChars));
        }
        continue;
      }
      const candidate = w ? `${w} ${word}` : word;
      if (candidate.length > maxChars) {
        if (w.trim()) chunks.push(w.trim());
        w = word;
      } else {
        w = candidate;
      }
    }
    if (w.trim()) chunks.push(w.trim());
  };

  for (const s of sentences) {
    if (s.length > maxChars) {
      if (cur.trim()) {
        chunks.push(cur.trim());
        cur = '';
      }
      pushLongSegment(s);
      continue;
    }
    if ((cur + s).length <= maxChars) {
      cur += s;
    } else {
      if (cur.trim()) chunks.push(cur.trim());
      cur = s;
    }
  }
  if (cur.trim()) chunks.push(cur.trim());
  return chunks.filter(Boolean);
}

export function useTTS(): UseTTSReturn {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const cacheRef = useRef<Map<string, CachedAudio>>(new Map());
  const currentKeyRef = useRef<string | null>(null);
  const rafRef = useRef<number | null>(null);
  const playbackIdRef = useRef<number>(0);
  const unmountedRef = useRef<boolean>(false);
  // Queue of pending chunks for long-form playback (e.g. a full reader page).
  const queueRef = useRef<string[]>([]);
  const queueLangRef = useRef<TTSLang>('en');
  const queueSpeedRef = useRef<number | undefined>(undefined);
  const totalChunksRef = useRef<number>(0);
  const chunkIndexRef = useRef<number>(0);
  const boundariesRef = useRef<WordBoundary[]>([]);
  const activeWordIndexRef = useRef<number>(-1);
  // AbortControllers for in-flight fetches; aborted on supersession, stop(), or unmount.
  const fetchAbortRef = useRef<AbortController | null>(null);
  const prefetchAbortRef = useRef<AbortController | null>(null);
  const prefetchPromiseMap = useRef<Map<string, Promise<CachedAudio | null>>>(new Map());
  const [chunkIndex, setChunkIndex] = useState(0);
  const [totalChunks, setTotalChunks] = useState(0);
  const [endedCount, setEndedCount] = useState(0);
  // Adaptive EWMA synthesis-latency telemetry (ms per char + fixed RTT overhead).
  const ewmaMsPerCharRef = useRef(8);
  const ewmaRttMsRef = useRef(450);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [durationSec, setDurationSec] = useState(0);
  const durationSecRef = useRef(0);
  useEffect(() => {
    durationSecRef.current = durationSec;
  }, [durationSec]);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [currentText, setCurrentText] = useState('');
  const [activeContext, setActiveContext] = useState<TTSPlaybackContext | null>(null);
  const [wordBoundaries, setWordBoundaries] = useState<WordBoundary[]>([]);
  const [activeWordIndex, setActiveWordIndex] = useState<number>(-1);
  const audioSpeed = useReaderSettingsStore((state) => state.audioSpeed);

  // Refs for DOM <audio> event handlers attached lazily in getAudio()
  const onAudioEndedRef = useRef<() => void>(() => {});
  const onAudioErrorRef = useRef<() => void>(() => {});
  const onAudioPauseRef = useRef<() => void>(() => {});
  const onAudioPlayRef = useRef<() => void>(() => {});
  const listenersCleanupRef = useRef<(() => void) | null>(null);

  const setCachedAudio = useCallback((key: string, entry: CachedAudio) => {
    const cache = cacheRef.current;
    if (cache.has(key)) {
      cache.delete(key);
    }
    cache.set(key, entry);
    if (cache.size > MAX_CACHE_ENTRIES) {
      const firstKey = cache.keys().next().value;
      if (firstKey) cache.delete(firstKey);
    }
  }, []);

  const getCachedAudio = useCallback((key: string): CachedAudio | undefined => {
    const cache = cacheRef.current;
    const hit = cache.get(key);
    if (!hit) return undefined;
    // Refresh LRU order
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }, []);

  // Dynamically update playbackRate on active audio element when audioSpeed changes
  useEffect(() => {
    if (audioRef.current) {
      try {
        audioRef.current.playbackRate = audioSpeed;
      } catch {}
    }
  }, [audioSpeed]);

  // ---- Lazily create the audio element + wire DOM listeners once ----
  const getAudio = useCallback((): HTMLAudioElement => {
    if (typeof window === 'undefined') {
      throw new Error('useTTS can only be used in the browser');
    }
    if (!audioRef.current) {
      const el = new Audio();
      el.preload = 'auto';
      el.volume = 1;

      const handleEnded = () => onAudioEndedRef.current();
      const handleError = () => onAudioErrorRef.current();
      const handlePause = () => onAudioPauseRef.current();
      const handlePlay = () => onAudioPlayRef.current();

      el.addEventListener('ended', handleEnded);
      el.addEventListener('error', handleError);
      el.addEventListener('pause', handlePause);
      el.addEventListener('play', handlePlay);

      listenersCleanupRef.current = () => {
        el.removeEventListener('ended', handleEnded);
        el.removeEventListener('error', handleError);
        el.removeEventListener('pause', handlePause);
        el.removeEventListener('play', handlePlay);
      };

      audioRef.current = el;
    }
    return audioRef.current;
  }, []);

  // ---- Stop the rAF loop that updates elapsed time / progress ----
  const cancelTick = useCallback(() => {
    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  // ---- Stop playback immediately + revoke any object URL ----
  const stop = useCallback(() => {
    playbackIdRef.current += 1;
    cancelTick();
    fetchAbortRef.current?.abort();
    fetchAbortRef.current = null;
    prefetchAbortRef.current?.abort();
    prefetchAbortRef.current = null;
    prefetchPromiseMap.current.clear();
    queueRef.current = [];
    queueSpeedRef.current = undefined;
    totalChunksRef.current = 0;
    chunkIndexRef.current = 0;
    boundariesRef.current = [];
    activeWordIndexRef.current = -1;
    setTotalChunks(0);
    setChunkIndex(0);
    setWordBoundaries((prev) => (prev.length === 0 ? prev : []));
    setActiveWordIndex(-1);
    const el = audioRef.current;
    if (el) {
      try {
        el.pause();
        el.currentTime = 0;
        if (el.src) {
          el.removeAttribute('src');
          el.load();
        }
      } catch {}
    }
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    currentKeyRef.current = null;
    setIsLoading(false);
    setIsPlaying(false);
    setIsPaused(false);
    setError(null);
    setProgress(0);
    setElapsedSec(0);
    setDurationSec(0);
    setCurrentText('');
    setActiveContext(null);
  }, [cancelTick]);

  // ---- Tick loop: drives progress + elapsed time state and exact word boundary highlight ----
  const startTick = useCallback(() => {
    cancelTick();
    let lastUiUpdateMs = 0;
    const loop = () => {
      const el = audioRef.current;
      if (!el || el.paused || el.ended) {
        rafRef.current = null;
        return;
      }
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const currentMs = (el.currentTime || 0) * 1000;

      // High-precision word boundary checking in animation frame
      const bounds = boundariesRef.current;
      if (bounds && bounds.length > 0) {
        // Acoustic compensation of 60ms matches hardware audio buffer delay and MP3 decoder delay
        const adjustedMs = currentMs + 60;
        const lastIdx = bounds.length - 1;
        let foundIndex = -1;

        // If audio has reached or passed the start of the final word, lock onto the final word until ended
        if (adjustedMs >= bounds[lastIdx].start) {
          foundIndex = lastIdx;
        } else {
          foundIndex = bounds.findIndex((w) => adjustedMs >= w.start && adjustedMs <= w.end);
          if (foundIndex === -1) {
            // During short pause between words (e.g. punctuation or hyphen < 450ms),
            // smoothly hold the preceding word so the highlight doesn't drop prematurely
            const nextIdx = bounds.findIndex((w) => adjustedMs < w.start);
            if (nextIdx > 0) {
              const prev = bounds[nextIdx - 1];
              const gap = bounds[nextIdx].start - prev.end;
              if (gap <= 450 || adjustedMs - prev.end <= 200) {
                foundIndex = nextIdx - 1;
              }
            }
          }
        }

        if (foundIndex !== -1 && foundIndex !== activeWordIndexRef.current) {
          activeWordIndexRef.current = foundIndex;
          setActiveWordIndex(foundIndex);
        } else if (foundIndex === -1 && activeWordIndexRef.current !== -1) {
          const nextIdx = bounds.findIndex((w) => currentMs < w.start);
          if (nextIdx > 0 && currentMs - bounds[nextIdx - 1].end > 350) {
            activeWordIndexRef.current = -1;
            setActiveWordIndex(-1);
          }
        }
      }

      // Smooth throttled progress/time updates for React state (~4-5Hz)
      if (now - lastUiUpdateMs >= 200) {
        lastUiUpdateMs = now;
        const dur = Number.isFinite(el.duration) ? el.duration : 0;
        const pos = el.currentTime || 0;
        setElapsedSec(pos);
        setDurationSec(dur);
        setProgress(dur > 0 ? Math.min(1, pos / dur) : 0);
      }
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
  }, [cancelTick]);

  // ---- Seek audio to specific second position ----
  const seek = useCallback(
    (timeSec: number, autoPlay: boolean = true) => {
      const el = audioRef.current;
      if (!el || !Number.isFinite(timeSec)) return;
      const duration =
        Number.isFinite(el.duration) && el.duration > 0 ? el.duration : durationSecRef.current || 0;
      if (duration <= 0) return;

      const clamped = Math.max(0, Math.min(duration, timeSec));
      const myPlaybackId = playbackIdRef.current;
      try {
        if (typeof (el as unknown as { fastSeek?: (n: number) => void }).fastSeek === 'function') {
          try {
            (el as unknown as { fastSeek: (n: number) => void }).fastSeek(clamped);
          } catch {
            el.currentTime = clamped;
          }
        } else {
          el.currentTime = clamped;
        }
        setElapsedSec(clamped);
        setProgress(clamped / duration);

        // Immediately sync active word to new time
        const currentMs = clamped * 1000;
        const bounds = boundariesRef.current;
        if (bounds && bounds.length > 0) {
          const found = bounds.findIndex((w) => currentMs >= w.start && currentMs <= w.end);
          activeWordIndexRef.current = found;
          setActiveWordIndex(found);
        }

        if (autoPlay && el.src) {
          el.play()
            .then(() => {
              if (unmountedRef.current || playbackIdRef.current !== myPlaybackId) return;
              setIsPlaying(true);
              setIsPaused(false);
              startTick();
            })
            .catch((err) => {
              if (unmountedRef.current || playbackIdRef.current !== myPlaybackId) return;
              console.warn('[tts] play on seek error:', err);
            });
        }
      } catch (e) {
        console.error('[tts] seek error:', e);
      }
    },
    [startTick],
  );

  // ---- Seek audio by progress ratio (0 to 1) ----
  const seekPercent = useCallback(
    (ratio: number, autoPlay: boolean = true) => {
      if (!Number.isFinite(ratio)) return;
      const el = audioRef.current;
      const duration =
        el && Number.isFinite(el.duration) && el.duration > 0
          ? el.duration
          : durationSecRef.current || 0;
      if (duration <= 0) return;
      const clampedRatio = Math.max(0, Math.min(1, ratio));
      seek(clampedRatio * duration, autoPlay);
    },
    [seek],
  );

  // ---- Background chunk prefetching for zero-latency continuous playback ----
  const prefetchSingleChunk = useCallback(
    async (
      chunkText: string,
      lang: TTSLang,
      effectiveSpeed: number,
      signal: AbortSignal,
    ): Promise<CachedAudio | null> => {
      const selectedVoice = resolveVoiceForLang(lang);
      const key = cacheKey(chunkText, lang, selectedVoice, effectiveSpeed);

      const existing = getCachedAudio(key);
      if (existing) return existing;
      if (prefetchPromiseMap.current.has(key)) {
        return prefetchPromiseMap.current.get(key) || null;
      }

      const promise = (async () => {
        const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
        try {
          const idbHit = await getOfflineTtsAudio(key);
          if (idbHit && !signal.aborted) {
            const cachedItem: CachedAudio = {
              blob: idbHit.blob,
              wordBoundaries: idbHit.wordBoundaries,
            };
            setCachedAudio(key, cachedItem);
            return cachedItem;
          }
          const res = await fetch('/api/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text: chunkText,
              lang,
              voice: selectedVoice,
              speed: effectiveSpeed,
            }),
            signal,
          });
          if (!res.ok || signal.aborted) return null;
          const ct = res.headers.get('content-type') || '';
          if (ct.includes('application/json')) return null;

          const boundaries = decodeWordBoundariesHeader(res.headers.get('x-tts-word-boundaries'));
          const blob = await res.blob();
          if (!blob || blob.size === 0 || signal.aborted) return null;
          const elapsedMs =
            (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt;
          const charLen = Math.max(20, chunkText.length);
          const measuredMsPerChar = Math.max(1, Math.min(80, elapsedMs / charLen));
          ewmaMsPerCharRef.current = ewmaMsPerCharRef.current * 0.65 + measuredMsPerChar * 0.35;
          ewmaRttMsRef.current =
            ewmaRttMsRef.current * 0.65 + Math.min(3000, elapsedMs * 0.3) * 0.35;
          const cachedItem: CachedAudio = { blob, wordBoundaries: boundaries };
          setCachedAudio(key, cachedItem);
          void saveOfflineTtsAudio(key, blob, boundaries);
          return cachedItem;
        } catch {
          return null;
        } finally {
          prefetchPromiseMap.current.delete(key);
        }
      })();

      prefetchPromiseMap.current.set(key, promise);
      return promise;
    },
    [getCachedAudio, setCachedAudio],
  );

  const startBackgroundPrefetch = useCallback(
    (chunks: string[], lang: TTSLang, effectiveSpeed: number) => {
      if (chunks.length === 0) return;
      prefetchAbortRef.current?.abort();
      const ctrl = new AbortController();
      prefetchAbortRef.current = ctrl;

      void (async () => {
        const lookahead = computeSafeLookahead({
          avgMsPerChar: ewmaMsPerCharRef.current,
          avgRttMs: ewmaRttMsRef.current,
          nextChunkChars: chunks[0].length,
          speed: effectiveSpeed,
          remainingChunks: chunks.length,
        });
        const windowChunks = chunks.slice(0, lookahead);
        for (const chunk of windowChunks) {
          if (ctrl.signal.aborted || unmountedRef.current) break;
          await prefetchSingleChunk(chunk, lang, effectiveSpeed, ctrl.signal);
        }
      })();
    },
    [prefetchSingleChunk],
  );

  // ---- Fetch a single chunk's audio (cache-aware) with automatic retry ----
  const loadChunk = useCallback(
    async (
      text: string,
      lang: TTSLang,
      speedOverride: number | undefined,
      expectedPlaybackId: number,
    ): Promise<boolean> => {
      const isStale = () => unmountedRef.current || playbackIdRef.current !== expectedPlaybackId;
      if (isStale()) return false;

      const el = getAudio();
      const { audioSpeed: storeSpeed } = useReaderSettingsStore.getState();
      const effectiveSpeed = speedOverride ?? queueSpeedRef.current ?? storeSpeed;
      const selectedVoice = resolveVoiceForLang(lang);
      const key = cacheKey(text, lang, selectedVoice, effectiveSpeed);

      let cached = getCachedAudio(key);
      if (!cached && prefetchPromiseMap.current.has(key)) {
        try {
          cached = (await prefetchPromiseMap.current.get(key)) || undefined;
        } catch {}
      }
      if (isStale()) return false;

      let blob: Blob | undefined = cached?.blob;
      let boundaries: WordBoundary[] = cached?.wordBoundaries || [];

      if (!blob) {
        const idbHit = await getOfflineTtsAudio(key);
        if (idbHit && !isStale()) {
          blob = idbHit.blob;
          boundaries = idbHit.wordBoundaries || [];
          setCachedAudio(key, { blob, wordBoundaries: boundaries });
        }
      }

      if (!blob) {
        // Persistent retry loop: Try up to 3 times to fetch authentic Edge TTS audio.
        const MAX_RETRIES = 3;
        let lastErrorMsg = 'سرویس صدا در دسترس نیست';
        let success = false;

        for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
          if (isStale()) return false;
          fetchAbortRef.current?.abort();
          const ctrl = new AbortController();
          fetchAbortRef.current = ctrl;

          try {
            const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
            const res = await fetch('/api/tts', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                text,
                lang,
                voice: selectedVoice,
                speed: effectiveSpeed,
              }),
              signal: ctrl.signal,
            });

            if (ctrl.signal.aborted || isStale()) return false;

            const ct = res.headers.get('content-type') || '';
            if (!res.ok || ct.includes('application/json')) {
              const j = await res.json().catch(() => ({}));
              if (j && typeof j.error === 'string' && j.error.trim()) {
                lastErrorMsg = j.error;
              } else if (res.status === 429) {
                lastErrorMsg = 'تعداد درخواست‌های صوتی بیش از حد مجاز است. کمی صبر کنید.';
              }
              // Never retry rate-limited (429) or client-validation (4xx) responses.
              if (res.status === 429 || (res.status >= 400 && res.status < 500)) {
                break;
              }
              if (attempt < MAX_RETRIES) {
                await new Promise((r) => setTimeout(r, 350 * attempt));
                continue;
              }
              break;
            }

            boundaries = decodeWordBoundariesHeader(res.headers.get('x-tts-word-boundaries'));

            blob = await res.blob();
            if (isStale()) return false;
            if (blob && blob.size > 0) {
              const elapsedMs =
                (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt;
              const charLen = Math.max(20, text.length);
              const measuredMsPerChar = Math.max(1, Math.min(80, elapsedMs / charLen));
              ewmaMsPerCharRef.current = ewmaMsPerCharRef.current * 0.65 + measuredMsPerChar * 0.35;
              ewmaRttMsRef.current =
                ewmaRttMsRef.current * 0.65 + Math.min(3000, elapsedMs * 0.3) * 0.35;
              setCachedAudio(key, { blob, wordBoundaries: boundaries });
              void saveOfflineTtsAudio(key, blob, boundaries);
              success = true;
              break;
            }
          } catch (err) {
            if (err instanceof DOMException && err.name === 'AbortError') {
              return false;
            }
            console.warn(`[tts] loadChunk attempt ${attempt} failed:`, err);
          }

          if (attempt < MAX_RETRIES && !isStale()) {
            await new Promise((r) => setTimeout(r, 350 * attempt));
          }
        }

        if (isStale()) return false;
        if (!success || !blob) {
          setError(lastErrorMsg);
          toast.error(lastErrorMsg);
          return false;
        }
      }

      if (isStale()) return false;
      boundariesRef.current = boundaries;
      activeWordIndexRef.current = -1;
      setWordBoundaries(boundaries);
      setActiveWordIndex(-1);

      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
      const url = URL.createObjectURL(blob);
      objectUrlRef.current = url;
      currentKeyRef.current = key;
      el.src = url;
      return true;
    },
    [getAudio, getCachedAudio, setCachedAudio],
  );

  // ---- Advance to the next queued chunk (if any) ----
  const playNextChunk = useCallback(async (): Promise<void> => {
    const myPlaybackId = playbackIdRef.current;
    const isStale = () => unmountedRef.current || playbackIdRef.current !== myPlaybackId;

    const next = queueRef.current.shift();
    if (next == null) {
      if (isStale()) return;
      setIsPlaying(false);
      setIsPaused(false);
      setProgress(1);
      setCurrentText('');
      setTotalChunks(0);
      setChunkIndex(0);
      boundariesRef.current = [];
      activeWordIndexRef.current = -1;
      setWordBoundaries([]);
      setActiveWordIndex(-1);
      totalChunksRef.current = 0;
      chunkIndexRef.current = 0;
      // Signal natural completion (distinct from stop()) so the reader can auto-advance pages.
      setEndedCount((c) => c + 1);
      return;
    }

    chunkIndexRef.current += 1;
    setChunkIndex(chunkIndexRef.current);
    setCurrentText(next);
    setIsLoading(true);

    const ok = await loadChunk(next, queueLangRef.current, queueSpeedRef.current, myPlaybackId);
    if (isStale()) return;
    if (!ok) {
      setIsLoading(false);
      setIsPlaying(false);
      return;
    }

    // Keep the rolling lookahead buffer topped up after each transition.
    if (queueRef.current.length > 0) {
      const rate = queueSpeedRef.current ?? useReaderSettingsStore.getState().audioSpeed;
      startBackgroundPrefetch(queueRef.current, queueLangRef.current, rate);
    }

    setIsLoading(false);
    const el = audioRef.current;
    if (!el) return;
    try {
      const rate = queueSpeedRef.current ?? useReaderSettingsStore.getState().audioSpeed;
      try {
        el.playbackRate = rate;
      } catch {}
      await el.play();
      if (isStale()) return;
      setIsPlaying(true);
      setIsPaused(false);
      startTick();
    } catch (playErr) {
      if (isStale()) return;
      console.error('[tts] play failed:', playErr);
      setIsPlaying(false);
    }
  }, [loadChunk, startTick, startBackgroundPrefetch]);

  // ---- Core: speak arbitrary text (auto-chunks with fast-start first chunk) ----
  const speak = useCallback(
    async (
      text: string,
      lang: TTSLang = 'en',
      speedOverride?: number,
      context?: TTSPlaybackContext,
    ) => {
      const clean = String(text || '').trim();
      if (!clean) return;

      const chunks = splitAdaptiveChunks(
        clean,
        FIRST_CHUNK_MAX_CHARS,
        MAX_CHUNK_CHARS,
        splitIntoChunks,
      );
      if (chunks.length === 0) return;

      const { audioSpeed: storeSpeed } = useReaderSettingsStore.getState();
      const effectiveSpeed =
        speedOverride && Number.isFinite(speedOverride) ? speedOverride : storeSpeed;
      const selectedVoice = resolveVoiceForLang(lang);

      // If the same single-chunk text is already playing, do nothing.
      if (
        chunks.length === 1 &&
        currentKeyRef.current === cacheKey(chunks[0], lang, selectedVoice, effectiveSpeed) &&
        audioRef.current &&
        !audioRef.current.paused
      ) {
        return;
      }

      // Supersede any in-flight speak()/prefetch() requests immediately.
      const myPlaybackId = ++playbackIdRef.current;
      const isStale = () => unmountedRef.current || playbackIdRef.current !== myPlaybackId;

      cancelTick();
      fetchAbortRef.current?.abort();
      fetchAbortRef.current = null;
      prefetchAbortRef.current?.abort();
      prefetchAbortRef.current = null;
      prefetchPromiseMap.current.clear();

      setActiveContext(context ?? null);

      const el = getAudio();
      try {
        el.pause();
        el.currentTime = 0;
        if (el.src) {
          el.removeAttribute('src');
          el.load();
        }
      } catch {}
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
      currentKeyRef.current = null;

      queueRef.current = chunks.slice(1);
      queueLangRef.current = lang;
      queueSpeedRef.current = speedOverride;
      totalChunksRef.current = chunks.length;
      chunkIndexRef.current = 0;
      setTotalChunks(chunks.length);
      setChunkIndex(0);
      boundariesRef.current = [];
      activeWordIndexRef.current = -1;
      setWordBoundaries([]);
      setActiveWordIndex(-1);
      setIsPlaying(false);
      setIsPaused(false);
      setProgress(0);
      setElapsedSec(0);
      setDurationSec(0);
      setError(null);
      setCurrentText(chunks[0]);
      setIsLoading(true);

      // Load chunk 0 FIRST without competing bandwidth so playback starts ASAP!
      const ok = await loadChunk(chunks[0], lang, effectiveSpeed, myPlaybackId);
      if (isStale()) return;
      if (!ok) {
        setIsLoading(false);
        setIsPlaying(false);
        return;
      }

      // Immediately begin adaptive lookahead prefetching for the upcoming buffer window.
      if (chunks.length > 1) {
        startBackgroundPrefetch(chunks.slice(1), lang, effectiveSpeed);
      }

      setIsLoading(false);
      try {
        try {
          el.playbackRate = 1.0;
        } catch {}
        await el.play();
        if (isStale()) return;
        setIsPlaying(true);
        setIsPaused(false);
        startTick();
      } catch (playErr) {
        if (isStale()) return;
        console.error('[tts] play failed:', playErr);
        setIsPlaying(false);
      }
    },
    [cancelTick, getAudio, loadChunk, startTick, startBackgroundPrefetch],
  );

  const pause = useCallback(() => {
    const el = audioRef.current;
    if (el && !el.paused) {
      el.pause();
      setIsPlaying(false);
      setIsPaused(true);
      cancelTick();
    }
  }, [cancelTick]);

  const resume = useCallback(() => {
    const el = audioRef.current;
    if (el && el.paused && el.src) {
      const myPlaybackId = playbackIdRef.current;
      el.play()
        .then(() => {
          if (unmountedRef.current || playbackIdRef.current !== myPlaybackId) return;
          setIsPlaying(true);
          setIsPaused(false);
          startTick();
        })
        .catch((err) => {
          if (unmountedRef.current || playbackIdRef.current !== myPlaybackId) return;
          console.error('[tts] resume failed:', err);
          toast.error('ادامه پخش صدا ناموفق بود.');
        });
    }
  }, [startTick]);

  // Keep DOM <audio> handler refs pointing to latest callbacks
  useEffect(() => {
    onAudioEndedRef.current = () => {
      cancelTick();
      const el = audioRef.current;
      if (queueRef.current.length > 0) {
        setProgress(0);
        setElapsedSec(0);
        setDurationSec(0);
        void playNextChunk();
        return;
      }
      setIsPlaying(false);
      setIsPaused(true);
      setProgress(1);
      const d = el && Number.isFinite(el.duration) ? el.duration : durationSecRef.current || 0;
      setElapsedSec(d);
      boundariesRef.current = [];
      activeWordIndexRef.current = -1;
      setWordBoundaries([]);
      setActiveWordIndex(-1);
    };

    onAudioErrorRef.current = () => {
      const el = audioRef.current;
      // Ignore spurious error events fired when stop()/speak() clears `src`.
      if (!el?.src) return;
      cancelTick();
      setIsPlaying(false);
      setIsPaused(false);
      setIsLoading(false);
      setError('پخش صدا با خطا مواجه شد.');
    };

    onAudioPauseRef.current = () => {
      const el = audioRef.current;
      if (!el || el.ended || !el.src) return;
      cancelTick();
      setIsPlaying(false);
      setIsPaused(true);
    };

    onAudioPlayRef.current = () => {
      const el = audioRef.current;
      if (!el || !el.src) return;
      setIsPlaying(true);
      setIsPaused(false);
      startTick();
    };
  }, [cancelTick, playNextChunk, startTick]);

  // ---- Cleanup on unmount ----
  useEffect(() => {
    unmountedRef.current = false;
    const promiseMap = prefetchPromiseMap.current;
    return () => {
      unmountedRef.current = true;
      playbackIdRef.current += 1;
      cancelTick();
      fetchAbortRef.current?.abort();
      fetchAbortRef.current = null;
      prefetchAbortRef.current?.abort();
      prefetchAbortRef.current = null;
      promiseMap.clear();
      listenersCleanupRef.current?.();
      listenersCleanupRef.current = null;
      const el = audioRef.current;
      if (el) {
        try {
          el.pause();
          el.removeAttribute('src');
          el.load();
        } catch {}
        audioRef.current = null;
      }
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, [cancelTick]);

  return useMemo(
    () => ({
      speak,
      stop,
      pause,
      resume,
      seek,
      seekPercent,
      isPlaying,
      isPaused,
      isLoading,
      error,
      progress,
      durationSec,
      elapsedSec,
      currentText,
      activeContext,
      chunkIndex,
      totalChunks,
      wordBoundaries,
      activeWordIndex,
      endedCount,
    }),
    [
      speak,
      stop,
      pause,
      resume,
      seek,
      seekPercent,
      isPlaying,
      isPaused,
      isLoading,
      error,
      progress,
      durationSec,
      elapsedSec,
      currentText,
      activeContext,
      chunkIndex,
      totalChunks,
      wordBoundaries,
      activeWordIndex,
      endedCount,
    ],
  );
}

// ---------------------------------------------------------------------------
// TTSProvider + useTTSContext — share a single playback instance across
// multiple UIs in the same tree (e.g. reader toolbar button + floating
// player bar). Falls back to a no-op shim when used outside a provider so
// the hook is safe to call from dialog components that don't share state.
//
// The Provider component contains JSX, so it lives in `./tts-provider.tsx`
// (Next.js / ESLint only allow JSX in .tsx files). The hook above is
// pure TypeScript and stays here.
//
// Re-exported for ergonomic single-import usage:
//   import { useTTS, TTSProvider, useTTSContext } from '@/hooks/use-tts'
// ---------------------------------------------------------------------------
