'use client';

import { ErrorBoundary } from '@/components/error-boundary';
import {
  extractReadablePageBlocks,
  inferTTSNavMode,
  inferTTSPhraseSize,
  locateSelectionInBlocks,
} from '@/lib/reader/tts-navigation';
import { useReader } from '@/components/reader/reader-context';
import type { QuoteStudioModalProps } from '@/components/quotes/quote-studio-modal';
import { useTTSActions } from '@/hooks/tts-provider';
import { readerBookToListItem } from '@/lib/reader/bilingual-pair';
import { buildQuoteDraftPayload } from '@/lib/reader/quote-draft';
import type { QuoteDraftPayload } from '@/types/alignment';
import { THEME_STYLES, type ReaderTheme } from '@/lib/reader/types';
import { BookOpen, X } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';

const QuoteStudioModal = lazy(() =>
  import('@/components/quotes/quote-studio-modal').then((m) => ({ default: m.QuoteStudioModal })),
);

const TextSelectionMenu = lazy(() =>
  import('@/components/reader/text-selection-menu').then((m) => ({ default: m.TextSelectionMenu })),
);
const WordPopupDictionary = lazy(() =>
  import('@/components/reader/word-popup-dictionary').then((m) => ({
    default: m.WordPopupDictionary,
  })),
);
const SettingsPanel = lazy(() =>
  import('@/components/reader/settings-panel').then((m) => ({ default: m.SettingsPanel })),
);
const ChaptersPanel = lazy(() =>
  import('@/components/reader/chapters-panel').then((m) => ({ default: m.ChaptersPanel })),
);
const HighlightsPanel = lazy(() =>
  import('@/components/reader/highlights-panel').then((m) => ({ default: m.HighlightsPanel })),
);
const AIChatPanel = lazy(() =>
  import('@/components/reader/ai-chat-panel').then((m) => ({ default: m.AIChatPanel })),
);
const ShortcutsHelpOverlay = lazy(() =>
  import('@/components/reader/shortcuts-help-overlay').then((m) => ({
    default: m.ShortcutsHelpOverlay,
  })),
);
const BookSearchDialog = lazy(() =>
  import('@/components/reader/book-search-dialog').then((m) => ({ default: m.BookSearchDialog })),
);

/**
 * Renders all the AnimatePresence-gated overlays:
 *  - TextSelectionMenu (appears on text selection — works in focus mode too)
 *  - WordPopupDictionary (works in focus mode too)
 *  - SettingsPanel (chrome-gated)
 *  - ChaptersPanel (chrome-gated)
 *  - HighlightsPanel (chrome-gated)
 *  - AIChatPanel (chrome-gated)
 *  - ShortcutsHelpOverlay (? key — always available)
 *
 * The text-selection menu and dictionary are NOT gated on `chromeVisible`
 * so they still work in focus mode. The settings/chapters/highlights/chat
 * panels are gated because they're toolbar-triggered and the toolbar is
 * hidden in focus mode.
 *
 * The four reader panels are now controlled sheets/dialogs (Radix-based)
 * — they get `role="dialog"`, `aria-modal`, focus trap, focus restore,
 * Escape-to-close, click-outside-to-close, and scroll lock for free.
 */
export function ReaderOverlays() {
  const tts = useTTSActions();
  const hlJumpTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchFlashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [selectionQuoteOpen, setSelectionQuoteOpen] = useState(false);
  const [selectionQuoteData, setSelectionQuoteData] =
    useState<QuoteStudioModalProps['quote']>(null);
  const [selectionQuoteDraft, setSelectionQuoteDraft] = useState<QuoteDraftPayload | null>(null);

  useEffect(() => {
    return () => {
      if (hlJumpTimerRef.current) clearTimeout(hlJumpTimerRef.current);
      if (searchFlashTimerRef.current) clearTimeout(searchFlashTimerRef.current);
    };
  }, []);

  // Warm lazy chunks for selection menu + instant dictionary right after reader settles
  useEffect(() => {
    let cancelled = false;
    const warm = () => {
      if (cancelled) return;
      void import('@/components/reader/text-selection-menu');
      void import('@/components/reader/word-popup-dictionary');
    };
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(warm, { timeout: 1200 });
      return () => {
        cancelled = true;
        w.cancelIdleCallback?.(id);
      };
    }
    const timer = setTimeout(warm, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);
  const {
    book,
    prefs,
    isMobile,
    chromeVisible,
    // text selection
    showTextMenu,
    setShowTextMenu,
    menuPosition,
    selectedText,
    selectedLocation,
    draftSelection,
    addHighlight,
    handleShowDictionary,
    handleAddToVocab,
    handleCopy,
    setShowChat,
    // dictionary
    showDictionary,
    setShowDictionary,
    dictionaryWord,
    dictionaryContext,
    currentParagraphPlainText,
    // settings
    showSettings,
    setShowSettings,
    update,
    // chapters
    showChapters,
    setShowChapters,
    scrollToParagraph,
    currentParagraph,
    // bookmarks
    bookmarks,
    toggleBookmark,
    // highlights
    showHighlights,
    setShowHighlights,
    highlights,
    removeHighlight,
    setHighlightNote,
    updateHighlightColor,
    updateHighlightSpans,
    clearAllHighlights,
    editingHighlightId,
    setEditingHighlightId,
    // chat
    showChat,
    // help
    showHelp,
    setShowHelp,
    // search
    showSearch,
    setShowSearch,
    searchInitialQuery,
    paragraphRefs,
  } = useReader();

  const quoteBookItem = useMemo(() => readerBookToListItem(book), [book]);

  const handleOpenQuoteFromSelection = () => {
    const trimmed = selectedText.trim();
    if (!trimmed) return;
    const rawPageIdx = selectedLocation?.pageIndex ?? currentParagraph;
    const pageIndex = Math.max(0, Math.min(Math.max(0, book.pages.length - 1), rawPageIdx));
    const draftPayload = buildQuoteDraftPayload({
      book,
      pageIndex,
      selectedText: trimmed,
      primaryLang: prefs.language,
      draftSelection,
      itemIndex: selectedLocation?.itemIndex,
      pairIds: selectedLocation?.pairIds,
      bookTitle: book.title,
      bookAuthor: book.author,
    });
    const pageNumber = book.pages[pageIndex]?.pageNumber ?? pageIndex + 1;
    setSelectionQuoteDraft(draftPayload);
    setSelectionQuoteData({
      id: `sel_${Date.now()}`,
      text: draftPayload.phrase.en,
      textFa: draftPayload.phrase.fa || undefined,
      bookSlug: book.slug,
      bookTitle: draftPayload.meta.bookTitle,
      bookAuthor: draftPayload.meta.author,
      chapter: draftPayload.meta.chapter,
      pageNumber,
    });
    setSelectionQuoteOpen(true);
    setShowTextMenu(false);
  };

  useEffect(() => {
    if (showTextMenu) {
      void import('@/components/reader/word-popup-dictionary');
    }
  }, [showTextMenu]);

  useEffect(() => {
    if (!chromeVisible) {
      setShowSettings(false);
      setShowChapters(false);
      setShowHighlights(false);
      setShowChat(false);
      setShowSearch(false);
    }
  }, [
    chromeVisible,
    setShowSettings,
    setShowChapters,
    setShowHighlights,
    setShowChat,
    setShowSearch,
  ]);

  return (
    <>
      {/* ---- Text selection menu ---- */}
      <Suspense fallback={null}>
        {showTextMenu && (
          <TextSelectionMenu
            position={menuPosition}
            theme={prefs.theme}
            selectedText={selectedText}
            previewText={
              draftSelection
                ? draftSelection.sourceLang === 'en'
                  ? draftSelection.faText
                  : draftSelection.enText
                : undefined
            }
            previewDir={draftSelection?.sourceLang === 'en' ? 'rtl' : 'ltr'}
            onHighlight={addHighlight}
            onShowDictionary={handleShowDictionary}
            onAddToVocabulary={handleAddToVocab}
            onCopy={handleCopy}
            onReportMismatch={() => {
              const pageIdx = selectedLocation?.pageIndex ?? currentParagraph;
              const page = book.pages[pageIdx];
              const pIds = draftSelection?.pIds ?? [];
              const enFull =
                pIds
                  .map(
                    (id) =>
                      document
                        .querySelector(`[data-pid="${id}"][data-lang="en"]`)
                        ?.textContent?.trim() || '',
                  )
                  .filter(Boolean)
                  .join('\n\n') ||
                (page?.items ?? [])
                  .map((it) => it.english)
                  .filter(Boolean)
                  .join('\n\n');
              const faFull =
                pIds
                  .map(
                    (id) =>
                      document
                        .querySelector(`[data-pid="${id}"][data-lang="fa"]`)
                        ?.textContent?.trim() || '',
                  )
                  .filter(Boolean)
                  .join('\n\n') ||
                (page?.items ?? [])
                  .map((it) => it.farsi)
                  .filter(Boolean)
                  .join('\n\n');
              const report = {
                bookSlug: book.slug,
                pageIndex: pageIdx,
                sourceLang:
                  draftSelection?.sourceLang ??
                  (/[\u0600-\u06FF]/.test(selectedText) ? 'fa' : 'en'),
                selectedText: selectedText.trim(),
                mappedEn: draftSelection?.enText ?? '',
                mappedFa: draftSelection?.faText ?? '',
                enSpans: draftSelection?.enSpans ?? [],
                faSpans: draftSelection?.faSpans ?? [],
                pIds,
                enFull,
                faFull,
                ts: new Date().toISOString(),
              };
              const text = JSON.stringify(report, null, 2);
              navigator.clipboard?.writeText(text).then(
                () =>
                  import('sonner').then(({ toast }) =>
                    toast.success('گزارش خطای هایلایت کپی شد — در چت Paste کن'),
                  ),
                () => {
                  window.prompt('گزارش را کپی کن:', text);
                },
              );
            }}
            onQuoteStudio={handleOpenQuoteFromSelection}
            onSpeak={() => {
              if (!selectedText) return;
              const clean = selectedText.trim();
              const isFa = /[\u0600-\u06FF]/.test(clean);
              const pageIdx = selectedLocation?.pageIndex ?? currentParagraph;
              const navMode = inferTTSNavMode(clean);
              const blocks = extractReadablePageBlocks(
                book.pages[pageIdx],
                isFa ? 'farsi' : 'english',
              );
              const located = locateSelectionInBlocks(blocks, clean, selectedLocation?.blockId);
              void tts.speak(clean, isFa ? 'fa' : 'en', undefined, {
                ...selectedLocation,
                pageIndex: pageIdx,
                navMode,
                blockId: selectedLocation?.blockId ?? located.blockId,
                paragraphIdx: located.paragraphIdx,
                wordCursor: located.wordCursor,
                phraseSize: navMode === 'phrase' ? inferTTSPhraseSize(clean) : undefined,
              });
              setShowTextMenu(false);
            }}
            onAIChat={() => {
              setShowChat(true);
              setShowTextMenu(false);
            }}
            onClose={() => setShowTextMenu(false)}
          />
        )}
      </Suspense>

      {/* ---- Quote Studio opened directly from text selection ---- */}
      {selectionQuoteOpen && (
        <ErrorBoundary>
          <Suspense fallback={null}>
            <QuoteStudioModal
              open={selectionQuoteOpen}
              onOpenChange={setSelectionQuoteOpen}
              quote={selectionQuoteData}
              draftPayload={selectionQuoteDraft}
              book={quoteBookItem}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {/* ---- Word popup dictionary (centered modal — Radix Dialog) ---- */}
      {showDictionary && (
        <ErrorBoundary>
          <Suspense
            fallback={
              <DictionaryLoadingFallback
                theme={prefs.theme}
                word={dictionaryWord}
                onClose={() => setShowDictionary(false)}
              />
            }
          >
            <WordPopupDictionary
              open={showDictionary}
              word={dictionaryWord}
              context={dictionaryContext || currentParagraphPlainText()}
              theme={prefs.theme}
              bookSlug={book.slug}
              onClose={() => setShowDictionary(false)}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {showSettings && (
        <ErrorBoundary>
          <Suspense fallback={null}>
            <SettingsPanel
              prefs={prefs}
              onChange={update}
              theme={prefs.theme}
              open={showSettings}
              onClose={() => setShowSettings(false)}
              onOpenHighlights={() => {
                setShowSettings(false);
                setShowHighlights(true);
              }}
              onOpenDictionary={() => {
                setShowSettings(false);
                setShowDictionary(true);
              }}
              onOpenChat={() => {
                setShowSettings(false);
                setShowChat(true);
              }}
              hasNotes={book.pages.some((p) => {
                const pageBlks = (p.meta as { blocks?: Array<{ type?: string }> } | undefined)?.blocks;
                if (Array.isArray(pageBlks) && pageBlks.some((b) => b.type === 'footnote')) return true;
                return p.items.some((it) => {
                  const blks = (it.meta as { blocks?: Array<{ type?: string }> } | undefined)?.blocks;
                  return Array.isArray(blks) && blks.some((b) => b.type === 'footnote');
                });
              })}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {showChapters && (
        <ErrorBoundary>
          <Suspense fallback={null}>
            <ChaptersPanel
              book={book}
              currentPage={currentParagraph}
              bookmarks={bookmarks}
              theme={prefs.theme}
              open={showChapters}
              onClose={() => setShowChapters(false)}
              onJumpToPage={(p) => {
                scrollToParagraph(p);
                setShowChapters(false);
              }}
              onToggleBookmark={toggleBookmark}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {showHighlights && (
        <ErrorBoundary>
          <Suspense fallback={null}>
            <HighlightsPanel
              highlights={highlights}
              currentPage={currentParagraph}
              theme={prefs.theme}
              book={book}
              bookTitle={book.title}
              bookAuthor={book.author}
              bookSlug={book.slug}
              pageNumbers={book.pages.map((p) => p.pageNumber)}
              editingHighlightId={editingHighlightId}
              onEditNote={setEditingHighlightId}
              onSaveNote={setHighlightNote}
              onUpdateColor={updateHighlightColor}
              onUpdateSpans={updateHighlightSpans}
              open={showHighlights}
              onClose={() => setShowHighlights(false)}
              onDelete={removeHighlight}
              onClearAll={clearAllHighlights}
              onCopy={(t) => {
                navigator.clipboard
                  ?.writeText(t)
                  .then(() => import('sonner').then(({ toast }) => toast.success('کپی شد')))
                  .catch(() => import('sonner').then(({ toast }) => toast.error('کپی انجام نشد')));
              }}
              onJumpToPage={(p, hlId) => {
                scrollToParagraph(p);
                setShowHighlights(false);
                // Exact jump: after the paragraph scrolls into view, center the
                // highlight's own `<mark>` or legacy span.
                if (hlId) {
                  if (hlJumpTimerRef.current) clearTimeout(hlJumpTimerRef.current);
                  hlJumpTimerRef.current = setTimeout(() => {
                    const el =
                      document.querySelector(
                        `[data-quote-ids~="${hlId}"], [data-hl-id="${hlId}"], [data-hl-pair-for="${hlId}"]`,
                      ) ?? document.querySelector(`[data-paragraph-index="${p}"]`);
                    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  }, 450);
                }
              }}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {showChat && (
        <ErrorBoundary>
          <Suspense fallback={null}>
            <AIChatPanel
              bookTitle={book.title}
              bookAuthor={book.author}
              bookSlug={book.slug}
              bookContext={currentParagraphPlainText()}
              selectedText={selectedText}
              theme={prefs.theme}
              isMobile={isMobile}
              open={showChat}
              onClose={() => setShowChat(false)}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {/* ---- Shortcuts help overlay (? key) ---- */}
      <Suspense fallback={null}>
        {showHelp && (
          <ShortcutsHelpOverlay theme={prefs.theme} onClose={() => setShowHelp(false)} />
        )}
      </Suspense>
      {/* ---- In-book search dialog / mobile drawer ---- */}
      {showSearch && (
        <ErrorBoundary>
          <Suspense fallback={null}>
            <BookSearchDialog
              book={book}
              theme={prefs.theme}
              isMobile={isMobile}
              open={showSearch}
              initialQuery={searchInitialQuery}
              onClose={() => setShowSearch(false)}
              onJumpToPage={(p, matchedQuery) => {
                const cleanQ = (matchedQuery || searchInitialQuery || '').trim();
                scrollToParagraph(p);
                setShowSearch(false);
                if (searchFlashTimerRef.current) clearTimeout(searchFlashTimerRef.current);
                searchFlashTimerRef.current = setTimeout(() => {
                  const el = paragraphRefs.current[p];
                  if (!el) return;
                  let targetEl: HTMLElement = el;
                  if (cleanQ.length >= 2) {
                    const lowerQ = cleanQ.toLowerCase();
                    const candidates = Array.from(
                      el.querySelectorAll<HTMLElement>('[data-pid], p, [data-pair-id]'),
                    );
                    const exact = candidates.find((c) =>
                      (c.textContent || '').toLowerCase().includes(lowerQ),
                    );
                    if (exact) targetEl = exact;

                    // Temporarily highlight exact searched text via CSS Custom Highlight API
                    try {
                      const cssAny = globalThis as unknown as {
                        CSS?: { highlights?: Map<string, unknown> };
                        Highlight?: new (...ranges: Range[]) => unknown;
                      };
                      if (cssAny.CSS?.highlights && cssAny.Highlight) {
                        const walker = document.createTreeWalker(targetEl, NodeFilter.SHOW_TEXT);
                        const ranges: Range[] = [];
                        let node: Node | null;
                        while ((node = walker.nextNode())) {
                          const val = node.nodeValue || '';
                          const idx = val.toLowerCase().indexOf(lowerQ);
                          if (idx !== -1) {
                            const r = document.createRange();
                            r.setStart(node, idx);
                            r.setEnd(node, idx + cleanQ.length);
                            ranges.push(r);
                          }
                        }
                        if (ranges.length > 0) {
                          cssAny.CSS.highlights.set(
                            'bookzi-search-hit',
                            new cssAny.Highlight(...ranges),
                          );
                          setTimeout(() => {
                            cssAny.CSS?.highlights?.delete('bookzi-search-hit');
                          }, 3500);
                        }
                      }
                    } catch {
                      /* non-blocking */
                    }
                  }
                  targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  targetEl.classList.remove('reader-search-hit-flash');
                  void targetEl.offsetWidth;
                  targetEl.classList.add('reader-search-hit-flash');
                }, 320);
              }}
            />
          </Suspense>
        </ErrorBoundary>
      )}
    </>
  );
}

function DictionaryLoadingFallback({
  theme,
  word,
  onClose,
}: {
  theme: ReaderTheme;
  word: string;
  onClose: () => void;
}) {
  const s = THEME_STYLES[theme] || THEME_STYLES.light;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="دیکشنری"
    >
      <div
        className="flex min-h-[420px] w-[92vw] max-w-[560px] flex-col overflow-hidden rounded-2xl border-2 shadow-2xl"
        style={{ background: s.bg, color: s.text, borderColor: s.border }}
      >
        <div
          className="flex items-center justify-between border-b px-5 py-3.5"
          style={{ borderColor: s.border }}
        >
          <div className="flex items-center gap-3">
            <span
              className="flex h-10 w-10 items-center justify-center rounded-full"
              style={{ background: s.accent + '22', color: s.accent }}
            >
              <BookOpen className="h-5 w-5" />
            </span>
            <span className="text-xl font-extrabold" dir="ltr" lang="en">
              {word || 'دیکشنری'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن پنجره"
            className="flex h-8 w-8 items-center justify-center rounded-full opacity-70 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 space-y-4 p-5" aria-hidden>
          <div
            className="h-16 animate-pulse rounded-2xl opacity-20"
            style={{ background: s.accent }}
          />
          <div
            className="h-24 animate-pulse rounded-2xl opacity-12"
            style={{ background: s.accent }}
          />
          <div
            className="h-24 animate-pulse rounded-2xl opacity-10"
            style={{ background: s.accent }}
          />
        </div>
      </div>
    </div>
  );
}
