/**
 * src/lib/reader/pipeline/prompt.ts
 * -----------------------------------------------------------------------------
 * Single-call literary English-to-Persian translation + alignment prompt.
 * Supports optional read-only previous paragraph context (sliding window)
 * so pronouns, tone, and proper nouns stay consistent across paragraphs.
 * -----------------------------------------------------------------------------
 */

export const LITERARY_ALIGNMENT_SYSTEM_PROMPT = `You are a literary English-to-Persian translator.
Translate the tagged English paragraph into natural, fluent, literary Persian while preserving semantic alignment tags <1>...</1>, <2>...</2>, etc.

Rules:
1. Prioritize natural Persian prose over word-for-word translation.
2. Freely reorder tags to fit Persian grammar (e.g., <1>...</1> <4>...</4> <3>...</3> <2>...</2>).
3. If an English chunk maps to a split Persian phrase or compound verb, reuse the SAME tag number for both parts (e.g., <2>انتظار داشتید سر و کارشان</2> <3>به ماجراهای عجیب</3> <2>بیفتد</2>).
4. Every Persian word must be inside a tag. Do not invent new tag numbers or drop existing ones.
5. Output ONLY the tagged Persian text. Do NOT repeat the English text, code fences, or add explanations.`;

export interface BuildAlignmentPromptOptions {
  /** Read-only previous English paragraph for tone/pronoun continuity. */
  prevEn?: string;
  /** Read-only previous Persian translation for terminology consistency. */
  prevFa?: string;
  /** Optional book title for stylistic context. */
  bookTitle?: string;
}

export function buildAlignmentTranslationPrompt(
  taggedEn: string,
  options: BuildAlignmentPromptOptions = {},
): { system: string; user: string } {
  const contextLines: string[] = [];
  if (options.bookTitle) {
    contextLines.push(`Book: ${options.bookTitle}`);
  }
  if (options.prevEn && options.prevFa) {
    contextLines.push(
      'Previous paragraph (read-only context for tone/terminology — do NOT translate or include in output):',
      `EN: ${options.prevEn.trim()}`,
      `FA: ${options.prevFa.trim()}`,
      '',
    );
  }
  contextLines.push('Translate this tagged English paragraph:', taggedEn);

  return {
    system: LITERARY_ALIGNMENT_SYSTEM_PROMPT,
    user: contextLines.join('\n'),
  };
}
