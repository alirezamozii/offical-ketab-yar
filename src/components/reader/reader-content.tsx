'use client';

import {
  useReaderCoreSlice,
  useReaderPanelsSlice,
  useReaderScrollNavSlice,
  useReaderSelectionSlice,
} from '@/components/reader/reader-context';
import { useReaderAdmin } from '@/components/reader/reader-admin-context';
import { ReaderBlocksView, type CharacterInfo } from '@/components/reader/reader-blocks';
import { ParagraphBlock } from '@/components/reader/reader-page-view';
import { hydrateBlocksWithPageProse } from '@/lib/reader/page-meta';
import { normalizeCharacterKey } from '@/lib/reader/characters';

import { Sparkles } from 'lucide-react';
import {
  lazy,
  memo,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from 'react';

const ReaderAdminEditor = lazy(() =>
  import('@/components/reader/reader-admin-editor').then((m) => ({
    default: m.ReaderAdminEditor,
  })),
);

const INITIAL_WINDOW_PAGES = 5;
const WINDOW_BEFORE = 6;
const WINDOW_AFTER = 8;
const DEFAULT_PLACEHOLDER_HEIGHT = 480;

/**
 * The main scrollable content area of the reader: a continuous column of
 * bilingual paragraphs tracked by an IntersectionObserver (wired in the
 * state hook). Also handles click-to-toggle-controls and click-to-exit
 * focus mode. Renders the end-of-book marker at the bottom.
 *
 * Per-paragraph margin decoration is rendered here:
 *  • Paragraph numbers (toggleable via `prefs.showParagraphNumbers`)
 *
 * The scroll container ref + paragraph refs are owned by the state hook
 * (via context) so the IntersectionObserver and scroll-progress logic
 * can access them.
 *
 * Accessibility:
 * - `role="article"` is set on the inner content column so screen readers
 *   treat the reading text as a self-contained composition that can be
 *   navigated with the article navigation commands.
 * - `aria-label` carries the book title (and current page number once
 *   we know it) so users have orientation when focus lands in the column.
 * - The end-of-book "بازگشت به ابتدا" button is also `type="button"` and
 *   has an accessible label.
 */
export const ReaderContent = memo(function ReaderContent() {
  const { book, prefs, themeStyle, marginStyle, columnMaxWidth, fontFamilyCss } =
    useReaderCoreSlice();
  const { scrollRef, paragraphRefs, handleScroll, scrollToParagraph, currentParagraph, mounted } =
    useReaderScrollNavSlice();
  const { isFocusMode, setIsFocusMode, setShowControls } = useReaderPanelsSlice();
  const { handleTextSelection } = useReaderSelectionSlice();
  const admin = useReaderAdmin();
  const isEditing = admin?.mode === 'edit';

  // Extract optional speaker/character directory from Dramatis Personae / Characters page
  const HAMLET_CHARACTER_PORTRAITS: Record<string, string> = {
    'THE GHOST': '/images/characters/hamlet/ghost.webp',
    GHOST: '/images/characters/hamlet/ghost.webp',
    HAMLET: '/images/characters/hamlet/hamlet.webp',
    'QUEEN GERTRUDE': '/images/characters/hamlet/gertrude.webp',
    GERTRUDE: '/images/characters/hamlet/gertrude.webp',
    'KING CLAUDIUS': '/images/characters/hamlet/claudius.webp',
    CLAUDIUS: '/images/characters/hamlet/claudius.webp',
    OPHELIA: '/images/characters/hamlet/ophelia.webp',
    LAERTES: '/images/characters/hamlet/laertes.webp',
    POLONIUS: '/images/characters/hamlet/polonius.webp',
    HORATIO: '/images/characters/hamlet/horatio.webp',
    MARCELLUS: '/images/characters/hamlet/marcellus.webp',
    ROSENCRANTZ: '/images/characters/hamlet/rosencrantz.webp',
    GUILDENSTERN: '/images/characters/hamlet/guildenstern.webp',
    VOLTEMAND: '/images/characters/hamlet/voltemand.webp',
    FRANCISCO: '/images/characters/hamlet/francisco.webp',
    BARNARDO: '/images/characters/hamlet/barnardo.webp',
    FORTINBRAS: '/images/characters/hamlet/fortinbras.webp',
    'PRINCE FORTINBRAS': '/images/characters/hamlet/fortinbras.webp',
    OSRIC: '/images/characters/hamlet/osric.webp',
    GRAVEDIGGER: '/images/characters/hamlet/gravedigger.webp',
    'FIRST GRAVEDIGGER': '/images/characters/hamlet/gravedigger.webp',
    'SECOND GRAVEDIGGER': '/images/characters/hamlet/gravedigger.webp',
    CLOWN: '/images/characters/hamlet/gravedigger.webp',
    'FIRST CLOWN': '/images/characters/hamlet/gravedigger.webp',
    'SECOND CLOWN': '/images/characters/hamlet/gravedigger.webp',
    REYNALDO: '/images/characters/hamlet/reynaldo.webp',
    CORNELIUS: '/images/characters/hamlet/cornelius.webp',
    CAPTAIN: '/images/characters/hamlet/captain.webp',
    'A CAPTAIN': '/images/characters/hamlet/captain.webp',
    GENTLEMAN: '/images/characters/hamlet/gentlemen.webp',
    GENTLEMEN: '/images/characters/hamlet/gentlemen.webp',
    LORD: '/images/characters/hamlet/lord.webp',
    'A LORD': '/images/characters/hamlet/lord.webp',
    AMBASSADOR: '/images/characters/hamlet/ambassadors.webp',
    AMBASSADORS: '/images/characters/hamlet/ambassadors.webp',
    'AMBASSADORS TO DENMARK': '/images/characters/hamlet/ambassadors.webp',
    PROLOGUE: '/images/characters/hamlet/player-prologue.webp',
    LUCIANUS: '/images/characters/hamlet/player-lucianus.webp',
    PLAYER: '/images/characters/hamlet/player-king.webp',
    'PLAYER KING': '/images/characters/hamlet/player-king.webp',
    'PLAYER QUEEN': '/images/characters/hamlet/player-queen.webp',
    PLAYERS: '/images/characters/hamlet/players.webp',
    ENSEMBLE: '/images/characters/hamlet/ensemble.webp',
    ALL: '/images/characters/hamlet/ensemble.webp',
    OTHER: '/images/characters/hamlet/gravedigger-companion.webp',
    "GRAVEDIGGER'S COMPANION": '/images/characters/hamlet/gravedigger-companion.webp',
    'GRAVEDIGGER’S COMPANION': '/images/characters/hamlet/gravedigger-companion.webp',
    GRAVEDIGGERS_COMPANION: '/images/characters/hamlet/gravedigger-companion.webp',
    MESSENGER: '/images/characters/hamlet/messengers.webp',
    MESSENGERS: '/images/characters/hamlet/messengers.webp',
    'TWO MESSENGERS': '/images/characters/hamlet/messengers.webp',
    PRIEST: '/images/characters/hamlet/priest.webp',
    DOCTOR: '/images/characters/hamlet/priest.webp',
    'DOCTOR OF DIVINITY': '/images/characters/hamlet/priest.webp',
    SAILOR: '/images/characters/hamlet/sailors.webp',
    SAILORS: '/images/characters/hamlet/sailors.webp',
  };

  // Alternative Persian spellings used in speaker labels/translations that
  // differ from the cast page (e.g. "ولتمند" vs "ولتیماند", "شاه" for KING).
  const HAMLET_CHARACTER_ALIASES: Record<string, string[]> = {
    VOLTEMAND: ['ولتمند'],
    CORNELIUS: ['کرنلیوس'],
    LAERTES: ['لائرتس'],
    ROSENCRANTZ: ['روزنکرانتس', 'روزنکرانتز'],
    GUILDENSTERN: ['گیلدنسترن', 'گلیدنسترن'],
    'KING CLAUDIUS': ['شاه', 'شاه کلادیوس', 'کلودیوس'],
    'QUEEN GERTRUDE': ['ملکه', 'ملکه گرترود', 'گرترود'],
    'THE GHOST': ['روح', 'شبح پدر'],
    GENTLEMEN: ['نجیب‌زاده'],
    'TWO MESSENGERS': ['پیام‌آور'],
    'A LORD': ['لرد'],
    PLAYERS: ['بازیگر', 'بازیگر نخست', 'بازیگر دوم', 'بازیگر سوم'],
    'A CAPTAIN': ['سروان'],
    'DOCTOR OF DIVINITY': ['کشیش'],
    SAILORS: ['ملوان'],
  };

  const characterMap = useMemo(() => {
    const map = new Map<string, CharacterInfo>();
    const addKey = (rawKey: string, info: CharacterInfo) => {
      const k = normalizeCharacterKey(rawKey);
      if (k.length >= 2 && !map.has(k)) map.set(k, info);
    };
    for (const p of book.pages) {
      const chTitle = p.meta?.chapterTitle || '';
      if (!/characters in the play|dramatis personae|cast of characters/i.test(chTitle)) continue;
      const blks = p.meta?.blocks || [];
      for (const b of blks) {
        if (b.type !== 'list') continue;
        const avatars = (b as { itemsAvatars?: string[] }).itemsAvatars;
        b.itemsEn.forEach((line, idx) => {
          const m = line.match(/^(.+?)\s+[—–-]\s+(.+)$/);
          const name = (m ? m[1] : line).trim();
          const desc = (m ? m[2] : '').trim();
          if (!name || !desc) return;
          const faLine = b.itemsFa?.[idx]?.trim() || '';
          const faMatch = faLine.match(/^(.+?)\s+[—–-]\s+(.+)$/);
          const nameFa = (faMatch ? faMatch[1] : '').trim() || undefined;
          const portraitFallback =
            book.slug === 'hamlet' ? HAMLET_CHARACTER_PORTRAITS[name.toUpperCase()] : undefined;
          const info: CharacterInfo = {
            name,
            nameFa,
            desc,
            farsi: faLine || undefined,
            avatarUrl: avatars?.[idx]?.trim() || portraitFallback || undefined,
          };
          addKey(name, info);
          // Add useful English aliases (e.g. "THE GHOST" -> "GHOST", "KING CLAUDIUS" -> "KING", "CLAUDIUS")
          const stripped = name.replace(/^(THE|A)\s+/i, '').trim();
          addKey(stripped, info);
          const parts = stripped.split(/\s+/);
          if (parts.length === 2) {
            addKey(parts[0], info);
            addKey(parts[1], info);
          }
          // Add Persian name + title-stripped Persian aliases (e.g. "ملکه گرترود" -> "گرترود")
          if (nameFa) {
            addKey(nameFa, info);
            const faStripped = nameFa.replace(/^(شاه|ملکه|شاهزاده|لرد|سِر|پدر|بانو)\s+/u, '').trim();
            if (faStripped && faStripped !== nameFa) addKey(faStripped, info);
          }
          for (const alias of HAMLET_CHARACTER_ALIASES[name.toUpperCase()] || []) {
            addKey(alias, info);
          }
        });
      }
    }
    return map.size > 0 ? map : undefined;
  }, [book.pages]);
  const pageHeightsRef = useRef<Map<number, number>>(new Map());
  const activeCenter = mounted ? currentParagraph : 0;
  const windowStart = Math.max(0, activeCenter - (mounted ? WINDOW_BEFORE : 0));
  const windowEnd = Math.min(
    Math.max(0, book.pages.length - 1),
    activeCenter + (mounted ? WINDOW_AFTER : INITIAL_WINDOW_PAGES - 1),
  );

  // ---- Reading-position anchor (layout-change preservation) ----
  // Toggling subtitles / language / font reflows the column: the same
  // scrollTop then lands on different text, so the view "jumps". We
  // continuously record the first visible paragraph and its viewport offset,
  // and after any layout-affecting pref change restore that exact anchor.
  const anchorRef = useRef<{ idx: number; viewportOffset: number } | null>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const elTop = el.getBoundingClientRect().top;
      const nodes = paragraphRefs.current;
      const len = nodes.length;
      if (len <= 0) return;
      // O(log n) binary search instead of scanning hundreds of pages per frame.
      let lo = 0;
      let hi = len - 1;
      let ans = 0;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const n = nodes[mid];
        if (!n) {
          lo = mid + 1;
          continue;
        }
        if (n.getBoundingClientRect().top - elTop >= -10) {
          ans = mid;
          hi = mid - 1;
        } else {
          lo = mid + 1;
        }
      }
      const target = nodes[ans];
      if (target) {
        anchorRef.current = { idx: ans, viewportOffset: target.getBoundingClientRect().top - elTop };
      }
    };
    const onScroll = () => {
      if (!raf) raf = window.requestAnimationFrame(update);
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    update();
    return () => {
      el.removeEventListener('scroll', onScroll);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [scrollRef, paragraphRefs]);

  // Keep the viewport anchored on the same paragraph when the windowed page
  // range changes (pages mount/unmount with different heights than their
  // placeholders). Without this, scrolling could suddenly jump once a page
  // entered or left the mounted window.
  const prevWindowKeyRef = useRef(`${windowStart}:${windowEnd}`);
  useLayoutEffect(() => {
    const key = `${windowStart}:${windowEnd}`;
    if (prevWindowKeyRef.current === key) return;
    prevWindowKeyRef.current = key;
    const anchor = anchorRef.current;
    if (!anchor) return;
    // Programmatic jumps move `currentParagraph` far away from the old anchor;
    // never fight that jump by restoring the stale pre-jump position.
    if (Math.abs(anchor.idx - currentParagraph) > 2) return;
    const el = scrollRef.current;
    const node = paragraphRefs.current[anchor.idx];
    if (!el || !node) return;
    const elTop = el.getBoundingClientRect().top;
    const target = el.scrollTop + (node.getBoundingClientRect().top - elTop - anchor.viewportOffset);
    if (Math.abs(target - el.scrollTop) > 1) {
      el.scrollTop = Math.max(0, target);
    }
  }, [windowStart, windowEnd, currentParagraph, scrollRef, paragraphRefs]);

  const prevLayoutKey = useRef('');
  const layoutKey = [
    prefs.language,
    prefs.showSubtitles,
    prefs.translationMode,
    prefs.fontSize,
    prefs.fontFamily,
    prefs.lineHeight,
    prefs.letterSpacing,
    prefs.columnWidth,
    prefs.margin,
  ].join('|');
  useEffect(() => {
    const prevKey = prevLayoutKey.current;
    prevLayoutKey.current = layoutKey;
    if (!prevKey || prevKey === layoutKey) return;
    const anchor = anchorRef.current;
    if (!anchor) return;
    let attempts = 0;
    const tryRestore = () => {
      const el = scrollRef.current;
      const node = paragraphRefs.current[anchor.idx];
      if (el && node) {
        const elTop = el.getBoundingClientRect().top;
        const target =
          el.scrollTop + (node.getBoundingClientRect().top - elTop - anchor.viewportOffset);
        el.scrollTo({ top: Math.max(0, target), behavior: 'auto' });
      } else if (attempts++ < 10) {
        window.requestAnimationFrame(tryRestore);
      }
    };
    window.requestAnimationFrame(tryRestore);
  }, [layoutKey, scrollRef, paragraphRefs]);

  // Keyboard handler for the click-to-toggle-controls area. We still want
  // keyboard users to be able to toggle chrome with Enter / Space — but
  // only when the focus is on the container itself (not on a button or
  // link inside it, which would intercept the keypress). This mirrors the
  // mouse `onClick` behavior for parity.
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    // Skip if focus is on an interactive element inside the container.
    const target = e.target as HTMLElement;
    if (target.closest('button, a, input, textarea, select, [contenteditable="true"]')) {
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (isFocusMode) {
        setIsFocusMode(false);
        setShowControls(true);
      } else {
        setShowControls((v) => !v);
      }
    }
    // Escape exits focus mode (same as clicking empty area).
    if (e.key === 'Escape' && isFocusMode) {
      e.preventDefault();
      setIsFocusMode(false);
      setShowControls(true);
    }
  };

  // Stable handlers so React.memo() on ReaderBlocksView & ParagraphBlock is never defeated.
  const onBlockMouseUp = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      setTimeout(handleTextSelection, 20);
    },
    [handleTextSelection],
  );
  const onBlockTouchEnd = useCallback(() => {
    setTimeout(handleTextSelection, 60);
  }, [handleTextSelection]);

  return (
    <div
      className="relative h-full w-full overflow-hidden"
      onClick={(e) => {
        if (isEditing) return;
        // In focus mode: stay locked! Only the subtle top-right lock icon (or Esc) exits.
        if (isFocusMode) {
          return;
        }
        // Otherwise: toggle controls only when clicking empty area
        // (not during a text selection).
        const sel = window.getSelection()?.toString();
        if (!sel) {
          setShowControls((v) => !v);
          e.stopPropagation();
        }
      }}
      onKeyDown={isEditing ? undefined : onKeyDown}
    >
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className={
          admin?.embedded
            ? 'h-full w-full overflow-y-auto scroll-brand px-3 pb-24 pt-6 sm:px-4'
            : 'h-full w-full overflow-y-auto scroll-brand px-3 pb-40 pt-20 sm:px-4'
        }
        style={{
          WebkitOverflowScrolling: 'touch',
          fontFamily: fontFamilyCss,
        }}
      >
        {isEditing ? (
          <Suspense fallback={null}>
            <ReaderAdminEditor />
          </Suspense>
        ) : (
        <div
          className="mx-auto"
          role="article"
          aria-label={`متن کتاب ${book.title}${book.author ? ` از ${book.author}` : ''}`}
          style={{
            maxWidth: columnMaxWidth || '48rem',
            paddingLeft: marginStyle?.paddingX || '1.5rem',
            paddingRight: marginStyle?.paddingX || '1.5rem',
          }}
        >
          {book.pages.map((page, i) => {
            const isWindowed = i >= windowStart && i <= windowEnd;
            if (!isWindowed) {
              const cachedHeight = pageHeightsRef.current.get(i) ?? DEFAULT_PLACEHOLDER_HEIGHT;
              return (
                <div
                  key={`ph-${i}`}
                  data-paragraph-index={i}
                  ref={(el) => {
                    paragraphRefs.current[i] = el;
                  }}
                  aria-hidden="true"
                  className="scroll-mt-24"
                  style={{
                    minHeight: cachedHeight,
                  }}
                />
              );
            }
            if (page.isPlaceholder) {
              const cachedHeight = pageHeightsRef.current.get(i) ?? DEFAULT_PLACEHOLDER_HEIGHT;
              return (
                <div
                  key={`ld-${i}`}
                  data-paragraph-index={i}
                  ref={(el) => {
                    paragraphRefs.current[i] = el;
                  }}
                  aria-busy="true"
                  aria-label={`در حال بارگذاری صفحه ${page.pageNumber}`}
                  className="scroll-mt-24 py-6"
                  style={{
                    minHeight: cachedHeight,
                    paddingBottom: marginStyle.paragraphGap,
                  }}
                >
                  <div className="space-y-4">
                    <div className="h-4 w-11/12 rounded-full opacity-15" style={{ background: themeStyle.text }} />
                    <div className="h-4 w-full rounded-full opacity-12" style={{ background: themeStyle.text }} />
                    <div className="h-4 w-5/6 rounded-full opacity-15" style={{ background: themeStyle.text }} />
                    <div className="h-4 w-3/4 rounded-full opacity-10" style={{ background: themeStyle.accent }} />
                    <div className="pt-2 space-y-3" dir="rtl">
                      <div className="h-3.5 w-10/12 rounded-full opacity-12" style={{ background: themeStyle.text }} />
                      <div className="h-3.5 w-4/6 rounded-full opacity-10" style={{ background: themeStyle.text }} />
                    </div>
                  </div>
                </div>
              );
            }
            return (
              <div
                key={`pg-${i}`}
                data-paragraph-index={i}
                ref={(el) => {
                  if (el && el.offsetHeight > 40) {
                    pageHeightsRef.current.set(i, el.offsetHeight);
                  }
                  paragraphRefs.current[i] = el;
                }}
                className="group relative scroll-mt-24 cull-paragraph"
                style={{
                  paddingBottom: marginStyle.paragraphGap,
                }}
              >
                {page.meta?.blocks && page.meta.blocks.length > 0 ? (
                  <ReaderBlocksView
                    blocks={hydrateBlocksWithPageProse(
                      page.meta.blocks,
                      page.items[0]?.english,
                      page.items[0]?.farsi,
                    )}
                    prefs={prefs}
                    accent={themeStyle.accent}
                    chapterTitle={page.meta.chapterTitle}
                    pageIndex={i}
                    bookSlug={book.slug}
                    pageNumber={page.pageNumber}
                    priority={i === 0}
                    onMouseUp={onBlockMouseUp}
                    onTouchEnd={onBlockTouchEnd}
                    characterMap={characterMap}
                    authorPhotoUrl={book.authorPhotoUrl}
                  />
                ) : page.items.length === 0 ? (
                  <div
                    className="flex items-center justify-center py-6 text-xs opacity-50"
                    style={{ color: themeStyle.muted }}
                  >
                    <span>— صفحه {page.pageNumber} —</span>
                  </div>
                ) : (
                  page.items.map((item, j) => (
                    <div key={j} data-item-index={j}>
                      {item.meta?.blocks && item.meta.blocks.length > 0 ? (
                        <ReaderBlocksView
                          blocks={hydrateBlocksWithPageProse(
                            item.meta.blocks,
                            item.english,
                            item.farsi,
                          )}
                          prefs={prefs}
                          accent={themeStyle.accent}
                          chapterTitle={item.meta.chapterTitle}
                          pageIndex={i}
                          bookSlug={book.slug}
                          pageNumber={page.pageNumber}
                          priority={i === 0 && j === 0}
                          onMouseUp={onBlockMouseUp}
                          onTouchEnd={onBlockTouchEnd}
                          characterMap={characterMap}
                          authorPhotoUrl={book.authorPhotoUrl}
                        />
                      ) : (
                        <ParagraphBlock
                          key={j}
                          item={item.a || !page.meta?.a ? item : { ...item, a: page.meta.a }}
                          prefs={prefs}
                          accent={themeStyle.accent}
                          pageIndex={i}
                          pId={`p_${i}_${j}`}
                          onMouseUp={onBlockMouseUp}
                          onTouchEnd={onBlockTouchEnd}
                          characterMap={characterMap}
                          authorPhotoUrl={book.authorPhotoUrl}
                        />
                      )}
                    </div>
                  ))
                )}
              </div>
            );
          })}

          {/* End-of-book marker. The "بازگشت به ابتدا" button is a
              real button so it works with Enter/Space. */}
          <div
            className="mb-8 mt-12 flex flex-col items-center gap-3 text-center opacity-70 motion-safe:transition-opacity motion-safe:duration-200"
            role="status"
            aria-label="پایان کتاب"
          >
            <Sparkles aria-hidden="true" className="h-7 w-7" style={{ color: themeStyle.accent }} />
            <p className="text-sm font-medium">پایان کتاب</p>
            <button
              type="button"
              onClick={() => scrollToParagraph(0)}
              aria-label="بازگشت به ابتدای کتاب"
              className="rounded-full border px-4 py-1.5 text-xs transition-opacity hover:opacity-80"
              style={{
                borderColor: themeStyle.border,
                background: themeStyle.accent + '12',
              }}
            >
              بازگشت به ابتدا
            </button>
          </div>
        </div>
        )}
      </div>
    </div>
  );
});
