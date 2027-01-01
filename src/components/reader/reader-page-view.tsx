'use client';

import { cn } from '@/lib/utils';
import type { BilingualItem, InlineRun, ReadingPreferences } from '@/lib/reader/types';
import type { HighlightOverlayItem } from '@/lib/reader/highlight-engine';
import { useOptionalReaderHighlightBridge } from '@/components/reader/reader-context';
import { TextWithHighlights } from '@/components/reader/text-with-highlights';
import { useTTSWordSync } from '@/hooks/tts-provider';
import { alignBilingualSentences, type MatchedSentencePair } from '@/lib/reader/sentence-aligner';
import { detectBlockPrefix, getHighlightBg, parseInlineTokens } from '@/lib/reader/rich-inline-format';
import { splitDialogueSpeaker } from '@/lib/reader/tts-navigation';
import { lookupCharacter, lookupCharacters, splitCharacterLabel } from '@/lib/reader/characters';
import type { CharacterInfo } from '@/lib/reader/characters';
import { computeFarsiNoteSpans, type NoteFootnoteInfo } from '@/lib/reader/note-anchors';
import {
  findInlineStageDirectionSpans,
  isStageDirectionBlock,
} from '@/lib/reader/narrator';
import { Fragment, memo, useMemo } from 'react';
import { Image as ImageIcon } from 'lucide-react';
import { useSavedVocabWords } from '@/components/reader/use-saved-vocab-words';

interface ParagraphBlockProps {
  item: BilingualItem;
  prefs: ReadingPreferences;
  accent: string;
  pageIndex?: number;
  blockId?: string;
  pId?: string;
  onMouseUp?: (e: React.MouseEvent) => void;
  onTouchEnd?: (e: React.TouchEvent) => void;
  characterMap?: Map<string, CharacterInfo>;
  onCharacterClick?: (info: CharacterInfo, anchorEl?: HTMLElement | null) => void;
  onFootnoteClick?: (refId: string, anchorEl?: HTMLElement | null) => void;
  runsEn?: InlineRun[];
  noteImageRefs?: Set<string>;
  noteFootnotes?: Map<string, NoteFootnoteInfo>;
  authorPhotoUrl?: string;
  compactBottom?: boolean;
}

interface ParagraphGroup {
  pIdx: number;
  pairs: MatchedSentencePair[];
}

/**
 * Counts words that contain at least one alphanumeric character (Unicode letter or number).
 * TTS engines (like Edge TTS) only emit WordBoundary events for actual spoken words,
 * skipping standalone punctuation like "-", "—", "...", etc.
 */
export function countSpokenWords(text: string | null | undefined): number {
  if (!text) return 0;
  const normalized = text.replace(/[—–]/g, ' ');
  return normalized.split(/\s+/).filter((tok) => /[\p{L}\p{N}]/u.test(tok)).length;
}

/**
 * Checks if a token contains spoken alphanumeric characters.
 */
export function isSpokenWord(token: string): boolean {
  return /[\p{L}\p{N}]/u.test(token);
}

/**
 * Calculates the exact 0-based word index inside `primary` that corresponds to
 * the TTS engine's `activeWordIndex` (which is 0-based relative to `ttsText`).
 * Returns -1 if this paragraph is not currently speaking.
 */
export function getActiveWordInParagraph(
  primary: string,
  ttsText: string | null | undefined,
  activeWordIndex: number,
): number {
  if (activeWordIndex < 0 || !ttsText || !primary) return -1;
  const pClean = primary.trim();
  const tClean = ttsText.trim();
  if (!pClean || !tClean) return -1;

  // Case 1: Exact match
  if (pClean === tClean) {
    const pWordsCount = countSpokenWords(pClean);
    return activeWordIndex < pWordsCount ? activeWordIndex : -1;
  }

  const normT = tClean.replace(/\s+/g, ' ');
  const ttsWordsCount = countSpokenWords(tClean);
  const findWholePhraseIndex = (haystack: string, needle: string): number => {
    const rawIdx = haystack.indexOf(needle);
    if (rawIdx === -1) return -1;
    // For short selections (1–2 words), require word boundaries so "step" never matches "steps" or "doorstep".
    if (ttsWordsCount <= 2) {
      const esc = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const m = new RegExp(`(?:^|[^\\p{L}\\p{N}])(${esc})(?=$|[^\\p{L}\\p{N}])`, 'u').exec(
        haystack,
      );
      if (!m) return -1;
      return m.index + m[0].indexOf(m[1]);
    }
    return rawIdx;
  };

  const findInParagraph = (paragraph: string): number => {
    const pWordsTotal = countSpokenWords(paragraph);

    // Case 2: Selected text inside this paragraph (e.g. user selected a sentence or phrase)
    const charIdx2 = findWholePhraseIndex(paragraph, tClean);
    if (charIdx2 !== -1) {
      const wordsBefore = countSpokenWords(paragraph.slice(0, charIdx2));
      const wordIdx = wordsBefore + activeWordIndex;
      if (activeWordIndex < ttsWordsCount + 3 && wordIdx < pWordsTotal) {
        return wordIdx;
      }
      return -1;
    }

    // Case 3: Normalized whitespace match for selection inside paragraph
    const normP = paragraph.replace(/\s+/g, ' ');
    const charIdx3 = findWholePhraseIndex(normP, normT);
    if (charIdx3 !== -1) {
      const wordsBefore = countSpokenWords(normP.slice(0, charIdx3));
      const normTWordsCount = countSpokenWords(normT);
      const pWordsCount = countSpokenWords(normP);
      const wordIdx = wordsBefore + activeWordIndex;
      if (activeWordIndex < normTWordsCount + 3 && wordIdx < pWordsCount) {
        return wordIdx;
      }
      return -1;
    }

    // Case 4: Multi-paragraph or full-page TTS playback (ttsText contains this paragraph)
    if (normT.includes(normP) || tClean.includes(paragraph)) {
      const fullText = normT.includes(normP) ? normT : tClean;
      const targetP = normT.includes(normP) ? normP : paragraph;
      const pWordsCount = countSpokenWords(targetP);
      if (pWordsCount >= 3) {
        const charIdx = fullText.indexOf(targetP);
        const textBefore = fullText.slice(0, charIdx);
        const wordsBefore = textBefore.trim() ? countSpokenWords(textBefore) : 0;

        const relativeWord = activeWordIndex - wordsBefore;
        if (relativeWord >= 0 && relativeWord < pWordsCount) {
          return relativeWord;
        }
        return -1;
      }
      // Allow 1–2 word headings/lines when they appear on their own line in full-page TTS
      if (pWordsCount >= 1) {
        const esc = paragraph.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const lineMatch = new RegExp(`(?:^|\\n)\\s*(${esc})\\s*(?:$|\\n)`).exec(tClean);
        if (lineMatch) {
          const lineIdx = lineMatch.index + lineMatch[0].indexOf(lineMatch[1]);
          const textBefore = tClean.slice(0, lineIdx);
          const wordsBefore = textBefore.trim() ? countSpokenWords(textBefore) : 0;
          const relativeWord = activeWordIndex - wordsBefore;
          if (relativeWord >= 0 && relativeWord < pWordsCount) {
            return relativeWord;
          }
        }
      }
    }

    // Case 5: Chunk split mid-paragraph — match prefix/suffix overlap (>= 18 chars & >= 3 words)
    // so word highlighting never stops after a heading or long paragraph splits across chunks!
    const minOverlap = 18;
    const normPWords = countSpokenWords(normP);
    if (normP.length >= minOverlap && normT.length >= minOverlap && normPWords >= 3) {
      // 5a: End of `normT` matches the start of `normP` (paragraph continues into next chunk)
      const maxCheckStart = Math.min(normP.length, normT.length);
      for (let len = maxCheckStart; len >= minOverlap; len--) {
        if (normT.endsWith(normP.slice(0, len))) {
          const prefixWords = countSpokenWords(normP.slice(0, len));
          if (prefixWords >= 3) {
            const textBefore = normT.slice(0, normT.length - len);
            const wordsBefore = textBefore.trim() ? countSpokenWords(textBefore) : 0;
            const relativeWord = activeWordIndex - wordsBefore;
            if (relativeWord >= 0 && relativeWord < normPWords) {
              return relativeWord;
            }
            return -1;
          }
          break;
        }
      }

      // 5b: Start of `normT` matches the end of `normP` (chunk started mid-paragraph)
      for (let len = maxCheckStart; len >= minOverlap; len--) {
        if (normT.startsWith(normP.slice(normP.length - len))) {
          const suffixWords = countSpokenWords(normP.slice(normP.length - len));
          if (suffixWords >= 3 && activeWordIndex < suffixWords) {
            const skippedWords = countSpokenWords(normP.slice(0, normP.length - len));
            const wordIdx = skippedWords + activeWordIndex;
            if (wordIdx < normPWords) return wordIdx;
          }
          break;
        }
      }
    }

    return -1;
  };

  const direct = findInParagraph(pClean);
  if (direct !== -1) return direct;

  // Dialogue blocks: TTS skips the leading ALL-CAPS speaker tag (e.g. `FRANCISCO`),
  // so match the spoken remainder and offset the word index back to the displayed text.
  const split = splitDialogueSpeaker(pClean);
  if (split) {
    const speakerWords = countSpokenWords(pClean.slice(0, pClean.length - split.spoken.length));
    const stripped = findInParagraph(split.spoken);
    if (stripped !== -1) return speakerWords + stripped;
  }

  return -1;
}

/**
 * Renders a single bilingual paragraph (heading or body text) with smart
 * sentence-by-sentence matching ("مچ شدن جملات در هر نقطه").
 *
 * Each sentence is wrapped in a span carrying its matched pair id. Hovering a
 * sentence highlights it AND its counterpart in the other language, in both
 * directions (EN→FA and FA→EN), via shared hover state within the block.
 *
 * Real Word Sync: When TTS is reading this paragraph, the exact word actively
 * being spoken is highlighted in real-time with an accent glow and underline.
 */
export const ParagraphBlock = memo(function ParagraphBlock({
  item,
  prefs,
  accent,
  pageIndex,
  blockId,
  pId,
  onMouseUp,
  onTouchEnd,
  characterMap,
  onCharacterClick,
  onFootnoteClick,
  runsEn,
  noteImageRefs,
  noteFootnotes,
  compactBottom = false,
}: ParagraphBlockProps) {
  const primaryLang = prefs.language;
  const secondaryLang = primaryLang === 'english' ? 'farsi' : 'english';
  const primary = (primaryLang === 'english' ? item.english : item.farsi) || '';
  const secondary = (secondaryLang === 'english' ? item.english : item.farsi) || '';
  const isHeading = item.type === 'heading';
  const primaryDir = primaryLang === 'english' ? 'ltr' : 'rtl';
  const secondaryDir = secondaryLang === 'english' ? 'ltr' : 'rtl';
  const effectivePid = pId ?? blockId ?? (pageIndex !== undefined ? `p_${pageIndex}_0` : undefined);
  const alignmentJson = useMemo(
    () => (item.a && item.a.length > 0 ? JSON.stringify(item.a) : undefined),
    [item.a],
  );

  const highlightBridge = useOptionalReaderHighlightBridge();
  const tts = useTTSWordSync();
  const { savedWords, justAddedWord } = useSavedVocabWords();

  const isAudioFa = useMemo(() => {
    return /[\u0600-\u06FF]/.test(tts.currentText || '');
  }, [tts.currentText]);

  const isSpeakingPrimary = primaryLang === 'english' ? !isAudioFa : isAudioFa;

  const sentencePairs = useMemo<MatchedSentencePair[]>(() => {
    if (isHeading) {
      return [{ id: 'heading-0', primary, secondary, paragraphIndex: 0 }];
    }
    if (!primary.trim() && !secondary.trim()) return [];
    const aligned = alignBilingualSentences(primary, secondary, primaryLang);
    return aligned.length > 0 ? aligned : [{ id: 'pair-0', primary, secondary }];
  }, [primary, secondary, isHeading, primaryLang]);

  // Group aligned sentence pairs back into visual paragraphs so the layout
  // stays identical to the old paragraph-based rendering.
  const paragraphGroups = useMemo<ParagraphGroup[]>(() => {
    const groups: ParagraphGroup[] = [];
    for (const pair of sentencePairs) {
      const pIdx = pair.paragraphIndex ?? 0;
      const last = groups[groups.length - 1];
      if (last && last.pIdx === pIdx) {
        last.pairs.push(pair);
      } else {
        groups.push({ pIdx, pairs: [pair] });
      }
    }
    return groups;
  }, [sentencePairs]);

  // Cumulative primary-word offset per pair, so TTS word indices stay in sync
  const wordOffsets = useMemo(() => {
    const map = new Map<string, number>();
    let running = 0;
    for (const pair of sentencePairs) {
      map.set(pair.id, running);
      const text = isSpeakingPrimary ? pair.primary : pair.secondary;
      running += countSpokenWords(text);
    }
    return map;
  }, [sentencePairs, isSpeakingPrimary]);

  // Match TTS reading position accurately within this paragraph
  const targetWordInParagraph = useMemo(() => {
    if (!tts.isPlaying && !tts.isPaused) return -1;
    if (!tts.currentText) return -1;

    // 1. Page scoping: If playback was started on a specific page, NEVER highlight other pages!
    if (
      tts.activeContext?.pageIndex !== undefined &&
      pageIndex !== undefined &&
      tts.activeContext.pageIndex !== pageIndex
    ) {
      return -1;
    }

    // 1b. Block scoping: If playback was started on a specific block inside a multi-block page,
    // NEVER highlight sibling paragraphs that happen to share the same pageIndex or words (e.g. "step").
    if (tts.activeContext?.blockId && blockId && tts.activeContext.blockId !== blockId) {
      return -1;
    }

    // 2. Sentence pair scoping: If playback was triggered on a specific sentence pair,
    // verify this paragraph contains that pair before highlighting
    if (tts.activeContext?.pairId) {
      const hasPair = sentencePairs.some((p) => p.id === tts.activeContext?.pairId);
      if (!hasPair) return -1;
    }

    // 3. Robust full paragraph text matching (handles 1 word, phrases, and multi-sentence selections)
    const activeText = isSpeakingPrimary ? primary : secondary;
    return getActiveWordInParagraph(activeText, tts.currentText, tts.activeWordIndex);
  }, [
    tts.isPlaying,
    tts.isPaused,
    tts.currentText,
    tts.activeWordIndex,
    tts.activeContext,
    pageIndex,
    blockId,
    isSpeakingPrimary,
    primary,
    secondary,
    sentencePairs,
  ]);

  // Build exact UTF-16 overlays for saved highlights + Live Preview on both EN and FA
  const { enOverlays, faOverlays } = useMemo<{
    enOverlays: HighlightOverlayItem[];
    faOverlays: HighlightOverlayItem[];
  }>(() => {
    const enList: HighlightOverlayItem[] = [];
    const faList: HighlightOverlayItem[] = [];
    if (!effectivePid || !highlightBridge) return { enOverlays: enList, faOverlays: faList };

    for (const hl of highlightBridge.highlights) {
      if (hl.enSpans) {
        for (const sp of hl.enSpans) {
          if (sp.pId === effectivePid) {
            enList.push({ id: hl.id, start: sp.start, end: sp.end, color: hl.color });
          }
        }
      }
      if (hl.faSpans) {
        for (const sp of hl.faSpans) {
          if (sp.pId === effectivePid) {
            faList.push({ id: hl.id, start: sp.start, end: sp.end, color: hl.color });
          }
        }
      }
    }

    const draft = highlightBridge.draftSelection;
    if (draft && draft.pIds.includes(effectivePid)) {
      // Show dashed Live Preview on the counterpart language before saving!
      if (draft.sourceLang === 'en') {
        for (const sp of draft.faSpans) {
          if (sp.pId === effectivePid) {
            faList.push({
              id: '__draft__',
              start: sp.start,
              end: sp.end,
              color: 'gold',
              isPreview: true,
              priority: 10,
            });
          }
        }
      } else {
        for (const sp of draft.enSpans) {
          if (sp.pId === effectivePid) {
            enList.push({
              id: '__draft__',
              start: sp.start,
              end: sp.end,
              color: 'gold',
              isPreview: true,
              priority: 10,
            });
          }
        }
      }
    }

    return { enOverlays: enList, faOverlays: faList };
  }, [effectivePid, highlightBridge]);

  const usePhraseEngine =
    !isHeading &&
    prefs.translationMode === 'paragraph' &&
    paragraphGroups.length === 1 &&
    targetWordInParagraph < 0 &&
    Boolean(effectivePid);

  const primaryOverlays = primaryLang === 'english' ? enOverlays : faOverlays;
  const secondaryOverlays = secondaryLang === 'english' ? enOverlays : faOverlays;
  const primaryLangAttr: 'en' | 'fa' = primaryLang === 'english' ? 'en' : 'fa';
  const secondaryLangAttr: 'en' | 'fa' = secondaryLang === 'english' ? 'en' : 'fa';

  const handleClickQuote = (_id: string) => {
    // Clicking an existing highlight keeps normal text selection behavior
    // instead of popping open the Highlights panel unexpectedly.
    void _id;
  };

  const annotateSavedVocab = (text: string, keyPrefix: string) => {
    if (!text || savedWords.size === 0) return text;
    const parts = text.split(/([A-Za-z][A-Za-z'-]*)/g);
    let hasMatch = false;
    const rendered = parts.map((part, i) => {
      if (!part) return null;
      if (/^[A-Za-z][A-Za-z'-]*$/.test(part)) {
        const lower = part.toLowerCase();
        if (savedWords.has(lower)) {
          hasMatch = true;
          const isNew = justAddedWord === lower;
          return (
            <span
              key={`${keyPrefix}-v-${i}`}
              className={cn('bookzi-vocab-saved-word', isNew && 'bookzi-vocab-saved-word--animate')}
            >
              {part}
            </span>
          );
        }
      }
      return part;
    });
    return hasMatch ? rendered : text;
  };

  const isNarratorBlock =
    item.role === 'narrator' || isStageDirectionBlock(item.english, item.farsi);

  // Inline footnote anchors live in runsEn as `noteRef` runs. The visible text
  // still contains the plain phrase (e.g. "unfold yourself"), so compute the
  // exact character spans from the runs and attach note buttons only at those
  // exact offsets (never by global phrase matching, which would over-link
  // common words like "a" or "his").
  const noteSpans = useMemo(() => {
    const spans: Array<{ start: number; end: number; refId: string }> = [];
    if (!runsEn?.length) return spans;
    const en = item.english || '';
    let cursor = 0;
    for (const r of runsEn) {
      if (!r.text) continue;
      let idx = en.indexOf(r.text, cursor);
      if (idx === -1) idx = en.indexOf(r.text);
      if (idx === -1) continue;
      if (r.type === 'noteRef' && r.refId) {
        spans.push({ start: idx, end: idx + r.text.length, refId: r.refId });
      }
      cursor = idx + r.text.length;
    }
    return spans;
  }, [runsEn, item.english]);

  // Farsi-side note anchors: map each English `noteRef` to its corresponding
  // Persian words so note links and image icons also appear on the Farsi text.
  const faNoteSpans = useMemo(
    () => computeFarsiNoteSpans(item.farsi || '', runsEn, noteFootnotes),
    [item.farsi, runsEn, noteFootnotes],
  );

  // Character offsets of each sentence pair inside both `item.english` and
  // `item.farsi` so sentence rendering knows which note spans it covers.
  const { pairEnOffsets, pairFaOffsets } = useMemo(() => {
    const enMap = new Map<string, number>();
    const faMap = new Map<string, number>();
    if (noteSpans.length === 0 && faNoteSpans.length === 0) {
      return { pairEnOffsets: enMap, pairFaOffsets: faMap };
    }
    const en = item.english || '';
    const fa = item.farsi || '';
    let enCursor = 0;
    let faCursor = 0;
    for (const pair of sentencePairs) {
      const enText = primaryLang === 'english' ? pair.primary : pair.secondary;
      const faText = primaryLang === 'farsi' ? pair.primary : pair.secondary;
      if (enText) {
        let idx = en.indexOf(enText, enCursor);
        if (idx === -1) idx = en.indexOf(enText);
        if (idx !== -1) {
          enMap.set(pair.id, idx);
          enCursor = idx + enText.length;
        }
      }
      if (faText) {
        let idx = fa.indexOf(faText, faCursor);
        if (idx === -1) idx = fa.indexOf(faText);
        if (idx !== -1) {
          faMap.set(pair.id, idx);
          faCursor = idx + faText.length;
        }
      }
    }
    return { pairEnOffsets: enMap, pairFaOffsets: faMap };
  }, [noteSpans, faNoteSpans, sentencePairs, primaryLang, item.english, item.farsi]);

  const renderEnglishWithNotes = (
    text: string,
    keyPrefix: string,
    noteOffset?: number,
  ): React.ReactNode => {
    if (!onFootnoteClick || noteSpans.length === 0 || noteOffset === undefined) {
      return annotateSavedVocab(text, keyPrefix);
    }
    const start = noteOffset;
    const end = start + text.length;
    const spans = noteSpans.filter((sp) => sp.start >= start && sp.end <= end);
    if (spans.length === 0) return annotateSavedVocab(text, keyPrefix);
    const nodes: React.ReactNode[] = [];
    let cur = 0;
    for (const sp of spans) {
      const ls = sp.start - start;
      const le = sp.end - start;
      if (ls < cur) continue;
      if (ls > cur) {
        nodes.push(
          <Fragment key={`${keyPrefix}-t-${ls}`}>
            {annotateSavedVocab(text.slice(cur, ls), `${keyPrefix}-t${ls}`)}
          </Fragment>,
        );
      }
      const part = text.slice(ls, le);
      nodes.push(
        <button
          key={`${keyPrefix}-n-${ls}`}
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onFootnoteClick(sp.refId, e.currentTarget);
          }}
          className="inline cursor-pointer rounded-sm border-b border-dotted px-0.5 text-inherit transition-colors hover:opacity-85"
          style={{ borderColor: accent + 'aa', background: accent + '12' }}
          aria-label={`یادداشت برای ${part}`}
          title="نمایش یادداشت و توضیح"
        >
          {annotateSavedVocab(part, `${keyPrefix}-n${ls}`)}
          {noteImageRefs?.has(sp.refId) ? (
            <ImageIcon
              className="ms-0.5 inline-block h-3 w-3 align-[-2px] opacity-75"
              aria-hidden="true"
            />
          ) : null}
        </button>,
      );
      cur = le;
    }
    if (cur < text.length) {
      nodes.push(
        <Fragment key={`${keyPrefix}-t-${cur}`}>
          {annotateSavedVocab(text.slice(cur), `${keyPrefix}-t${cur}`)}
        </Fragment>,
      );
    }
    return nodes.length > 0 ? nodes : annotateSavedVocab(text, keyPrefix);
  };

  const renderFarsiWithNotes = (
    text: string,
    keyPrefix: string,
    faOffset?: number,
  ): React.ReactNode => {
    if (!onFootnoteClick || faNoteSpans.length === 0 || faOffset === undefined) {
      return text;
    }
    const start = faOffset;
    const end = start + text.length;
    // Render each note only in the sentence where its anchor starts, so a
    // fallback span covering multiple sentences never produces duplicate buttons.
    const spans = faNoteSpans
      .filter((sp) => sp.start >= start && sp.start < end && sp.end > start)
      .map((sp) => ({
        ...sp,
        end: Math.min(sp.end, end),
      }))
      .filter((sp) => sp.end > sp.start)
      .sort((a, b) => a.start - b.start);
    if (spans.length === 0) return text;
    const nodes: React.ReactNode[] = [];
    let cur = 0;
    for (const sp of spans) {
      const ls = sp.start - start;
      const le = sp.end - start;
      if (ls < cur) continue;
      if (ls > cur) {
        nodes.push(<Fragment key={`${keyPrefix}-t-${ls}`}>{text.slice(cur, ls)}</Fragment>);
      }
      const part = text.slice(ls, le);
      nodes.push(
        <button
          key={`${keyPrefix}-n-${ls}`}
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onFootnoteClick(sp.refId, e.currentTarget);
          }}
          className="inline cursor-pointer rounded-sm border-b border-dotted px-0.5 text-inherit transition-colors hover:opacity-85"
          style={{ borderColor: accent + 'aa', background: accent + '12' }}
          aria-label={`یادداشت برای ${part}`}
          title="نمایش یادداشت و توضیح"
          dir="rtl"
        >
          {part}
          {noteImageRefs?.has(sp.refId) ? (
            <ImageIcon
              className="ms-0.5 inline-block h-3 w-3 align-[-2px] opacity-75"
              aria-hidden="true"
            />
          ) : null}
        </button>,
      );
      cur = le;
    }
    if (cur < text.length) {
      nodes.push(<Fragment key={`${keyPrefix}-t-${cur}`}>{text.slice(cur)}</Fragment>);
    }
    return nodes.length > 0 ? nodes : text;
  };

  const renderSpeakerPrefix = (raw: string, isEnglishSide: boolean) => {
    if (!characterMap || !onCharacterClick || !raw) return null;
    const trimmed = raw.trimStart();
    if (isEnglishSide) {
      // Speaker name (optionally joint: A/B) + optional short stage direction ("aside to X", "to X", "sings").
      const m =
        /^([A-Z][A-Z0-9\s’'/&-]{1,44}?)(\s*,\s*(?:aside(?:\s+to\s+[A-Z][A-Za-z]+)?|to\s+[A-Z][A-Za-z]+|sings|reading|within|solus|and\s+[A-Z][A-Za-z]+))?(?::|\s+(?=[A-Z“"'(\[])|$)/.exec(
          trimmed,
        );
      if (!m) return null;
      const rawSpeaker = m[1].trim();
      const stageAside = m[2] || '';
      const infos = lookupCharacters(rawSpeaker, characterMap);
      if (infos.length === 0) return null;
      const consumed = m[1].length + stageAside.length;
      const rest = trimmed.slice(consumed).replace(/^\s*:?\s*/, ' ');
      return { infos, label: rawSpeaker, stageAside, rest };
    }
    const faMatch = /^([\u0600-\u06FF\u200c\s/]{2,40})([،,]\s*[^:]{1,40})?:\s*(.*)$/.exec(trimmed);
    if (!faMatch) return null;
    const rawSpeaker = faMatch[1].trim();
    const stageAside = faMatch[2] || '';
    const infos = lookupCharacters(rawSpeaker, characterMap);
    if (infos.length === 0) return null;
    const rest = faMatch[3] ? ` ${faMatch[3]}` : '';
    return { infos, label: rawSpeaker, stageAside, rest };
  };

  const renderFormattedText = (
    raw: string,
    isEnglishSide = false,
    noteOffset?: number,
    faOffset?: number,
  ): React.ReactNode => {
    if (isNarratorBlock) {
      return (
        <span data-narrator="true" className="italic opacity-80">
          {isEnglishSide
            ? renderEnglishWithNotes(raw, 'narr', noteOffset)
            : renderFarsiWithNotes(raw, 'narr', faOffset)}
        </span>
      );
    }

    const speakerSplit = renderSpeakerPrefix(raw, isEnglishSide);
    if (speakerSplit) {
      const { label, stageAside, rest } = speakerSplit;
      const segments = splitCharacterLabel(label, characterMap);
      const characterSegments = segments.filter((s) => s.info);
      const multi = characterSegments.length > 1;
      return (
        <>
          <strong className="font-bold">
            {multi && prefs.showCharacterAvatars !== false ? (
              <span className="me-2 inline-flex items-center align-middle">
                {characterSegments.map((seg, i) => {
                  const info = seg.info;
                  if (!info?.avatarUrl) return null;
                  return (
                    <span
                      key={`av-${i}`}
                      role="button"
                      tabIndex={0}
                      onPointerDown={(e) => e.stopPropagation()}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onCharacterClick?.(info, e.currentTarget);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onCharacterClick?.(info, e.currentTarget);
                        }
                      }}
                      className="relative inline-flex cursor-pointer rounded-full border border-current/25 shadow-sm transition-opacity hover:opacity-80"
                      style={{
                        marginInlineStart: i === 0 ? undefined : '-0.55rem',
                        zIndex: i,
                      }}
                      aria-label={`معرفی شخصیت ${isEnglishSide ? info.name : info.nameFa || info.name}`}
                    >
                      <img
                        src={info.avatarUrl}
                        alt={info.name}
                        width={36}
                        height={36}
                        className="h-9 w-9 shrink-0 rounded-full object-cover"
                      />
                    </span>
                  );
                })}
              </span>
            ) : null}
            {segments.map((seg, si) => {
              const info = seg.info;
              if (!info) {
                return <Fragment key={si}>{seg.text}</Fragment>;
              }
              return (
                <span
                  key={si}
                  role="button"
                  tabIndex={0}
                  onPointerDown={(e) => e.stopPropagation()}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onCharacterClick?.(info, e.currentTarget);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onCharacterClick?.(info, e.currentTarget);
                    }
                  }}
                  className="inline-flex cursor-pointer items-center align-middle font-bold transition-opacity hover:opacity-75"
                  aria-label={`معرفی شخصیت ${isEnglishSide ? info.name : info.nameFa || info.name}`}
                >
                  {!multi && prefs.showCharacterAvatars !== false && info.avatarUrl ? (
                    <img
                      src={info.avatarUrl}
                      alt={info.name}
                      width={48}
                      height={48}
                      className="me-2.5 inline-block h-12 w-12 shrink-0 rounded-full border border-current/25 object-cover align-middle shadow-sm"
                    />
                  ) : null}
                  <span>{seg.text}</span>
                </span>
              );
            })}
            {stageAside ? (
              (() => {
                // Only plain "to X" stage directions (e.g. "MARCELLUS, to Horatio")
                // get a clickable character avatar. "aside to X" stays narrator text.
                const targetMatch = /^(\s*,?\s*to\s+)([A-Z][A-Za-z]+)([\s\S]*)$/.exec(
                  stageAside,
                );
                const targetInfo = targetMatch
                  ? lookupCharacter(targetMatch[2], characterMap)
                  : undefined;
                if (targetMatch && targetInfo) {
                  const restAside = targetMatch[3] || '';
                  return (
                    <>
                      <span className="font-normal">{targetMatch[1]}</span>
                      <span
                        role="button"
                        tabIndex={0}
                        onPointerDown={(e) => e.stopPropagation()}
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          onCharacterClick?.(targetInfo, e.currentTarget);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onCharacterClick?.(targetInfo, e.currentTarget);
                          }
                        }}
                        className="inline-flex cursor-pointer items-center align-middle font-bold transition-opacity hover:opacity-75"
                        aria-label={`معرفی شخصیت ${targetInfo.name}`}
                      >
                        {prefs.showCharacterAvatars !== false && targetInfo.avatarUrl ? (
                          <img
                            src={targetInfo.avatarUrl}
                            alt={targetInfo.name}
                            width={36}
                            height={36}
                            className="me-1.5 inline-block h-9 w-9 shrink-0 rounded-full border border-current/25 object-cover align-middle shadow-sm"
                          />
                        ) : null}
                        <span>{targetMatch[2]}</span>
                      </span>
                      {restAside ? <span className="font-normal italic opacity-85">{restAside}</span> : null}
                    </>
                  );
                }
                return <span className="font-normal italic opacity-85">{stageAside}</span>;
              })()
            ) : null}:
          </strong>
          {renderFormattedText(
            rest,
            isEnglishSide,
            noteOffset !== undefined
              ? noteOffset +
                  Math.max(0, raw.indexOf(rest.trimStart())) -
                  (rest.length - rest.trimStart().length)
              : undefined,
            faOffset !== undefined
              ? faOffset +
                  Math.max(0, raw.indexOf(rest.trimStart())) -
                  (rest.length - rest.trimStart().length)
              : undefined,
          )}
        </>
      );
    }

    const cleaned = raw.replace(/^(#{1,3}|>)\s+/gm, '');
    if (!cleaned || (!cleaned.includes('*') && !cleaned.includes('==') && !cleaned.includes('[['))) {
      const baseOff = isEnglishSide ? noteOffset : faOffset;
      const cleanedStart = raw === cleaned ? 0 : Math.max(0, raw.indexOf(cleaned));
      const renderPlain = (t: string, kp: string, off?: number) =>
        isEnglishSide
          ? renderEnglishWithNotes(t, kp, off)
          : renderFarsiWithNotes(t, kp, off);
      const stageSpans = findInlineStageDirectionSpans(
        cleaned,
        isEnglishSide ? 'en' : 'fa',
      );
      if (stageSpans.length > 0) {
        const parts: React.ReactNode[] = [];
        let cur = 0;
        stageSpans.forEach((sp, si) => {
          const s = Math.max(0, sp.start);
          const e = Math.min(cleaned.length, sp.end);
          if (e <= cur || s < cur) return;
          if (s > cur) {
            parts.push(
              <Fragment key={`ns-pre-${si}`}>
                {renderPlain(
                  cleaned.slice(cur, s),
                  `ns-pre-${si}`,
                  baseOff !== undefined ? baseOff + cleanedStart + cur : undefined,
                )}
              </Fragment>,
            );
          }
          parts.push(
            <span key={`ns-narr-${si}`} data-narrator="true" className="italic opacity-80">
              {cleaned.slice(s, e)}
            </span>,
          );
          cur = e;
        });
        if (cur < cleaned.length) {
          parts.push(
            <Fragment key="ns-post">
              {renderPlain(
                cleaned.slice(cur),
                'ns-post',
                baseOff !== undefined ? baseOff + cleanedStart + cur : undefined,
              )}
            </Fragment>,
          );
        }
        return <>{parts}</>;
      }
      return renderPlain(
        cleaned,
        'plain',
        baseOff !== undefined ? baseOff + cleanedStart : undefined,
      );
    }
    const nodes = parseInlineTokens(cleaned);
    if (nodes.length === 1 && nodes[0].type === 'text') {
      return isEnglishSide
        ? renderEnglishWithNotes(cleaned, 'txt', noteOffset)
        : renderFarsiWithNotes(cleaned, 'txt', faOffset);
    }
    return nodes.map((node, idx) => {
      switch (node.type) {
        case 'bold':
          return <strong key={idx}>{isEnglishSide ? annotateSavedVocab(node.value, `b-${idx}`) : node.value}</strong>;
        case 'italic':
          return <em key={idx}>{isEnglishSide ? annotateSavedVocab(node.value, `i-${idx}`) : node.value}</em>;
        case 'highlight':
          return (
            <mark
              key={idx}
              data-bz-fmt="highlight"
              data-bz-hl-color={node.color}
              className="rounded px-1 py-0.5 text-inherit"
              style={{ background: getHighlightBg(node.color) }}
            >
              {isEnglishSide ? annotateSavedVocab(node.value, `hl-${idx}`) : node.value}
            </mark>
          );
        case 'vocab':
          return (
            <span
              key={idx}
              data-bz-vocab="true"
              className="bookzi-vocab-saved-word font-semibold"
              style={{
                borderBottomColor: accent,
                color: accent,
              }}
            >
              {node.value}
            </span>
          );
        default:
          return isEnglishSide
            ? renderEnglishWithNotes(node.value, `d-${idx}`, noteOffset)
            : renderFarsiWithNotes(
                node.value,
                `d-${idx}`,
                faOffset !== undefined
                  ? faOffset + Math.max(0, raw.indexOf(node.value))
                  : undefined,
              );
      }
    });
  };

  // Render a matched sentence as a hoverable span, with word-by-word active
  // highlighting when TTS is speaking this block.
  const renderSentence = (
    text: string,
    pairId: string,
    startWordOffset: number,
    isSpeakingSide: boolean = true,
    isEnglishSide: boolean = false,
  ) => {
    const enOffset = isEnglishSide ? pairEnOffsets.get(pairId) : undefined;
    const faOffset = !isEnglishSide ? pairFaOffsets.get(pairId) : undefined;
    if (!isSpeakingSide || targetWordInParagraph < 0) {
      return (
        <span data-pair-id={pairId} className="rounded">
          {renderFormattedText(text, isEnglishSide, enOffset, faOffset)}
        </span>
      );
    }

    const sentenceWordCount = countSpokenWords(text);
    const sentenceStart = startWordOffset;
    const sentenceEnd = startWordOffset + sentenceWordCount - 1;

    // Fast path: if the active word is not in this sentence, render formatted text with zero word-span overhead
    if (
      sentenceWordCount === 0 ||
      targetWordInParagraph < sentenceStart ||
      targetWordInParagraph > sentenceEnd
    ) {
      return (
        <span data-pair-id={pairId} className="rounded">
          {renderFormattedText(text, isEnglishSide, enOffset, faOffset)}
        </span>
      );
    }

    let wordIdx = startWordOffset - 1;
    const tokens = text.split(/([—–]|\s+)/);
    const content = tokens.map((token, idx) => {
      if (/^\s*$/.test(token) || /^[—–]$/.test(token)) {
        return token;
      }
      const isWord = isSpokenWord(token);
      if (isWord) {
        wordIdx++;
      }
      const isActive = isWord && wordIdx === targetWordInParagraph;

      if (!isActive) {
        return token;
      }

      return (
        <span
          key={idx}
          data-tts-active-word="true"
          className="inline rounded-md px-1 py-0.5 font-semibold transition-colors duration-100"
          style={{
            background: accent + '2e',
            color: accent,
            borderBottom: `2px solid ${accent}`,
          }}
        >
          {token}
        </span>
      );
    });

    return (
      <span data-pair-id={pairId} className="rounded">
        {content}
      </span>
    );
  };

  const renderPairSequence = (pairs: MatchedSentencePair[], side: 'primary' | 'secondary') => {
    let hasRendered = false;
    const isSpeakingSide = side === 'primary' ? isSpeakingPrimary : !isSpeakingPrimary;
    const isEnglishSide = (side === 'primary' ? primaryLang : secondaryLang) === 'english';
    return pairs.map((pair) => {
      const text = side === 'primary' ? pair.primary : pair.secondary;
      if (!text) return null;
      const separator = hasRendered ? ' ' : null;
      hasRendered = true;
      return (
        <Fragment key={pair.id}>
          {separator}
          {renderSentence(text, pair.id, wordOffsets.get(pair.id) ?? 0, isSpeakingSide, isEnglishSide)}
        </Fragment>
      );
    });
  };

  return (
    <div
      className={cn(compactBottom ? 'mb-0' : 'mb-8', 'max-w-none')}
      style={{
        fontSize: `${prefs.fontSize}px`,
        lineHeight: prefs.lineHeight,
        letterSpacing: `${prefs.letterSpacing}em`,
        color: 'inherit',
      }}
      dir={primaryLang === 'farsi' ? 'rtl' : 'ltr'}
      onMouseUp={onMouseUp}
      onTouchEnd={onTouchEnd}
    >
      {isHeading ? (
        <div>
          <h2
            className="mb-3 font-bold tracking-tight"
            style={{
              fontSize: `${prefs.fontSize + 6}px`,
              lineHeight: 1.3,
              color: accent,
            }}
            dir={primaryDir}
          >
            {renderSentence(primary, 'heading-0', 0, isSpeakingPrimary, primaryLang === 'english')}
          </h2>
          {prefs.showSubtitles && secondary && (
            <div
              className={cn(
                'mb-4 text-[0.88em] opacity-80 transition-opacity duration-200',
                'motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-1',
              )}
              dir={secondaryDir}
              style={{
                borderInlineStart: `3px solid ${accent}`,
                paddingInlineStart: '0.85rem',
                lineHeight: prefs.lineHeight,
                color: 'inherit',
              }}
            >
              {renderSentence(
                secondary,
                'heading-0',
                0,
                !isSpeakingPrimary,
                secondaryLang === 'english',
              )}
            </div>
          )}
        </div>
      ) : prefs.showSubtitles && prefs.translationMode === 'sentence' ? (
        // Interleaved line-by-line / sentence-by-sentence mode.
        <div className="space-y-6">
          {paragraphGroups.map((group) => (
            <div key={group.pIdx} className="bilingual-para-block">
              {group.pairs.map((pair) => {
                const primaryPrefix = detectBlockPrefix(pair.primary);
                return (
                  <div key={pair.id} className="mb-4 last:mb-0">
                    {pair.primary &&
                      (primaryPrefix.kind === 'heading' ? (
                        <h2
                          className="mb-1.5 font-bold tracking-tight"
                          dir={primaryDir}
                          style={{
                            color: accent,
                            fontSize:
                              primaryPrefix.level === 1
                                ? '1.35em'
                                : primaryPrefix.level === 3
                                  ? '1.12em'
                                  : '1.25em',
                            lineHeight: 1.35,
                          }}
                        >
                          {renderSentence(
                            primaryPrefix.text,
                            pair.id,
                            wordOffsets.get(pair.id) ?? 0,
                            isSpeakingPrimary,
                            primaryLang === 'english',
                          )}
                        </h2>
                      ) : primaryPrefix.kind === 'quote' ? (
                        <blockquote
                          className="mb-1.5 italic opacity-90"
                          dir={primaryDir}
                          style={{
                            borderInlineStart: `3px solid ${accent}`,
                            paddingInlineStart: '0.85rem',
                            lineHeight: prefs.lineHeight,
                          }}
                        >
                          {renderSentence(
                            primaryPrefix.text,
                            pair.id,
                            wordOffsets.get(pair.id) ?? 0,
                            isSpeakingPrimary,
                            primaryLang === 'english',
                          )}
                        </blockquote>
                      ) : (
                        <p
                          className="mb-1 text-inherit"
                          dir={primaryDir}
                          style={{
                            textAlign: primaryDir === 'rtl' ? 'right' : 'justify',
                            lineHeight: prefs.lineHeight,
                          }}
                        >
                          {renderSentence(
                            pair.primary,
                            pair.id,
                            wordOffsets.get(pair.id) ?? 0,
                            isSpeakingPrimary,
                            primaryLang === 'english',
                          )}
                        </p>
                      ))}
                    {pair.secondary && (
                      <div
                        className="rounded-lg py-1.5 text-[0.86em] transition-colors"
                        dir={secondaryDir}
                        style={{
                          borderInlineStart: `3px solid ${accent}`,
                          paddingInlineStart: '0.75rem',
                          paddingInlineEnd: '0.5rem',
                          background: accent + '0c',
                          lineHeight: prefs.lineHeight,
                          color: 'inherit',
                          opacity: 0.85,
                          textAlign: secondaryDir === 'rtl' ? 'right' : 'start',
                        }}
                      >
                        {renderSentence(
                          pair.secondary,
                          pair.id,
                          wordOffsets.get(pair.id) ?? 0,
                          !isSpeakingPrimary,
                          secondaryLang === 'english',
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      ) : (
        // Render each paragraph cleanly. When in phrase-engine paragraph mode,
        // attach `data-pid`, `data-lang`, and `data-alignment` and render exact
        // non-overlapping `<mark data-quote-ids="...">` segments (with Linked Hover
        // and Live Preview). Sentence-aligned spans & TTS word sync stay intact!
        <div className="space-y-6">
          {paragraphGroups.map((group) => {
            const hasSecondary = group.pairs.some((p) => p.secondary);
            const firstPrimary = group.pairs[0]?.primary || '';
            const primaryPrefix = detectBlockPrefix(firstPrimary);
            const hasInlineOverlays =
              primaryOverlays.length > 0 || secondaryOverlays.length > 0;
            const renderPrimaryWithEngine = usePhraseEngine && primaryPrefix.kind === 'paragraph';
            return (
              <div key={group.pIdx} className="bilingual-para-block transition-all duration-150">
                {/* Primary Paragraph / Heading / Quote */}
                {primaryPrefix.kind === 'heading' ? (
                  <h2
                    className="mb-0 font-bold tracking-tight"
                    dir={primaryDir}
                    style={{
                      color: accent,
                      fontSize:
                        primaryPrefix.level === 1
                          ? '1.35em'
                          : primaryPrefix.level === 3
                            ? '1.12em'
                            : '1.25em',
                      lineHeight: 1.35,
                    }}
                  >
                    {renderPairSequence(group.pairs, 'primary')}
                  </h2>
                ) : primaryPrefix.kind === 'quote' ? (
                  <blockquote
                    className="mb-0 italic opacity-90"
                    dir={primaryDir}
                    style={{
                      borderInlineStart: `3px solid ${accent}`,
                      paddingInlineStart: '0.85rem',
                      lineHeight: prefs.lineHeight,
                    }}
                  >
                    {renderPairSequence(group.pairs, 'primary')}
                  </blockquote>
                ) : (
                  <p
                    className="mb-0 text-inherit transition-colors"
                    dir={primaryDir}
                    data-pid={usePhraseEngine ? effectivePid : undefined}
                    data-lang={usePhraseEngine ? primaryLangAttr : undefined}
                    data-alignment={usePhraseEngine ? alignmentJson : undefined}
                    style={{
                      textAlign: primaryDir === 'rtl' ? 'right' : 'justify',
                      lineHeight: prefs.lineHeight,
                    }}
                  >
                    {renderPrimaryWithEngine && hasInlineOverlays ? (
                      <TextWithHighlights
                        text={primary}
                        overlays={primaryOverlays}
                        hoveredQuoteId={highlightBridge?.hoveredQuoteId ?? null}
                        onHoverQuote={(id) => highlightBridge?.setHoveredQuoteId(id)}
                        onClickQuote={handleClickQuote}
                        accent={accent}
                        fallbackRender={renderFormattedText}
                      />
                    ) : (
                      renderPairSequence(group.pairs, 'primary')
                    )}
                  </p>
                )}

                {/* Matching Secondary (Subtitle) Paragraph */}
                {prefs.showSubtitles && hasSecondary && (
                  <div
                    className={cn(
                      'mt-2.5 text-[0.88em] transition-all duration-200',
                      'motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-1',
                    )}
                    dir={secondaryDir}
                    data-pid={usePhraseEngine ? effectivePid : undefined}
                    data-lang={usePhraseEngine ? secondaryLangAttr : undefined}
                    data-alignment={usePhraseEngine ? alignmentJson : undefined}
                    style={{
                      borderInlineStart: `3px solid ${accent}`,
                      paddingInlineStart: '0.85rem',
                      lineHeight: prefs.lineHeight,
                      color: 'inherit',
                      opacity: 0.8,
                    }}
                  >
                    {usePhraseEngine && hasInlineOverlays ? (
                      <TextWithHighlights
                        text={secondary}
                        overlays={secondaryOverlays}
                        hoveredQuoteId={highlightBridge?.hoveredQuoteId ?? null}
                        onHoverQuote={(id) => highlightBridge?.setHoveredQuoteId(id)}
                        onClickQuote={handleClickQuote}
                        accent={accent}
                        fallbackRender={renderFormattedText}
                      />
                    ) : (
                      renderPairSequence(group.pairs, 'secondary')
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
});
