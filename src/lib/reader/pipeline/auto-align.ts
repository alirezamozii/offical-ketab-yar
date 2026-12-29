import { aiChat } from '@/lib/ai';
import { tagEnglishChunks } from '@/lib/reader/pipeline/chunker';
import { buildAlignmentTranslationPrompt } from '@/lib/reader/pipeline/prompt';
import {
  extractPersianAlignment,
  MIN_ALIGNMENT_COVERAGE,
  normalizePersianForAlignment,
} from '@/lib/reader/pipeline/extractor';
import { alignBilingualSentences } from '@/lib/reader/sentence-aligner';
import type { AlignmentPair } from '@/types/alignment';

export interface AutoAlignResult {
  en: string;
  fa: string;
  a: AlignmentPair[];
  coverage: number;
  repaired: boolean;
  method: 'phrase' | 'phrase-retry' | 'sentence-fallback';
}

/**
 * Deterministic sentence-level fallback alignment using UTF-16 offsets.
 * Used when phrase-level tag coverage drops below the threshold so highlights
 * still map cleanly without any manual admin work.
 */
export function buildSentenceFallbackAlignment(en: string, fa: string): AlignmentPair[] {
  const pairs = alignBilingualSentences(en, fa, 'english');
  const result: AlignmentPair[] = [];
  let enCursor = 0;
  let faCursor = 0;
  for (const pair of pairs) {
    const enPart = pair.primary.trim();
    const faPart = pair.secondary.trim();
    if (!enPart || !faPart) continue;
    const enStart = en.indexOf(enPart, enCursor);
    const faStart = fa.indexOf(faPart, faCursor);
    if (enStart !== -1 && faStart !== -1) {
      result.push([
        [enStart, enStart + enPart.length],
        [[faStart, faStart + faPart.length]],
      ]);
      enCursor = enStart + enPart.length;
      faCursor = faStart + faPart.length;
    }
  }
  return result;
}

/**
 * Single-stage automatic English-to-Persian translation + phrase-level alignment pipeline.
 * Runs:
 * 1. Rule-based English chunking (3–7 words)
 * 2. One AI call preserving semantic `<n>...</n>` tags
 * 3. Persian normalization + UTF-16 offset extraction
 * 4. One deterministic retry if coverage < 85%
 * 5. Automatic sentence-level fallback if still below 85%
 */
export async function autoTranslateAndAlignParagraph(
  en: string,
  options?: {
    prevEn?: string;
    prevFa?: string;
    bookTitle?: string;
  },
): Promise<AutoAlignResult> {
  const { tagged, chunks } = tagEnglishChunks(en);
  if (chunks.length === 0) {
    return {
      en,
      fa: '',
      a: [],
      coverage: 0,
      repaired: false,
      method: 'sentence-fallback',
    };
  }

  const prompt = buildAlignmentTranslationPrompt(tagged, {
    prevEn: options?.prevEn,
    prevFa: options?.prevFa,
    bookTitle: options?.bookTitle,
  });

  let rawOutput = await aiChat(
    [
      { role: 'system', content: prompt.system },
      { role: 'user', content: prompt.user },
    ],
    { temperature: 0.2 },
  );

  let extracted = extractPersianAlignment(rawOutput, chunks);
  let method: AutoAlignResult['method'] = 'phrase';

  if (extracted.coverage < MIN_ALIGNMENT_COVERAGE) {
    const retryPrompt = `${prompt.user}\n\nIMPORTANT: Your previous attempt missed tags ${extracted.missingTagIds.join(', ')}. Output every tag from <1> to <${chunks.length}> cleanly and keep every Persian word inside a tag.`;
    rawOutput = await aiChat(
      [
        { role: 'system', content: prompt.system },
        { role: 'user', content: retryPrompt },
      ],
      { temperature: 0.1 },
    );
    const retryExtracted = extractPersianAlignment(rawOutput, chunks);
    if (retryExtracted.coverage >= extracted.coverage) {
      extracted = retryExtracted;
      method = 'phrase-retry';
    }
  }

  if (extracted.coverage < MIN_ALIGNMENT_COVERAGE) {
    const fallbackFa = normalizePersianForAlignment(extracted.cleanFa);
    const fallbackAlignment = buildSentenceFallbackAlignment(en, fallbackFa);
    return {
      en,
      fa: fallbackFa,
      a: fallbackAlignment,
      coverage: extracted.coverage,
      repaired: extracted.repaired,
      method: 'sentence-fallback',
    };
  }

  return {
    en,
    fa: extracted.cleanFa,
    a: extracted.alignment,
    coverage: extracted.coverage,
    repaired: extracted.repaired,
    method,
  };
}
