/**
 * src/lib/reader/pipeline/chunker.ts
 * -----------------------------------------------------------------------------
 * Zero-AI English natural-boundary chunker for single-stage alignment.
 * Splits English prose into 3-7 word semantic chunks at punctuation and
 * natural conjunction/relative boundaries, returning UTF-16 offsets and
 * `<1>...</1>` tagged text ready for the translation prompt.
 * -----------------------------------------------------------------------------
 */

import type { RangeTuple } from '@/types/alignment';

export const BREAK_WORDS = new Set([
  'that',
  'which',
  'who',
  'because',
  'before',
  'after',
  'while',
  'although',
  'though',
  'when',
  'where',
  'if',
  'unless',
  'until',
  'but',
  'and',
]);

export interface TaggedChunkResult {
  /** Text wrapped in sequential `<1>...</1> <2>...</2>` tags. */
  tagged: string;
  /** Raw UTF-16 `[start, end]` ranges against the input `enText`. */
  chunks: RangeTuple[];
}

export function tagEnglishChunks(enText: string): TaggedChunkResult {
  if (!enText || !enText.trim()) {
    return { tagged: '', chunks: [] };
  }

  const tokens = [...enText.matchAll(/\S+/g)];
  if (tokens.length === 0) {
    return { tagged: '', chunks: [] };
  }

  const chunks: RangeTuple[] = [];
  let startIdx = 0;

  for (let i = 0; i < tokens.length; i++) {
    const word = tokens[i][0];
    const count = i - startIdx + 1;
    const endsWithPunct = /[,;:—–.!?]$/.test(word);
    const nextToken = i + 1 < tokens.length ? tokens[i + 1][0] : '';
    const nextClean = nextToken.toLowerCase().replace(/^[^\w]+|[^\w]+$/g, '');
    const nextIsBreak = nextClean.length > 0 && BREAK_WORDS.has(nextClean);

    const shouldSplit =
      i === tokens.length - 1 ||
      (count >= 3 && endsWithPunct) ||
      (count >= 4 && nextIsBreak) ||
      count >= 7;

    if (shouldSplit) {
      const start = tokens[startIdx].index ?? 0;
      const end = (tokens[i].index ?? 0) + word.length;
      chunks.push([start, end]);
      startIdx = i + 1;
    }
  }

  const tagged = chunks
    .map(([s, e], idx) => `<${idx + 1}>${enText.slice(s, e)}</${idx + 1}>`)
    .join(' ');

  return { tagged, chunks };
}
