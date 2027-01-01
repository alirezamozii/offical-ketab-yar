/** Shared character-directory helpers for reader speaker labels and cast pages. */

export interface CharacterInfo {
  name: string;
  nameFa?: string;
  desc: string;
  farsi?: string;
  avatarUrl?: string;
}

export function normalizeCharacterKey(text: string): string {
  return text
    .replace(/[\u064B-\u065F\u0670\u200c\u200d]/g, '')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/[ؤ]/g, 'و')
    .replace(/ئ/g, 'ی')
    .replace(/[^A-Z0-9\u0600-\u06FF\s’'-]/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

/** Look up a single character name, ignoring trailing punctuation. */
export function lookupCharacter<T extends { name: string }>(
  text: string,
  characterMap?: Map<string, T>,
): T | undefined {
  if (!characterMap) return undefined;
  const cleaned = text.replace(/[,:.;!?]+$/g, '').trim();
  if (!cleaned) return undefined;
  const direct = characterMap.get(normalizeCharacterKey(cleaned));
  if (direct) return direct;
  const upper = cleaned.toUpperCase();
  return upper.length >= 2 ? characterMap.get(upper) : undefined;
}

// Separators used for joint speaker labels like HORATIO/MARCELLUS,
// ROSENCRANTZ/GUILDENSTERN, CORNELIUS/VOLTEMAND, "A & B", or Persian "A و B".
const LABEL_SPLIT_RE = /(\s*(?:\/|\\|&|\+|,|،|;|\s+و\s+|\band\b)\s*)/i;

export interface CharacterLabelSegment<T> {
  text: string;
  info?: T;
}

/**
 * Split a speaker label into segments, resolving each name against the
 * character map. Non-character parts (stage asides, punctuation, separators)
 * are kept as plain segments so the original label text is preserved.
 */
export function splitCharacterLabel<T extends { name: string }>(
  text: string,
  characterMap?: Map<string, T>,
): CharacterLabelSegment<T>[] {
  if (!characterMap || !text) return [{ text }];
  const pieces = text.split(LABEL_SPLIT_RE);
  const segments: CharacterLabelSegment<T>[] = [];
  for (let i = 0; i < pieces.length; i++) {
    const piece = pieces[i];
    if (!piece) continue;
    // Odd indices are separators from the capturing group.
    if (i % 2 === 1) {
      segments.push({ text: piece });
      continue;
    }
    const info = lookupCharacter(piece, characterMap);
    if (info) {
      segments.push({ text: piece, info });
    } else {
      // Some labels carry a trailing/leading separator-less token fragment;
      // fall back to plain text.
      segments.push({ text: piece });
    }
  }
  return segments;
}

/** Resolve all characters referenced by a possibly joint speaker label. */
export function lookupCharacters<T extends { name: string }>(
  text: string,
  characterMap?: Map<string, T>,
): T[] {
  if (!characterMap || !text) return [];
  const seen = new Set<T>();
  const out: T[] = [];
  for (const seg of splitCharacterLabel(text, characterMap)) {
    if (seg.info && !seen.has(seg.info)) {
      seen.add(seg.info);
      out.push(seg.info);
    }
  }
  return out;
}
