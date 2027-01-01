'use client';

import {
  ReaderAdminProvider,
  type ReaderAdminConfig,
  type ReaderAdminContextValue,
  type ReaderViewMode,
} from '@/components/reader/reader-admin-context';
import { ReaderBottomBar } from '@/components/reader/reader-bottom-bar';
import { ReaderContent } from '@/components/reader/reader-content';
import { ReaderOverlays } from '@/components/reader/reader-overlays';
import { ReaderProvider, type ReaderBufferSlice } from '@/components/reader/reader-context';
import { ReaderToolbar } from '@/components/reader/reader-toolbar';
import { useProgressiveBookPages } from '@/hooks/reader/use-progressive-book-pages';
import { useReaderState } from '@/hooks/reader/use-reader-state';
import { TTSProvider } from '@/hooks/tts-provider';
import {
  applyInlineFormat,
  createEmptyPage,
  makeCleanSlug,
  renumberPages,
  reorderItems,
  splitTextAtCursor,
  type EditableChapter,
  type EditablePage,
  type InlineFormatKind,
} from '@/lib/admin-helpers';
import { parsePageMeta, syncProseToMetaBlocks } from '@/lib/reader/page-meta';
import { getHighlightBg, type HighlightColor } from '@/lib/reader/rich-inline-format';
import {
  EMPTY_READER_COPY,
  READER_FONT_FAMILIES_EN,
  READER_FONT_FAMILIES_FA,
  toPersianDigits,
  type BilingualItemType,
  type ReaderBook,
  type ReaderPage,
} from '@/lib/reader/types';
import { ChevronRight, Lock, Plus, Sparkles } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';

const BookCompletionCelebration = lazy(() =>
  import('@/components/reader/book-completion-celebration').then((m) => ({
    default: m.BookCompletionCelebration,
  })),
);

interface ReaderProps {
  book: ReaderBook;
  adminMode?: ReaderAdminConfig;
}

function readerBookToEditablePages(book: ReaderBook): EditablePage[] {
  return (book.pages || []).map((p, idx) => {
    const first = p.items?.[0];
    return {
      pageNumber: p.pageNumber || idx + 1,
      english: first?.english ?? '',
      farsi: first?.farsi ?? '',
      type: first?.type ?? 'text',
      meta: p.meta ?? first?.meta,
    };
  });
}

function editablePagesToReaderPages(pages: EditablePage[]): ReaderPage[] {
  return pages.map((p, idx) => {
    const parsedMeta = parsePageMeta(p.meta);
    return {
      pageNumber: p.pageNumber || idx + 1,
      meta: parsedMeta,
      items: [
        {
          english: p.english,
          farsi: p.farsi,
          type: (p.type || 'text') as BilingualItemType,
          meta: parsedMeta,
        },
      ],
    };
  });
}

export function ProfessionalReader({ book, adminMode }: ReaderProps) {
  const adminEnabled = Boolean(adminMode?.enabled);
  const embedded = Boolean(adminMode?.embedded);

  const [mode, setMode] = useState<ReaderViewMode>(adminMode?.initialMode || 'read');
  const [draftTitle, setDraftTitle] = useState<string>(book.title);
  const [draftLevel, setDraftLevel] = useState<string>(book.level || 'B1');
  const [draftPages, setDraftPages] = useState<EditablePage[]>(() =>
    readerBookToEditablePages(book),
  );
  const [draftChapters, setDraftChapters] = useState<EditableChapter[]>(() =>
    (book.chapters || []).map((c, idx) => ({
      order: c.order || idx + 1,
      title: c.title || '',
      titleFa: c.titleFa || '',
      slug: c.slug || makeCleanSlug(c.title || `chapter-${idx + 1}`),
      startPage: c.startPage || 1,
    })),
  );
  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );
  const editSeqRef = useRef(0);
  const saveInFlightRef = useRef(false);

  // Unified bounded undo/redo history covering pages, chapters, title, and level
  interface EditorSnapshot {
    pages: EditablePage[];
    chapters: EditableChapter[];
    title: string;
    level: string;
  }
  const MAX_HISTORY = 60;
  const clonePages = (list: EditablePage[]): EditablePage[] => list.map((p) => ({ ...p }));
  const cloneChapters = (list: EditableChapter[]): EditableChapter[] =>
    list.map((c) => ({ ...c }));

  const historyRef = useRef<EditorSnapshot[]>([]);
  const futureRef = useRef<EditorSnapshot[]>([]);
  const latestRef = useRef<EditorSnapshot>({
    pages: draftPages,
    chapters: draftChapters,
    title: draftTitle,
    level: draftLevel,
  });
  latestRef.current = {
    pages: draftPages,
    chapters: draftChapters,
    title: draftTitle,
    level: draftLevel,
  };
  const lastTypingAtRef = useRef<number>(0);
  const lastTypingKeyRef = useRef<string>('');
  const [historyVersion, setHistoryVersion] = useState(0);
  const [syncVersion, setSyncVersion] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const pushSnapshot = useCallback((snapshot?: EditorSnapshot) => {
    const base = snapshot ?? latestRef.current;
    const cloned: EditorSnapshot = {
      pages: clonePages(base.pages),
      chapters: cloneChapters(base.chapters),
      title: base.title,
      level: base.level,
    };
    historyRef.current = [...historyRef.current.slice(-(MAX_HISTORY - 1)), cloned];
    futureRef.current = [];
    setHistoryVersion((v) => v + 1);
  }, []);

  const toggleFullscreen = useCallback(() => {
    setIsFullscreen((prev) => !prev);
  }, []);

  // Lock background scroll and allow Escape to exit in-place fullscreen or Focus Mode
  useEffect(() => {
    if (!embedded || !isFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey, true);
    };
  }, [embedded, isFullscreen]);

  const activeFieldRef = useRef<{
    pageIndex: number;
    lang: 'english' | 'farsi';
    el: HTMLElement;
  } | null>(null);
  const themeAccentRef = useRef<string>('#b8860b');

  // Sync draft state when switching to a different book
  const bookKeyRef = useRef(`${book.slug}:${book.pages.length}`);
  useEffect(() => {
    const nextKey = `${book.slug}:${book.pages.length}`;
    if (bookKeyRef.current !== nextKey && !isDirty) {
      bookKeyRef.current = nextKey;
      setDraftTitle(book.title);
      setDraftLevel(book.level || 'B1');
      setDraftPages(readerBookToEditablePages(book));
      setDraftChapters(
        (book.chapters || []).map((c, idx) => ({
          order: c.order || idx + 1,
          title: c.title || '',
          titleFa: c.titleFa || '',
          slug: c.slug || makeCleanSlug(c.title || `chapter-${idx + 1}`),
          startPage: c.startPage || 1,
        })),
      );
    }
  }, [book, isDirty]);

  const applySnapshot = useCallback(
    (snap: EditorSnapshot) => {
      const nextPages = clonePages(snap.pages);
      const nextChapters = cloneChapters(snap.chapters);
      latestRef.current = {
        pages: nextPages,
        chapters: nextChapters,
        title: snap.title,
        level: snap.level,
      };
      setDraftPages(nextPages);
      setDraftChapters(nextChapters);
      setDraftTitle(snap.title);
      setDraftLevel(snap.level);
      adminMode?.onPagesChange?.(nextPages);
      adminMode?.onChaptersChange?.(nextChapters);
      editSeqRef.current += 1;
      setIsDirty(true);
      lastTypingAtRef.current = 0;
      lastTypingKeyRef.current = '';
      setSyncVersion((v) => v + 1);
    },
    [adminMode],
  );

  const commitPages = useCallback(
    (
      updater: (prev: EditablePage[]) => EditablePage[],
      options?: { recordHistory?: boolean; typingKey?: string },
    ) => {
      const recordHistory = options?.recordHistory ?? true;
      const typingKey = options?.typingKey;
      if (recordHistory) {
        if (typingKey) {
          const now = Date.now();
          const shouldRecord =
            typingKey !== lastTypingKeyRef.current || now - lastTypingAtRef.current > 800;
          lastTypingAtRef.current = now;
          lastTypingKeyRef.current = typingKey;
          if (shouldRecord) {
            pushSnapshot();
          }
        } else {
          lastTypingAtRef.current = 0;
          lastTypingKeyRef.current = '';
          pushSnapshot();
        }
      }
      const next = updater(latestRef.current.pages);
      latestRef.current = { ...latestRef.current, pages: next };
      setDraftPages(next);
      adminMode?.onPagesChange?.(next);
      editSeqRef.current += 1;
      setIsDirty(true);
    },
    [adminMode, pushSnapshot],
  );

  const undo = useCallback(() => {
    if (historyRef.current.length === 0) return;
    const prevSnapshot = historyRef.current[historyRef.current.length - 1];
    historyRef.current = historyRef.current.slice(0, -1);
    const cur = latestRef.current;
    futureRef.current = [
      {
        pages: clonePages(cur.pages),
        chapters: cloneChapters(cur.chapters),
        title: cur.title,
        level: cur.level,
      },
      ...futureRef.current.slice(0, MAX_HISTORY - 1),
    ];
    applySnapshot(prevSnapshot);
    setHistoryVersion((v) => v + 1);
  }, [applySnapshot]);

  const redo = useCallback(() => {
    if (futureRef.current.length === 0) return;
    const nextSnapshot = futureRef.current[0];
    futureRef.current = futureRef.current.slice(1);
    const cur = latestRef.current;
    historyRef.current = [
      ...historyRef.current.slice(-(MAX_HISTORY - 1)),
      {
        pages: clonePages(cur.pages),
        chapters: cloneChapters(cur.chapters),
        title: cur.title,
        level: cur.level,
      },
    ];
    applySnapshot(nextSnapshot);
    setHistoryVersion((v) => v + 1);
  }, [applySnapshot]);

  // Global keyboard shortcuts for Undo/Redo/Save while editing
  useEffect(() => {
    if (!adminEnabled || mode !== 'edit') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        undo();
      } else if ((key === 'z' && e.shiftKey) || (key === 'y' && !e.shiftKey)) {
        e.preventDefault();
        e.stopPropagation();
        redo();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [adminEnabled, mode, undo, redo]);

  const updatePage = useCallback(
    (index: number, patch: Partial<EditablePage>) => {
      const patchKeys = Object.keys(patch).sort().join(',');
      const isTextPatch =
        patchKeys === 'english' || patchKeys === 'farsi' || patchKeys === 'english,farsi';
      commitPages(
        (prev) =>
          prev.map((p, i) => {
            if (i !== index) return p;
            const merged = { ...p, ...patch };
            const parsedMeta = parsePageMeta(merged.meta);
            const shouldSyncProse =
              (patch.english !== undefined || patch.farsi !== undefined) &&
              Boolean(parsedMeta?.blocks && parsedMeta.blocks.length > 0);
            return shouldSyncProse
              ? { ...merged, meta: syncProseToMetaBlocks(parsedMeta, merged.english, merged.farsi) }
              : merged;
          }),
        isTextPatch ? { typingKey: `page:${index}:${patchKeys}` } : undefined,
      );
    },
    [commitPages],
  );

  const addPageAfter = useCallback(
    (index: number) => {
      commitPages((prev) => {
        const next = prev.slice();
        const insertAt = Math.max(0, Math.min(index + 1, next.length));
        next.splice(insertAt, 0, createEmptyPage(insertAt + 1));
        return renumberPages(next);
      });
    },
    [commitPages],
  );

  const duplicatePage = useCallback(
    (index: number) => {
      commitPages((prev) => {
        const source = prev[index];
        if (!source) return prev;
        const next = prev.slice();
        next.splice(index + 1, 0, { ...source });
        return renumberPages(next);
      });
    },
    [commitPages],
  );

  const deletePage = useCallback(
    (index: number) => {
      commitPages((prev) => {
        if (prev.length <= 1) return prev;
        return renumberPages(prev.filter((_, i) => i !== index));
      });
    },
    [commitPages],
  );

  const movePage = useCallback(
    (fromIndex: number, toIndex: number) => {
      commitPages((prev) => renumberPages(reorderItems(prev, fromIndex, toIndex)));
    },
    [commitPages],
  );

  const splitPageAt = useCallback(
    (index: number, lang: 'english' | 'farsi', cursorPos: number) => {
      commitPages((prev) => {
        const target = prev[index];
        if (!target) return prev;
        const [partA, partB] = splitTextAtCursor(target[lang] || '', cursorPos);
        const updatedCurrent: EditablePage = { ...target, [lang]: partA };
        const createdNext: EditablePage = {
          pageNumber: target.pageNumber + 1,
          english: lang === 'english' ? partB : '',
          farsi: lang === 'farsi' ? partB : '',
          type: 'text',
        };
        const next = prev.slice();
        next.splice(index, 1, updatedCurrent, createdNext);
        return renumberPages(next);
      });
      setSyncVersion((v) => v + 1);
    },
    [commitPages],
  );

  const addChapter = useCallback(
    (startPage: number) => {
      lastTypingAtRef.current = 0;
      lastTypingKeyRef.current = '';
      pushSnapshot();
      const prev = latestRef.current.chapters;
      const nextOrder = prev.length + 1;
      const next = [
        ...prev,
        {
          order: nextOrder,
          title: `Chapter ${nextOrder}`,
          titleFa: `فصل ${toPersianDigits(nextOrder)}`,
          slug: `chapter-${nextOrder}`,
          startPage,
        },
      ];
      latestRef.current = { ...latestRef.current, chapters: next };
      setDraftChapters(next);
      adminMode?.onChaptersChange?.(next);
      editSeqRef.current += 1;
      setIsDirty(true);
    },
    [adminMode, pushSnapshot],
  );

  const updateChapter = useCallback(
    (index: number, patch: Partial<EditableChapter>) => {
      const typingKey = `chapter:${index}:${Object.keys(patch).sort().join(',')}`;
      const now = Date.now();
      const shouldRecord =
        typingKey !== lastTypingKeyRef.current || now - lastTypingAtRef.current > 800;
      lastTypingAtRef.current = now;
      lastTypingKeyRef.current = typingKey;
      if (shouldRecord) pushSnapshot();
      const next = latestRef.current.chapters.map((ch, i) =>
        i === index ? { ...ch, ...patch } : ch,
      );
      latestRef.current = { ...latestRef.current, chapters: next };
      setDraftChapters(next);
      adminMode?.onChaptersChange?.(next);
      editSeqRef.current += 1;
      setIsDirty(true);
    },
    [adminMode, pushSnapshot],
  );

  const deleteChapter = useCallback(
    (index: number) => {
      lastTypingAtRef.current = 0;
      lastTypingKeyRef.current = '';
      pushSnapshot();
      const next = latestRef.current.chapters
        .filter((_, i) => i !== index)
        .map((ch, idx) => ({ ...ch, order: idx + 1 }));
      latestRef.current = { ...latestRef.current, chapters: next };
      setDraftChapters(next);
      adminMode?.onChaptersChange?.(next);
      editSeqRef.current += 1;
      setIsDirty(true);
    },
    [adminMode, pushSnapshot],
  );

  const registerActiveField = useCallback(
    (pageIndex: number, lang: 'english' | 'farsi', el: HTMLElement | null) => {
      if (el) {
        activeFieldRef.current = { pageIndex, lang, el };
      }
    },
    [],
  );

  const applyFormat = useCallback(
    (kind: InlineFormatKind, highlightColor: HighlightColor = 'gold') => {
      const target = activeFieldRef.current;
      if (!target || !target.el) return;
      const { pageIndex, lang, el } = target;

      if (el instanceof HTMLTextAreaElement) {
        const start = el.selectionStart ?? 0;
        const end = el.selectionEnd ?? 0;
        const result = applyInlineFormat(el.value, start, end, kind);
        updatePage(pageIndex, { [lang]: result.text });
        requestAnimationFrame(() => {
          el.focus();
          el.setSelectionRange(result.selectionStart, result.selectionEnd);
        });
        return;
      }

      // True WYSIWYG contentEditable formatting via Selection/Range API
      if (el.getAttribute('data-bz-wysiwyg') === 'true') {
        el.focus();
        const accentColor = themeAccentRef.current || '#b8860b';
        const selection = window.getSelection();
        if (!selection || selection.rangeCount === 0) return;
        const range = selection.getRangeAt(0);
        if (!el.contains(range.commonAncestorContainer)) return;

        const unwrapClosest = (selector: string): boolean => {
          const anchor =
            range.commonAncestorContainer.nodeType === 1
              ? (range.commonAncestorContainer as HTMLElement)
              : range.commonAncestorContainer.parentElement;
          const existing = anchor?.closest(selector);
          if (!existing || !el.contains(existing)) return false;
          const parent = existing.parentNode;
          if (!parent) return false;
          while (existing.firstChild) {
            parent.insertBefore(existing.firstChild, existing);
          }
          parent.removeChild(existing);
          return true;
        };

        const getCurrentBlock = (): HTMLElement | null => {
          const anchor =
            range.startContainer.nodeType === 1
              ? (range.startContainer as HTMLElement)
              : range.startContainer.parentElement;
          const block = anchor?.closest('p,h1,h2,h3,blockquote,div');
          return block && block !== el && el.contains(block) ? (block as HTMLElement) : null;
        };

        if (kind === 'bold') {
          document.execCommand('bold', false);
        } else if (kind === 'italic') {
          document.execCommand('italic', false);
        } else if (kind === 'highlight') {
          const anchor =
            range.commonAncestorContainer.nodeType === 1
              ? (range.commonAncestorContainer as HTMLElement)
              : range.commonAncestorContainer.parentElement;
          const existingMark = anchor?.closest('mark[data-bz-fmt="highlight"], mark') as HTMLElement | null;

          if (existingMark && el.contains(existingMark)) {
            const existingColor = existingMark.getAttribute('data-bz-hl-color') || 'gold';
            if (existingColor === highlightColor) {
              // Same color clicked again -> remove highlight cleanly
              unwrapClosest('mark[data-bz-fmt="highlight"], mark');
            } else {
              // Different color clicked -> recolor in place so highlight stays!
              existingMark.setAttribute('data-bz-fmt', 'highlight');
              existingMark.setAttribute('data-bz-hl-color', highlightColor);
              existingMark.style.background = getHighlightBg(highlightColor);
              existingMark.style.color = 'inherit';
              existingMark.style.borderRadius = '4px';
              existingMark.style.padding = '0 3px';
            }
          } else {
            const text = range.toString();
            if (text) {
              const mark = document.createElement('mark');
              mark.setAttribute('data-bz-fmt', 'highlight');
              mark.setAttribute('data-bz-hl-color', highlightColor);
              mark.style.background = getHighlightBg(highlightColor);
              mark.style.color = 'inherit';
              mark.style.borderRadius = '4px';
              mark.style.padding = '0 3px';
              mark.textContent = text;
              range.deleteContents();
              range.insertNode(mark);
              range.setStartAfter(mark);
              range.collapse(true);
              selection.removeAllRanges();
              selection.addRange(range);
            }
          }
        } else if (kind === 'vocab') {
          if (!unwrapClosest('span[data-bz-fmt="vocab"]')) {
            const text = range.toString();
            if (text) {
              const span = document.createElement('span');
              span.setAttribute('data-bz-fmt', 'vocab');
              span.style.borderBottom = `2px dotted ${accentColor}`;
              span.style.color = accentColor;
              span.style.fontWeight = '600';
              span.style.padding = '0 2px';
              span.textContent = text;
              range.deleteContents();
              range.insertNode(span);
              range.setStartAfter(span);
              range.collapse(true);
              selection.removeAllRanges();
              selection.addRange(range);
            }
          }
        } else if (kind === 'heading' || kind === 'quote') {
          // If the current block is a multi-line `<p>` joined by `<br>`, split it into
          // line blocks first so heading/quote formatting applies ONLY to the active line(s).
          const isolateActiveLineBlocks = (rootBlock: HTMLElement | null): HTMLElement[] => {
            if (!rootBlock || !Array.from(rootBlock.childNodes).some((n) => n.nodeName === 'BR')) {
              return rootBlock ? [rootBlock] : [];
            }
            const tag = rootBlock.tagName.toLowerCase();
            const lineSegments: Node[][] = [[]];
            for (const child of Array.from(rootBlock.childNodes)) {
              if (child.nodeName === 'BR') {
                lineSegments.push([]);
              } else {
                lineSegments[lineSegments.length - 1].push(child);
              }
            }

            const parent = rootBlock.parentNode;
            if (!parent) return [rootBlock];

            const activeSegments: HTMLElement[] = [];
            const createdSiblings: HTMLElement[] = [];
            const savedStartContainer = range.startContainer;
            const savedStartOffset = range.startOffset;
            const savedEndContainer = range.endContainer;
            const savedEndOffset = range.endOffset;

            for (const seg of lineSegments) {
              const p = document.createElement(tag === 'h2' || tag === 'blockquote' ? tag : 'p');
              const containsStart = seg.some((node) => node === savedStartContainer || node.contains(savedStartContainer));
              const containsEnd = seg.some((node) => node === savedEndContainer || node.contains(savedEndContainer));
              for (const node of seg) {
                p.appendChild(node);
              }
              if (!p.hasChildNodes()) {
                p.appendChild(document.createElement('br'));
              }
              createdSiblings.push(p);
              if (containsStart || containsEnd || p.contains(savedStartContainer) || p.contains(savedEndContainer)) {
                activeSegments.push(p);
              }
            }

            for (const sib of createdSiblings) {
              parent.insertBefore(sib, rootBlock);
            }
            parent.removeChild(rootBlock);

            if (activeSegments.length === 0 && createdSiblings.length > 0) {
              activeSegments.push(createdSiblings[0]);
            }

            // Restore selection across split DOM nodes
            try {
              const nextRange = document.createRange();
              nextRange.setStart(savedStartContainer, savedStartOffset);
              nextRange.setEnd(savedEndContainer, savedEndOffset);
              selection.removeAllRanges();
              selection.addRange(nextRange);
            } catch {
              const fallbackTarget = activeSegments[0];
              if (fallbackTarget) {
                const nextRange = document.createRange();
                nextRange.selectNodeContents(fallbackTarget);
                selection.removeAllRanges();
                selection.addRange(nextRange);
              }
            }
            return activeSegments;
          };

          const rawCurrent = getCurrentBlock();
          const lineBlocks = isolateActiveLineBlocks(rawCurrent);
          const targetTag = kind === 'heading' ? 'h2' : 'blockquote';
          const attrName = kind === 'heading' ? 'heading' : 'quote';

          if (lineBlocks.length > 0) {
            for (const blk of lineBlocks) {
              const alreadyTarget =
                blk.tagName.toLowerCase() === targetTag ||
                blk.getAttribute('data-bz-block') === attrName;
              const nextTag = alreadyTarget ? 'p' : targetTag;
              if (blk.tagName.toLowerCase() !== nextTag) {
                const replacement = document.createElement(nextTag);
                while (blk.firstChild) replacement.appendChild(blk.firstChild);
                blk.parentNode?.replaceChild(replacement, blk);
                const newRange = document.createRange();
                newRange.selectNodeContents(replacement);
                newRange.collapse(false);
                selection.removeAllRanges();
                selection.addRange(newRange);
              }
            }
          } else {
            document.execCommand('formatBlock', false, targetTag);
          }
        }

        // Normalize visual styling on newly created headings/blockquotes/paragraphs
        el.querySelectorAll('h2').forEach((h) => {
          h.setAttribute('data-bz-block', 'heading');
          h.style.color = accentColor;
          h.style.fontWeight = '700';
          h.style.fontSize = '1.25em';
          h.style.lineHeight = '1.35';
          h.style.margin = '0.35em 0';
        });
        el.querySelectorAll('blockquote').forEach((bq) => {
          bq.setAttribute('data-bz-block', 'quote');
          bq.style.borderInlineStart = `3px solid ${accentColor}`;
          bq.style.paddingInlineStart = '0.85rem';
          bq.style.margin = '0.4em 0';
          bq.style.opacity = '0.9';
          bq.style.fontStyle = 'italic';
        });
        el.querySelectorAll('p').forEach((p) => {
          p.removeAttribute('data-bz-block');
          p.style.margin = '0';
        });

        // Notify the focused WysiwygEditableBlock so both full-page and paired-paragraph
        // editors serialize their own segment cleanly without overwriting sibling paragraphs.
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
    },
    [updatePage],
  );

  const saveNow = useCallback(async (opts?: { silent?: boolean }) => {
    if (saveInFlightRef.current) return;
    saveInFlightRef.current = true;
    setIsSaving(true);
    if (!opts?.silent) setSaveMessage(null);
    const snapshot = latestRef.current;
    const savedSeq = editSeqRef.current;
    try {
      let res: { success: boolean; message: string };
      if (adminMode?.onSave) {
        res = await adminMode.onSave(snapshot.pages, snapshot.chapters, {
          title: snapshot.title,
          level: snapshot.level,
        });
      } else {
        const { saveBookPagesAction } = await import('@/payload/components/content-actions');
        res = await saveBookPagesAction(book.slug, snapshot.chapters, snapshot.pages, {
          title: snapshot.title,
          level: snapshot.level,
        });
      }
      if (res.success) {
        // Keep isDirty true if the user made additional edits while saving.
        if (editSeqRef.current === savedSeq) {
          setIsDirty(false);
        }
        setSaveMessage({
          type: 'success',
          text: opts?.silent
            ? 'ذخیره خودکار در دیتابیس انجام شد.'
            : res.message || 'تغییرات با موفقیت ذخیره شد.',
        });
      } else {
        setSaveMessage({ type: 'error', text: res.message || 'ذخیره تغییرات با خطا مواجه شد.' });
      }
    } catch (err: any) {
      setSaveMessage({
        type: 'error',
        text: err?.message || 'خطا در ارتباط با سرور هنگام ذخیره‌سازی.',
      });
    } finally {
      saveInFlightRef.current = false;
      setIsSaving(false);
    }
  }, [adminMode, book.slug]);

  // Warn before closing or reloading the tab if there are unsaved admin edits.
  useEffect(() => {
    if (!adminEnabled || !isDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [adminEnabled, isDirty]);

  // Debounced autosave for persisted books (2.5s after the last edit).
  useEffect(() => {
    if (!adminEnabled || !isDirty || isSaving) return;
    if (!book.slug || book.slug === 'draft-book') return;
    const timer = window.setTimeout(() => {
      void saveNow({ silent: true });
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [adminEnabled, book.slug, draftChapters, draftLevel, draftPages, draftTitle, isDirty, isSaving, saveNow]);

  // Progressive offline-first chunk loader (disabled in admin edit mode, which gets the full book).
  const progressive = useProgressiveBookPages(book, adminEnabled);

  // Build the live ReaderBook rendered in Read Mode so admins instantly preview edits
  // and normal readers seamlessly browse a full-length book backed by chunked page fetching.
  const effectiveBook = useMemo<ReaderBook>(() => {
    if (!adminEnabled) {
      return {
        ...book,
        pages: progressive.pages,
        pageCount: progressive.totalCount,
      };
    }
    return {
      ...book,
      title: draftTitle,
      level: draftLevel,
      pages: editablePagesToReaderPages(draftPages),
      pageCount: draftPages.length,
      chapters: draftChapters.map((c, idx) => ({
        id: c.slug || `chapter-${idx + 1}`,
        title: c.title,
        titleFa: c.titleFa,
        slug: c.slug || `chapter-${idx + 1}`,
        order: c.order || idx + 1,
        startPage: c.startPage || 1,
      })),
    };
  }, [
    adminEnabled,
    book,
    draftChapters,
    draftLevel,
    draftPages,
    draftTitle,
    progressive.pages,
    progressive.totalCount,
  ]);

  const state = useReaderState(effectiveBook);

  // Allow Escape key to exit Focus Mode cleanly on desktop
  useEffect(() => {
    if (!state.isFocusMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        state.setIsFocusMode(false);
        state.setShowControls(true);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [state.isFocusMode, state.setIsFocusMode, state.setShowControls]);
  themeAccentRef.current = state.themeStyle.accent;

  // Smart chunk window fetcher: fetches only the active chunk + next neighbor as the user reads/jumps.
  useEffect(() => {
    if (adminEnabled || embedded) return;
    progressive.ensurePageWindow(state.currentParagraph);
  }, [adminEnabled, embedded, progressive.ensurePageWindow, state.currentParagraph]);

  const bufferSlice = useMemo<ReaderBufferSlice | undefined>(() => {
    if (adminEnabled) return undefined;
    return {
      loadedCount: progressive.loadedCount,
      totalCount: progressive.totalCount,
      isFullyLoaded: progressive.isFullyLoaded,
      isLoadingAll: progressive.isLoadingAll,
      ensurePageWindow: progressive.ensurePageWindow,
      ensureAllPages: progressive.ensureAllPages,
    };
  }, [
    adminEnabled,
    progressive.loadedCount,
    progressive.totalCount,
    progressive.isFullyLoaded,
    progressive.isLoadingAll,
    progressive.ensurePageWindow,
    progressive.ensureAllPages,
  ]);

  const adminContextValue = useMemo<ReaderAdminContextValue | null>(() => {
    if (!adminEnabled) return null;
    return {
      mode,
      setMode,
      embedded,
      bookSlug: book.slug,
      backHref: adminMode?.backHref,
      backLabel: adminMode?.backLabel || 'پنل مدیریت',
      onClose: adminMode?.onClose,
      pages: draftPages,
      chapters: draftChapters,
      title: draftTitle,
      level: draftLevel,
      setTitle: (val: string) => {
        const typingKey = 'meta:title';
        const now = Date.now();
        if (typingKey !== lastTypingKeyRef.current || now - lastTypingAtRef.current > 800) {
          pushSnapshot();
        }
        lastTypingAtRef.current = now;
        lastTypingKeyRef.current = typingKey;
        latestRef.current = { ...latestRef.current, title: val };
        setDraftTitle(val);
        editSeqRef.current += 1;
        setIsDirty(true);
      },
      setLevel: (val: string) => {
        lastTypingAtRef.current = 0;
        lastTypingKeyRef.current = '';
        pushSnapshot();
        latestRef.current = { ...latestRef.current, level: val };
        setDraftLevel(val);
        editSeqRef.current += 1;
        setIsDirty(true);
      },
      updatePage,
      addPageAfter,
      duplicatePage,
      deletePage,
      movePage,
      splitPageAt,
      addChapter,
      updateChapter,
      deleteChapter,
      isDirty,
      isSaving,
      saveMessage,
      clearSaveMessage: () => setSaveMessage(null),
      saveNow,
      applyFormat,
      registerActiveField,
      syncVersion,
      canUndo: historyVersion >= 0 && historyRef.current.length > 0,
      canRedo: historyVersion >= 0 && futureRef.current.length > 0,
      undo,
      redo,
      isFullscreen,
      toggleFullscreen,
    };
  }, [
    addChapter,
    addPageAfter,
    adminEnabled,
    adminMode?.backHref,
    adminMode?.backLabel,
    adminMode?.onClose,
    applyFormat,
    book.slug,
    deleteChapter,
    deletePage,
    draftChapters,
    draftLevel,
    draftPages,
    draftTitle,
    duplicatePage,
    embedded,
    historyVersion,
    isDirty,
    isFullscreen,
    isSaving,
    mode,
    movePage,
    pushSnapshot,
    redo,
    registerActiveField,
    saveMessage,
    saveNow,
    splitPageAt,
    syncVersion,
    toggleFullscreen,
    undo,
    updateChapter,
    updatePage,
  ]);

  if (!effectiveBook.pages.length && !adminEnabled) {
    const { themeStyle } = state;
    return (
      <div
        className="fixed inset-0 z-[9999] flex h-screen w-screen items-center justify-center overflow-hidden p-6"
        style={{ background: themeStyle.bg, color: themeStyle.text }}
      >
        <div
          data-fullscreen-route="reader"
          className="flex max-w-md flex-col items-center gap-5 rounded-3xl border-2 px-8 py-10 text-center shadow-xl"
          style={{ borderColor: themeStyle.border, background: themeStyle.bg }}
          role="alertdialog"
          aria-labelledby="empty-reader-title"
          aria-describedby="empty-reader-desc"
        >
          <div
            aria-hidden="true"
            className="flex h-20 w-20 items-center justify-center rounded-full"
            style={{ background: `${themeStyle.accent}22`, color: themeStyle.accent }}
          >
            <Sparkles className="h-9 w-9" />
          </div>
          <div className="space-y-2">
            <h2 id="empty-reader-title" className="text-xl font-bold">
              {EMPTY_READER_COPY.title}
            </h2>
            <p
              id="empty-reader-desc"
              className="text-sm leading-relaxed"
              style={{ color: themeStyle.muted }}
            >
              {EMPTY_READER_COPY.subtitle}
            </p>
          </div>
          <a
            href={`/books/${book.slug}`}
            className="inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-sm font-bold shadow-md transition-transform hover:scale-105"
            style={{ background: themeStyle.accent, color: themeStyle.accentFg }}
          >
            <ChevronRight aria-hidden="true" className="h-4 w-4" />
            {EMPTY_READER_COPY.cta}
          </a>
        </div>
      </div>
    );
  }

  const {
    themeStyle,
    displayPercent,
    chromeVisible,
    isFocusMode,
    setIsFocusMode,
    setShowControls,
    sessionMinutes,
    isLastPage,
  } = state;

  const readerShell = (
    <ReaderProvider value={state} buffer={bufferSlice}>
      <TTSProvider>
        <div
          data-fullscreen-route={embedded ? undefined : 'reader'}
          data-reader-theme={state.prefs.theme}
          role="application"
          aria-label={`خواننده کتاب: ${effectiveBook.title}${effectiveBook.author ? ` از ${effectiveBook.author}` : ''}`}
          aria-keyshortcuts="ArrowRight ArrowLeft PageUp PageDown Escape"
          className={
            embedded && !isFullscreen
              ? 'relative isolate flex h-[78vh] min-h-[580px] w-full flex-col overflow-hidden rounded-2xl border shadow-sm'
              : 'fixed inset-0 z-(--z-reader) isolate flex h-screen w-screen flex-col overflow-hidden'
          }
          style={
            {
              background: themeStyle.bg,
              color: themeStyle.text,
              borderColor: embedded ? themeStyle.border : undefined,
              '--background': themeStyle.bg,
              '--foreground': themeStyle.text,
              '--primary': themeStyle.accent,
              '--primary-foreground': themeStyle.accentFg,
              '--border': themeStyle.border,
              '--muted': themeStyle.border,
              '--muted-foreground': themeStyle.muted,
              '--ring': themeStyle.accent,
              '--reader-font-en':
                READER_FONT_FAMILIES_EN[state.prefs.fontFamilyEn ?? 'vazirmatn'],
              '--reader-font-fa':
                READER_FONT_FAMILIES_FA[state.prefs.fontFamilyFa ?? 'vazirmatn'],
              scrollbarColor: `${themeStyle.accent}55 transparent`,
            } as React.CSSProperties
          }
        >
          {/* Subtle layered depth-of-field glow + ultra-fine paper grain (zero impact on high-contrast) */}
          {state.prefs.theme !== 'high-contrast' && (
            <>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 -z-10"
                style={{
                  background:
                    state.prefs.theme === 'sepia'
                      ? 'radial-gradient(ellipse 85% 70% at 50% 24%, rgba(255,253,246,0.4) 0%, rgba(255,253,246,0) 72%), radial-gradient(ellipse 130% 120% at 50% 50%, rgba(125,88,46,0) 64%, rgba(110,74,36,0.08) 100%)'
                      : state.prefs.theme === 'paper'
                        ? 'radial-gradient(ellipse 85% 70% at 50% 22%, rgba(255,255,255,0.45) 0%, rgba(255,255,255,0) 72%), radial-gradient(ellipse 130% 120% at 50% 50%, rgba(31,83,104,0) 66%, rgba(31,83,104,0.05) 100%)'
                        : state.prefs.theme === 'dark'
                          ? 'radial-gradient(ellipse 85% 65% at 50% 20%, rgba(205,184,154,0.05) 0%, rgba(205,184,154,0) 74%), radial-gradient(ellipse 130% 120% at 50% 50%, rgba(0,0,0,0) 64%, rgba(6,5,4,0.14) 100%)'
                          : 'radial-gradient(ellipse 85% 70% at 50% 22%, rgba(255,255,255,0.5) 0%, rgba(255,255,255,0) 72%), radial-gradient(ellipse 130% 120% at 50% 50%, rgba(115,77,38,0) 66%, rgba(115,77,38,0.04) 100%)',
                }}
              />
              {state.prefs.theme === 'paper' && (
                <>
                  {/* Tiled 32px horizontal ruled lines — avoids repeating-linear-gradient
                      floating-point drift / uneven line thickness on Windows DPI scaling */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 -z-10"
                    style={{
                      backgroundImage:
                        'linear-gradient(to bottom, rgba(58,104,124,0.15) 0px, rgba(58,104,124,0.15) 1px, transparent 1px, transparent 32px)',
                      backgroundSize: '100% 32px',
                      backgroundRepeat: 'repeat-y',
                      backgroundPosition: '0 31px',
                    }}
                  />
                  {/* Uniform crisp vertical margin line */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 left-[28px] -z-10 w-px"
                    style={{ background: 'rgba(196,68,68,0.34)' }}
                  />
                </>
              )}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 -z-10"
                style={{
                  opacity:
                    state.prefs.theme === 'dark'
                      ? 0.045
                      : state.prefs.theme === 'paper'
                        ? 0.038
                        : state.prefs.theme === 'sepia'
                          ? 0.04
                          : 0.038,
                  backgroundImage:
                    "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 180 180' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.82' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")",
                  backgroundRepeat: 'repeat',
                  backgroundSize: '180px 180px',
                }}
              />
            </>
          )}
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 z-50 h-1">
            <div
              suppressHydrationWarning
              className={
                state.currentLanguage === 'farsi'
                  ? 'h-full origin-right will-change-transform'
                  : 'h-full origin-left will-change-transform'
              }
              style={{
                transform: `scaleX(${Math.max(0.001, (state.mounted ? displayPercent : 0) / 100)})`,
                background: themeStyle.accent,
                transition: 'transform 120ms ease-out',
              }}
            />
          </div>

          <ReaderToolbar />

          {!effectiveBook.pages.length && mode === 'read' && adminEnabled ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
              <p className="text-base font-bold">این کتاب هنوز صفحه‌ای ندارد.</p>
              <button
                type="button"
                onClick={() => {
                  addPageAfter(-1);
                  setMode('edit');
                }}
                className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold"
                style={{ background: themeStyle.accent, color: themeStyle.accentFg }}
              >
                <Plus className="h-4 w-4" />
                <span>شروع نگارش در حالت ویرایش</span>
              </button>
            </div>
          ) : (
            <ReaderContent />
          )}

          {isFocusMode && mode === 'read' && (
            <button
              type="button"
              onClick={() => {
                setIsFocusMode(false);
                setShowControls(true);
              }}
              aria-label="خروج از حالت تمرکز (Esc)"
              title="خروج از حالت تمرکز (Esc)"
              className="fixed right-3 top-3 z-50 inline-flex h-10 w-10 items-center justify-center rounded-full border opacity-55 shadow-md backdrop-blur-sm transition-all hover:scale-105 hover:opacity-100 focus-visible:opacity-100 sm:right-4 sm:top-4 sm:h-11 sm:w-11"
              style={{
                borderColor: themeStyle.border,
                background: `${themeStyle.bg}e0`,
                color: themeStyle.text,
              }}
            >
              <Lock className="h-4 w-4 sm:h-5 sm:w-5" />
            </button>
          )}

          {isLastPage && chromeVisible && mode === 'read' && !embedded && (
            <div
              className="pointer-events-none absolute left-1/2 top-20 z-30 -translate-x-1/2 animate-in fade-in slide-in-from-top-2 duration-200"
              role="status"
              aria-live="polite"
            >
              <div
                className="rounded-full border px-3 py-1 text-xs font-bold shadow-md backdrop-blur-sm"
                style={{
                  borderColor: themeStyle.accent,
                  background: `${themeStyle.accent}22`,
                  color: themeStyle.accent,
                }}
              >
                پایان کتاب · {toPersianDigits(sessionMinutes)} دقیقه مطالعه
              </div>
            </div>
          )}

          {mode === 'read' && !embedded && <ReaderBottomBar />}
          <ReaderOverlays />
          {mode === 'read' && !embedded && isLastPage && (
            <Suspense fallback={null}>
              <BookCompletionCelebration />
            </Suspense>
          )}
        </div>
      </TTSProvider>
    </ReaderProvider>
  );

  if (adminContextValue) {
    return <ReaderAdminProvider value={adminContextValue}>{readerShell}</ReaderAdminProvider>;
  }
  return readerShell;
}
