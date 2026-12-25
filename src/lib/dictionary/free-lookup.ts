import fs from 'node:fs';
import path from 'node:path';
import { db } from '@/lib/db';

export interface PersianMeaningGroup {
  partOfSpeech: string;
  translations: Array<{
    persian: string;
    backTranslations: string[];
  }>;
}

export interface GoogleTranslateResult {
  primaryTranslation: string;
  persianMeaningsByPos: PersianMeaningGroup[];
  relatedWords: string[];
  romanization: string;
}

export interface LocalDictResult {
  word: string;
  persian: string;
  pos: string;
  phonetic: string;
}

interface GoogleDictEntry {
  word?: string;
  reverse_translation?: string[];
}

interface GoogleDictPos {
  pos?: string;
  entry?: GoogleDictEntry[];
}

let localEnFaDict: Record<string, string> | null = null;

/** Strip wrapping punctuation when selecting a word in reader text. */
export function normalizeLookupWord(raw: string): string {
  return raw
    .trim()
    .replace(/^['"“«([]+|[.,!?;:)'"»\]]+$/g, '')
    .trim();
}

/**
 * Strip cryptic legacy dictionary abbreviations (e.g. "گ‌. ش‌. ", "ت‌. م‌. ")
 * from bundled static en→fa entries so fallback Persian text stays clean.
 */
export function cleanLegacyPersianMeaning(raw: string): string {
  return raw
    .replace(/^([آ-یa-zA-Z]{1,3}\u200c?\.\s*)+/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** Load and query the bundled 50k en→fa dictionary with simple stem fallbacks. */
export function getLocalPersianMeaning(word: string): string | null {
  if (!localEnFaDict) {
    try {
      const p = path.join(process.cwd(), 'src', 'lib', 'dictionary', 'en-fa.json');
      if (fs.existsSync(p)) {
        const raw = fs.readFileSync(p, 'utf-8');
        localEnFaDict = JSON.parse(raw);
      }
    } catch (err) {
      console.error('[dictionary/free-lookup] Failed to load en-fa.json:', err);
    }
  }
  if (!localEnFaDict) return null;
  const w = normalizeLookupWord(word).toLowerCase();
  if (!w) return null;
  if (localEnFaDict[w]) return cleanLegacyPersianMeaning(localEnFaDict[w]);

  // Basic inflection fallback for plural/verb/gerund forms not listed directly
  const candidates: string[] = [];
  if (w.endsWith('ies') && w.length > 4) candidates.push(`${w.slice(0, -3)}y`);
  if (w.endsWith('es') && w.length > 3) candidates.push(w.slice(0, -2));
  if (w.endsWith('s') && w.length > 2) candidates.push(w.slice(0, -1));
  if (w.endsWith('ied') && w.length > 4) candidates.push(`${w.slice(0, -3)}y`);
  if (w.endsWith('ed') && w.length > 3) candidates.push(w.slice(0, -2), w.slice(0, -1));
  if (w.endsWith('ing') && w.length > 4) candidates.push(w.slice(0, -3), `${w.slice(0, -3)}e`);

  for (const cand of candidates) {
    if (localEnFaDict[cand]) return cleanLegacyPersianMeaning(localEnFaDict[cand]);
  }
  return null;
}

export async function lookupLocalDict(word: string): Promise<LocalDictResult | null> {
  const clean = normalizeLookupWord(word);
  if (!clean) return null;
  const wordLower = clean.toLowerCase();
  const staticMeaning = getLocalPersianMeaning(wordLower);
  if (staticMeaning) {
    return { word: clean, persian: staticMeaning, pos: '', phonetic: '' };
  }
  try {
    const entry = await db.dictionaryEntry.findUnique({
      where: { wordLower },
      select: { word: true, persian: true, pos: true, phonetic: true },
    });
    if (!entry) return null;
    return { ...entry, persian: cleanLegacyPersianMeaning(entry.persian) };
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
        const entries = (d.entry || []).filter((e) => e.word && e.word.trim());
        if (!entries.length) continue;
        const translations = entries.slice(0, 6).flatMap((e) => {
          const persian = e.word!.trim();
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
 * Resolve a Persian translation quickly using local 50k dict / DB first,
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
