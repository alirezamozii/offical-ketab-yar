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
/** Remote word ids deleted while offline (replayed on reconnect). */
const PENDING_DELETES_KEY = 'bz:offline:vocab-deletes:v1';

export const VOCAB_CHANGED_EVENT = 'ky:vocab-changed';

export function getPendingVocabDeleteIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(PENDING_DELETES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return Array.from(
      new Set(parsed.filter((x): x is string => typeof x === 'string' && x.length > 0)),
    );
  } catch {
    return [];
  }
}

function writePendingVocabDeleteIds(ids: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    const unique = Array.from(new Set(ids.filter(Boolean)));
    if (unique.length === 0) localStorage.removeItem(PENDING_DELETES_KEY);
    else localStorage.setItem(PENDING_DELETES_KEY, JSON.stringify(unique));
  } catch {
    // ignore quota
  }
}

export function addPendingVocabDelete(id: string): void {
  if (!id || id.startsWith('local-')) return;
  const current = getPendingVocabDeleteIds();
  if (current.includes(id)) return;
  current.push(id);
  writePendingVocabDeleteIds(current);
}

export function addPendingVocabDeletes(ids: string[]): void {
  const remote = ids.filter((id) => id && !id.startsWith('local-'));
  if (remote.length === 0) return;
  const current = getPendingVocabDeleteIds();
  let changed = false;
  for (const id of remote) {
    if (!current.includes(id)) {
      current.push(id);
      changed = true;
    }
  }
  if (changed) writePendingVocabDeleteIds(current);
}

export function removePendingVocabDelete(id: string): void {
  const current = getPendingVocabDeleteIds();
  const next = current.filter((x) => x !== id);
  if (next.length !== current.length) writePendingVocabDeleteIds(next);
}

/** Remove several local-only vocab entries with a single change event. */
export function removeOfflineVocabMany(ids: string[]): void {
  if (ids.length === 0) return;
  const removeSet = new Set(ids);
  const existing = getOfflineVocab();
  const removedSlugs = existing
    .filter((w) => removeSet.has(w.id))
    .map((w) => w.bookSlug)
    .filter(Boolean);
  const next = existing.filter((w) => !removeSet.has(w.id));
  writeOfflineVocab(next);
  dispatchVocabChanged(removedSlugs[0]);
}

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

export function mergeVocabLists<T extends { word: string }>(
  apiWords: T[],
  localWords: T[],
  excludeIds?: ReadonlySet<string>,
): T[] {
  const pendingDeletes = new Set<string>(getPendingVocabDeleteIds());
  if (excludeIds) {
    for (const id of excludeIds) pendingDeletes.add(id);
  }
  const isPendingDelete = (w: T): boolean => {
    const id = (w as { id?: unknown }).id;
    return typeof id === 'string' && pendingDeletes.has(id);
  };
  const seen = new Set<string>();
  const merged: T[] = [];
  for (const w of apiWords) {
    if (isPendingDelete(w)) continue;
    const k = (w.word || '').trim().toLowerCase();
    if (!k || seen.has(k)) continue;
    seen.add(k);
    merged.push(w);
  }
  for (const w of localWords) {
    if (isPendingDelete(w)) continue;
    const k = (w.word || '').trim().toLowerCase();
    if (!k || seen.has(k)) continue;
    seen.add(k);
    merged.push(w);
  }
  return merged;
}
