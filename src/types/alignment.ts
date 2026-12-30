/**
 * src/types/alignment.ts
 * -----------------------------------------------------------------------------
 * Shared Data Contract for Bookzi's phrase-level bidirectional EN <-> FA
 * highlight & quote alignment system.
 *
 * Guardrails:
 * 1. `en` and `fa` are always raw, untagged clean strings (never contain <1>...</1>).
 * 2. All offsets are UTF-16 code units (matching JS/TS String.length & DOM Range).
 * 3. Every saved UserQuote persists BOTH `enSpans` and `faSpans`.
 * 4. Multi-paragraph selections split per `pId` into one UserQuote.
 * 5. Discontinuous spans (e.g., split Persian compound verbs) join with `...` in `faText`.
 * -----------------------------------------------------------------------------
 */

/** Half-open UTF-16 offset tuple `[start, end]`. */
export type RangeTuple = [start: number, end: number];

/**
 * Single semantic chunk mapping: `[enRange, faRanges[]]`.
 * `faRanges` is an array to support discontinuous Persian phrases & split compound verbs.
 */
export type AlignmentPair = [en: RangeTuple, fa: RangeTuple[]];

export interface BilingualParagraphData {
  id: string;
  /** Clean raw English prose with zero inline alignment tags. */
  en: string;
  /** Clean raw Persian prose with zero inline alignment tags. */
  fa: string;
  /** Compact alignment map (optional for backward compatibility with legacy books). */
  a?: AlignmentPair[];
}

export interface QuoteSpan {
  pId: string;
  start: number;
  end: number;
}

export interface UserQuote {
  id: string;
  bookId: string;
  chapterId: string;
  sourceLang: 'en' | 'fa';
  color: string;
  enSpans: QuoteSpan[];
  faSpans: QuoteSpan[];
  enText: string;
  faText: string;
  note?: string;
  isCustomAdjusted?: boolean;
  createdAt?: string;
}

export type AlignmentConfidenceLevel = 'exact' | 'anchor' | 'phonetic' | 'sentence' | 'approx';

/** A transient pre-save selection preview mapped across EN <-> FA. */
export interface DraftSelectionPreview {
  sourceLang: 'en' | 'fa';
  enSpans: QuoteSpan[];
  faSpans: QuoteSpan[];
  enText: string;
  faText: string;
  pIds: string[];
  confidence?: AlignmentConfidenceLevel;
  confidenceScore?: number;
}

/**
 * Multi-level quote draft passed from the Reader to Quote Studio so the user
 * can switch scope (phrase / sentence / paragraph) without closing the modal.
 */
export interface QuoteDraftPayload {
  phrase: { en: string; fa: string; confidence: number };
  sentence: { en: string; fa: string };
  paragraph: { en: string; fa: string };
  meta: { bookTitle: string; author: string; chapter: string };
}
