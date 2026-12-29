import { db, isDbOffline } from '@/lib/db';
import {
  getOfflineDictStatus,
  lookupOfflineEnEn,
  lookupOfflineEnFa,
  lookupOfflineFreqRank,
  lookupOfflineIpa,
  type OfflineDictStatus,
  type OfflineEnEnEntry,
  type OfflineEnFaEntry,
  type OfflinePersianMeaningGroup,
} from '@/lib/dictionary/offline-db';

export type PersianMeaningGroup = OfflinePersianMeaningGroup;
export type { OfflineDictStatus, OfflineEnEnEntry, OfflineEnFaEntry };

export interface GoogleTranslateResult {
  primaryTranslation: string;
  persianMeaningsByPos: PersianMeaningGroup[];
  relatedWords: string[];
  romanization: string;
}

export interface LocalDictResult {
  word: string;
  persian: string;
  fullDefinition?: string;
  persianMeaningsByPos?: PersianMeaningGroup[];
  pos: string;
  phonetic: string;
  baseWord?: string;
  matchedForm?: string;
  sections?: string[];
  source?: string;
}

interface GoogleDictEntry {
  word?: string;
  reverse_translation?: string[];
}

interface GoogleDictPos {
  pos?: string;
  entry?: GoogleDictEntry[];
}

/** Strip wrapping punctuation when selecting a word in reader text. */
export function normalizeLookupWord(raw: string): string {
  return raw
    .trim()
    .replace(/^['"“«([]+|[.,!?;:)'"»\]]+$/g, '')
    .trim();
}

/**
 * Strip cryptic legacy dictionary abbreviations (e.g. "گ‌. ش‌. ", "ت‌. م‌. ")
 * from older DB rows so Persian text stays clean.
 */
export function cleanLegacyPersianMeaning(raw: string): string {
  return raw
    .replace(/^([آ-یa-zA-Z]{1,3}\u200c?\.\s*)+/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** Synchronous offline English→Persian lookup (backed by local SQLite DB). */
export function getLocalPersianMeaning(word: string): string | null {
  const hit = lookupOfflineEnFa(word);
  return hit?.persian || null;
}

/** Offline English→English lookup (backed by Wordset/WordNet table in local SQLite DB). */
export function lookupOfflineEnglish(word: string): OfflineEnEnEntry | null {
  const clean = normalizeLookupWord(word);
  if (!clean) return null;
  return lookupOfflineEnEn(clean);
}

export { getOfflineDictStatus, lookupOfflineIpa, lookupOfflineFreqRank };

/**
 * Tier 1 instant local lookup:
 *   1. Local indexed SQLite (`shahabahreini/English-Persian-Dictionary v3.1.0`)
 *   2. Optional PostgreSQL `DictionaryEntry` cache if DB is connected
 */
export async function lookupLocalDict(word: string): Promise<LocalDictResult | null> {
  const clean = normalizeLookupWord(word);
  if (!clean) return null;

  const offlineHit = lookupOfflineEnFa(clean);
  if (offlineHit) {
    return {
      word: clean,
      persian: offlineHit.persian,
      fullDefinition: offlineHit.fullDefinition,
      persianMeaningsByPos: offlineHit.persianMeaningsByPos,
      pos: offlineHit.pos,
      phonetic: '',
      baseWord:
        offlineHit.headword.toLowerCase() !== clean.toLowerCase() ? offlineHit.headword : undefined,
      matchedForm: offlineHit.matchedForm,
      sections: offlineHit.sections,
      source: offlineHit.source,
    };
  }

  if (isDbOffline()) return null;

  try {
    const wordLower = clean.toLowerCase();
    const entry = await db.dictionaryEntry.findUnique({
      where: { wordLower },
      select: { word: true, persian: true, pos: true, phonetic: true },
    });
    if (!entry) return null;
    return {
      ...entry,
      persian: cleanLegacyPersianMeaning(entry.persian),
      source: 'db-cache',
    };
  } catch {
    return null;
  }
}

/**
 * Free, zero-API-key Google Translate endpoint (`client=gtx`).
 * Works for single words (returning `dt=bd` POS-grouped meanings) and phrases/sentences (`dt=t`).
 */
export async function lookupGoogleTranslate(
  text: string,
  sourceLang = 'en',
  targetLang = 'fa',
): Promise<GoogleTranslateResult | null> {
  const clean = text.trim();
  if (!clean) return null;
  const fetchOnce = async (timeoutMs: number) => {
    const url =
      `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sourceLang)}&tl=${encodeURIComponent(targetLang)}&hl=en` +
      `&dt=t&dt=bd&dt=rm&dj=1&q=${encodeURIComponent(clean)}`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
        Accept: 'application/json',
      },
    });
    if (!res.ok) return null;
    return res.json();
  };

  try {
    let data = await fetchOnce(6000).catch(() => null);
    if (!data) {
      data = await fetchOnce(6000).catch(() => null);
    }
    if (!data || typeof data !== 'object') return null;

    let primaryTranslation = '';
    if (Array.isArray(data.sentences)) {
      primaryTranslation = data.sentences
        .map((s: { trans?: string }) => s.trans || '')
        .join('')
        .trim();
    }

    let romanization = '';
    if (Array.isArray(data.sentences)) {
      for (const s of data.sentences as Array<{ src_translit?: string }>) {
        if (s.src_translit) {
          romanization = s.src_translit.trim();
          break;
        }
      }
    }

    const persianMeaningsByPos: PersianMeaningGroup[] = [];
    if (Array.isArray(data.dict)) {
      const seenPersian = new Set<string>();
      for (const d of data.dict as unknown as GoogleDictPos[]) {
        const entries = (d.entry || []).filter((e) => typeof e.word === 'string' && e.word.trim());
        if (!entries.length) continue;
        const translations = entries.slice(0, 6).flatMap((e) => {
          const persian = (e.word || '').trim();
          if (!persian) return [];
          const key = `${d.pos || ''}:${persian}`;
          if (seenPersian.has(key)) return [];
          seenPersian.add(key);
          return [
            {
              persian,
              backTranslations: (e.reverse_translation || []).slice(0, 3),
            },
          ];
        });
        if (translations.length) {
          persianMeaningsByPos.push({
            partOfSpeech: d.pos || '',
            translations,
          });
        }
      }
    }

    const relatedWords: string[] = Array.isArray(data.related)
      ? (data.related as string[]).filter((w) => typeof w === 'string' && w.trim()).slice(0, 6)
      : [];

    // Avoid echoing untranslated English text back as a Persian translation
    if (
      primaryTranslation.toLowerCase() === clean.toLowerCase() &&
      persianMeaningsByPos.length === 0
    ) {
      primaryTranslation = '';
    }

    return { primaryTranslation, persianMeaningsByPos, relatedWords, romanization };
  } catch {
    return null;
  }
}

/** Free MyMemory fallback when Google Translate is unreachable. */
export async function lookupMyMemory(word: string): Promise<string> {
  try {
    const clean = word.trim();
    if (!clean) return '';
    const res = await fetch(
      `https://api.mymemory.translated.net/get?q=${encodeURIComponent(clean)}&langpair=en|fa`,
      { signal: AbortSignal.timeout(2500), headers: { Accept: 'application/json' } },
    );
    if (!res.ok) return '';
    const data = await res.json();
    const text = data?.responseData?.translatedText;
    if (
      typeof text === 'string' &&
      text.trim() &&
      !/^[A-Z\s]+$/i.test(text.trim()) &&
      text.trim().toLowerCase() !== clean.toLowerCase()
    ) {
      return text.trim();
    }
    return '';
  } catch {
    return '';
  }
}

export async function autoCacheDictionaryEntry(
  word: string,
  persian: string,
  pos: string,
  phonetic: string,
) {
  const clean = normalizeLookupWord(word);
  if (!clean || !persian) return;
  const wordLower = clean.toLowerCase();
  if (isDbOffline()) return;
  try {
    await db.dictionaryEntry.upsert({
      where: { wordLower },
      update: {
        persian,
        pos: pos || undefined,
        phonetic: phonetic || undefined,
      },
      create: {
        word: clean,
        wordLower,
        persian,
        pos: pos || '',
        phonetic: phonetic || '',
      },
    });
  } catch {
    // Cache persistence is best-effort
  }
}

/**
 * Resolve a Persian translation quickly using offline SQLite v3.1 DB first,
 * then free Google Translate, then MyMemory fallback.
 */
export async function resolveFastPersianMeaning(word: string): Promise<string> {
  const clean = normalizeLookupWord(word);
  if (!clean) return '';

  const local = await lookupLocalDict(clean);
  if (local?.persian?.trim()) {
    return local.persian.trim();
  }

  const google = await lookupGoogleTranslate(clean, 'en', 'fa');
  const googleMeaning =
    google?.primaryTranslation ||
    google?.persianMeaningsByPos?.[0]?.translations?.[0]?.persian ||
    '';
  if (googleMeaning.trim()) {
    const pos = google?.persianMeaningsByPos?.[0]?.partOfSpeech || '';
    const phonetic = google?.romanization ? `/${google.romanization}/` : '';
    void autoCacheDictionaryEntry(clean, googleMeaning.trim(), pos, phonetic);
    return googleMeaning.trim();
  }

  const fallback = await lookupMyMemory(clean);
  if (fallback.trim()) {
    void autoCacheDictionaryEntry(clean, fallback.trim(), '', '');
    return fallback.trim();
  }

  return '';
}
