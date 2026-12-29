/**
 * Local offline vocabulary store (`bz:offline:vocab:v1`).
 *
 * Ensures adding, listing, deleting, and playing ALL 6 vocabulary games work
 * seamlessly even when PostgreSQL is offline or the user is disconnected!
 */

export interface OfflineVocabEntry {
  id: string;
  word: string;
  definition: string;
  translation: string;
  context: string;
  bookSlug: string;
  createdAt: string;
}

const STORAGE_KEY = 'bz:offline:vocab:v1';

export const VOCAB_CHANGED_EVENT = 'ky:vocab-changed';

export function dispatchVocabChanged(bookSlug?: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(VOCAB_CHANGED_EVENT, { detail: { bookSlug } }));
  } catch {
    // ignore environments without CustomEvent
  }
}

export const SAMPLE_DEMO_WORDS: Omit<OfflineVocabEntry, 'id' | 'createdAt'>[] = [
  {
    word: 'Resilient',
    translation: 'تاب‌آور، مقاوم',
    definition: 'able to recover quickly from difficulties',
    context: 'She stayed resilient through the hard winter.',
    bookSlug: 'of-mice-and-men',
  },
  {
    word: 'Curiosity',
    translation: 'کنجکاوی',
    definition: 'a strong desire to know or learn something',
    context: 'Curiosity opened the door to a new world.',
    bookSlug: 'of-mice-and-men',
  },
  {
    word: 'Ephemeral',
    translation: 'زودگذر، کوتاه‌مدت',
    definition: 'lasting for a very short time',
    context: 'The morning mist was ephemeral and quiet.',
    bookSlug: 'of-mice-and-men',
  },
  {
    word: 'Journey',
    translation: 'سفر، مسیر',
    definition: 'an act of traveling from one place to another',
    context: 'Every long journey starts with one small step.',
    bookSlug: 'of-mice-and-men',
  },
  {
    word: 'Harmony',
    translation: 'هماهنگی، آرامش',
    definition: 'a pleasing arrangement or peaceful agreement',
    context: 'The house felt full of warmth and harmony.',
    bookSlug: 'of-mice-and-men',
  },
  {
    word: 'Whisper',
    translation: 'زمزمه کردن',
    definition: 'to speak very softly using one’s breath',
    context: 'He leaned close to whisper the secret.',
    bookSlug: 'of-mice-and-men',
  },
];

export function getOfflineVocab(): OfflineVocabEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeOfflineVocab(items: OfflineVocabEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

export function addOfflineVocab(
  input: Omit<OfflineVocabEntry, 'id' | 'createdAt'>,
): OfflineVocabEntry {
  const existing = getOfflineVocab();
  const key = input.word.trim().toLowerCase();
  const found = existing.find((w) => w.word.trim().toLowerCase() === key);
  if (found) return found;
  const entry: OfflineVocabEntry = {
    ...input,
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
  };
  writeOfflineVocab([entry, ...existing]);
  dispatchVocabChanged(input.bookSlug);
  return entry;
}

export function removeOfflineVocab(id: string): void {
  const existing = getOfflineVocab();
  const removed = existing.find((w) => w.id === id);
  writeOfflineVocab(existing.filter((w) => w.id !== id));
  dispatchVocabChanged(removed?.bookSlug);
}

export function seedSampleOfflineVocab(): OfflineVocabEntry[] {
  const existing = getOfflineVocab();
  const keys = new Set(existing.map((w) => w.word.trim().toLowerCase()));
  const added: OfflineVocabEntry[] = [];
  for (const item of SAMPLE_DEMO_WORDS) {
    if (keys.has(item.word.toLowerCase())) continue;
    added.push({
      ...item,
      id: `local-sample-${item.word.toLowerCase()}`,
      createdAt: new Date().toISOString(),
    });
  }
  const next = [...added, ...existing];
  writeOfflineVocab(next);
  return next;
}

export function mergeVocabLists<T extends { word: string }>(apiWords: T[], localWords: T[]): T[] {
  const seen = new Set<string>();
  const merged: T[] = [];
  for (const w of apiWords) {
    const k = (w.word || '').trim().toLowerCase();
    if (!k || seen.has(k)) continue;
    seen.add(k);
    merged.push(w);
  }
  for (const w of localWords) {
    const k = (w.word || '').trim().toLowerCase();
    if (!k || seen.has(k)) continue;
    seen.add(k);
    merged.push(w);
  }
  return merged;
}
