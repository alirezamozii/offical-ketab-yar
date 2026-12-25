import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { aiDictionary, type DifficultyLevel, type FrequencyBand } from '@/lib/ai';
import { aiRateLimit } from '@/lib/rate-limit';
import { parseBody } from '@/lib/api-validate';
import {
  autoCacheDictionaryEntry,
  lookupGoogleTranslate,
  lookupLocalDict,
  lookupMyMemory,
  normalizeLookupWord,
  type PersianMeaningGroup,
} from '@/lib/dictionary/free-lookup';

export type { PersianMeaningGroup };

/**
 * POST /api/dictionary
 *
 * Free, zero-cost, anti-fragile multi-tier hybrid dictionary aggregator.
 * Every network source runs IN PARALLEL (Promise.allSettled) and results are
 * merged, so the response time is the slowest single source (~300-400ms
 * typical), never the sum. Any source can fail without breaking the rest.
 *
 *   Tier 0  In-memory TTL cache (hot words, sub-millisecond)
 *   Tier 1  Local 50k en→fa JSON + PostgreSQL DictionaryEntry (instant)
 *   Tier 2  Google Dictionary endpoint (`dt=bd`, the Chrome-extension dict)
 *           — multi-meaning Persian translations grouped by part of speech
 *             with reverse translations; the highest-quality free en→fa source
 *   Tier 3  Free Dictionary API (dictionaryapi.dev)
 *           — English definitions, IPA phonetics, human audio MP3, examples
 *   Tier 4  Datamuse — synonyms, antonyms, related words, frequency (CEFR)
 *   Tier 5  Wiktionary REST — deeper definitions
 *   Tier 6  MyMemory — Persian fallback when Google is unreachable
 *   Tier 7  AI dictionary — last resort for rare phrases/idioms
 */

// ── Tier 0: in-memory TTL cache ────────────────────────────────────────────
interface MemCacheEntry {
  at: number;
  payload: Record<string, unknown>;
}
const MEM_CACHE_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
const MEM_CACHE_MAX = 1000;
const memCache = new Map<string, MemCacheEntry>();

function memGet(key: string): Record<string, unknown> | null {
  const hit = memCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > MEM_CACHE_TTL_MS) {
    memCache.delete(key);
    return null;
  }
  return hit.payload;
}

function memSet(key: string, payload: Record<string, unknown>) {
  if (memCache.size >= MEM_CACHE_MAX) {
    const oldest = memCache.keys().next().value;
    if (oldest !== undefined) memCache.delete(oldest);
  }
  memCache.set(key, { at: Date.now(), payload });
}

const DICT_CACHE_CONTROL = 'public, max-age=86400, s-maxage=604800';

const MAX_WORD_CHARS = 200;
const MAX_CONTEXT_CHARS = 2_000;

const DictionarySchema = z.object({
  word: z
    .string({ error: 'کلمه‌ای برای جست‌وجو وارد نشده است.' })
    .trim()
    .min(1, 'کلمه‌ای برای جست‌وجو وارد نشده است.')
    .max(MAX_WORD_CHARS, `کلمه نمی‌تواند بیشتر از ${MAX_WORD_CHARS} کاراکتر باشد.`),
  context: z
    .string()
    .trim()
    .max(MAX_CONTEXT_CHARS, `زمینه نمی‌تواند بیشتر از ${MAX_CONTEXT_CHARS} کاراکتر باشد.`)
    .optional()
    .or(z.literal('')),
});

// ── Tier 3: Free Dictionary API (dictionaryapi.dev) ────────────────────────
interface FreeDictMeaning {
  partOfSpeech: string;
  definitions: Array<{
    definition: string;
    example?: string;
    synonyms?: string[];
    antonyms?: string[];
  }>;
  synonyms?: string[];
  antonyms?: string[];
}
interface FreeDictPhonetic {
  text?: string;
  audio?: string;
}
interface FreeDictResponse {
  word: string;
  phonetic?: string;
  phonetics: FreeDictPhonetic[];
  meanings: FreeDictMeaning[];
  origin?: string;
}

interface FreeDictResult {
  meanings: Array<{ pos: string; definitionEn: string; example?: string }>;
  phonetic: string;
  audioUrl: string | null;
  synonyms: string[];
  antonyms: string[];
  origin?: string;
}

async function lookupFreeDictionaryApi(word: string): Promise<FreeDictResult | null> {
  try {
    const res = await fetch(
      `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word.toLowerCase().trim())}`,
      {
        signal: AbortSignal.timeout(1500),
        headers: { Accept: 'application/json' },
      },
    );
    if (!res.ok) return null;
    const data: FreeDictResponse[] = await res.json();
    if (!Array.isArray(data) || data.length === 0) return null;

    const entry = data[0];
    const meanings = (entry.meanings || [])
      .flatMap((m) =>
        (m.definitions || []).map((d) => ({
          pos: m.partOfSpeech || '',
          definitionEn: d.definition || '',
          example: d.example,
        })),
      )
      .filter((m) => m.definitionEn.length > 0);

    const synSet = new Set<string>();
    const antSet = new Set<string>();
    for (const m of entry.meanings || []) {
      for (const s of m.synonyms || []) if (s && s !== word) synSet.add(s);
      for (const a of m.antonyms || []) if (a && a !== word) antSet.add(a);
      for (const d of m.definitions || []) {
        for (const s of d.synonyms || []) if (s && s !== word) synSet.add(s);
        for (const a of d.antonyms || []) if (a && a !== word) antSet.add(a);
      }
    }

    const phonetic = entry.phonetic || entry.phonetics?.find((p) => p.text)?.text || '';
    const audioUrl = entry.phonetics?.find((p) => p.audio && p.audio.length > 0)?.audio || null;

    return {
      meanings,
      phonetic,
      audioUrl,
      synonyms: Array.from(synSet).slice(0, 8),
      antonyms: Array.from(antSet).slice(0, 8),
      origin: entry.origin,
    };
  } catch {
    return null;
  }
}

// ── Tier 4: Datamuse (synonyms, antonyms, related, frequency) ──────────────
interface DatamuseResult {
  synonyms: string[];
  antonyms: string[];
  relatedWords: string[];
  frequencyScore: number;
  primaryDef?: string;
  primaryPos?: string;
}

async function lookupDatamuse(word: string): Promise<DatamuseResult | null> {
  const cleanWord = word.toLowerCase().trim();
  try {
    const [synRes, antRes, trgRes, metaRes] = await Promise.allSettled([
      fetch(`https://api.datamuse.com/words?rel_syn=${encodeURIComponent(cleanWord)}&max=8`, {
        signal: AbortSignal.timeout(2200),
      }),
      fetch(`https://api.datamuse.com/words?rel_ant=${encodeURIComponent(cleanWord)}&max=8`, {
        signal: AbortSignal.timeout(2200),
      }),
      fetch(`https://api.datamuse.com/words?rel_trg=${encodeURIComponent(cleanWord)}&max=8`, {
        signal: AbortSignal.timeout(2200),
      }),
      fetch(`https://api.datamuse.com/words?sp=${encodeURIComponent(cleanWord)}&md=dpfs&max=1`, {
        signal: AbortSignal.timeout(2200),
      }),
    ]);

    const synonyms: string[] = [];
    const antonyms: string[] = [];
    const relatedWords: string[] = [];
    let frequencyScore = 0;
    let primaryDef: string | undefined;
    let primaryPos: string | undefined;

    if (synRes.status === 'fulfilled' && synRes.value.ok) {
      const data = await synRes.value.json();
      if (Array.isArray(data)) {
        synonyms.push(...data.map((item) => String(item.word)).filter(Boolean));
      }
    }

    if (antRes.status === 'fulfilled' && antRes.value.ok) {
      const data = await antRes.value.json();
      if (Array.isArray(data)) {
        antonyms.push(...data.map((item) => String(item.word)).filter(Boolean));
      }
    }

    if (trgRes.status === 'fulfilled' && trgRes.value.ok) {
      const data = await trgRes.value.json();
      if (Array.isArray(data)) {
        relatedWords.push(...data.map((item) => String(item.word)).filter(Boolean));
      }
    }

    if (metaRes.status === 'fulfilled' && metaRes.value.ok) {
      const data = await metaRes.value.json();
      if (Array.isArray(data) && data[0]) {
        const item = data[0];
        if (Array.isArray(item.tags)) {
          for (const t of item.tags) {
            if (typeof t === 'string' && t.startsWith('f:')) {
              frequencyScore = parseFloat(t.slice(2)) || 0;
            } else if (typeof t === 'string' && ['n', 'v', 'adj', 'adv', 'u'].includes(t)) {
              primaryPos =
                t === 'n'
                  ? 'noun'
                  : t === 'v'
                    ? 'verb'
                    : t === 'adj'
                      ? 'adjective'
                      : t === 'adv'
                        ? 'adverb'
                        : t;
            }
          }
        }
        if (Array.isArray(item.defs) && item.defs[0]) {
          const rawDef = String(item.defs[0]);
          const tabIdx = rawDef.indexOf('\t');
          primaryDef = tabIdx !== -1 ? rawDef.slice(tabIdx + 1).trim() : rawDef.trim();
        }
      }
    }

    return {
      synonyms: synonyms.slice(0, 6),
      antonyms: antonyms.slice(0, 6),
      relatedWords: relatedWords.slice(0, 6),
      frequencyScore,
      primaryDef,
      primaryPos,
    };
  } catch {
    return null;
  }
}

// ── Tier 5: Wiktionary REST (deeper definitions) ───────────────────────────
interface WiktionaryDefinition {
  definition: string;
  parsedExamples?: Array<{ example: string }>;
}
interface WiktionaryLanguageEntry {
  partOfSpeech: string;
  language: string;
  definitions: WiktionaryDefinition[];
}
interface WiktionaryResponse {
  [language: string]: WiktionaryLanguageEntry[];
}

interface WiktionaryResult {
  etymology: string | null;
  extraMeanings: Array<{ pos: string; definitionEn: string; example?: string }>;
}

async function lookupWiktionary(word: string): Promise<WiktionaryResult | null> {
  try {
    const res = await fetch(
      `https://en.wiktionary.org/api/rest_v1/page/definition/${encodeURIComponent(word.toLowerCase().trim())}`,
      {
        signal: AbortSignal.timeout(2500),
        headers: { Accept: 'application/json' },
      },
    );
    if (!res.ok) return null;
    const data: WiktionaryResponse = await res.json();
    if (!data || typeof data !== 'object') return null;

    const enEntries = data.en || [];
    const extraMeanings = enEntries
      .flatMap((entry) =>
        (entry.definitions || []).map((def) => ({
          pos: entry.partOfSpeech || '',
          definitionEn: def.definition?.replace(/<[^>]+>/g, '').trim() || '',
          example: def.parsedExamples?.[0]?.example?.replace(/<[^>]+>/g, '').trim(),
        })),
      )
      .filter((m) => m.definitionEn.length > 0)
      .slice(0, 4);

    return { etymology: null, extraMeanings };
  } catch {
    return null;
  }
}

// ── Helpers: CEFR & frequency ──────────────────────────────────────────────
function determineDifficultyLevel(
  word: string,
  freqScore?: number,
  explicitLevel?: string,
): DifficultyLevel {
  if (explicitLevel && ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].includes(explicitLevel.toUpperCase())) {
    return explicitLevel.toUpperCase() as DifficultyLevel;
  }

  if (typeof freqScore === 'number' && freqScore > 0) {
    if (freqScore >= 70) return 'A1';
    if (freqScore >= 35) return 'A2';
    if (freqScore >= 12) return 'B1';
    if (freqScore >= 3) return 'B2';
    if (freqScore >= 0.8) return 'C1';
    return 'C2';
  }

  const len = word.trim().length;
  if (len <= 4) return 'A1';
  if (len <= 6) return 'A2';
  if (len <= 8) return 'B1';
  if (len <= 11) return 'B2';
  return 'C1';
}

function determineFrequencyBand(freqScore?: number, diff?: DifficultyLevel): FrequencyBand {
  if (typeof freqScore === 'number' && freqScore > 0) {
    if (freqScore >= 25) return 'common';
    if (freqScore >= 3) return 'uncommon';
    return 'rare';
  }
  if (diff === 'A1' || diff === 'A2') return 'common';
  if (diff === 'B1' || diff === 'B2') return 'uncommon';
  return 'rare';
}

function deduplicateMeanings(
  freeApiMeanings: Array<{ pos: string; definitionEn: string; example?: string }> | undefined,
  wiktionaryMeanings: Array<{ pos: string; definitionEn: string; example?: string }> | undefined,
): Array<{ pos: string; definitionEn: string; example?: string }> {
  const meanings = [...(freeApiMeanings || [])];
  if (wiktionaryMeanings) {
    for (const wm of wiktionaryMeanings) {
      if (!meanings.some((m) => m.definitionEn.toLowerCase() === wm.definitionEn.toLowerCase())) {
        meanings.push(wm);
      }
    }
  }
  return meanings;
}

// ── Main handler ───────────────────────────────────────────────────────────
export async function POST(req: NextRequest) {
  const blocked = await aiRateLimit(req, { anonLimit: 60, authLimit: 200, name: 'dictionary' });
  if (blocked) return blocked;

  const parsed = await parseBody(req, DictionarySchema);
  if (!parsed.ok) return parsed.response;

  const { word, context } = parsed.data;
  const cleanWord = normalizeLookupWord(word) || word.trim();
  const cleanContext = (context || '').trim();
  const hasDistinctContext =
    cleanContext.length > 0 && cleanContext.toLowerCase() !== cleanWord.toLowerCase();
  const cacheKey = `${cleanWord.toLowerCase()}::${hasDistinctContext ? cleanContext.slice(0, 100).toLowerCase() : ''}`;

  // Tier 0: hot in-memory cache
  const cached = memGet(cacheKey);
  if (cached) {
    return NextResponse.json(cached, { headers: { 'Cache-Control': DICT_CACHE_CONTROL } });
  }

  // Tier 1 + Tiers 2-5 + optional Google context sentence translation all run in parallel
  const [localRes, googleRes, freeApiRes, datamuseRes, wiktionaryRes, contextRes] =
    await Promise.allSettled([
      lookupLocalDict(cleanWord),
      lookupGoogleTranslate(cleanWord, 'en', 'fa'),
      lookupFreeDictionaryApi(cleanWord),
      lookupDatamuse(cleanWord),
      lookupWiktionary(cleanWord),
      hasDistinctContext
        ? lookupGoogleTranslate(cleanContext.slice(0, 350), 'en', 'fa')
        : Promise.resolve(null),
    ]);

  const local = localRes.status === 'fulfilled' ? localRes.value : null;
  const google = googleRes.status === 'fulfilled' ? googleRes.value : null;
  const freeApi = freeApiRes.status === 'fulfilled' ? freeApiRes.value : null;
  const datamuse = datamuseRes.status === 'fulfilled' ? datamuseRes.value : null;
  const wiktionary = wiktionaryRes.status === 'fulfilled' ? wiktionaryRes.value : null;
  const contextGoogle = contextRes.status === 'fulfilled' ? contextRes.value : null;
  const contextTranslation = contextGoogle?.primaryTranslation?.trim() || '';

  // Persian translation priority: Google Translate/dict (clean, structured) →
  // local 50k/DB → MyMemory fallback (only when both above are empty).
  let translation =
    google?.primaryTranslation ||
    google?.persianMeaningsByPos?.[0]?.translations?.[0]?.persian ||
    local?.persian ||
    '';
  if (!translation) {
    translation = await lookupMyMemory(cleanWord);
  }

  if (local || google || freeApi || wiktionary || datamuse || translation) {
    const meanings = deduplicateMeanings(freeApi?.meanings, wiktionary?.extraMeanings);
    const synonymsSet = new Set<string>([
      ...(freeApi?.synonyms || []),
      ...(datamuse?.synonyms || []),
    ]);
    synonymsSet.delete(cleanWord.toLowerCase());
    const antonymsSet = new Set<string>([
      ...(freeApi?.antonyms || []),
      ...(datamuse?.antonyms || []),
    ]);
    antonymsSet.delete(cleanWord.toLowerCase());
    const relatedSet = new Set<string>([
      ...(datamuse?.relatedWords || []),
      ...(google?.relatedWords || []),
    ]);
    relatedSet.delete(cleanWord.toLowerCase());

    const partOfSpeech = (
      google?.persianMeaningsByPos?.[0]?.partOfSpeech ||
      local?.pos ||
      freeApi?.meanings?.[0]?.pos ||
      datamuse?.primaryPos ||
      meanings[0]?.pos ||
      ''
    ).trim();

    const phonetic = (
      freeApi?.phonetic ||
      local?.phonetic ||
      (google?.romanization ? `/${google.romanization}/` : '') ||
      ''
    ).trim();

    const difficultyLevel = determineDifficultyLevel(cleanWord, datamuse?.frequencyScore);
    const frequencyBand = determineFrequencyBand(datamuse?.frequencyScore, difficultyLevel);

    const persianMeaningsByPos = google?.persianMeaningsByPos || [];
    const synonyms = Array.from(synonymsSet).slice(0, 8);
    const antonyms = Array.from(antonymsSet).slice(0, 8);
    const relatedWords = Array.from(relatedSet).slice(0, 8);
    const definition =
      freeApi?.meanings?.[0]?.definitionEn ||
      wiktionary?.extraMeanings?.[0]?.definitionEn ||
      datamuse?.primaryDef ||
      '';

    // Only cache responses that include a real Google Translate / structured
    // result so transient timeouts never pin stale local abbreviations.
    const hasGoogle = Boolean(google?.primaryTranslation || google?.persianMeaningsByPos?.length);
    const isRich =
      hasGoogle &&
      (persianMeaningsByPos.length > 0 ||
        meanings.length > 0 ||
        synonyms.length > 0 ||
        antonyms.length > 0 ||
        Boolean(definition));
    const payload: Record<string, unknown> = {
      word: cleanWord,
      translation,
      persian: translation, // backwards-compat alias
      ...(contextTranslation ? { contextTranslation } : {}),
      persianMeaningsByPos: google?.persianMeaningsByPos || [],
      partOfSpeech,
      pos: partOfSpeech, // backwards-compat alias
      phonetic,
      audioUrl: freeApi?.audioUrl || `/api/tts?text=${encodeURIComponent(cleanWord)}&lang=en`,
      definition,
      example: freeApi?.meanings?.[0]?.example || wiktionary?.extraMeanings?.[0]?.example || '',
      meanings,
      synonyms,
      antonyms,
      relatedWords,
      difficultyLevel,
      frequencyBand,
      etymology: wiktionary?.etymology || freeApi?.origin || '',
      source:
        [
          local ? 'local' : null,
          google?.persianMeaningsByPos?.length
            ? 'google-dict'
            : google?.primaryTranslation || contextTranslation
              ? 'google-translate'
              : null,
          freeApi ? 'api' : null,
          datamuse ? 'datamuse' : null,
          wiktionary ? 'wiktionary' : null,
        ]
          .filter(Boolean)
          .join('+') || 'free-network',
    };

    if (isRich) memSet(cacheKey, payload);

    // Persist the resolved translation for cold-start lookups
    if (!local && translation) {
      void autoCacheDictionaryEntry(cleanWord, translation, partOfSpeech, phonetic);
    }

    return NextResponse.json(payload, { headers: { 'Cache-Control': DICT_CACHE_CONTROL } });
  }

  // ── Degraded-response guard ───────────────────────────────────────────────
  // We have *something* (e.g. only a bare translation) but no structured
  // content: serve it without caching it, so a transient upstream outage
  // (dictionaryapi.dev 530s regularly) doesn't pin a hollow payload for days.

  // Tier 7: AI fallback — rare phrases/idioms the free sources don't know
  const result = await aiDictionary(cleanWord, context ?? '');
  if (!result) {
    return NextResponse.json(
      { error: 'تعریف یافت نشد. لطفاً دوباره تلاش کنید یا کلمه را با املای درست وارد کنید.' },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  if (result.translation) {
    void autoCacheDictionaryEntry(
      cleanWord,
      result.translation,
      result.partOfSpeech || '',
      result.phonetic || '',
    );
  }

  const aiPayload = {
    ...result,
    persian: result.translation,
    pos: result.partOfSpeech,
    source: 'ai',
  };
  return NextResponse.json(aiPayload, { headers: { 'Cache-Control': DICT_CACHE_CONTROL } });
}
