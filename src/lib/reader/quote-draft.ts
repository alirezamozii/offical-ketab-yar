import { chapterSegments, currentChapterIndex } from '@/components/reader/chapter-utils';
import {
  isPersianText,
  normalizeBilingualQuote,
  resolveBilingualCounterpart,
  resolveBookTitle,
} from '@/lib/reader/bilingual-pair';
import {
  alignmentConfidenceToScore,
  joinDiscontinuousSpans,
  resolveTargetWithConfidence,
} from '@/lib/reader/highlight-engine';
import { alignBilingualSentences } from '@/lib/reader/sentence-aligner';
import type { ReaderBook, ReaderLanguage } from '@/lib/reader/types';
import type { DraftSelectionPreview, QuoteDraftPayload } from '@/types/alignment';

export type QuoteScope = 'phrase' | 'sentence' | 'paragraph';

/** Below this alignment confidence score, Quote Studio defaults to a cleaner wider scope. */
export const QUOTE_CONFIDENCE_THRESHOLD = 0.7;

function cleanText(value?: string | null): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

function hasAnyText(level: { en: string; fa: string }): boolean {
  return Boolean(cleanText(level.en) || cleanText(level.fa));
}

/**
 * Picks the initial Quote Studio scope smartly:
 * - High phrase confidence → `'phrase'`
 * - Low phrase confidence → `'sentence'` (when available), else `'paragraph'`, else `'phrase'`
 */
export function resolveDefaultQuoteScope(payload: QuoteDraftPayload): QuoteScope {
  const phraseOk = hasAnyText(payload.phrase);
  const sentenceOk = hasAnyText(payload.sentence);
  const paragraphOk = hasAnyText(payload.paragraph);

  if (phraseOk && payload.phrase.confidence >= QUOTE_CONFIDENCE_THRESHOLD) {
    return 'phrase';
  }
  if (sentenceOk) {
    return 'sentence';
  }
  if (paragraphOk) {
    return 'paragraph';
  }
  return 'phrase';
}

function resolveChapterLabel(book: ReaderBook, pageIndex: number): string {
  const segments = chapterSegments(book);
  if (segments.length === 0) return '';
  const idx = currentChapterIndex(segments, pageIndex);
  if (idx < 0 || !segments[idx]) return '';
  return segments[idx].titleFa || segments[idx].title || '';
}

function findMatchingItemIndex(
  items: ReaderBook['pages'][number]['items'],
  selectedText: string,
  selectionIsFa: boolean,
  explicitIndex?: number,
): number {
  if (explicitIndex !== undefined && items[explicitIndex]) {
    return explicitIndex;
  }
  const normSel = cleanText(selectedText);
  if (!normSel) return 0;

  const found = items.findIndex((item) => {
    const src = cleanText(selectionIsFa ? item.farsi : item.english);
    return src.includes(normSel);
  });
  if (found >= 0) return found;

  // Fallback: match on first few words
  const probe = normSel.split(' ').slice(0, 4).join(' ');
  if (probe.length >= 4) {
    const partial = items.findIndex((item) => {
      const src = cleanText(selectionIsFa ? item.farsi : item.english);
      return src.includes(probe);
    });
    if (partial >= 0) return partial;
  }

  return 0;
}

export interface BuildQuoteDraftPayloadInput {
  book: ReaderBook;
  pageIndex: number;
  selectedText: string;
  primaryLang: ReaderLanguage;
  draftSelection?: DraftSelectionPreview | null;
  itemIndex?: number;
  pairIds?: string[];
  mirrorText?: string;
  note?: string;
  bookTitle?: string;
  bookAuthor?: string;
}

/**
 * Builds the 3-level `QuoteDraftPayload` (phrase / sentence / paragraph) plus
 * metadata for opening Quote Studio from the Reader without losing context.
 */
export function buildQuoteDraftPayload({
  book,
  pageIndex,
  selectedText,
  primaryLang,
  draftSelection,
  itemIndex,
  pairIds,
  mirrorText,
  note,
  bookTitle,
  bookAuthor,
}: BuildQuoteDraftPayloadInput): QuoteDraftPayload {
  const safePageIndex = Math.max(0, Math.min(Math.max(0, book.pages.length - 1), pageIndex));
  const page = book.pages[safePageIndex];
  const trimmed = cleanText(selectedText);

  const selectionIsFa = isPersianText(trimmed)
    ? true
    : /[A-Za-z]/.test(trimmed)
      ? false
      : primaryLang === 'farsi';

  // --- 1. Phrase level ---
  let phraseEn = '';
  let phraseFa = '';
  let confidence = 0.5;

  if (draftSelection && (cleanText(draftSelection.enText) || cleanText(draftSelection.faText))) {
    phraseEn = cleanText(draftSelection.enText);
    phraseFa = cleanText(draftSelection.faText);
    confidence =
      typeof draftSelection.confidenceScore === 'number' ? draftSelection.confidenceScore : 0.8;
  } else {
    let alignedFromEngine = false;
    if (page && page.items.length > 0 && trimmed) {
      const resolvedItemIdx = findMatchingItemIndex(page.items, trimmed, selectionIsFa, itemIndex);
      const item = page.items[resolvedItemIdx];
      const srcRaw = (selectionIsFa ? item?.farsi : item?.english) ?? '';
      const dstRaw = (selectionIsFa ? item?.english : item?.farsi) ?? '';
      const selPos = srcRaw ? srcRaw.indexOf(trimmed) : -1;
      if (item && srcRaw && dstRaw && selPos >= 0) {
        const srcLang: 'en' | 'fa' = selectionIsFa ? 'fa' : 'en';
        const resolved = resolveTargetWithConfidence(
          [selPos, selPos + trimmed.length],
          srcLang,
          item.a,
          dstRaw,
          srcRaw,
        );
        const mappedText = cleanText(joinDiscontinuousSpans(dstRaw, resolved.ranges));
        if (mappedText) {
          phraseEn = selectionIsFa ? mappedText : trimmed;
          phraseFa = selectionIsFa ? trimmed : mappedText;
          confidence = alignmentConfidenceToScore(resolved.confidence);
          alignedFromEngine = true;
        }
      }
    }

    if (!alignedFromEngine) {
      const resolvedMirror =
        mirrorText ||
        resolveBilingualCounterpart({
          book,
          pageIndex: safePageIndex,
          selectedText: trimmed,
          primaryLang,
          itemIndex,
          pairIds,
        });
      const normalized = normalizeBilingualQuote({
        text: trimmed,
        mirrorText: resolvedMirror,
        note,
      });
      phraseEn = cleanText(normalized.text);
      phraseFa = cleanText(normalized.textFa);

      if (phraseEn && phraseFa) {
        confidence = pairIds && pairIds.length > 0 ? 0.85 : mirrorText ? 0.8 : 0.6;
      } else {
        confidence = 0.4;
      }
    }
  }

  // --- 2. Paragraph level ---
  let paragraphEn = phraseEn;
  let paragraphFa = phraseFa;
  let sentenceEn = phraseEn;
  let sentenceFa = phraseFa;

  if (page && page.items.length > 0) {
    const resolvedItemIdx = findMatchingItemIndex(page.items, trimmed, selectionIsFa, itemIndex);
    const item = page.items[resolvedItemIdx];

    if (item) {
      const itemEn = cleanText(item.english);
      const itemFa = cleanText(item.farsi);
      paragraphEn = itemEn || phraseEn;
      paragraphFa = itemFa || phraseFa;

      // --- 3. Sentence level ---
      if (item.type === 'heading') {
        sentenceEn = itemEn || phraseEn;
        sentenceFa = itemFa || phraseFa;
      } else {
        const primary = primaryLang === 'english' ? item.english || '' : item.farsi || '';
        const secondary = primaryLang === 'english' ? item.farsi || '' : item.english || '';
        const pairs = alignBilingualSentences(primary, secondary, primaryLang);

        if (pairs.length > 0) {
          let matched =
            pairIds && pairIds.length > 0 ? pairs.filter((p) => pairIds.includes(p.id)) : [];

          if (matched.length === 0) {
            const probe = selectionIsFa ? phraseFa || trimmed : phraseEn || trimmed;
            const normProbe = cleanText(probe);
            if (normProbe) {
              matched = pairs.filter((p) => {
                const enSide = cleanText(primaryLang === 'english' ? p.primary : p.secondary);
                const faSide = cleanText(primaryLang === 'english' ? p.secondary : p.primary);
                const side = selectionIsFa ? faSide : enSide;
                return side.includes(normProbe) || normProbe.includes(side);
              });
            }
          }

          if (matched.length > 0) {
            sentenceEn = cleanText(
              matched
                .map((p) => (primaryLang === 'english' ? p.primary : p.secondary))
                .filter(Boolean)
                .join(' '),
            );
            sentenceFa = cleanText(
              matched
                .map((p) => (primaryLang === 'english' ? p.secondary : p.primary))
                .filter(Boolean)
                .join(' '),
            );
          } else {
            // Fall back to full paragraph when we cannot confidently isolate a single sentence
            sentenceEn = paragraphEn;
            sentenceFa = paragraphFa;
          }
        }
      }
    }
  }

  // If sentence is empty on one side, backfill from paragraph so the card stays clean
  if (!sentenceEn && paragraphEn) sentenceEn = paragraphEn;
  if (!sentenceFa && paragraphFa) sentenceFa = paragraphFa;

  return {
    phrase: {
      en: phraseEn,
      fa: phraseFa,
      confidence,
    },
    sentence: {
      en: sentenceEn,
      fa: sentenceFa,
    },
    paragraph: {
      en: paragraphEn,
      fa: paragraphFa,
    },
    meta: {
      bookTitle: resolveBookTitle(bookTitle ?? book.title, book.slug, book),
      author: bookAuthor || book.author || '',
      chapter: resolveChapterLabel(book, safePageIndex),
    },
  };
}
