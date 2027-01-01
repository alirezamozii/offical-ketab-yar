'use client';

/**
 * use-reader-highlights — owns highlight + bookmark state and the DOM
 * wrapping-span lifecycle.
 *
 * Responsibilities (split out of the god-hook):
 *   • Load + persist highlights + bookmarks per-book to localStorage.
 *   • `addHighlight(color)` — wraps the user's selection in a
 *     `.reader-highlight` span using `Range.surroundContents`.
 *   • `removeHighlight(id)` — unwraps the span (keeps the text).
 *   • `setHighlightNote(id, note)` — attaches a free-form note.
 *   • `clearAllHighlights()` — wipes both state + DOM spans.
 *   • `restoreHighlights()` — idempotent: removes all live spans, then
 *     re-wraps each highlight's text inside its paragraph element. Used
 *     after re-renders that wipe the wrapping spans and on a 350ms
 *     debounce from the scroll handler.
 *   • Bookmark CRUD (`toggleBookmark`, `isParagraphBookmarked`,
 *     `removeBookmark`).
 *
 * Exposes `restoreHighlightsRef` — a ref to the latest `restoreHighlights`
 * function — so `use-reader-scroll.ts`'s scroll handler can call it on a
 * debounce without re-subscribing the listener every time highlights change.
 *
 * Toasts (the original "هایلایت ذخیره شد" / "نشان‌گذاری شد" calls) are
 * emitted via `emit` (owned by `use-reader-events.ts`) and surfaced by
 * `use-reader-notifications.ts`.
 */

import type { ReaderEmit } from '@/hooks/reader/use-reader-events';
import { resolveBilingualCounterpart } from '@/lib/reader/bilingual-pair';
import { getStorageKey } from '@/lib/storage-keys';
import { ANNOTATIONS_SYNC_EVENT, recordAnnotationChange } from '@/lib/highlights-sync';
import type {
  AlignmentPair,
  DraftSelectionPreview,
  QuoteSpan,
} from '@/types/alignment';
import {
  HIGHLIGHT_COLORS,
  type Highlight,
  type ReaderBook,
  type ReaderBookmark,
  type ReaderLanguage,
} from '@/lib/reader/types';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MutableRefObject,
  type RefObject,
} from 'react';

interface UseReaderHighlightsOptions {
  book: ReaderBook;
  totalPages: number;
  currentParagraph: number;
  currentLanguage: ReaderLanguage;
  prefsShowSubtitles: boolean;
  /** Ref to the scroll container (created by the orchestrator, shared with
   *  `use-reader-scroll.ts`). Used for DOM-level highlight wrapping. */
  scrollRef: RefObject<HTMLDivElement | null>;
  /** Ref the highlights hook keeps in sync with its latest
   *  `restoreHighlights` fn — read by the scroll handler in
   *  `use-reader-scroll.ts` on a 350ms debounce. Created by the orchestrator. */
  restoreHighlightsRef: MutableRefObject<() => void>;
  selectedText: string;
  selectedRange: Range | null;
  selectedLocation?: {
    pageIndex?: number;
    blockId?: string;
    itemIndex?: number;
    pairId?: string;
    pairIds?: string[];
  } | null;
  draftSelection?: DraftSelectionPreview | null;
  emit: ReaderEmit;
}

const FA_SCRIPT_RE = /[\u0600-\u06FF]/;
const WORD_CHAR_RE = /[\p{L}\p{N}]/u;

function escapeAttr(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return value.replace(/["\\]/g, '\\$&');
}

function resolveScopeEl(paraEl: Element, blockId?: string, itemIndex?: number): Element {
  if (blockId) {
    const blockEl = paraEl.querySelector(`[data-block-id="${escapeAttr(blockId)}"]`);
    if (blockEl) return blockEl;
  }
  if (itemIndex !== undefined) {
    const itemEl = paraEl.querySelector(`[data-item-index="${itemIndex}"]`);
    if (itemEl) return itemEl;
  }
  return paraEl;
}

/**
 * Finds the start index of `needle` inside `haystack`.
 * For short single words (no whitespace), enforces word boundaries so
 * highlighting "in" or "it" never matches inside "thinking" or "habit".
 */
function findHighlightOffset(haystack: string, needle: string): number {
  if (!haystack || !needle) return -1;
  const isSingleWord =
    !/\s/.test(needle) &&
    WORD_CHAR_RE.test(needle[0] ?? '') &&
    WORD_CHAR_RE.test(needle[needle.length - 1] ?? '');
  if (!isSingleWord) return haystack.indexOf(needle);

  let from = 0;
  while (from <= haystack.length - needle.length) {
    const idx = haystack.indexOf(needle, from);
    if (idx === -1) return -1;
    const before = idx > 0 ? haystack[idx - 1] : '';
    const after = idx + needle.length < haystack.length ? haystack[idx + needle.length] : '';
    if (!WORD_CHAR_RE.test(before) && !WORD_CHAR_RE.test(after)) {
      return idx;
    }
    from = idx + 1;
  }
  return -1;
}

export function useReaderHighlights({
  book,
  totalPages,
  currentParagraph,
  currentLanguage,
  prefsShowSubtitles,
  scrollRef,
  restoreHighlightsRef,
  selectedText,
  selectedRange,
  selectedLocation,
  draftSelection,
  emit,
}: UseReaderHighlightsOptions) {
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [bookmarks, setBookmarks] = useState<ReaderBookmark[]>([]);
  const [editingHighlightId, setEditingHighlightId] = useState<string | null>(null);
  const [hoveredQuoteId, setHoveredQuoteId] = useState<string | null>(null);
  const hydratedBookRef = useRef<string | null>(null);
  const idSeqRef = useRef(0);
  const lastPersistedHlRef = useRef<string | null>(null);
  const lastPersistedBmRef = useRef<string | null>(null);

  // ---- Load saved highlights + bookmarks ----
  useEffect(() => {
    if (!book.slug) return;
    hydratedBookRef.current = null;
    let nextHighlights: Highlight[] = [];
    let nextBookmarks: ReaderBookmark[] = [];
    try {
      const hRaw = localStorage.getItem(getStorageKey('highlights', book.slug));
      if (hRaw) {
        const parsed: Highlight[] = JSON.parse(hRaw);
        // Drop highlights whose paragraph index no longer exists (book content changed).
        nextHighlights = Array.isArray(parsed)
          ? parsed.filter((h) => typeof h.page === 'number' && h.page >= 0 && h.page < totalPages)
          : [];
      }
      const bmRaw = localStorage.getItem(getStorageKey('bookmarks', book.slug));
      if (bmRaw) {
        const parsed: ReaderBookmark[] = JSON.parse(bmRaw);
        nextBookmarks = Array.isArray(parsed)
          ? parsed.filter((b) => typeof b.page === 'number' && b.page >= 0 && b.page < totalPages)
          : [];
      }
    } catch {}
    lastPersistedHlRef.current = JSON.stringify(nextHighlights);
    lastPersistedBmRef.current = JSON.stringify(nextBookmarks);
    hydratedBookRef.current = book.slug;
    setHighlights(nextHighlights);
    setBookmarks(nextBookmarks);
  }, [book.slug, totalPages]);

  // ---- Persist highlights (bump per-book sync clock only on real changes) ----
  useEffect(() => {
    if (!book.slug || hydratedBookRef.current !== book.slug) return;
    const serialized = JSON.stringify(highlights);
    if (lastPersistedHlRef.current === serialized) return;
    lastPersistedHlRef.current = serialized;
    try {
      localStorage.setItem(getStorageKey('highlights', book.slug), serialized);
      recordAnnotationChange(book.slug);
    } catch {}
  }, [highlights, book.slug]);

  // ---- Persist bookmarks (bump per-book sync clock only on real changes) ----
  useEffect(() => {
    if (!book.slug || hydratedBookRef.current !== book.slug) return;
    const serialized = JSON.stringify(bookmarks);
    if (lastPersistedBmRef.current === serialized) return;
    lastPersistedBmRef.current = serialized;
    try {
      localStorage.setItem(getStorageKey('bookmarks', book.slug), serialized);
      recordAnnotationChange(book.slug);
    } catch {}
  }, [bookmarks, book.slug]);

  // ---- React to cross-device sync updates while this book is open ----
  useEffect(() => {
    if (!book.slug) return;
    const onSynced = (e: Event) => {
      const detail = (e as CustomEvent<{ slug?: string }>).detail;
      if (detail?.slug !== book.slug) return;
      try {
        const hRaw = localStorage.getItem(getStorageKey('highlights', book.slug));
        const parsedH: Highlight[] = hRaw ? JSON.parse(hRaw) : [];
        const nextHighlights = Array.isArray(parsedH)
          ? parsedH.filter((h) => typeof h.page === 'number' && h.page >= 0 && h.page < totalPages)
          : [];
        const bmRaw = localStorage.getItem(getStorageKey('bookmarks', book.slug));
        const parsedB: ReaderBookmark[] = bmRaw ? JSON.parse(bmRaw) : [];
        const nextBookmarks = Array.isArray(parsedB)
          ? parsedB.filter((b) => typeof b.page === 'number' && b.page >= 0 && b.page < totalPages)
          : [];
        lastPersistedHlRef.current = JSON.stringify(nextHighlights);
        lastPersistedBmRef.current = JSON.stringify(nextBookmarks);
        setHighlights(nextHighlights);
        setBookmarks(nextBookmarks);
      } catch {
        // ignore malformed storage
      }
    };
    window.addEventListener(ANNOTATIONS_SYNC_EVENT, onSynced);
    return () => window.removeEventListener(ANNOTATIONS_SYNC_EVENT, onSynced);
  }, [book.slug, totalPages]);

  // ---- Restore highlights across the whole continuous column ----
  // Uses the native CSS Custom Highlight API (`CSS.highlights`) whenever
  // available so we NEVER mutate React-owned text nodes (zero `surroundContents`,
  // zero `Node.normalize()` -> permanently eliminates `NotFoundError: removeChild`
  // crashes during TTS word-highlighting, subtitle toggles, or re-renders!).
  const restoreHighlights = useCallback(() => {
    const root = scrollRef.current;
    if (!root) return;

    const colors: Highlight['color'][] = ['yellow', 'orange', 'gold', 'green', 'pink', 'blue'];
    const supportsCssHighlights =
      typeof CSS !== 'undefined' &&
      'highlights' in CSS &&
      typeof (globalThis as { Highlight?: unknown }).Highlight === 'function';

    // Helper: finds a DOM Range for `needle` inside `scopeEl` even when React
    // splits a sentence into multiple adjacent Text nodes (e.g. during TTS!).
    const findRangeAcrossNodes = (scopeEl: Element, needle: string): Range | null => {
      if (!needle) return null;
      const walker = document.createTreeWalker(scopeEl, NodeFilter.SHOW_TEXT);
      const segments: Array<{ node: Text; start: number; end: number }> = [];
      let combined = '';
      let n: Node | null;
      while ((n = walker.nextNode())) {
        const tn = n as Text;
        const len = tn.textContent?.length ?? 0;
        if (len === 0) continue;
        segments.push({ node: tn, start: combined.length, end: combined.length + len });
        combined += tn.textContent || '';
      }
      if (!combined) return null;
      const startIdx = findHighlightOffset(combined, needle);
      if (startIdx === -1) return null;
      const endIdx = startIdx + needle.length;
      const startSeg = segments.find((s) => startIdx >= s.start && startIdx < s.end);
      const endSeg = segments.find((s) => endIdx > s.start && endIdx <= s.end);
      if (!startSeg || !endSeg) return null;
      try {
        const r = document.createRange();
        r.setStart(startSeg.node, startIdx - startSeg.start);
        r.setEnd(endSeg.node, endIdx - endSeg.start);
        return r;
      } catch {
        return null;
      }
    };

    if (supportsCssHighlights) {
      const CssHighlightCtor = (
        globalThis as unknown as {
          Highlight: new (...ranges: AbstractRange[]) => unknown;
        }
      ).Highlight;
      const buckets = new Map<Highlight['color'], Range[]>();
      for (const c of colors) buckets.set(c, []);

      const rangeFromOffsets = (scopeEl: Element, start: number, end: number): Range | null => {
        if (end <= start) return null;
        const walker = document.createTreeWalker(scopeEl, NodeFilter.SHOW_TEXT);
        const segments: Array<{ node: Text; start: number; end: number }> = [];
        let combined = '';
        let n: Node | null;
        while ((n = walker.nextNode())) {
          const tn = n as Text;
          const len = tn.textContent?.length ?? 0;
          if (len === 0) continue;
          segments.push({ node: tn, start: combined.length, end: combined.length + len });
          combined += tn.textContent || '';
        }
        if (!combined) return null;
        const clampedStart = Math.max(0, Math.min(combined.length, start));
        const clampedEnd = Math.max(clampedStart, Math.min(combined.length, end));
        if (clampedEnd <= clampedStart) return null;
        const startSeg = segments.find((s) => clampedStart >= s.start && clampedStart < s.end);
        const endSeg = segments.find((s) => clampedEnd > s.start && clampedEnd <= s.end);
        if (!startSeg || !endSeg) return null;
        try {
          const r = document.createRange();
          r.setStart(startSeg.node, clampedStart - startSeg.start);
          r.setEnd(endSeg.node, clampedEnd - endSeg.start);
          return r;
        } catch {
          return null;
        }
      };

      highlights.forEach((hl) => {
        if (hl.page < 0 || hl.page >= totalPages) return;
        const paraEl = root.querySelector(`[data-paragraph-index="${hl.page}"]`);
        if (!paraEl) return;

        // React-rendered <mark> segments already paint this highlight (with
        // linked hover + live preview). Only fall back to CSS ranges when no
        // mark exists — e.g. sentence mode, headings/quotes, TTS word spans,
        // or blocks rendered by the rich-text fallback.
        if (paraEl.querySelector(`mark[data-quote-ids~="${escapeAttr(hl.id)}"]`)) {
          return;
        }

        const scopeEl = resolveScopeEl(paraEl, hl.blockId, hl.itemIndex);
        const bucket = buckets.get(hl.color);
        if (!bucket) return;
        let painted = false;

        // Exact overlay spans (preferred): preserves the exact occurrence and
        // covers BOTH EN & FA sides from one saved highlight.
        const spanSpecs = [
          ...(hl.enSpans ?? []).map((sp) => ({ ...sp, lang: 'en' as const })),
          ...(hl.faSpans ?? []).map((sp) => ({ ...sp, lang: 'fa' as const })),
        ];
        if (spanSpecs.length > 0) {
          const seen = new Set<string>();
          for (const sp of spanSpecs) {
            const selector = `[data-pid="${escapeAttr(sp.pId)}"][data-lang="${sp.lang}"]`;
            const el = paraEl.querySelector(selector) ?? root.querySelector(selector);
            if (!el) continue;
            const r = rangeFromOffsets(el, sp.start, sp.end);
            if (!r) continue;
            const key = `${sp.lang}:${sp.pId}:${sp.start}:${sp.end}`;
            if (seen.has(key)) continue;
            seen.add(key);
            bucket.push(r);
            painted = true;
          }
        }

        if (!painted) {
          const range = findRangeAcrossNodes(scopeEl, hl.text);
          if (range) {
            bucket.push(range);
            painted = true;
          }
        }

        // Mirror counterpart sentences in the OTHER language via Range (zero DOM mutation!)
        // Span-based highlights already include both language sides above.
        if (!spanSpecs.length && hl.pairIds && hl.pairIds.length > 0) {
          const range = bucket[bucket.length - 1];
          const anchorEl =
            range?.startContainer.nodeType === Node.ELEMENT_NODE
              ? (range.startContainer as Element)
              : range?.startContainer.parentElement;
          const mirrorScope = hl.blockId
            ? scopeEl
            : (anchorEl?.closest('[data-block-id]') ?? scopeEl);
          const hlIsFa = FA_SCRIPT_RE.test(hl.text);
          for (const pid of hl.pairIds) {
            mirrorScope
              .querySelectorAll(`span[data-pair-id="${escapeAttr(pid)}"]`)
              .forEach((el) => {
                const spanText = (el.textContent || '').trim();
                if (!spanText) return;
                if (FA_SCRIPT_RE.test(spanText) === hlIsFa) return;
                try {
                  const mr = document.createRange();
                  mr.selectNodeContents(el);
                  bucket.push(mr);
                } catch {}
              });
          }
        }
      });

      const registry = CSS.highlights as unknown as {
        set: (name: string, val: unknown) => void;
        delete: (name: string) => void;
      };
      for (const c of colors) {
        const list = buckets.get(c) ?? [];
        const name = `bookzi-hl-${c}`;
        if (list.length > 0) {
          registry.set(name, new CssHighlightCtor(...list));
        } else {
          registry.delete(name);
        }
      }
      return;
    }

    // Legacy fallback (for older browsers without CSS Custom Highlight API).
    // Strictly guarded and NEVER calls Node.normalize() on React-managed DOM!
    root.querySelectorAll('[data-hl-id]').forEach((el) => {
      const parent = el.parentNode;
      if (parent && parent.contains(el)) {
        try {
          while (el.firstChild) parent.insertBefore(el.firstChild, el);
          parent.removeChild(el);
        } catch {}
      }
    });
    root.querySelectorAll('[data-hl-pair-for]').forEach((el) => {
      const span = el as HTMLSpanElement;
      span.removeAttribute('data-hl-pair-for');
      span.removeAttribute('style');
    });

    if (highlights.length === 0) return;
    highlights.forEach((hl) => {
      if (hl.page < 0 || hl.page >= totalPages) return;
      const paraEl = root.querySelector(`[data-paragraph-index="${hl.page}"]`);
      if (!paraEl) return;
      if (paraEl.querySelector(`mark[data-quote-ids~="${escapeAttr(hl.id)}"]`)) return;
      const scopeEl = resolveScopeEl(paraEl, hl.blockId, hl.itemIndex);
      // Never mutate a block actively rendering per-word TTS spans in React
      if (scopeEl.querySelector('[data-tts-active-word="true"]')) return;
      const walker = document.createTreeWalker(scopeEl, NodeFilter.SHOW_TEXT);
      const nodes: Text[] = [];
      let n: Node | null;
      while ((n = walker.nextNode())) nodes.push(n as Text);
      let wrappedEl: HTMLSpanElement | null = null;
      for (const tn of nodes) {
        const txt = tn.textContent || '';
        const idx = findHighlightOffset(txt, hl.text);
        if (idx !== -1) {
          try {
            const r = document.createRange();
            r.setStart(tn, idx);
            r.setEnd(tn, idx + hl.text.length);
            const span = document.createElement('span');
            span.className = 'reader-highlight';
            span.setAttribute('data-hl-id', hl.id);
            span.style.background = HIGHLIGHT_COLORS[hl.color];
            r.surroundContents(span);
            wrappedEl = span;
          } catch {}
          break;
        }
      }

      if (hl.pairIds && hl.pairIds.length > 0) {
        const mirrorScope = hl.blockId
          ? scopeEl
          : (wrappedEl?.closest('[data-block-id]') ?? scopeEl);
        const hlIsFa = FA_SCRIPT_RE.test(hl.text);
        for (const pid of hl.pairIds) {
          mirrorScope.querySelectorAll(`span[data-pair-id="${escapeAttr(pid)}"]`).forEach((el) => {
            const span = el as HTMLSpanElement;
            if (span.querySelector('[data-hl-id]') || span.closest('[data-hl-id]')) {
              return;
            }
            const spanText = (span.textContent || '').trim();
            if (!spanText) return;
            if (FA_SCRIPT_RE.test(spanText) === hlIsFa) return;
            span.setAttribute('data-hl-pair-for', hl.id);
            span.style.background = HIGHLIGHT_COLORS[hl.color];
            span.style.borderRadius = '0.25rem';
          });
        }
      }
    });
  }, [highlights, totalPages, scrollRef]);

  // Keep the ref in sync so the scroll handler can call the latest version.
  useEffect(() => {
    restoreHighlightsRef.current = restoreHighlights;
  }, [restoreHighlights, restoreHighlightsRef]);

  // Windowed pages mount/unmount while scrolling and TTS re-renders text nodes;
  // repaint CSS highlights when the reader DOM changes so highlights never
  // silently disappear on newly mounted pages or non-phrase blocks.
  useEffect(() => {
    const root = scrollRef.current;
    if (!root) return;
    const supportsCssHighlights =
      typeof CSS !== 'undefined' &&
      'highlights' in CSS &&
      typeof (globalThis as { Highlight?: unknown }).Highlight === 'function';
    if (!supportsCssHighlights) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const observer = new MutationObserver(() => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        restoreHighlightsRef.current();
      }, 180);
    });
    observer.observe(root, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      if (timer) clearTimeout(timer);
    };
  }, [scrollRef, restoreHighlightsRef]);

  // Re-restore on language/subtitle toggle (paragraph DOM may have changed).
  useEffect(() => {
    const t = setTimeout(restoreHighlights, 80);
    return () => clearTimeout(t);
  }, [restoreHighlights, currentLanguage, prefsShowSubtitles]);

  const targetHighlightPage = Math.max(
    0,
    Math.min(Math.max(0, totalPages - 1), selectedLocation?.pageIndex ?? currentParagraph),
  );

  // ---- Add a highlight wrapping the current selection ----
  // Captures the sentence-pair ids the selection intersects so the
  // counterpart sentences in the other language get mirrored too.
  const capturePairIds = useCallback((): string[] => {
    if (selectedLocation?.pairIds && selectedLocation.pairIds.length > 0) {
      return selectedLocation.pairIds;
    }
    const root = scrollRef.current;
    const range = selectedRange;
    if (!root || !range) {
      return selectedLocation?.pairId ? [selectedLocation.pairId] : [];
    }
    const paraEl = root.querySelector(`[data-paragraph-index="${targetHighlightPage}"]`);
    if (!paraEl) {
      return selectedLocation?.pairId ? [selectedLocation.pairId] : [];
    }
    const scopeEl = resolveScopeEl(paraEl, selectedLocation?.blockId, selectedLocation?.itemIndex);
    const pairIds = new Set<string>();
    scopeEl.querySelectorAll('span[data-pair-id]').forEach((span) => {
      if (range.intersectsNode(span)) {
        pairIds.add(span.getAttribute('data-pair-id') || '');
      }
    });
    pairIds.delete('');
    if (pairIds.size === 0 && selectedLocation?.pairId) {
      pairIds.add(selectedLocation.pairId);
    }
    return Array.from(pairIds);
  }, [scrollRef, selectedRange, targetHighlightPage, selectedLocation]);

  /**
   * Collects the counterpart (other-language) text using the book's parallel
   * page/paragraph data (with DOM fallback), so bilingual pairing works even
   * when subtitles are hidden or across Persian <-> English selections.
   */
  const captureMirrorText = useCallback(
    (pairIds: string[]): string | undefined => {
      const resolved = resolveBilingualCounterpart({
        book,
        pageIndex: targetHighlightPage,
        selectedText,
        primaryLang: currentLanguage,
        itemIndex: selectedLocation?.itemIndex,
        pairIds,
      });
      if (resolved) return resolved;

      if (pairIds.length === 0) return undefined;
      const root = scrollRef.current;
      if (!root) return undefined;
      const paraEl = root.querySelector(`[data-paragraph-index="${targetHighlightPage}"]`);
      if (!paraEl) return undefined;
      const scopeEl = resolveScopeEl(
        paraEl,
        selectedLocation?.blockId,
        selectedLocation?.itemIndex,
      );
      // The selection's script decides which side is the mirror.
      const isFaSelection = FA_SCRIPT_RE.test(selectedText);
      const mirrorIsFa = !isFaSelection;
      const parts: string[] = [];
      for (const pid of pairIds) {
        scopeEl.querySelectorAll(`span[data-pair-id="${escapeAttr(pid)}"]`).forEach((span) => {
          const txt = (span.textContent || '').trim();
          const fa = FA_SCRIPT_RE.test(txt);
          if (txt && fa === mirrorIsFa) parts.push(txt);
        });
      }
      return parts.length > 0 ? parts.join(' ') : undefined;
    },
    [book, currentLanguage, scrollRef, targetHighlightPage, selectedText, selectedLocation],
  );

  const addHighlight = useCallback(
    (color: Highlight['color']) => {
      if (!selectedText || totalPages <= 0) return;
      const trimmedText = selectedText.trim();
      if (!trimmedText) return;

      const pairIds = capturePairIds();
      const sourceLang: 'en' | 'fa' =
        draftSelection?.sourceLang ?? (FA_SCRIPT_RE.test(trimmedText) ? 'fa' : 'en');
      const enSpans = draftSelection?.enSpans && draftSelection.enSpans.length > 0
        ? draftSelection.enSpans
        : undefined;
      const faSpans = draftSelection?.faSpans && draftSelection.faSpans.length > 0
        ? draftSelection.faSpans
        : undefined;
      const enText = draftSelection?.enText || (sourceLang === 'en' ? trimmedText : undefined);
      const faText = draftSelection?.faText || (sourceLang === 'fa' ? trimmedText : undefined);
      const mirrorText =
        (sourceLang === 'en' ? faText : enText) || captureMirrorText(pairIds);
      const pageNumber = book.pages[targetHighlightPage]?.pageNumber ?? targetHighlightPage + 1;
      const id = `hl_${Date.now()}_${++idSeqRef.current}`;
      setHighlights((prev) => {
        // Prevent stacking duplicate highlights on the exact same phrase/block:
        // If the same text in the same block is already highlighted, update its color!
        const existingIdx = prev.findIndex(
          (h) =>
            h.page === targetHighlightPage &&
            (h.blockId ?? '') === (selectedLocation?.blockId ?? '') &&
            (h.itemIndex ?? 0) === (selectedLocation?.itemIndex ?? 0) &&
            h.text === trimmedText,
        );

        if (existingIdx !== -1) {
          const updated = [...prev];
          updated[existingIdx] = {
            ...updated[existingIdx],
            text: trimmedText,
            color,
            blockId: selectedLocation?.blockId ?? updated[existingIdx].blockId,
            itemIndex: selectedLocation?.itemIndex ?? updated[existingIdx].itemIndex,
            pairIds: pairIds.length > 0 ? pairIds : updated[existingIdx].pairIds,
            mirrorText: mirrorText ?? updated[existingIdx].mirrorText,
            sourceLang,
            enSpans: enSpans ?? updated[existingIdx].enSpans,
            faSpans: faSpans ?? updated[existingIdx].faSpans,
            enText: enText ?? updated[existingIdx].enText,
            faText: faText ?? updated[existingIdx].faText,
            bookTitle: book.title || updated[existingIdx].bookTitle,
            bookAuthor: book.author || updated[existingIdx].bookAuthor,
            pageNumber,
            timestamp: Date.now(),
          };
          return updated;
        }

        return [
          ...prev,
          {
            id,
            text: trimmedText,
            page: targetHighlightPage,
            blockId: selectedLocation?.blockId,
            itemIndex: selectedLocation?.itemIndex,
            color,
            pairIds: pairIds.length > 0 ? pairIds : undefined,
            mirrorText,
            sourceLang,
            enSpans,
            faSpans,
            enText,
            faText,
            bookTitle: book.title || undefined,
            bookAuthor: book.author || undefined,
            pageNumber,
            timestamp: Date.now(),
          },
        ];
      });

      // Clear the browser selection
      window.getSelection()?.removeAllRanges();

      emit({ type: 'highlight-added' });
    },
    [
      selectedText,
      totalPages,
      targetHighlightPage,
      selectedLocation,
      draftSelection,
      book.pages,
      book.title,
      book.author,
      emit,
      capturePairIds,
      captureMirrorText,
    ],
  );

  const removeHighlight = useCallback(
    (id: string) => {
      setHighlights((prev) => prev.filter((h) => h.id !== id));
      const root = scrollRef.current ?? document;
      root.querySelectorAll(`[data-hl-id="${id}"]`).forEach((el) => {
        const parent = el.parentNode;
        if (parent && parent.contains(el)) {
          try {
            while (el.firstChild) parent.insertBefore(el.firstChild, el);
            parent.removeChild(el);
          } catch {}
        }
      });
      root.querySelectorAll(`[data-hl-pair-for="${id}"]`).forEach((el) => {
        const span = el as HTMLSpanElement;
        span.removeAttribute('data-hl-pair-for');
        span.removeAttribute('style');
      });
    },
    [scrollRef],
  );

  /** Attach (or replace) a free-form note on an existing highlight. */
  const setHighlightNote = useCallback((id: string, note: string) => {
    setHighlights((prev) =>
      prev.map((h) => (h.id === id ? { ...h, note: note.trim() || undefined } : h)),
    );
  }, []);

  /** Update highlight color in place. */
  const updateHighlightColor = useCallback((id: string, color: Highlight['color']) => {
    setHighlights((prev) =>
      prev.map((h) => (h.id === id ? { ...h, color, timestamp: Date.now() } : h)),
    );
  }, []);

  /** Manually adjust mapped EN/FA spans and mark quote as `isCustomAdjusted`. */
  const updateHighlightSpans = useCallback(
    (
      id: string,
      patch: { enSpans?: QuoteSpan[]; faSpans?: QuoteSpan[]; enText?: string; faText?: string },
    ) => {
      setHighlights((prev) =>
        prev.map((h) => {
          if (h.id !== id) return h;
          const nextEnText = patch.enText ?? h.enText;
          const nextFaText = patch.faText ?? h.faText;
          const nextMirror =
            h.sourceLang === 'fa' ? nextEnText ?? h.mirrorText : nextFaText ?? h.mirrorText;
          return {
            ...h,
            enSpans: patch.enSpans ?? h.enSpans,
            faSpans: patch.faSpans ?? h.faSpans,
            enText: nextEnText,
            faText: nextFaText,
            mirrorText: nextMirror,
            isCustomAdjusted: true,
            timestamp: Date.now(),
          };
        }),
      );
    },
    [],
  );

  /** Unused type keep-alive guard removed cleanly */
  void (undefined as AlignmentPair | undefined);

  /** Wipe every highlight for this book. */
  const clearAllHighlights = useCallback(() => {
    setHighlights([]);
    // Strip any live spans from the DOM.
    const root = scrollRef.current;
    if (!root) return;
    root.querySelectorAll('[data-hl-id]').forEach((el) => {
      const parent = el.parentNode;
      if (parent && parent.contains(el)) {
        try {
          while (el.firstChild) parent.insertBefore(el.firstChild, el);
          parent.removeChild(el);
        } catch {}
      }
    });
    root.querySelectorAll('[data-hl-pair-for]').forEach((el) => {
      const span = el as HTMLSpanElement;
      span.removeAttribute('data-hl-pair-for');
      span.removeAttribute('style');
    });
  }, [scrollRef]);

  // ---- Bookmarks (per-paragraph "نشان‌گذاری") ----
  const isParagraphBookmarked = useCallback(
    (page: number) => bookmarks.some((b) => b.page === page),
    [bookmarks],
  );

  const toggleBookmark = useCallback(
    (page: number) => {
      const existing = bookmarks.find((b) => b.page === page);
      if (existing) {
        setBookmarks((prev) => prev.filter((b) => b.page !== page));
        emit({ type: 'bookmark-removed' });
        return;
      }
      const pageData = book.pages[page];
      const firstText = pageData?.items.find((i) => i.type === 'text');
      const label =
        firstText?.[currentLanguage]?.split(/\s+/).slice(0, 8).join(' ') ?? `چپتر ${page + 1}`;
      const bm: ReaderBookmark = {
        id: `bm_${Date.now()}_${++idSeqRef.current}`,
        page,
        label,
        timestamp: Date.now(),
      };
      setBookmarks((prev) => [...prev, bm]);
      emit({ type: 'bookmark-added' });
    },
    [bookmarks, book.pages, currentLanguage, emit],
  );

  const removeBookmark = useCallback((id: string) => {
    setBookmarks((prev) => prev.filter((b) => b.id !== id));
  }, []);

  const pageHlCount = highlights.filter((h) => h.page === currentParagraph).length;

  return {
    highlights,
    pageHlCount,
    addHighlight,
    removeHighlight,
    setHighlightNote,
    updateHighlightColor,
    updateHighlightSpans,
    clearAllHighlights,
    editingHighlightId,
    setEditingHighlightId,
    hoveredQuoteId,
    setHoveredQuoteId,
    restoreHighlights,
    bookmarks,
    isParagraphBookmarked,
    toggleBookmark,
    removeBookmark,
  };
}
