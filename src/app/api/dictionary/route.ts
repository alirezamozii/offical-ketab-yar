import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { aiDictionary, type DifficultyLevel, type FrequencyBand } from '@/lib/ai';
import { splitDialogueAwareSentences } from '@/lib/reader/alignment-segmentation';
import { aiRateLimit } from '@/lib/rate-limit';
import { parseBody } from '@/lib/api-validate';
import {
  autoCacheDictionaryEntry,
  getOfflineDictStatus,
  lookupGoogleTranslate,
  lookupLocalDict,
  lookupMyMemory,
  lookupOfflineEnglish,
  lookupOfflineFreqRank,
  lookupOfflineIpa,
  normalizeLookupWord,
  type GoogleTranslateResult,
  type LocalDictResult,
  type OfflineEnEnEntry,
  type PersianMeaningGroup,
} from '@/lib/dictionary/free-lookup';
import { analyzeWordForm, type WordFormInfo } from '@/lib/dictionary/word-form';

export type { PersianMeaningGroup, WordFormInfo };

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
  stream: z.boolean().optional(),
  fast: z.boolean().optional(),
  sourceLang: z.enum(['en', 'fa']).optional(),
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
function determineDifficultyFromRank(rank: number | null): DifficultyLevel | null {
  if (!rank || rank <= 0) return null;
  if (rank <= 1000) return 'A1';
  if (rank <= 3000) return 'A2';
  if (rank <= 8000) return 'B1';
  if (rank <= 18000) return 'B2';
  if (rank <= 35000) return 'C1';
  return 'C2';
}

function determineDifficultyLevel(
  word: string,
  freqScore?: number,
  explicitLevel?: string,
  offlineRank?: number | null,
): DifficultyLevel {
  if (explicitLevel && ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].includes(explicitLevel.toUpperCase())) {
    return explicitLevel.toUpperCase() as DifficultyLevel;
  }

  // Prefer modern 2018 spoken corpus rank (hermitdave en_50k) when available
  const rankLevel = determineDifficultyFromRank(offlineRank ?? null);
  if (rankLevel) return rankLevel;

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

function determineFrequencyBand(
  freqScore?: number,
  diff?: DifficultyLevel,
  offlineRank?: number | null,
): FrequencyBand {
  if (offlineRank && offlineRank > 0) {
    if (offlineRank <= 4000) return 'common';
    if (offlineRank <= 20000) return 'uncommon';
    return 'rare';
  }
  if (typeof freqScore === 'number' && freqScore > 0) {
    if (freqScore >= 25) return 'common';
    if (freqScore >= 3) return 'uncommon';
    return 'rare';
  }
  if (diff === 'A1' || diff === 'A2') return 'common';
  if (diff === 'B1' || diff === 'B2') return 'uncommon';
  return 'rare';
}

const NOISY_SYNONYMS = new Set([
  'intensifier',
  'nonstandard',
  'obsolete',
  'archaic',
  'slang',
  'vulgar',
  'offensive',
  'informal',
]);

function filterCleanSynonyms(list: string[], excludeLower: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of list) {
    const clean = raw.trim();
    const low = clean.toLowerCase();
    if (!clean || low === excludeLower || seen.has(low) || NOISY_SYNONYMS.has(low)) continue;
    // Skip awkward WordNet proper-noun or overly long junk
    if (clean.length > 28) continue;
    seen.add(low);
    out.push(clean);
    if (out.length >= 8) break;
  }
  return out;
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

interface MergedSourcesInput {
  cleanWord: string;
  wordForm: WordFormInfo | null;
  local: LocalDictResult | null;
  offlineEn: OfflineEnEnEntry | null;
  google: GoogleTranslateResult | null;
  contextGoogle: GoogleTranslateResult | null;
  freeApi: FreeDictResult | null;
  datamuse: DatamuseResult | null;
  wiktionary: WiktionaryResult | null;
  fallbackTranslation?: string;
}

function mergePersianGroups(
  primary: PersianMeaningGroup[] | undefined,
  secondary: PersianMeaningGroup[] | undefined,
): PersianMeaningGroup[] {
  const out: PersianMeaningGroup[] = [];
  const seen = new Set<string>();
  for (const list of [primary || [], secondary || []]) {
    for (const g of list) {
      const key = (g.partOfSpeech || '').toLowerCase();
      const translations = (g.translations || []).filter((t) => {
        const tk = `${key}:${t.persian.trim()}`;
        if (!t.persian.trim() || seen.has(tk)) return false;
        seen.add(tk);
        return true;
      });
      if (!translations.length) continue;
      const existing = out.find((x) => (x.partOfSpeech || '').toLowerCase() === key);
      if (existing) {
        for (const t of translations) {
          if (existing.translations.length < 6) existing.translations.push(t);
        }
      } else {
        out.push({ partOfSpeech: g.partOfSpeech || '', translations: translations.slice(0, 6) });
      }
    }
  }
  return out.slice(0, 5);
}

function buildMergedPayload(input: MergedSourcesInput): {
  payload: Record<string, unknown>;
  isRich: boolean;
  translation: string;
  partOfSpeech: string;
  phonetic: string;
} {
  const {
    cleanWord,
    wordForm,
    local,
    offlineEn,
    google,
    contextGoogle,
    freeApi,
    datamuse,
    wiktionary,
    fallbackTranslation = '',
  } = input;

  const contextTranslation = contextGoogle?.primaryTranslation?.trim() || '';

  // Smart contextual sense promotion: if Google's sentence translation actually
  // contains one of the word's POS dictionary meanings (e.g. "شرکت" for "firm"
  // inside "مدیر شرکتی به نام گرانینگز"), promote that meaning to #1 instead of
  // an out-of-context word translation like "محکم".
  const normFaSense = (t: string) =>
    t
      .replace(/[\u064B-\u065F\u0670]/g, '')
      .replace(/ي/g, 'ی')
      .replace(/ك/g, 'ک')
      .replace(/ة/g, 'ه')
      .replace(/أ|إ|آ/g, 'ا')
      .replace(/\u200c/g, '')
      .trim();

  const pickContextualSense = (): string => {
    if (!contextTranslation || !google) return '';
    const normCtx = normFaSense(contextTranslation);
    if (!normCtx) return '';

    const candidates: string[] = [];
    if (google.primaryTranslation?.trim()) candidates.push(google.primaryTranslation.trim());
    for (const grp of google.persianMeaningsByPos || []) {
      for (const tr of grp.translations || []) {
        const p = tr.persian?.trim();
        if (p && !candidates.includes(p)) candidates.push(p);
      }
    }

    // Prefer longest exact match appearing in the translated sentence (excluding 1-char noise)
    let best = '';
    for (const cand of candidates) {
      const n = normFaSense(cand);
      if (n.length < 2) continue;
      if (normCtx.includes(n)) {
        if (cand.length > best.length) best = cand;
      }
    }
    return best;
  };

  // Priority: Offline SQLite v3.1 (164k human-grade literary dict) → contextual Google sense → Google primary → legacy DB → MyMemory
  const isOfflineV3 = local?.source === 'offline-fa-v3.1' && Boolean(local.persian?.trim());
  const contextualGoogleSense = pickContextualSense();
  const googleText =
    contextualGoogleSense ||
    google?.primaryTranslation?.trim() ||
    google?.persianMeaningsByPos?.[0]?.translations?.[0]?.persian?.trim() ||
    '';
  const localText = local?.persian?.trim() || '';
  const translation = isOfflineV3
    ? localText
    : googleText || localText || fallbackTranslation.trim();
  const translationProvider = isOfflineV3
    ? 'offline-fa-v3.1'
    : googleText
      ? google?.persianMeaningsByPos?.length
        ? 'google-dict'
        : 'google-translate'
      : localText
        ? 'local'
        : fallbackTranslation.trim()
          ? 'mymemory'
          : '';

  const meanings = deduplicateMeanings(
    deduplicateMeanings(freeApi?.meanings, offlineEn?.meanings),
    wiktionary?.extraMeanings,
  );
  // Prioritize modern frequency-ranked synonyms (Datamuse -> FreeDict -> offline WordNet)
  const synonyms = filterCleanSynonyms(
    [
      ...(datamuse?.synonyms || []),
      ...(freeApi?.synonyms || []),
      ...(offlineEn?.synonyms || []),
    ],
    cleanWord.toLowerCase(),
  );
  const antonymsSet = new Set<string>([
    ...(datamuse?.antonyms || []),
    ...(freeApi?.antonyms || []),
  ]);
  antonymsSet.delete(cleanWord.toLowerCase());
  const relatedSet = new Set<string>([
    ...(datamuse?.relatedWords || []),
    ...(google?.relatedWords || []),
  ]);
  relatedSet.delete(cleanWord.toLowerCase());

  const isNumericOnly = /^\d+$/.test(cleanWord);
  const partOfSpeech = (
    google?.persianMeaningsByPos?.[0]?.partOfSpeech ||
    local?.pos ||
    freeApi?.meanings?.[0]?.pos ||
    (isNumericOnly ? '' : datamuse?.primaryPos) ||
    (isNumericOnly ? '' : meanings[0]?.pos) ||
    ''
  ).trim();

  const offlineIpa = lookupOfflineIpa(cleanWord);
  const phonetic = (
    freeApi?.phonetic ||
    offlineIpa ||
    local?.phonetic ||
    (google?.romanization ? `/${google.romanization}/` : '') ||
    ''
  ).trim();

  const offlineRank = lookupOfflineFreqRank(cleanWord);
  const difficultyLevel = determineDifficultyLevel(
    cleanWord,
    datamuse?.frequencyScore,
    undefined,
    offlineRank,
  );
  const frequencyBand = determineFrequencyBand(datamuse?.frequencyScore, difficultyLevel, offlineRank);

  const persianMeaningsByPos = mergePersianGroups(
    isOfflineV3 ? local?.persianMeaningsByPos : google?.persianMeaningsByPos,
    isOfflineV3 ? google?.persianMeaningsByPos : local?.persianMeaningsByPos,
  );
  const antonyms = Array.from(antonymsSet).slice(0, 8);
  const relatedWords = Array.from(relatedSet).slice(0, 8);
  const definition =
    freeApi?.meanings?.[0]?.definitionEn ||
    offlineEn?.meanings?.[0]?.definitionEn ||
    wiktionary?.extraMeanings?.[0]?.definitionEn ||
    datamuse?.primaryDef ||
    '';

  const hasTranslator = Boolean(
    isOfflineV3 || googleText || google?.persianMeaningsByPos?.length,
  );
  const isRich =
    hasTranslator &&
    (persianMeaningsByPos.length > 0 ||
      meanings.length > 0 ||
      synonyms.length > 0 ||
      antonyms.length > 0 ||
      Boolean(definition));

  const resolvedWordForm: WordFormInfo | null = local?.baseWord
    ? {
        kind: wordForm?.kind === 'singular' ? 'plural' : (wordForm?.kind ?? 'singular'),
        labelFa: wordForm?.labelFa && wordForm.kind !== 'singular' ? wordForm.labelFa : 'شکل صرف‌شده',
        baseWord: local.baseWord,
        noteFa: wordForm?.noteFa || `پایه: ${local.baseWord}`,
      }
    : wordForm;

  const payload: Record<string, unknown> = {
    word: cleanWord,
    wordForm: resolvedWordForm,
    translation,
    persian: translation, // backwards-compat alias
    ...(local?.fullDefinition ? { fullDefinition: local.fullDefinition } : {}),
    ...(local?.sections?.length ? { sections: local.sections } : {}),
    ...(translationProvider ? { translationProvider } : {}),
    ...(contextTranslation ? { contextTranslation } : {}),
    persianMeaningsByPos,
    partOfSpeech,
    pos: partOfSpeech, // backwards-compat alias
    phonetic,
    audioUrl: freeApi?.audioUrl || `/api/tts?text=${encodeURIComponent(cleanWord)}&lang=en`,
    definition,
    example:
      freeApi?.meanings?.[0]?.example ||
      offlineEn?.meanings?.[0]?.example ||
      wiktionary?.extraMeanings?.[0]?.example ||
      '',
    meanings,
    synonyms,
    antonyms,
    relatedWords,
    difficultyLevel,
    frequencyBand,
    etymology: wiktionary?.etymology || freeApi?.origin || '',
    source:
      [
        local?.source || (local ? 'local' : null),
        offlineEn ? 'offline-wordset' : null,
        google?.persianMeaningsByPos?.length
          ? 'google-dict'
          : google?.primaryTranslation || contextGoogle?.primaryTranslation
            ? 'google-translate'
            : null,
        freeApi ? 'api' : null,
        datamuse ? 'datamuse' : null,
        wiktionary ? 'wiktionary' : null,
        !isOfflineV3 && !googleText && !localText && fallbackTranslation.trim() ? 'mymemory' : null,
      ]
        .filter(Boolean)
        .join('+') || 'free-network',
  };

  return { payload, isRich, translation, partOfSpeech, phonetic };
}

// ── Offline dictionary status endpoint ─────────────────────────────────────
export async function GET() {
  return NextResponse.json(getOfflineDictStatus(), {
    headers: { 'Cache-Control': 'no-store' },
  });
}

// ── Main handler ───────────────────────────────────────────────────────────
export async function POST(req: NextRequest) {
  const blocked = await aiRateLimit(req, { anonLimit: 60, authLimit: 200, name: 'dictionary' });
  if (blocked) return blocked;

  const parsed = await parseBody(req, DictionarySchema);
  if (!parsed.ok) return parsed.response;

  const { word, context, stream: streamBodyFlag, fast: fastBodyFlag, sourceLang: bodySourceLang } = parsed.data;
  const reqUrl = new URL(req.url);
  const wantStream = Boolean(streamBodyFlag) || reqUrl.searchParams.get('stream') === '1';
  const wantFast = Boolean(fastBodyFlag) || reqUrl.searchParams.get('fast') === '1';
  const fastSrcLang: 'en' | 'fa' = bodySourceLang ?? (/[\u0600-\u06FF]/.test(word) ? 'fa' : 'en');
  const fastDstLang: 'en' | 'fa' = fastSrcLang === 'fa' ? 'en' : 'fa';

function extractSentenceForContext(
  context: string,
  targetWord: string,
  maxLen = 280,
): string {
  const normalized = context.replace(/\s+/g, ' ').trim();
  if (!normalized) return '';

  const lowerTarget = targetWord.toLowerCase();
  const lang = /[\u0600-\u06FF]/.test(normalized) ? 'fa' : 'en';
  const sentences = splitDialogueAwareSentences(normalized, 0, normalized.length, lang).map((u) =>
    u.text.trim(),
  );

  // ALWAYS extract ONLY the single sentence containing the clicked word
  const wEsc = lowerTarget.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const containing =
    sentences.find((s) => new RegExp(`\\b${wEsc}\\b`, 'i').test(s)) ||
    sentences.find((s) => s.toLowerCase().includes(lowerTarget)) ||
    sentences[0] ||
    normalized;

  if (containing.length <= maxLen) return containing;

  const idx = containing.toLowerCase().indexOf(lowerTarget);
  if (idx === -1) {
    const cut = containing.lastIndexOf(' ', maxLen);
    return (cut > 0 ? containing.slice(0, cut) : containing.slice(0, maxLen)).trim();
  }
  const half = Math.floor((maxLen - targetWord.length) / 2);
  let start = Math.max(0, idx - half);
  let end = Math.min(containing.length, start + maxLen);
  if (end - start < maxLen) start = Math.max(0, end - maxLen);
  if (start > 0) {
    const nextSpace = containing.indexOf(' ', start);
    if (nextSpace !== -1 && nextSpace < idx) start = nextSpace + 1;
  }
  if (end < containing.length) {
    const prevSpace = containing.lastIndexOf(' ', end);
    if (prevSpace > idx + targetWord.length) end = prevSpace;
  }
  return containing.slice(start, end).trim();
}

  const cleanWord = normalizeLookupWord(word) || word.trim();
  const cleanContext = extractSentenceForContext(context || '', cleanWord);
  const hasDistinctContext =
    cleanContext.length > 0 && cleanContext.toLowerCase() !== cleanWord.toLowerCase();
  const wordForm = analyzeWordForm(cleanWord);
  const ttsAudioUrl = `/api/tts?text=${encodeURIComponent(cleanWord)}&lang=en`;
  const cacheKey = `${cleanWord.toLowerCase()}::${hasDistinctContext ? cleanContext.toLowerCase() : ''}`;

  // Fast alignment-only path (?fast=1): returns Persian candidates in < 5ms
  // from local SQLite dictionary (or single Google dict call if offline DB is absent)
  // without waiting on FreeDict/Datamuse/Wiktionary/sentence translation!
  if (wantFast && !wantStream) {
    const fastKey = `fast::${fastSrcLang}::${cleanWord.toLowerCase()}`;
    const fastCached = memGet(fastKey);
    if (fastCached) {
      return NextResponse.json(fastCached, { headers: { 'Cache-Control': DICT_CACHE_CONTROL } });
    }
    if (fastSrcLang === 'en') {
      const localFast = await lookupLocalDict(cleanWord);
      if (localFast && (localFast.persian || localFast.persianMeaningsByPos?.length)) {
        const fastPayload = {
          word: cleanWord,
          translation: localFast.persian || '',
          persianMeaningsByPos: localFast.persianMeaningsByPos || [],
          source: localFast.source || 'local',
        };
        memSet(fastKey, fastPayload);
        return NextResponse.json(fastPayload, { headers: { 'Cache-Control': DICT_CACHE_CONTROL } });
      }
    }
    const gFast = await lookupGoogleTranslate(cleanWord, fastSrcLang, fastDstLang);
    if (gFast && (gFast.primaryTranslation || gFast.persianMeaningsByPos?.length)) {
      const fastPayload = {
        word: cleanWord,
        translation:
          gFast.primaryTranslation ||
          gFast.persianMeaningsByPos?.[0]?.translations?.[0]?.persian ||
          '',
        persianMeaningsByPos: gFast.persianMeaningsByPos || [],
        source: gFast.persianMeaningsByPos?.length ? 'google-dict' : 'google-translate',
      };
      memSet(fastKey, fastPayload);
      return NextResponse.json(fastPayload, { headers: { 'Cache-Control': DICT_CACHE_CONTROL } });
    }
    return NextResponse.json(
      { word: cleanWord, translation: '', persianMeaningsByPos: [], source: 'miss' },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  }

  // Tier 0: hot in-memory cache
  const cached = memGet(cacheKey);
  if (cached) {
    if (wantStream) {
      const encoder = new TextEncoder();
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              `${JSON.stringify({ type: 'init', word: cleanWord, wordForm, audioUrl: cached.audioUrl || ttsAudioUrl })}\n`,
            ),
          );
          controller.enqueue(encoder.encode(`${JSON.stringify({ type: 'done', payload: cached })}\n`));
          controller.close();
        },
      });
      return new Response(body, {
        headers: {
          'Content-Type': 'application/x-ndjson; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      });
    }
    return NextResponse.json(cached, { headers: { 'Cache-Control': DICT_CACHE_CONTROL } });
  }

  // ── Streaming progressive NDJSON mode (?stream=1) ────────────────────────
  if (wantStream) {
    const encoder = new TextEncoder();

    const stream = new ReadableStream({
      async start(controller) {
        let closed = false;
        const emit = (event: Record<string, unknown>) => {
          if (closed) return;
          try {
            controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
          } catch {
            closed = true;
          }
        };

        // 1. Emit instantly (0ms): word, singular/plural/form badge, and ready-to-play audio URL
        emit({
          type: 'init',
          word: cleanWord,
          wordForm,
          audioUrl: ttsAudioUrl,
        });

        let local: LocalDictResult | null = null;
        let offlineEn: OfflineEnEnEntry | null = null;
        let google: GoogleTranslateResult | null = null;
        let contextGoogle: GoogleTranslateResult | null = null;
        let freeApi: FreeDictResult | null = null;
        let datamuse: DatamuseResult | null = null;
        let wiktionary: WiktionaryResult | null = null;

        // 2. Emit offline Wordset English definitions, IPA & frequency rank immediately (<1ms)
        try {
          offlineEn = lookupOfflineEnglish(cleanWord);
          const initIpa = lookupOfflineIpa(cleanWord);
          const initRank = lookupOfflineFreqRank(cleanWord);
          const initDiff = initRank ? determineDifficultyLevel(cleanWord, undefined, undefined, initRank) : undefined;
          const initFreq = initRank && initDiff ? determineFrequencyBand(undefined, initDiff, initRank) : undefined;
          if (offlineEn || initIpa || initDiff) {
            emit({
              type: 'offlineEn',
              meanings: offlineEn?.meanings || [],
              synonyms: filterCleanSynonyms(offlineEn?.synonyms || [], cleanWord.toLowerCase()),
              phonetic: initIpa || '',
              difficultyLevel: initDiff,
              frequencyBand: initFreq,
              source: offlineEn ? offlineEn.source : 'offline-meta',
            });
          }
        } catch {}

        const tasks: Array<Promise<unknown>> = [
          lookupLocalDict(cleanWord)
            .then((res) => {
              local = res;
              emit({ type: 'local', local: res });
            })
            .catch(() => emit({ type: 'local', local: null })),

          // Free Google Translate / dict (structured multi-meaning groups + primary translation)
          lookupGoogleTranslate(cleanWord, 'en', 'fa')
            .then((res) => {
              google = res;
              emit({
                type: 'google',
                translation:
                  res?.primaryTranslation ||
                  res?.persianMeaningsByPos?.[0]?.translations?.[0]?.persian ||
                  '',
                persianMeaningsByPos: res?.persianMeaningsByPos || [],
                relatedWords: res?.relatedWords || [],
                romanization: res?.romanization || '',
                partOfSpeech: res?.persianMeaningsByPos?.[0]?.partOfSpeech || '',
              });
            })
            .catch(() =>
              emit({
                type: 'google',
                translation: '',
                persianMeaningsByPos: [],
                relatedWords: [],
                romanization: '',
                partOfSpeech: '',
              }),
            ),

          // Free Dictionary API (English definitions, IPA phonetic, MP3 audio, examples)
          lookupFreeDictionaryApi(cleanWord)
            .then((res) => {
              freeApi = res;
              emit({
                type: 'freeApi',
                meanings: res?.meanings || [],
                phonetic: res?.phonetic || '',
                audioUrl: res?.audioUrl || null,
                synonyms: res?.synonyms || [],
                antonyms: res?.antonyms || [],
                etymology: res?.origin || '',
                partOfSpeech: res?.meanings?.[0]?.pos || '',
              });
            })
            .catch(() =>
              emit({
                type: 'freeApi',
                meanings: [],
                phonetic: '',
                audioUrl: null,
                synonyms: [],
                antonyms: [],
                etymology: '',
                partOfSpeech: '',
              }),
            ),

          // Datamuse (synonyms, antonyms, related words, CEFR/frequency)
          lookupDatamuse(cleanWord)
            .then((res) => {
              datamuse = res;
              const offlineRank = lookupOfflineFreqRank(cleanWord);
              const diff = determineDifficultyLevel(cleanWord, res?.frequencyScore, undefined, offlineRank);
              const freq = determineFrequencyBand(res?.frequencyScore, diff, offlineRank);
              emit({
                type: 'datamuse',
                synonyms: res?.synonyms || [],
                antonyms: res?.antonyms || [],
                relatedWords: res?.relatedWords || [],
                difficultyLevel: diff,
                frequencyBand: freq,
                primaryDef: res?.primaryDef || '',
                primaryPos: /^\d+$/.test(cleanWord) ? '' : res?.primaryPos || '',
              });
            })
            .catch(() =>
              emit({
                type: 'datamuse',
                synonyms: [],
                antonyms: [],
                relatedWords: [],
                difficultyLevel: determineDifficultyLevel(cleanWord),
                frequencyBand: determineFrequencyBand(undefined, determineDifficultyLevel(cleanWord)),
                primaryDef: '',
                primaryPos: '',
              }),
            ),

          // Wiktionary REST (deeper definitions)
          lookupWiktionary(cleanWord)
            .then((res) => {
              wiktionary = res;
              emit({
                type: 'wiktionary',
                meanings: res?.extraMeanings || [],
                etymology: res?.etymology || '',
              });
            })
            .catch(() => emit({ type: 'wiktionary', meanings: [], etymology: '' })),
        ];

        if (hasDistinctContext) {
          tasks.push(
            lookupGoogleTranslate(cleanContext, 'en', 'fa')
              .then((res) => {
                contextGoogle = res;
                if (res?.primaryTranslation) {
                  emit({
                    type: 'context',
                    contextTranslation: res.primaryTranslation,
                    provider: 'google-translate',
                  });
                }
              })
              .catch(() => {}),
          );
        }

        await Promise.allSettled(tasks);

        let fallbackTranslation = '';
        const mergedPre = buildMergedPayload({
          cleanWord,
          wordForm,
          local,
          offlineEn,
          google,
          contextGoogle,
          freeApi,
          datamuse,
          wiktionary,
        });

        if (!mergedPre.translation) {
          fallbackTranslation = await lookupMyMemory(cleanWord);
          if (fallbackTranslation) {
            emit({ type: 'fallback', translation: fallbackTranslation, provider: 'mymemory' });
          }
        }

        const hasAny = Boolean(
          local ||
            offlineEn ||
            google ||
            freeApi ||
            wiktionary ||
            datamuse ||
            mergedPre.translation ||
            fallbackTranslation,
        );

        if (hasAny) {
          const finalMerged = buildMergedPayload({
            cleanWord,
            wordForm,
            local,
            offlineEn,
            google,
            contextGoogle,
            freeApi,
            datamuse,
            wiktionary,
            fallbackTranslation,
          });
          if (finalMerged.isRich) memSet(cacheKey, finalMerged.payload);
          if (!local && finalMerged.translation) {
            void autoCacheDictionaryEntry(
              cleanWord,
              finalMerged.translation,
              finalMerged.partOfSpeech,
              finalMerged.phonetic,
            );
          }
          emit({ type: 'done', payload: finalMerged.payload });
        } else {
          const aiRes = await aiDictionary(cleanWord, context ?? '');
          if (aiRes) {
            if (aiRes.translation) {
              void autoCacheDictionaryEntry(
                cleanWord,
                aiRes.translation,
                aiRes.partOfSpeech || '',
                aiRes.phonetic || '',
              );
            }
            const aiPayload = {
              ...aiRes,
              wordForm,
              persian: aiRes.translation,
              pos: aiRes.partOfSpeech,
              translationProvider: 'ai',
              source: 'ai',
            };
            emit({ type: 'done', payload: aiPayload });
          } else {
            emit({
              type: 'error',
              error: 'تعریف یافت نشد. لطفاً دوباره تلاش کنید یا کلمه را با املای درست وارد کنید.',
            });
          }
        }

        if (!closed) {
          closed = true;
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Accel-Buffering': 'no',
      },
    });
  }

  // ── Standard JSON mode (backwards-compatible) ────────────────────────────
  const offlineEn = lookupOfflineEnglish(cleanWord);

  const [localRes, googleRes, freeApiRes, datamuseRes, wiktionaryRes, contextRes] =
    await Promise.allSettled([
      lookupLocalDict(cleanWord),
      lookupGoogleTranslate(cleanWord, 'en', 'fa'),
      lookupFreeDictionaryApi(cleanWord),
      lookupDatamuse(cleanWord),
      lookupWiktionary(cleanWord),
      hasDistinctContext
        ? lookupGoogleTranslate(cleanContext, 'en', 'fa')
        : Promise.resolve(null),
    ]);

  const local = localRes.status === 'fulfilled' ? localRes.value : null;
  const google = googleRes.status === 'fulfilled' ? googleRes.value : null;
  const freeApi = freeApiRes.status === 'fulfilled' ? freeApiRes.value : null;
  const datamuse = datamuseRes.status === 'fulfilled' ? datamuseRes.value : null;
  const wiktionary = wiktionaryRes.status === 'fulfilled' ? wiktionaryRes.value : null;
  const contextGoogle = contextRes.status === 'fulfilled' ? contextRes.value : null;

  let fallbackTranslation = '';
  const initialMerged = buildMergedPayload({
    cleanWord,
    wordForm,
    local,
    offlineEn,
    google,
    contextGoogle,
    freeApi,
    datamuse,
    wiktionary,
  });

  if (!initialMerged.translation) {
    fallbackTranslation = await lookupMyMemory(cleanWord);
  }

  if (
    local ||
    offlineEn ||
    google ||
    freeApi ||
    wiktionary ||
    datamuse ||
    initialMerged.translation ||
    fallbackTranslation
  ) {
    const finalMerged = buildMergedPayload({
      cleanWord,
      wordForm,
      local,
      offlineEn,
      google,
      contextGoogle,
      freeApi,
      datamuse,
      wiktionary,
      fallbackTranslation,
    });

    if (finalMerged.isRich) memSet(cacheKey, finalMerged.payload);

    // Persist the resolved translation for cold-start lookups
    if (!local && finalMerged.translation) {
      void autoCacheDictionaryEntry(
        cleanWord,
        finalMerged.translation,
        finalMerged.partOfSpeech,
        finalMerged.phonetic,
      );
    }

    return NextResponse.json(finalMerged.payload, {
      headers: { 'Cache-Control': DICT_CACHE_CONTROL },
    });
  }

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
    wordForm,
    persian: result.translation,
    pos: result.partOfSpeech,
    translationProvider: 'ai',
    source: 'ai',
  };
  return NextResponse.json(aiPayload, { headers: { 'Cache-Control': DICT_CACHE_CONTROL } });
}
