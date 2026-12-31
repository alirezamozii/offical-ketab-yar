/**
 * Smart TTS navigation & adaptive buffer helpers.
 *
 * Powers two reader capabilities:
 *  1. Adaptive lookahead buffering — computes how many upcoming chunks to
 *     prefetch from a moving average of synthesis latency vs. playback time
 *     so whole-page reading starts almost instantly without waiting for the
 *     entire page audio to finish generating.
 *  2. Selection-pattern memory — infers whether the user is stepping word-by-word,
 *     paragraph-by-paragraph (phrase/multi-line), or page-by-page so the audio
 *     prev/next controls match their intent automatically.
 */

import type { ReaderLanguage, ReaderPage } from '@/lib/reader/types';

export type TTSNavMode = 'word' | 'phrase' | 'paragraph' | 'page';

export interface ReadableTTSBlock {
  blockId?: string;
  text: string;
}

const SPOKEN_WORD_RE = /[\p{L}\p{N}]/u;
const EDGE_PUNCT_RE = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu;

/**
 * A dramatic speaker tag such as `FRANCISCO` or `KING CLAUDIUS`: 1–4 short
 * ALL-CAPS tokens (letters/digits/apostrophes/hyphens/dots), no lowercase.
 */
const SPEAKER_LABEL_RE = /^((?:[A-Z][A-Z0-9'’.\-]*)(?:[ \t]+[A-Z][A-Z0-9'’.\-]*){0,3})[\s]+(?=\S)/;

/** Returns true when `text` looks like an ALL-CAPS dramatic speaker label. */
export function isDialogueSpeakerLabel(text: string): boolean {
  const t = text.trim();
  if (!t || t.length > 48) return false;
  if (!/^(?:[A-Z][A-Z0-9'’.\-]*)(?:[ \t]+[A-Z][A-Z0-9'’.\-]*){0,3}$/.test(t)) return false;
  return t.replace(/[^A-Z]/g, '').length >= 2;
}

/**
 * Splits a dialogue line like `FRANCISCO Not a mouse stirring.` into the
 * speaker tag (`FRANCISCO`) and the spoken line (`Not a mouse stirring.`).
 * Returns null when the text does not start with a speaker label.
 */
export function splitDialogueSpeaker(
  text: string,
): { speaker: string; spoken: string } | null {
  const clean = text.trim();
  const m = SPEAKER_LABEL_RE.exec(clean);
  if (!m) return null;
  const speaker = m[1];
  if (!isDialogueSpeakerLabel(speaker)) return null;
  const spoken = clean.slice(m[0].length).trim();
  if (!spoken) return null;
  return { speaker, spoken };
}

/**
 * Text that should actually be read aloud for a rich paragraph block.
 * Leading bold ALL-CAPS speaker labels (dialogue tags) are skipped so TTS does
 * not pronounce "FRANCISCO" before every line of dialogue.
 */
function readableBlockText(
  block: {
    english: string;
    farsi?: string;
    runsEn?: Array<{ type: string; text: string }>;
    runsFa?: Array<{ type: string; text: string }>;
  },
  isFa: boolean,
): string {
  const raw = (isFa ? block.farsi || block.english : block.english || block.farsi) || '';
  const clean = raw.trim();
  if (!clean) return '';
  const usingFa = isFa && Boolean(block.farsi?.trim());
  const runs = usingFa ? block.runsFa : block.runsEn;
  if (
    runs &&
    runs.length > 1 &&
    runs[0].type === 'bold' &&
    isDialogueSpeakerLabel(runs[0].text) &&
    runs.slice(1).some((r) => r.text.trim().length > 0)
  ) {
    const split = splitDialogueSpeaker(clean);
    if (split) return split.spoken;
  }
  return clean;
}

/**
 * Extracts individual spoken words matching the reader's word-boundary logic.
 * Edge punctuation is stripped so stepping word-by-word never sends stray quotes
 * or commas to the TTS engine.
 */
export function extractSpokenWords(text: string | null | undefined): string[] {
  if (!text) return [];
  return text
    .replace(/[—–]/g, ' ')
    .split(/\s+/)
    .map((tok) => tok.trim())
    .filter((tok) => SPOKEN_WORD_RE.test(tok))
    .map((tok) => tok.replace(EDGE_PUNCT_RE, '') || tok);
}

/**
 * Infers the user's intended navigation granularity from their text selection:
 *  - Empty selection      -> `'page'`      (read whole page; arrows step pages)
 *  - 1 word               -> `'word'`      (arrows step word by word)
 *  - 2–8 words (no \n)    -> `'phrase'`    (arrows step N words inside the SAME paragraph!)
 *  - 9+ words / multi-line -> `'paragraph'` (arrows step paragraph by paragraph)
 */
export function inferTTSNavMode(selectedText?: string | null): TTSNavMode {
  const clean = (selectedText ?? '').trim();
  if (!clean) return 'page';
  const words = extractSpokenWords(clean);
  if (words.length <= 1) return 'word';
  if (words.length <= 8 && !clean.includes('\n')) return 'phrase';
  return 'paragraph';
}

/**
 * Computes the natural step size (in spoken words) for `phrase` mode so
 * selecting e.g. 3 words advances by 3-word chunks within the same paragraph.
 */
export function inferTTSPhraseSize(selectedText?: string | null): number {
  const words = extractSpokenWords(selectedText);
  if (words.length <= 1) return 1;
  return Math.max(2, Math.min(8, words.length));
}

/**
 * Extracts readable text blocks from a `ReaderPage` in visual reading order.
 * Supports both rich EPUB pages (`page.meta.blocks`) and legacy `page.items`.
 */
export function extractReadablePageBlocks(
  page: ReaderPage | undefined,
  lang: ReaderLanguage,
): ReadableTTSBlock[] {
  if (!page) return [];
  const isFa = lang === 'farsi';

  const blocks = page.meta?.blocks;
  if (blocks && blocks.length > 0) {
    const out: ReadableTTSBlock[] = [];
    for (const block of blocks) {
      switch (block.type) {
        case 'heading':
        case 'quote': {
          const text = (isFa ? block.farsi || block.english : block.english || block.farsi) || '';
          const clean = text.trim();
          if (clean) out.push({ blockId: block.id, text: clean });
          break;
        }
        case 'paragraph': {
          const clean = readableBlockText(block, isFa);
          if (clean) out.push({ blockId: block.id, text: clean });
          break;
        }
        case 'list':
        case 'callout': {
          const items =
            isFa && block.itemsFa && block.itemsFa.length > 0 ? block.itemsFa : block.itemsEn || [];
          const joined = items
            .map((i) => i.trim())
            .filter(Boolean)
            .join('. ');
          const title =
            block.type === 'callout'
              ? (
                  (isFa ? block.titleFa || block.titleEn : block.titleEn || block.titleFa) || ''
                ).trim()
              : '';
          const combined = [title, joined].filter(Boolean).join('. ').trim();
          if (combined) out.push({ blockId: block.id, text: combined });
          break;
        }
        default:
          break;
      }
    }
    if (out.length > 0) return out;
  }

  return (page.items ?? [])
    .map((item) => {
      const text = (isFa ? item.farsi || item.english : item.english || item.farsi) || '';
      return text.trim();
    })
    .filter(Boolean)
    .map((text) => ({ text }));
}

/**
 * Finds the best matching block index and word cursor for a selected snippet
 * inside a page's readable blocks.
 */
export function locateSelectionInBlocks(
  blocks: ReadableTTSBlock[],
  selectedText: string,
  hintBlockId?: string,
): { paragraphIdx: number; wordCursor: number; blockId?: string } {
  const cleanSel = selectedText.trim();
  const normSel = cleanSel.replace(/\s+/g, ' ').toLowerCase();
  const firstWord = extractSpokenWords(cleanSel)[0]?.toLowerCase() ?? '';

  const findWordInBlock = (blockText: string): number => {
    if (!firstWord) return 0;
    const words = extractSpokenWords(blockText);
    const exact = words.findIndex((w) => w.toLowerCase() === firstWord);
    return exact >= 0 ? exact : 0;
  };

  if (hintBlockId) {
    const idx = blocks.findIndex((b) => b.blockId === hintBlockId);
    if (idx >= 0) {
      return {
        paragraphIdx: idx,
        wordCursor: findWordInBlock(blocks[idx].text),
        blockId: blocks[idx].blockId,
      };
    }
  }

  if (normSel) {
    const matchIdx = blocks.findIndex((b) =>
      b.text.replace(/\s+/g, ' ').toLowerCase().includes(normSel),
    );
    if (matchIdx >= 0) {
      const bText = blocks[matchIdx].text.replace(/\s+/g, ' ');
      const charIdx = bText.toLowerCase().indexOf(normSel);
      const beforeWords = charIdx > 0 ? extractSpokenWords(bText.slice(0, charIdx)).length : 0;
      return {
        paragraphIdx: matchIdx,
        wordCursor: beforeWords,
        blockId: blocks[matchIdx].blockId,
      };
    }
  }

  return {
    paragraphIdx: 0,
    wordCursor: 0,
    blockId: blocks[0]?.blockId,
  };
}

/**
 * Splits long text with a fast-start first chunk (`firstChunkMaxChars`) so
 * audio playback begins immediately, followed by full-sized chunks for
 * efficient steady-state synthesis.
 */
export function splitAdaptiveChunks(
  text: string,
  firstChunkMaxChars = 180,
  steadyChunkMaxChars = 480,
  baseSplitter: (t: string, maxChars?: number) => string[],
): string[] {
  const clean = text.trim();
  if (!clean) return [];
  if (clean.length <= firstChunkMaxChars) return [clean];

  const firstParts = baseSplitter(clean, firstChunkMaxChars);
  if (firstParts.length <= 1) return firstParts;

  const head = firstParts[0];
  const restStart = clean.indexOf(head);
  const remainder =
    restStart >= 0 ? clean.slice(restStart + head.length).trim() : firstParts.slice(1).join(' ');

  if (!remainder) return [head];
  return [head, ...baseSplitter(remainder, steadyChunkMaxChars)];
}

/**
 * Computes how many upcoming chunks to keep buffered ahead of the active chunk
 * using a moving average of synthesis time vs. estimated playback duration.
 *
 * Never drops below 1 when chunks remain, and caps at 3 to avoid wasting quota.
 */
export function computeSafeLookahead(params: {
  avgMsPerChar: number;
  avgRttMs: number;
  nextChunkChars: number;
  speed: number;
  remainingChunks: number;
}): number {
  const { avgMsPerChar, avgRttMs, nextChunkChars, speed, remainingChunks } = params;
  if (remainingChunks <= 0) return 0;
  // Average neural voice speaking rate ≈ 14 chars/sec at 1x speed.
  const charsPerSec = 14 * Math.max(0.5, Math.min(2.5, speed || 1));
  const estPlayDurationMs = Math.max(1800, (nextChunkChars / charsPerSec) * 1000);
  const estSynthMs = Math.max(200, avgRttMs + avgMsPerChar * nextChunkChars);
  const pressureRatio = estSynthMs / estPlayDurationMs;

  let ahead = 1;
  if (pressureRatio >= 0.85) ahead = 3;
  else if (pressureRatio >= 0.42) ahead = 2;

  return Math.max(1, Math.min(3, remainingChunks, ahead));
}
