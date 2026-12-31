'use client';

import { cn } from '@/lib/utils';
import type { BilingualItem, ReadingPreferences } from '@/lib/reader/types';
import type { HighlightOverlayItem } from '@/lib/reader/highlight-engine';
import { useOptionalReaderHighlightBridge } from '@/components/reader/reader-context';
import { TextWithHighlights } from '@/components/reader/text-with-highlights';
import { useTTSWordSync } from '@/hooks/tts-provider';
import { alignBilingualSentences, type MatchedSentencePair } from '@/lib/reader/sentence-aligner';
import { detectBlockPrefix, getHighlightBg, parseInlineTokens } from '@/lib/reader/rich-inline-format';
import { splitDialogueSpeaker } from '@/lib/reader/tts-navigation';
import { Fragment, memo, useMemo } from 'react';

interface ParagraphBlockProps {
  item: BilingualItem;
  prefs: ReadingPreferences;
  accent: string;
  pageIndex?: number;
  blockId?: string;
  pId?: string;
  onMouseUp?: (e: React.MouseEvent) => void;
  onTouchEnd?: (e: React.TouchEvent) => void;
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

  const renderFormattedText = (raw: string) => {
    const cleaned = raw.replace(/^(#{1,3}|>)\s+/gm, '');
    if (!cleaned || (!cleaned.includes('*') && !cleaned.includes('==') && !cleaned.includes('[['))) {
      return cleaned;
    }
    const nodes = parseInlineTokens(cleaned);
    if (nodes.length === 1 && nodes[0].type === 'text') return cleaned;
    return nodes.map((node, idx) => {
      switch (node.type) {
        case 'bold':
          return <strong key={idx}>{node.value}</strong>;
        case 'italic':
          return <em key={idx}>{node.value}</em>;
        case 'highlight':
          return (
            <mark
              key={idx}
              data-bz-fmt="highlight"
              data-bz-hl-color={node.color}
              className="rounded px-1 py-0.5 text-inherit"
              style={{ background: getHighlightBg(node.color) }}
            >
              {node.value}
            </mark>
          );
        case 'vocab':
          return (
            <span
              key={idx}
              data-bz-vocab="true"
              className="font-semibold"
              style={{
                borderBottom: `2px dotted ${accent}`,
                color: accent,
              }}
            >
              {node.value}
            </span>
          );
        default:
          return node.value;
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
  ) => {
    if (!isSpeakingSide || targetWordInParagraph < 0) {
      return (
        <span data-pair-id={pairId} className="rounded">
          {renderFormattedText(text)}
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
          {renderFormattedText(text)}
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
    return pairs.map((pair) => {
      const text = side === 'primary' ? pair.primary : pair.secondary;
      if (!text) return null;
      const separator = hasRendered ? ' ' : null;
      hasRendered = true;
      return (
        <Fragment key={pair.id}>
          {separator}
          {renderSentence(text, pair.id, wordOffsets.get(pair.id) ?? 0, isSpeakingSide)}
        </Fragment>
      );
    });
  };

  return (
    <div
      className="mb-8 max-w-none"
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
            {renderSentence(primary, 'heading-0', 0, isSpeakingPrimary)}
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
              {renderSentence(secondary, 'heading-0', 0, !isSpeakingPrimary)}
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
