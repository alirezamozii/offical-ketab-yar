'use client';

/**
 * use-reader-selection — owns the text-selection menu state + handlers.
 *
 * Responsibilities (split out of the god-hook):
 *   • `handleTextSelection` — reads `window.getSelection()`, computes the
 *     clamped popup position (above/below the selection, never overflow),
 *     stashes the DOM `Range` so a highlight can later wrap it.
 *   • `handleShowDictionary` — passes the cleaned selected word to the
 *     dictionary popup (via the `onShowDictionary` callback — owned by
 *     `use-reader-dictionary.ts`).
 *   • `handleAddToVocab` — POSTs to `/api/vocabulary`. **Has an
 *     AbortController**: the controller is kept in a ref and re-aborted
 *     if a new request supersedes the in-flight one, and aborted on
 *     unmount. Prevents React "setState on unmounted component" warnings
 *     + races.
 *   • `handleCopy` — copies to clipboard.
 *   • `handleShare` — Web Share API with clipboard fallback.
 *   • `currentParagraphPlainText` — extracts the current page's plain
 *     text (used as `bookContext` for AI chat + the share snippet).
 *
 * Toasts are NOT fired from here. Success/error events are emitted via
 * the `emit` callback (owned by `use-reader-events.ts`) and surfaced by
 * `use-reader-notifications.ts`. This keeps the hook testable without
 * mocking sonner.
 *
 * NOTE: the AI-chat-via-selection flow (`setShowChat(true) +
 * setShowTextMenu(false)`) is wired inside `reader-overlays.tsx` (the
 * consuming component) — that's why this hook doesn't expose an
 * `onAiChat` callback. The hook only owns its own state.
 */

import type { ReaderEmit } from '@/hooks/reader/use-reader-events';
import {
  buildDraftQuoteFromSelections,
  getSelectionOffsetsInParagraph,
  resolveTargetWithConfidence,
  type ParagraphSelectionSlice,
} from '@/lib/reader/highlight-engine';

// Hot in-memory cache of dictionary Persian meanings per normalized EN word
// so re-selecting a word snaps onto the exact Persian match in 0ms!
const dictCandidatesCache = new Map<string, string[]>();
import type { ReaderBook, ReaderLanguage } from '@/lib/reader/types';
import type {
  AlignmentPair,
  BilingualParagraphData,
  DraftSelectionPreview,
} from '@/types/alignment';
import { useCallback, useEffect, useRef, useState } from 'react';

interface UseReaderSelectionOptions {
  book: ReaderBook;
  currentParagraph: number;
  currentLanguage: ReaderLanguage;
  /** Open the dictionary popup with a cleaned word. */
  onShowDictionary: (word: string, context?: string) => void;
  emit: ReaderEmit;
}

export interface SelectedLocation {
  pageIndex?: number;
  blockId?: string;
  itemIndex?: number;
  pairId?: string;
  pairIds?: string[];
}

export function useReaderSelection({
  book,
  currentParagraph,
  currentLanguage,
  onShowDictionary,
  emit,
}: UseReaderSelectionOptions) {
  const [selectedText, setSelectedText] = useState('');
  const [selectedLocation, setSelectedLocation] = useState<SelectedLocation | null>(null);
  const [draftSelection, setDraftSelection] = useState<DraftSelectionPreview | null>(null);
  const [showTextMenu, setShowTextMenu] = useState(false);
  const [menuPosition, setMenuPosition] = useState({ x: 0, y: 0 });
  const [selectedRange, setSelectedRange] = useState<Range | null>(null);
  const isSnappingRef = useRef(false);
  const snapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingMenuTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bookPagesRef = useRef(book.pages);
  useEffect(() => {
    bookPagesRef.current = book.pages;
  }, [book.pages]);

  // Cancel any pending menu open / snap immediately on a fresh pointerdown
  // so double-clicks can seamlessly evolve into triple-clicks (full paragraph selection)!
  useEffect(() => {
    const onPointerDown = () => {
      if (pendingMenuTimerRef.current) {
        clearTimeout(pendingMenuTimerRef.current);
        pendingMenuTimerRef.current = null;
      }
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
    };
  }, []);

  // Clear selection state in real-time when the user deselects / collapses the selection
  useEffect(() => {
    const onSelectionChange = () => {
      if (isSnappingRef.current) return;
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
        if (pendingMenuTimerRef.current) {
          clearTimeout(pendingMenuTimerRef.current);
          pendingMenuTimerRef.current = null;
        }
        setShowTextMenu(false);
        setSelectedRange(null);
        setSelectedText('');
        setSelectedLocation(null);
        setDraftSelection(null);
        return;
      }
      const text = sel.toString().trim();
      if (!text) {
        if (pendingMenuTimerRef.current) {
          clearTimeout(pendingMenuTimerRef.current);
          pendingMenuTimerRef.current = null;
        }
        setShowTextMenu(false);
        setSelectedRange(null);
        setSelectedText('');
        setSelectedLocation(null);
        setDraftSelection(null);
      }
    };

    document.addEventListener('selectionchange', onSelectionChange);
    return () => {
      document.removeEventListener('selectionchange', onSelectionChange);
    };
  }, []);

  // AbortController for the in-flight /api/vocabulary POST + snap timer cleanup.
  const vocabAbortRef = useRef<AbortController | null>(null);
  const alignRefineAbortRef = useRef<AbortController | null>(null);
  useEffect(() => {
    return () => {
      vocabAbortRef.current?.abort();
      if (snapTimerRef.current) {
        clearTimeout(snapTimerRef.current);
        snapTimerRef.current = null;
      }
      if (pendingMenuTimerRef.current) {
        clearTimeout(pendingMenuTimerRef.current);
        pendingMenuTimerRef.current = null;
      }
    };
  }, []);

  /**
   * Automatically snaps a Range to whole word boundaries.
   * If a word is partially selected, it expands start and end to include the complete word.
   */
  function snapRangeToWordBoundaries(range: Range): Range {
    const cloned = range.cloneRange();

    const isWordChar = (ch: string) => {
      if (!ch) return false;
      return !/[\s.,!?;:)"'‘’“”–—…«»،؛؟\-/\\`~@#$%^&*()_+={}[\]|<>]/u.test(ch);
    };

    // Trim leading/trailing whitespace & punctuation FIRST so browser double-clicks
    // (which often include a trailing space like "word ") NEVER expand into the next word!
    if (cloned.startContainer.nodeType === Node.TEXT_NODE) {
      const text = cloned.startContainer.textContent || '';
      let start = cloned.startOffset;
      const limit = cloned.startContainer === cloned.endContainer ? cloned.endOffset : text.length;
      while (start < limit && !isWordChar(text[start])) {
        start++;
      }
      if (start < limit) cloned.setStart(cloned.startContainer, start);
    }

    if (cloned.endContainer.nodeType === Node.TEXT_NODE) {
      const text = cloned.endContainer.textContent || '';
      let end = cloned.endOffset;
      const limit = cloned.startContainer === cloned.endContainer ? cloned.startOffset : 0;
      while (end > limit && !isWordChar(text[end - 1])) {
        end--;
      }
      if (end > limit) cloned.setEnd(cloned.endContainer, end);
    }

    // Snap start backward to the beginning of the word
    if (cloned.startContainer.nodeType === Node.TEXT_NODE) {
      const text = cloned.startContainer.textContent || '';
      let start = cloned.startOffset;
      while (start > 0 && isWordChar(text[start - 1])) {
        start--;
      }
      cloned.setStart(cloned.startContainer, start);
    }

    // Snap end forward to the end of the word
    if (cloned.endContainer.nodeType === Node.TEXT_NODE) {
      const text = cloned.endContainer.textContent || '';
      let end = cloned.endOffset;
      while (end < text.length && isWordChar(text[end])) {
        end++;
      }
      cloned.setEnd(cloned.endContainer, end);
    }

    return cloned;
  }

  // ---- Text selection (debounced so triple-click paragraph selection works 100% natively!) ----
  const processSelection = useCallback(() => {
    // A new selection supersedes any in-flight Tier-2 refinement from the
    // previous selection (otherwise the old response could later overwrite
    // the new draft preview / highlight spans).
    alignRefineAbortRef.current?.abort();
    alignRefineAbortRef.current = null;
    // Never let a stale draft from the previous selection apply to the new one.
    setDraftSelection(null);

    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) {
      setShowTextMenu(false);
      setSelectedRange(null);
      setSelectedText('');
      setSelectedLocation(null);
      setDraftSelection(null);
      return;
    }

    const rawRange = sel.getRangeAt(0);
    if (rawRange.collapsed) {
      setShowTextMenu(false);
      setSelectedRange(null);
      setSelectedText('');
      setSelectedLocation(null);
      setDraftSelection(null);
      return;
    }

    const initialText = sel.toString().trim();
    if (!initialText) {
      setShowTextMenu(false);
      setSelectedRange(null);
      setSelectedText('');
      setSelectedLocation(null);
      setDraftSelection(null);
      return;
    }

    // Automatically expand partial word selections to whole words, but NEVER
    // mutate `window.getSelection()` when the range is already clean (or spans a full paragraph!).
    const isLargeSelection = initialText.length > 140 || initialText.includes('\n');
    const range = isLargeSelection ? rawRange.cloneRange() : snapRangeToWordBoundaries(rawRange);
    const rangeChanged =
      range.startContainer !== rawRange.startContainer ||
      range.startOffset !== rawRange.startOffset ||
      range.endContainer !== rawRange.endContainer ||
      range.endOffset !== rawRange.endOffset;

    if (rangeChanged) {
      try {
        isSnappingRef.current = true;
        sel.removeAllRanges();
        sel.addRange(range);
      } catch {
      } finally {
        if (snapTimerRef.current) clearTimeout(snapTimerRef.current);
        snapTimerRef.current = setTimeout(() => {
          snapTimerRef.current = null;
          isSnappingRef.current = false;
        }, 50);
      }
    }

    const text = range.toString().trim();
    if (text && text.length > 0) {
      setSelectedText(text);
      setSelectedRange(range.cloneRange());

      // Extract precise page index, block ID, item index, and sentence pair IDs from DOM nodes
      let pageIndex: number | undefined;
      let blockId: string | undefined;
      let itemIndex: number | undefined;
      let pairId: string | undefined;

      const toElement = (node: Node | null): HTMLElement | null => {
        if (!node) return null;
        return node.nodeType === Node.ELEMENT_NODE ? (node as HTMLElement) : node.parentElement;
      };

      const startEl = toElement(range.startContainer);
      const endEl = toElement(range.endContainer);

      const pageEl =
        startEl?.closest('[data-paragraph-index]') ?? endEl?.closest('[data-paragraph-index]');
      if (pageEl) {
        const pIdx = Number(pageEl.getAttribute('data-paragraph-index'));
        if (!isNaN(pIdx)) pageIndex = pIdx;
      }

      const blockEl = startEl?.closest('[data-block-id]') ?? endEl?.closest('[data-block-id]');
      if (blockEl) {
        blockId = blockEl.getAttribute('data-block-id') || undefined;
      }

      const itemEl = startEl?.closest('[data-item-index]') ?? endEl?.closest('[data-item-index]');
      if (itemEl) {
        const iIdx = Number(itemEl.getAttribute('data-item-index'));
        if (!isNaN(iIdx)) itemIndex = iIdx;
      }

      const pairIdsSet = new Set<string>();
      const scopeEl = blockEl ?? itemEl ?? pageEl;
      if (scopeEl) {
        scopeEl.querySelectorAll('span[data-pair-id]').forEach((span) => {
          try {
            if (!range.intersectsNode(span)) return;
            if (
              range.startContainer !== range.endContainer &&
              ((span.contains(range.endContainer) && range.endOffset === 0) ||
                (span.contains(range.startContainer) &&
                  ((range.startContainer.nodeType === Node.TEXT_NODE &&
                    range.startOffset >= (range.startContainer.textContent?.length ?? 0)) ||
                    (range.startContainer === span &&
                      range.startOffset >= span.childNodes.length))))
            ) {
              return;
            }
            const pid = span.getAttribute('data-pair-id');
            if (pid) pairIdsSet.add(pid);
          } catch {
            // ignore detached range errors
          }
        });
      }

      const pairEl = startEl?.closest('[data-pair-id]') ?? endEl?.closest('[data-pair-id]');
      if (pairEl) {
        pairId = pairEl.getAttribute('data-pair-id') || undefined;
        if (pairId && pairIdsSet.size === 0) {
          pairIdsSet.add(pairId);
        }
      }
      if (!pairId && pairIdsSet.size > 0) {
        pairId = Array.from(pairIdsSet)[0];
      }
      const pairIds = pairIdsSet.size > 0 ? Array.from(pairIdsSet) : undefined;

      setSelectedLocation(
        pageIndex !== undefined ||
          blockId !== undefined ||
          itemIndex !== undefined ||
          pairId !== undefined ||
          pairIds !== undefined
          ? { pageIndex, blockId, itemIndex, pairId, pairIds }
          : null,
      );

      // Build live bidirectional DraftSelectionPreview across single or multi-paragraph `[data-pid]` nodes
      let computedDraft: DraftSelectionPreview | null = null;
      const startPidEl = startEl?.closest<HTMLElement>('[data-pid][data-lang]');
      const endPidEl = endEl?.closest<HTMLElement>('[data-pid][data-lang]');
      const sourceLangAttr = (startPidEl?.getAttribute('data-lang') ??
        endPidEl?.getAttribute('data-lang')) as 'en' | 'fa' | null;

      if (sourceLangAttr === 'en' || sourceLangAttr === 'fa') {
        const candidateEls: HTMLElement[] = [];
        const commonRoot = toElement(range.commonAncestorContainer);
        if (commonRoot) {
          if (commonRoot.matches?.(`[data-pid][data-lang="${sourceLangAttr}"]`)) {
            candidateEls.push(commonRoot);
          } else {
            commonRoot
              .querySelectorAll<HTMLElement>(`[data-pid][data-lang="${sourceLangAttr}"]`)
              .forEach((el) => {
                if (range.intersectsNode(el)) candidateEls.push(el);
              });
          }
        }
        if (candidateEls.length === 0 && startPidEl) candidateEls.push(startPidEl);

        const slices: ParagraphSelectionSlice[] = [];
        const paraMap = new Map<string, BilingualParagraphData>();

        for (const el of candidateEls) {
          const pId = el.getAttribute('data-pid');
          if (!pId) continue;
          const clamped = document.createRange();
          const elRange = document.createRange();
          elRange.selectNodeContents(el);

          clamped.setStart(
            range.compareBoundaryPoints(Range.START_TO_START, elRange) > 0
              ? range.startContainer
              : elRange.startContainer,
            range.compareBoundaryPoints(Range.START_TO_START, elRange) > 0
              ? range.startOffset
              : elRange.startOffset,
          );
          clamped.setEnd(
            range.compareBoundaryPoints(Range.END_TO_END, elRange) < 0
              ? range.endContainer
              : elRange.endContainer,
            range.compareBoundaryPoints(Range.END_TO_END, elRange) < 0
              ? range.endOffset
              : elRange.endOffset,
          );

          const offsets = getSelectionOffsetsInParagraph(el, clamped);
          if (!offsets) continue;

          // Resolve raw EN/FA/alignment scoped to the element's page container (fixes
          // duplicate IDs like `page-prose-0` in continuous scroll) with book-data fallback
          // when the second language isn't rendered in the DOM (subtitles off / monolingual).
          const escapedPid =
            typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
              ? CSS.escape(pId)
              : pId.replace(/["\\]/g, '\\$&');
          const elPageNode = el.closest<HTMLElement>('[data-paragraph-index]') ?? pageEl;
          const root: ParentNode = elPageNode ?? document;
          const enEl = root.querySelector<HTMLElement>(
            `[data-pid="${escapedPid}"][data-lang="en"]`,
          );
          const faEl = root.querySelector<HTMLElement>(
            `[data-pid="${escapedPid}"][data-lang="fa"]`,
          );
          let enText = enEl?.textContent ?? '';
          let faText = faEl?.textContent ?? '';

          const resolvedPageIdx = (() => {
            const attr = elPageNode?.getAttribute('data-paragraph-index');
            const parsed = attr !== null && attr !== undefined ? Number(attr) : NaN;
            return Number.isFinite(parsed) ? parsed : (pageIndex ?? currentParagraph);
          })();

          let alignment: AlignmentPair[] | undefined;
          const rawAlignJson =
            el.getAttribute('data-alignment') ?? enEl?.getAttribute('data-alignment');
          if (rawAlignJson) {
            try {
              const parsed = JSON.parse(rawAlignJson);
              if (Array.isArray(parsed)) alignment = parsed as AlignmentPair[];
            } catch {
              alignment = undefined;
            }
          }

          if (!enText || !faText) {
            const pageRec = bookPagesRef.current[resolvedPageIdx];
            const blk = pageRec?.meta?.blocks?.find((b) => b.id === pId);
            if (blk && 'english' in blk) {
              enText ||= blk.english;
              faText ||= blk.farsi ?? '';
              if (!alignment && 'a' in blk && Array.isArray(blk.a)) {
                alignment = blk.a;
              }
            } else if (pageRec?.items?.length) {
              const iMatch = pId.match(/-(\d+)$/);
              const idx = iMatch ? Number(iMatch[1]) : (itemIndex ?? 0);
              const item = pageRec.items[idx] ?? pageRec.items[0];
              if (item) {
                enText ||= item.english ?? '';
                faText ||= item.farsi ?? '';
                if (!alignment && Array.isArray(item.a)) {
                  alignment = item.a;
                }
              }
            }
          }

          slices.push({ pId, range: offsets });
          paraMap.set(pId, { id: pId, en: enText, fa: faText, a: alignment });
        }

        if (slices.length > 0) {
          computedDraft = buildDraftQuoteFromSelections(slices, sourceLangAttr, paraMap);
        }

        // Live Tier-2 Dictionary Refinement (bidirectional EN <-> FA for 1-3 word selections without data.a):
        // Uses fast `?fast=1` endpoint so exact word matches snap cleanly on first paint!
        if (computedDraft && slices.length === 1) {
          const singleSlice = slices[0];
          const pData = paraMap.get(singleSlice.pId);
          const srcLang: 'en' | 'fa' = sourceLangAttr;
          const srcText = srcLang === 'en' ? (pData?.en ?? '') : (pData?.fa ?? '');
          const dstText = srcLang === 'en' ? (pData?.fa ?? '') : (pData?.en ?? '');
          const rawSelected = srcLang === 'en' ? computedDraft.enText : computedDraft.faText;
          const cleanWord = rawSelected
            .replace(/^['"“«(]+|[.,!?;:)'"»’]+$/g, '')
            .replace(/’s$/i, '')
            .trim();
          const wordCount = cleanWord.split(/\s+/).filter(Boolean).length;

          if (
            pData &&
            !pData.a?.length &&
            computedDraft.confidence === 'approx' &&
            cleanWord.length >= 2 &&
            wordCount >= 1 &&
            wordCount <= 3 &&
            dstText
          ) {
            const cacheKey = `${srcLang}:${cleanWord.toLowerCase()}`;
            // Center the context window around the selected word so words past char 350 are never truncated!
            const halfWin = 160;
            const cStart = Math.max(0, singleSlice.range[0] - halfWin);
            const cEnd = Math.min(srcText.length, singleSlice.range[1] + halfWin);
            const centeredContext = srcText.slice(cStart, cEnd).trim();

            const applyRefinedDraft = (
              base: DraftSelectionPreview,
              candidates: string[],
            ): DraftSelectionPreview | null => {
              if (!candidates.length || !dstText) return null;
              const refined = resolveTargetWithConfidence(
                singleSlice.range,
                srcLang,
                undefined,
                dstText,
                srcText,
                candidates,
              );
              if (refined.confidence === 'anchor' && refined.ranges.length > 0) {
                const targetSpans = refined.ranges.map(([start, end]) => ({
                  pId: singleSlice.pId,
                  start,
                  end,
                }));
                const targetText = refined.ranges
                  .map(([s, e]) => dstText.slice(s, e).trim())
                  .filter(Boolean)
                  .join(' ... ');
                if (targetText) {
                  return srcLang === 'en'
                    ? { ...base, faSpans: targetSpans, faText: targetText }
                    : { ...base, enSpans: targetSpans, enText: targetText };
                }
              }
              return null;
            };

            const baseDraft = computedDraft;
            const applyCandidates = (candidates: string[]) => {
              const updated = applyRefinedDraft(baseDraft, candidates);
              if (!updated) return;
              setDraftSelection((prev) =>
                prev &&
                prev.pIds[0] === singleSlice.pId &&
                (srcLang === 'en'
                  ? prev.enText === baseDraft.enText
                  : prev.faText === baseDraft.faText)
                  ? updated
                  : prev,
              );
            };

            const cached = dictCandidatesCache.get(cacheKey);
            if (cached) {
              const updatedNow = applyRefinedDraft(computedDraft, cached);
              if (updatedNow) computedDraft = updatedNow;
            } else {
              // Short 450ms budget so users never stall waiting for dictionary refinement
              const ctrl = new AbortController();
              alignRefineAbortRef.current = ctrl;
              const initialDraft = computedDraft;
              let settled = false;

              const fallbackTimer = window.setTimeout(() => {
                if (!settled && !ctrl.signal.aborted) {
                  settled = true;
                  setDraftSelection(initialDraft);
                }
              }, 450);

              void fetch('/api/dictionary?fast=1', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                  word: cleanWord,
                  context: centeredContext,
                  sourceLang: srcLang,
                  stream: false,
                  fast: true,
                }),
                signal: ctrl.signal,
              })
                .then((r) => (r.ok ? r.json() : null))
                .then((data) => {
                  window.clearTimeout(fallbackTimer);
                  if (ctrl.signal.aborted) return;
                  const cands: string[] = [];
                  if (srcLang === 'fa') {
                    // For FA -> EN selections, collect ONLY English target candidates
                    if (
                      data &&
                      typeof data.englishTranslation === 'string' &&
                      data.englishTranslation.trim()
                    ) {
                      cands.push(data.englishTranslation.trim());
                    }
                    if (data && typeof data.word === 'string' && /^[A-Za-z]/.test(data.word.trim())) {
                      cands.push(data.word.trim());
                    }
                    if (data && Array.isArray(data.synonyms)) {
                      for (const syn of data.synonyms) {
                        if (typeof syn === 'string' && syn.trim()) cands.push(syn.trim());
                      }
                    }
                    if (data && Array.isArray(data.backTranslations)) {
                      for (const bt of data.backTranslations) {
                        if (typeof bt === 'string' && bt.trim()) cands.push(bt.trim());
                      }
                    }
                  } else {
                    if (data && typeof data.translation === 'string' && data.translation.trim()) {
                      cands.push(data.translation.trim());
                    }
                    if (data && Array.isArray(data.persianMeaningsByPos)) {
                      for (const grp of data.persianMeaningsByPos) {
                        for (const tr of grp?.translations || []) {
                          if (typeof tr?.persian === 'string' && tr.persian.trim()) {
                            cands.push(tr.persian.trim());
                          }
                        }
                      }
                    }
                  }
                  if (cands.length > 0) {
                    dictCandidatesCache.set(cacheKey, cands);
                  }
                  if (!settled) {
                    settled = true;
                    const updatedNow =
                      cands.length > 0 ? applyRefinedDraft(initialDraft, cands) : null;
                    setDraftSelection(updatedNow ?? initialDraft);
                  } else if (cands.length > 0) {
                    // Late response still upgrades the visible draft cleanly to the exact lexical match
                    applyCandidates(cands);
                  }
                })
                .catch(() => {
                  window.clearTimeout(fallbackTimer);
                  if (!settled && !ctrl.signal.aborted) {
                    settled = true;
                    setDraftSelection(initialDraft);
                  }
                });
              // Paint the base draft immediately (so a fast highlight click
              // always sees the current selection), then upgrade it async.
              setDraftSelection(initialDraft);
              computedDraft = null;
            }
          }
        }
      }
      if (computedDraft !== null) {
        setDraftSelection(computedDraft);
      }

      const rect = range.getBoundingClientRect();
      const MENU_H = 56;
      const MENU_HALF = 180;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      // Clamp X so the menu (≈360px wide) never overflows horizontally.
      let x = rect.left + rect.width / 2;
      x = Math.max(MENU_HALF + 8, Math.min(vw - MENU_HALF - 8, x));
      // Prefer above the selection; fall back to below if hidden by toolbar.
      let y = rect.top - MENU_H - 8;
      if (y < 72) y = rect.bottom + 8;
      // If still off the bottom (tiny viewport), pin above with a small gap.
      if (y + MENU_H > vh - 8) y = Math.max(72, rect.top - MENU_H - 8);
      setMenuPosition({ x, y });
      setShowTextMenu(true);
    } else {
      setShowTextMenu(false);
      setSelectedRange(null);
      setSelectedText('');
      setSelectedLocation(null);
      setDraftSelection(null);
    }
  }, [currentParagraph]);

  // Wait ~260ms on mouseup/touchend before mutating selection & popping the toolbar:
  // if the user is performing a triple-click to select an entire paragraph, the 3rd
  // click arrives inside this window and cancels the timer cleanly!
  const handleTextSelection = useCallback(() => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed || !sel.toString().trim()) {
      if (pendingMenuTimerRef.current) {
        clearTimeout(pendingMenuTimerRef.current);
        pendingMenuTimerRef.current = null;
      }
      setShowTextMenu(false);
      setSelectedRange(null);
      setSelectedText('');
      setSelectedLocation(null);
      setDraftSelection(null);
      return;
    }
    if (pendingMenuTimerRef.current) {
      clearTimeout(pendingMenuTimerRef.current);
    }
    pendingMenuTimerRef.current = setTimeout(() => {
      pendingMenuTimerRef.current = null;
      processSelection();
    }, 260);
  }, [processSelection]);

  // ---- Dictionary ----
  const handleShowDictionary = useCallback(() => {
    const raw = selectedText.trim();
    const clean = raw.replace(/^['"“«(]+|[.,!?;:)'"»’]+$/g, '');
    if (clean) {
      const asEl = (n: Node | null): HTMLElement | null =>
        n ? (n.nodeType === Node.ELEMENT_NODE ? (n as HTMLElement) : n.parentElement) : null;

      // Always read the EXACT clicked paragraph straight from the live DOM first
      // (never trust `itemIndex` / `currentParagraph` alone — prevents showing page 1
      // when clicking a word like `hummed` in paragraph 6!).
      let exactContext = '';
      if (selectedRange) {
        const startEl = asEl(selectedRange.startContainer);
        const enParaEl = startEl?.closest<HTMLElement>('[data-pid][data-lang="en"]');
        const anyParaEl = startEl?.closest<HTMLElement>('[data-pid], p, [data-pair-id]');
        exactContext = enParaEl?.textContent?.trim() || anyParaEl?.textContent?.trim() || '';
      }
      if (!exactContext && draftSelection?.pIds?.length) {
        const firstPid = draftSelection.pIds[0];
        const escaped =
          typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
            ? CSS.escape(firstPid)
            : firstPid.replace(/["\\]/g, '\\$&');
        exactContext =
          document.querySelector(`[data-pid="${escaped}"][data-lang="en"]`)?.textContent?.trim() ||
          '';
      }
      if (!exactContext) {
        const pageIdx = selectedLocation?.pageIndex ?? currentParagraph;
        const page = book.pages[pageIdx];
        if (page && selectedLocation?.itemIndex !== undefined) {
          const item = page.items[selectedLocation.itemIndex];
          exactContext = item?.english || item?.farsi || '';
        }
      }
      if (exactContext) {
        exactContext = exactContext.replace(/\s+/g, ' ').trim();
      }
      onShowDictionary(clean, exactContext);
      setShowTextMenu(false);
    }
  }, [
    selectedText,
    selectedLocation,
    selectedRange,
    currentParagraph,
    book.pages,
    draftSelection,
    onShowDictionary,
  ]);

  // ---- Add to vocabulary (with AbortController) ----
  const handleAddToVocab = useCallback(() => {
    const raw = selectedText.trim();
    const word = raw.replace(/^['"“«([]+|[.,!?;:)'"»\]]+$/g, '').trim() || raw;
    if (!word) return;
    const pageIdx = selectedLocation?.pageIndex ?? currentParagraph;
    const item =
      selectedLocation?.itemIndex !== undefined
        ? book.pages[pageIdx]?.items[selectedLocation.itemIndex]
        : undefined;
    const context = item ? (currentLanguage === 'farsi' ? item.farsi : item.english) : '';
    // Abort any in-flight request before starting a new one.
    vocabAbortRef.current?.abort();
    const ctrl = new AbortController();
    vocabAbortRef.current = ctrl;
    fetch('/api/vocabulary', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ word, context, bookSlug: book.slug }),
      signal: ctrl.signal,
    })
      .then((res) => {
        if (!res.ok) throw new Error('vocab request failed');
        void import('@/lib/offline-vocab').then(({ dispatchVocabChanged }) => {
          dispatchVocabChanged(book.slug);
        });
        emit({ type: 'vocab-added', word });
      })
      .catch((err) => {
        // AbortError is expected on unmount / supersession — don't toast.
        if (err instanceof DOMException && err.name === 'AbortError') return;
        // Fallback cleanly to local offline vocabulary store so words are never lost offline.
        void import('@/lib/offline-vocab')
          .then(({ addOfflineVocab }) => {
            addOfflineVocab({
              word,
              definition: '',
              translation: '',
              context,
              bookSlug: book.slug,
            });
            emit({ type: 'vocab-added', word });
          })
          .catch(() => emit({ type: 'vocab-error' }));
      });
    setShowTextMenu(false);
  }, [
    selectedText,
    selectedLocation,
    currentParagraph,
    currentLanguage,
    book.pages,
    book.slug,
    emit,
  ]);

  const handleCopy = useCallback(async () => {
    if (!selectedText) {
      setShowTextMenu(false);
      return;
    }
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('clipboard unavailable');
      }
      await navigator.clipboard.writeText(selectedText);
      emit({ type: 'copied' });
    } catch {
      emit({ type: 'share-error' });
    } finally {
      setShowTextMenu(false);
    }
  }, [selectedText, emit]);

  const currentParagraphPlainText = useCallback(() => {
    const page = book.pages[currentParagraph];
    if (!page) return '';
    return page.items
      .map((i) => (currentLanguage === 'english' ? i.english : i.farsi))
      .join('\n\n');
  }, [book.pages, currentParagraph, currentLanguage]);

  // ---- Share current page / quote ----
  const handleShare = useCallback(async () => {
    const url = typeof window !== 'undefined' ? window.location.href : '';
    const snippet = currentParagraphPlainText().slice(0, 280);
    const shareText = `«${snippet}»\n— ${book.title}${book.author ? ` · ${book.author}` : ''}`;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title: book.title, text: shareText, url });
        return;
      } catch {
        // user dismissed — fall through to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(`${shareText}\n${url}`);
      emit({ type: 'share-success' });
    } catch {
      emit({ type: 'share-error' });
    }
  }, [book.title, book.author, currentParagraphPlainText, emit]);

  const closeTextMenu = useCallback(() => setShowTextMenu(false), []);

  const clearSelection = useCallback(() => {
    setSelectedText('');
    setSelectedRange(null);
    setSelectedLocation(null);
    setDraftSelection(null);
    setShowTextMenu(false);
    try {
      window.getSelection()?.removeAllRanges();
    } catch {}
  }, []);

  return {
    selectedText,
    selectedRange,
    selectedLocation,
    draftSelection,
    showTextMenu,
    setShowTextMenu,
    closeTextMenu,
    clearSelection,
    menuPosition,
    handleTextSelection,
    handleShowDictionary,
    handleAddToVocab,
    handleCopy,
    handleShare,
    currentParagraphPlainText,
  };
}
