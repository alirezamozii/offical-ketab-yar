import type { BookListItem } from '@/lib/data';
import { alignBilingualSentences, type MatchedSentencePair } from '@/lib/reader/sentence-aligner';
import type { ReaderBook, ReaderLanguage } from '@/lib/reader/types';

export function isPersianText(text: string | null | undefined): boolean {
  return Boolean(text && /[\u0600-\u06FF]/.test(text));
}

function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function narrowCounterpartToPhrase(
  sourceSentence: string,
  selectedPhrase: string,
  counterpartSentence: string,
): string {
  const src = normalizeWhitespace(sourceSentence);
  const sel = normalizeWhitespace(selectedPhrase);
  const tgt = normalizeWhitespace(counterpartSentence);
  if (!src || !sel || !tgt) return tgt;

  // If the user selected most of the sentence, return the full counterpart sentence.
  const ratio = sel.length / src.length;
  if (ratio >= 0.78) return tgt;

  const startIdx = src.indexOf(sel);
  if (startIdx < 0) return tgt;

  const startRatio = startIdx / src.length;
  const endRatio = (startIdx + sel.length) / src.length;

  // Split counterpart into words with approximate character ratios
  const words = tgt.split(/\s+/).filter(Boolean);
  if (words.length <= 3) return tgt;

  // Map EN/FA character span proportionally to target word indices
  let startWord = Math.floor(startRatio * words.length);
  let endWord = Math.ceil(endRatio * words.length);

  // Clamp & guarantee at least 1 word (and preserve tight phrase focus)
  startWord = Math.max(0, Math.min(words.length - 1, startWord));
  endWord = Math.max(startWord + 1, Math.min(words.length, endWord));

  return words.slice(startWord, endWord).join(' ');
}

function getPairSides(
  pair: MatchedSentencePair,
  primaryLang: ReaderLanguage,
  selectionIsFa: boolean,
): { source: string; counterpart: string } {
  const english = primaryLang === 'english' ? pair.primary : pair.secondary;
  const farsi = primaryLang === 'english' ? pair.secondary : pair.primary;
  return selectionIsFa
    ? { source: farsi, counterpart: english }
    : { source: english, counterpart: farsi };
}

export interface ResolveBilingualCounterpartInput {
  book: ReaderBook;
  pageIndex: number;
  selectedText: string;
  primaryLang: ReaderLanguage;
  itemIndex?: number;
  pairIds?: string[];
}

/**
 * Resolves the other-language counterpart for a reader selection using the
 * book's parallel page/paragraph data (so it works whether subtitles are
 * visible or hidden, and for both EN->FA and FA->EN).
 */
export function resolveBilingualCounterpart({
  book,
  pageIndex,
  selectedText,
  primaryLang,
  itemIndex,
  pairIds,
}: ResolveBilingualCounterpartInput): string | undefined {
  const trimmed = selectedText.trim();
  if (!trimmed) return undefined;

  const page = book.pages[pageIndex];
  if (!page || !page.items.length) return undefined;

  const selectionIsFa = isPersianText(trimmed)
    ? true
    : /[A-Za-z]/.test(trimmed)
      ? false
      : primaryLang === 'farsi';

  const normSelection = normalizeWhitespace(trimmed);

  const targetItems =
    itemIndex !== undefined && page.items[itemIndex]
      ? [page.items[itemIndex]]
      : (() => {
          const matching = page.items.filter((item) => {
            const sourceText = selectionIsFa ? item.farsi : item.english;
            return normalizeWhitespace(sourceText).includes(normSelection);
          });
          return matching.length > 0 ? matching : page.items;
        })();

  for (const item of targetItems) {
    const primary = (primaryLang === 'english' ? item.english : item.farsi) || '';
    const secondary = (primaryLang === 'english' ? item.farsi : item.english) || '';
    const pairs: MatchedSentencePair[] =
      item.type === 'heading'
        ? [{ id: 'heading-0', primary, secondary, paragraphIndex: 0 }]
        : alignBilingualSentences(primary, secondary, primaryLang);

    if (pairIds && pairIds.length > 0) {
      const pairIdSet = new Set(pairIds);
      const matched = pairs.filter((p) => pairIdSet.has(p.id));
      if (matched.length > 0) {
        if (matched.length === 1) {
          const sides = getPairSides(matched[0], primaryLang, selectionIsFa);
          const narrowed = narrowCounterpartToPhrase(
            sides.source,
            normSelection,
            sides.counterpart,
          );
          if (narrowed) return narrowed;
        }
        const directParts = matched
          .map((p) => getPairSides(p, primaryLang, selectionIsFa).counterpart.trim())
          .filter(Boolean);
        if (directParts.length > 0) {
          return directParts.join(' ');
        }

        const matchedParaIndices = new Set(
          matched.map((p) => p.paragraphIndex).filter((idx): idx is number => idx !== undefined),
        );
        if (matchedParaIndices.size > 0) {
          const paraParts = pairs
            .filter(
              (p) => p.paragraphIndex !== undefined && matchedParaIndices.has(p.paragraphIndex),
            )
            .map((p) => getPairSides(p, primaryLang, selectionIsFa).counterpart.trim())
            .filter(Boolean);
          if (paraParts.length > 0) {
            return paraParts.join(' ');
          }
        }
      }
    }

    // Match by text against aligned sentence pairs (e.g. when selection wasn't scoped to data-pair-id)
    const textMatchedPairs = pairs.filter((p) => {
      const src = normalizeWhitespace(getPairSides(p, primaryLang, selectionIsFa).source);
      if (!src) return false;
      return src.includes(normSelection) || normSelection.includes(src);
    });
    if (textMatchedPairs.length > 0) {
      const parts = textMatchedPairs
        .map((p) => getPairSides(p, primaryLang, selectionIsFa).counterpart.trim())
        .filter(Boolean);
      if (parts.length > 0) {
        return parts.join(' ');
      }

      const matchedParaIndices = new Set(
        textMatchedPairs
          .map((p) => p.paragraphIndex)
          .filter((idx): idx is number => idx !== undefined),
      );
      if (matchedParaIndices.size > 0) {
        const paraParts = pairs
          .filter((p) => p.paragraphIndex !== undefined && matchedParaIndices.has(p.paragraphIndex))
          .map((p) => getPairSides(p, primaryLang, selectionIsFa).counterpart.trim())
          .filter(Boolean);
        if (paraParts.length > 0) {
          return paraParts.join(' ');
        }
      }
    }

    // Sub-paragraph (\n\n) match within the item
    const sourceRaw = (selectionIsFa ? item.farsi : item.english) || '';
    const targetRaw = (selectionIsFa ? item.english : item.farsi) || '';
    const sourceParas = sourceRaw
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter(Boolean);
    const targetParas = targetRaw
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter(Boolean);

    if (sourceParas.length > 1 && sourceParas.length === targetParas.length) {
      const matchedTargetParas: string[] = [];
      for (let i = 0; i < sourceParas.length; i++) {
        const normPara = normalizeWhitespace(sourceParas[i]);
        if (normPara.includes(normSelection) || normSelection.includes(normPara)) {
          if (targetParas[i]) matchedTargetParas.push(targetParas[i]);
        }
      }
      if (matchedTargetParas.length > 0) {
        return matchedTargetParas.join('\n\n');
      }
    }
  }

  // Final fallback: return the full counterpart text of the matched item(s)
  const fallbackParts = targetItems
    .map((item) => ((selectionIsFa ? item.english : item.farsi) || '').trim())
    .filter(Boolean);

  return fallbackParts.length > 0 ? fallbackParts.join('\n\n') : undefined;
}

/**
 * Normalizes a highlight/selection into English (`text`) and Persian (`textFa`)
 * fields regardless of which language the user originally selected.
 */
export function normalizeBilingualQuote({
  text,
  mirrorText,
  note,
}: {
  text: string;
  mirrorText?: string;
  note?: string;
}): { text: string; textFa?: string } {
  const trimmedText = text.trim();
  const trimmedMirror = mirrorText?.trim() || '';
  const trimmedNote = note?.trim() || '';

  if (isPersianText(trimmedText)) {
    return {
      text: trimmedMirror,
      textFa: trimmedText,
    };
  }

  return {
    text: trimmedText,
    textFa: trimmedMirror || trimmedNote || undefined,
  };
}

/**
 * Returns the human-readable book title, avoiding raw slugs when a real title
 * is available.
 */
export function resolveBookTitle(
  bookTitle?: string,
  bookSlug?: string,
  book?: { title?: string },
): string {
  const cleanTitle = bookTitle?.trim();
  const cleanLookupTitle = book?.title?.trim();

  if (cleanLookupTitle && (!cleanTitle || cleanTitle === bookSlug)) {
    return cleanLookupTitle;
  }
  if (cleanTitle) return cleanTitle;
  if (cleanLookupTitle) return cleanLookupTitle;
  return bookSlug || 'Bookzi';
}

/**
 * Adapts a `ReaderBook` to a `BookListItem` so Quote Studio can render its cover
 * and metadata directly inside the reader.
 */
export function readerBookToListItem(book: ReaderBook): BookListItem {
  return {
    id: book.slug,
    slug: book.slug,
    title: book.title,
    author: book.author,
    authorSlug: book.authorSlug,
    authorNameFa: book.authorNameFa,
    description: '',
    coverFrom: '#b8956a',
    coverTo: '#6d523a',
    coverAccent: '#f4d35e',
    coverImageUrl: book.coverImageUrl,
    coverBlurhash: book.coverBlurhash,
    genres: [],
    level: book.level || '',
    rating: 0,
    reviewCount: 0,
    viewCount: 0,
    pageCount: book.pageCount ?? book.pages.length,
    isPremium: false,
    publishedYear: 1900,
  };
}
