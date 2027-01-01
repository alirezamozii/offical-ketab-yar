'use client';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHandle,
  DrawerTitle,
} from '@/components/ui/drawer';
import { AudioWaveBars } from '@/components/reader/audio-wave-bars';
import { useIsMobile } from '@/hooks/use-mobile';
import { useTTSOrStandalone } from '@/hooks/tts-provider';
import { cn } from '@/lib/utils';
import type { DictionaryResult, PersianMeaningGroup } from '@/lib/ai';
import { analyzeWordForm, type WordFormInfo } from '@/lib/dictionary/word-form';
import { splitDialogueAwareSentences } from '@/lib/reader/alignment-segmentation';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeftRight,
  BookmarkCheck,
  BookmarkPlus,
  BookOpen,
  Check,
  ChevronRight,
  Copy,
  History,
  Network,
  Search,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  addOfflineVocab,
  dispatchVocabChanged,
  getOfflineVocab,
  mergeVocabLists,
  removeOfflineVocab,
} from '@/lib/offline-vocab';
import type { ReaderTheme } from '@/lib/reader/types';
import { THEME_STYLES, toPersianDigits } from '@/lib/reader/types';

interface WordPopupDictionaryProps {
  word: string;
  context?: string;
  theme: ReaderTheme;
  bookSlug?: string;
  /** Controlled open state — when false the dialog is hidden. */
  open: boolean;
  onClose: () => void;
  onSaved?: () => void;
}

// ── Persian part-of-speech labels ──────────────────────────────────────────
const POS_FA: Record<string, string> = {
  noun: 'اسم',
  nounphrase: 'عبارت اسمی',
  verb: 'فعل',
  adjective: 'صفت',
  adj: 'صفت',
  adverb: 'قید',
  adv: 'قید',
  pronoun: 'ضمیر',
  preposition: 'حرف اضافه',
  prep: 'حرف اضافه',
  postposition: 'حرف پسوندی',
  conjunction: 'حرف ربط',
  conj: 'حرف ربط',
  interjection: 'حرف ندا',
  exclamation: 'عاطفه',
  numeral: 'عدد',
  number: 'عدد',
  determiner: 'حرف تعریف',
  article: 'حرف تعریف',
  abbreviation: 'مخفف',
  particle: 'ذره',
};

function posFa(pos: string): string {
  return POS_FA[(pos || '').toLowerCase().trim()] || pos;
}

const LEVEL_SHORT: Record<string, string> = {
  A1: 'A1 · مقدماتی',
  A2: 'A2 · پایه‌ای',
  B1: 'B1 · متوسط',
  B2: 'B2 · فوق متوسط',
  C1: 'C1 · پیشرفته',
  C2: 'C2 · تخصصی',
};

const FREQ_LABEL: Record<string, string> = {
  common: 'پرکاربرد',
  uncommon: 'متوسط‌کاربرد',
  rare: 'کم‌کاربرد',
};

function levelColor(level: string): string {
  if (level === 'A1' || level === 'A2') return '#4d7c5a'; // muted green
  if (level === 'B1' || level === 'B2') return '#b8884a'; // amber-gold
  return '#a8523c'; // warm terracotta
}

function freqColor(band: string): string {
  if (band === 'common') return '#4d7c5a';
  if (band === 'uncommon') return '#b8884a';
  return '#a8523c';
}

// ── Client-side dictionary cache (localStorage, stale-while-revalidate) ────
type DictPayload = Omit<DictionaryResult, 'difficultyLevel' | 'frequencyBand' | 'etymology'> & {
  difficultyLevel?: DictionaryResult['difficultyLevel'];
  frequencyBand?: DictionaryResult['frequencyBand'];
  etymology?: string;
  persian?: string;
  contextTranslation?: string;
  contextProvider?: string;
  pos?: string;
  audioUrl?: string | null;
  source?: string;
  wordForm?: WordFormInfo | null;
  translationProvider?: string;
  /** Out-of-context common dictionary meaning (shown as secondary when contextual sense differs). */
  dictionaryPrimaryTranslation?: string;
};

interface PendingSections {
  translation: boolean;
  context: boolean;
  persianMeanings: boolean;
  definitions: boolean;
  chips: boolean;
  meta: boolean;
}

const ALL_DONE: PendingSections = {
  translation: false,
  context: false,
  persianMeanings: false,
  definitions: false,
  chips: false,
  meta: false,
};

function wordFormColor(kind?: WordFormInfo['kind']): string {
  switch (kind) {
    case 'plural':
      return '#7c5cbf'; // violet
    case 'verb-ing':
    case 'verb-past':
    case 'verb-3sg':
      return '#2f6f8f'; // slate blue
    case 'comparative':
    case 'superlative':
      return '#b8884a'; // amber
    case 'adverb':
      return '#4d7c5a'; // sage green
    case 'possessive':
      return '#a8523c'; // terracotta
    case 'phrase':
      return '#6b7280'; // neutral
    default:
      return '#4d7c5a'; // singular / base
  }
}

function providerLabelFa(provider?: string): string {
  switch (provider) {
    case 'offline-fa-v3.1':
      return 'آفلاین v3.1';
    case 'google-context':
      return 'معنی در جمله (گوگل ترنسلیت)';
    case 'google-dict':
      return 'دیکشنری گوگل';
    case 'google-translate':
      return 'گوگل';
    case 'local':
      return 'آفلاین';
    case 'mymemory':
      return 'MyMemory';
    case 'ai':
      return 'هوش مصنوعی';
    default:
      return '';
  }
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

function mergeUniqueStrings(
  existing: string[] | undefined,
  incoming: string[] | undefined,
  excludeLower: string,
  max = 8,
): string[] {
  const set = new Set<string>(existing || []);
  for (const item of incoming || []) {
    const clean = item?.trim();
    if (clean && clean.toLowerCase() !== excludeLower) set.add(clean);
  }
  set.delete(excludeLower);
  return Array.from(set).slice(0, max);
}

function mergePrioritizedSynonyms(
  datamuseSyns: string[],
  freeApiSyns: string[],
  offlineSyns: string[],
  excludeLower: string,
  max = 8,
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const bucket of [datamuseSyns, freeApiSyns, offlineSyns]) {
    for (const raw of bucket) {
      const clean = raw?.trim();
      const low = clean?.toLowerCase();
      if (!clean || low === excludeLower || seen.has(low) || NOISY_SYNONYMS.has(low)) continue;
      if (clean.length > 28) continue;
      seen.add(low);
      out.push(clean);
      if (out.length >= max) return out;
    }
  }
  return out;
}

type DictMeaning = NonNullable<DictionaryResult['meanings']>[number];

function mergeUniqueMeanings(
  existing: DictMeaning[] | undefined,
  incoming: DictMeaning[] | undefined,
): DictMeaning[] {
  const list = [...(existing || [])];
  for (const m of incoming || []) {
    if (!m?.definitionEn) continue;
    const key = m.definitionEn.toLowerCase();
    if (!list.some((item) => item.definitionEn.toLowerCase() === key)) {
      list.push(m);
    }
  }
  return list;
}

const CACHE_KEY = 'bz-dict-cache-v5';
const CACHE_MAX = 400;
const FRESH_MS = 1000 * 60 * 60 * 24; // 1 day — older entries refresh in background

interface CacheRecord {
  at: number;
  contextKey?: string;
  payload: DictPayload;
}

function makeContextKey(word: string, context?: string): string {
  const cleanCtx = (context || '').replace(/\s+/g, ' ').trim();
  if (!cleanCtx || cleanCtx.toLowerCase() === word.toLowerCase().trim()) return '';
  return cleanCtx.slice(0, 180).toLowerCase();
}

import {
  normFaForMatch,
  orderPersianGroupsByContext,
  pickContextualSense as pickClientContextualSense,
} from '@/lib/dictionary/context-sense';

function readCache(): Record<string, CacheRecord> {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) || '{}');
  } catch {
    return {};
  }
}

function cacheGet(word: string): CacheRecord | null {
  return readCache()[word.toLowerCase().trim()] || null;
}

function cacheSet(word: string, payload: DictPayload, contextKey?: string) {
  try {
    const cache = readCache();
    cache[word.toLowerCase().trim()] = { at: Date.now(), contextKey, payload };
    const keys = Object.keys(cache);
    if (keys.length > CACHE_MAX) {
      keys.sort((a, b) => cache[a].at - cache[b].at);
      for (const k of keys.slice(0, keys.length - CACHE_MAX)) delete cache[k];
    }
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Storage full / private mode — cache is best-effort
  }
}

interface SavedVocabEntry {
  id: string;
  word: string;
  translation: string;
  definition: string;
  context: string;
  bookSlug: string;
  createdAt?: string;
}

// ── State hook: instant word-form/audio + progressive NDJSON streaming ─────
export function useWordPopupState(
  wordProp: string,
  context?: string,
  bookSlug?: string,
  onSaved?: () => void,
  open = true,
) {
  const [word, setWord] = useState(wordProp);
  const [loading, setLoading] = useState(true);
  const [result, setResult] = useState<DictPayload | null>(null);
  const [pending, setPending] = useState<PendingSections>(ALL_DONE);
  const [isUpgradingTranslation, setIsUpgradingTranslation] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tts = useTTSOrStandalone();
  const ttsRef = useRef(tts);
  ttsRef.current = tts;
  const [spokenWord, setSpokenWord] = useState<string | null>(null);
  const isPlayingAudio = Boolean(
    spokenWord &&
      (tts.currentText || '').trim().toLowerCase() === spokenWord.trim().toLowerCase() &&
      (tts.isPlaying || tts.isLoading),
  );
  /** Words visited through chip navigation — enables the back button. */
  const [history, setHistory] = useState<string[]>([]);
  /** Incremented by `retry` to re-run the lookup effect. */
  const [retryNonce, setRetryNonce] = useState(0);
  const [savingVocab, setSavingVocab] = useState(false);
  const [bookVocab, setBookVocab] = useState<SavedVocabEntry[]>([]);
  const [vocabLoading, setVocabLoading] = useState(false);
  const [deletingVocabId, setDeletingVocabId] = useState<string | null>(null);
  const requestId = useRef(0);
  const spokenWordRef = useRef<string | null>(null);
  const savingVocabRef = useRef(false);

  // Stop only our own word pronunciation — never interrupt unrelated reader page audio.
  const stopAudio = useCallback(() => {
    const prevWord = spokenWordRef.current;
    spokenWordRef.current = null;
    setSpokenWord(null);
    if (!prevWord) return;
    const current = ttsRef.current;
    const activeText = (current.currentText || '').trim().toLowerCase();
    if (
      activeText === prevWord.trim().toLowerCase() &&
      (current.isPlaying || current.isPaused || current.isLoading)
    ) {
      current.stop();
    }
  }, []);

  useEffect(() => {
    return () => {
      stopAudio();
    };
  }, [stopAudio]);

  useEffect(() => {
    setWord(wordProp);
    setHistory([]);
    stopAudio();
  }, [wordProp, stopAudio]);

  const hasDistinctContext = useMemo(() => {
    const cleanWord = word.trim().toLowerCase();
    const cleanCtx = (context || '').trim().toLowerCase();
    return Boolean(cleanCtx && cleanCtx !== cleanWord);
  }, [word, context]);

  useEffect(() => {
    const clean = word.trim();
    if (!clean) {
      setLoading(false);
      setResult(null);
      setPending(ALL_DONE);
      setIsUpgradingTranslation(false);
      return;
    }
    let active = true;
    const id = ++requestId.current;
    const ctrl = new AbortController();
    const lowerWord = clean.toLowerCase();
    const cleanCtx = (context || '').trim();
    const ctxKey = makeContextKey(clean, cleanCtx);
    const distinctCtx = Boolean(ctxKey);
    const instantForm = analyzeWordForm(clean);
    const ttsUrl = `/api/tts?text=${encodeURIComponent(clean)}&lang=en`;

    // Instant paint from the client cache — NEVER reuse a stale contextTranslation
    // from a different sentence!
    const cached = cacheGet(clean);
    const cachedCtxMatches = Boolean(
      cached && cached.contextKey === ctxKey && cached.payload.contextTranslation,
    );
    const needsContextRefresh = distinctCtx && !cachedCtxMatches;

    if (cached) {
      setResult({
        ...cached.payload,
        contextTranslation: distinctCtx
          ? cachedCtxMatches
            ? cached.payload.contextTranslation
            : ''
          : cached.payload.contextTranslation,
        wordForm: cached.payload.wordForm ?? instantForm,
        audioUrl: cached.payload.audioUrl || ttsUrl,
      });
      setError(null);
      setLoading(false);
      setIsUpgradingTranslation(false);
      setPending(needsContextRefresh ? { ...ALL_DONE, context: true } : ALL_DONE);
    } else {
      // 0ms immediate skeleton shell with word-form & playable TTS URL ready right away
      setResult({
        word: clean,
        wordForm: instantForm,
        audioUrl: ttsUrl,
        translation: '',
        persian: '',
        partOfSpeech: '',
        pos: '',
        phonetic: '',
        definition: '',
        example: '',
        meanings: [],
        persianMeaningsByPos: [],
        synonyms: [],
        antonyms: [],
        relatedWords: [],
      });
      setPending({
        translation: true,
        context: distinctCtx,
        persianMeanings: true,
        definitions: true,
        chips: true,
        meta: true,
      });
      setIsUpgradingTranslation(false);
      setLoading(true);
      setError(null);
    }

    // …then stream each source progressively (skipped while the cache entry is fresh AND context matches).
    if (!cached || Date.now() - cached.at > FRESH_MS || needsContextRefresh) {
      const isFreshBackground = Boolean(cached);
      let receivedContent = Boolean(cached);

      // Mutable draft scoped to this lookup request so out-of-order events merge reliably
      const draft: DictPayload = cached
        ? {
            ...cached.payload,
            contextTranslation: distinctCtx
              ? cachedCtxMatches
                ? cached.payload.contextTranslation
                : ''
              : cached.payload.contextTranslation,
            wordForm: cached.payload.wordForm ?? instantForm,
          }
        : {
            word: clean,
            wordForm: instantForm,
            audioUrl: ttsUrl,
            translation: '',
            persian: '',
            partOfSpeech: '',
            pos: '',
            phonetic: '',
            definition: '',
            example: '',
            meanings: [],
            persianMeaningsByPos: [],
            synonyms: [],
            antonyms: [],
            relatedWords: [],
          };

      let localTranslation = '';
      let localSource = '';
      let googleTranslation = '';
      let fallbackTranslation = '';
      let googleSettled = false;
      let freeApiSettled = false;
      let wiktionarySettled = false;
      let offlineSynonyms: string[] = [];
      let freeApiSynonyms: string[] = [];
      let datamuseSynonyms: string[] = [];
      const sourceTags = new Set<string>();

      const recomputeTranslation = () => {
        const isOfflineV3 = localSource === 'offline-fa-v3.1' && Boolean(localTranslation);
        const baseText = isOfflineV3
          ? localTranslation
          : googleTranslation || localTranslation || fallbackTranslation;
        const contextual = draft.contextTranslation
          ? pickClientContextualSense(
              draft.contextTranslation,
              draft.persianMeaningsByPos,
              googleTranslation || localTranslation || fallbackTranslation,
            )
          : null;
        const nextText = contextual?.persian || baseText;
        if (!nextText) return;
        const nextProvider = contextual
          ? 'google-context'
          : isOfflineV3
            ? 'offline-fa-v3.1'
            : googleTranslation
              ? draft.persianMeaningsByPos?.length
                ? 'google-dict'
                : 'google-translate'
              : localTranslation
                ? 'local'
                : 'mymemory';
        draft.translation = nextText;
        draft.persian = nextText;
        draft.dictionaryPrimaryTranslation =
          baseText && normFaForMatch(baseText) !== normFaForMatch(nextText) ? baseText : undefined;
        draft.translationProvider = nextProvider;
        if (contextual?.partOfSpeech) {
          draft.partOfSpeech = contextual.partOfSpeech;
          draft.pos = contextual.partOfSpeech;
        }
      };

      const flushDraft = () => {
        if (!active || id !== requestId.current) return;
        draft.source = Array.from(sourceTags).join('+');
        setResult({ ...draft });
      };

      const handleEvent = (ev: Record<string, unknown>) => {
        if (!active || id !== requestId.current) return;
        const type = typeof ev.type === 'string' ? ev.type : '';

        if (type === 'init') {
          if (ev.wordForm && !draft.wordForm) {
            draft.wordForm = ev.wordForm as WordFormInfo;
          }
          if (typeof ev.audioUrl === 'string' && ev.audioUrl && !draft.audioUrl) {
            draft.audioUrl = ev.audioUrl;
          }
          flushDraft();
          return;
        }

        if (type === 'offlineEn') {
          const incomingMeanings = Array.isArray(ev.meanings) ? (ev.meanings as DictMeaning[]) : [];
          const incomingSyn = Array.isArray(ev.synonyms) ? (ev.synonyms as string[]) : [];
          const incomingPhonetic = typeof ev.phonetic === 'string' ? ev.phonetic.trim() : '';
          const diff =
            typeof ev.difficultyLevel === 'string'
              ? (ev.difficultyLevel as DictionaryResult['difficultyLevel'])
              : undefined;
          const freq =
            typeof ev.frequencyBand === 'string'
              ? (ev.frequencyBand as DictionaryResult['frequencyBand'])
              : undefined;

          if (incomingMeanings.length > 0) {
            sourceTags.add('offline-wordset');
            receivedContent = true;
            draft.meanings = mergeUniqueMeanings(draft.meanings, incomingMeanings);
            if (!draft.definition) draft.definition = incomingMeanings[0].definitionEn;
            if (!draft.example && incomingMeanings[0].example) {
              draft.example = incomingMeanings[0].example;
            }
          }
          if (incomingPhonetic && !draft.phonetic) {
            draft.phonetic = incomingPhonetic;
            receivedContent = true;
          }
          if (diff && !draft.difficultyLevel) {
            draft.difficultyLevel = diff;
            receivedContent = true;
          }
          if (freq && !draft.frequencyBand) {
            draft.frequencyBand = freq;
          }
          if (incomingSyn.length > 0) {
            offlineSynonyms = incomingSyn;
            draft.synonyms = mergePrioritizedSynonyms(
              datamuseSynonyms,
              freeApiSynonyms,
              offlineSynonyms,
              lowerWord,
            );
          }
          if (!isFreshBackground && (incomingMeanings.length > 0 || diff || freq)) {
            setPending((p) => ({
              ...p,
              definitions: incomingMeanings.length > 0 ? false : p.definitions,
              meta: diff || freq ? false : p.meta,
            }));
          }
          flushDraft();
          return;
        }

        if (type === 'local') {
          const local = ev.local as {
            persian?: string;
            pos?: string;
            phonetic?: string;
            source?: string;
            baseWord?: string;
            persianMeaningsByPos?: PersianMeaningGroup[];
          } | null;
          if (local) {
            localSource = local.source || 'local';
            sourceTags.add(localSource);
            if (local.persianMeaningsByPos?.length) {
              draft.persianMeaningsByPos = local.persianMeaningsByPos;
              receivedContent = true;
            }
            if (local.baseWord) {
              const prevForm = draft.wordForm;
              draft.wordForm = {
                kind: prevForm?.kind === 'singular' ? 'plural' : (prevForm?.kind ?? 'singular'),
                labelFa:
                  prevForm?.labelFa && prevForm.kind !== 'singular'
                    ? prevForm.labelFa
                    : 'شکل صرف‌شده',
                baseWord: local.baseWord,
                noteFa: prevForm?.noteFa || `پایه: ${local.baseWord}`,
              };
            }
            if (local.persian?.trim()) {
              localTranslation = local.persian.trim();
              receivedContent = true;
              recomputeTranslation();
              if (!isFreshBackground) {
                setPending((p) => ({
                  ...p,
                  translation: false,
                  persianMeanings: local.persianMeaningsByPos?.length ? false : p.persianMeanings,
                }));
                setIsUpgradingTranslation(localSource !== 'offline-fa-v3.1' && !googleSettled);
              }
            }
            if (local.pos && !draft.partOfSpeech) {
              draft.partOfSpeech = local.pos;
              draft.pos = local.pos;
            }
            if (local.phonetic && !draft.phonetic) {
              draft.phonetic = local.phonetic;
            }
            flushDraft();
          }
          return;
        }

        if (type === 'google') {
          googleSettled = true;
          const t = typeof ev.translation === 'string' ? ev.translation.trim() : '';
          const groups = Array.isArray(ev.persianMeaningsByPos)
            ? (ev.persianMeaningsByPos as PersianMeaningGroup[])
            : [];
          const rel = Array.isArray(ev.relatedWords) ? (ev.relatedWords as string[]) : [];
          const rom = typeof ev.romanization === 'string' ? ev.romanization.trim() : '';
          const gPos = typeof ev.partOfSpeech === 'string' ? ev.partOfSpeech.trim() : '';

          if (groups.length > 0) {
            const existing = draft.persianMeaningsByPos || [];
            if (existing.length > 0 && localSource === 'offline-fa-v3.1') {
              const merged = [...existing];
              const seen = new Set<string>(
                existing.flatMap((g) =>
                  g.translations.map((x) => `${(g.partOfSpeech || '').toLowerCase()}:${x.persian}`),
                ),
              );
              for (const g of groups) {
                const key = (g.partOfSpeech || '').toLowerCase();
                const fresh = g.translations.filter((x) => {
                  const tk = `${key}:${x.persian}`;
                  if (seen.has(tk)) return false;
                  seen.add(tk);
                  return true;
                });
                if (!fresh.length) continue;
                const match = merged.find((m) => (m.partOfSpeech || '').toLowerCase() === key);
                if (match) {
                  for (const f of fresh) {
                    if (match.translations.length < 6) match.translations.push(f);
                  }
                } else if (merged.length < 5) {
                  merged.push({ ...g, translations: fresh.slice(0, 6) });
                }
              }
              draft.persianMeaningsByPos = merged;
            } else {
              draft.persianMeaningsByPos = groups;
            }
            sourceTags.add('google-dict');
            receivedContent = true;
          } else if (t) {
            sourceTags.add('google-translate');
          }
          if (t) {
            googleTranslation = t;
            receivedContent = true;
          }
          if (gPos && !draft.partOfSpeech) {
            draft.partOfSpeech = gPos;
            draft.pos = gPos;
          }
          if (rom && !draft.phonetic) {
            draft.phonetic = `/${rom}/`;
          }
          if (rel.length > 0) {
            draft.relatedWords = mergeUniqueStrings(draft.relatedWords, rel, lowerWord);
          }

          recomputeTranslation();
          setIsUpgradingTranslation(false);
          if (!isFreshBackground) {
            setPending((p) => ({
              ...p,
              persianMeanings: false,
              translation: googleTranslation || localTranslation ? false : p.translation,
            }));
          }
          flushDraft();
          return;
        }

        if (type === 'context') {
          const ctxText =
            typeof ev.contextTranslation === 'string' ? ev.contextTranslation.trim() : '';
          if (ctxText) {
            draft.contextTranslation = ctxText;
            recomputeTranslation();
            receivedContent = true;
            setPending((p) => ({ ...p, context: false }));
            flushDraft();
          }
          return;
        }

        if (type === 'freeApi') {
          freeApiSettled = true;
          const incomingMeanings = Array.isArray(ev.meanings) ? (ev.meanings as DictMeaning[]) : [];
          const incomingPhonetic = typeof ev.phonetic === 'string' ? ev.phonetic.trim() : '';
          const incomingAudio = typeof ev.audioUrl === 'string' ? ev.audioUrl.trim() : '';
          const incomingSyn = Array.isArray(ev.synonyms) ? (ev.synonyms as string[]) : [];
          const incomingAnt = Array.isArray(ev.antonyms) ? (ev.antonyms as string[]) : [];
          const incomingEty = typeof ev.etymology === 'string' ? ev.etymology.trim() : '';
          const incomingPos = typeof ev.partOfSpeech === 'string' ? ev.partOfSpeech.trim() : '';

          if (incomingMeanings.length > 0 || incomingPhonetic || incomingSyn.length > 0) {
            sourceTags.add('api');
            receivedContent = true;
          }
          if (incomingMeanings.length > 0) {
            draft.meanings = mergeUniqueMeanings(draft.meanings, incomingMeanings);
            if (!draft.definition) draft.definition = incomingMeanings[0].definitionEn;
            if (!draft.example && incomingMeanings[0].example) {
              draft.example = incomingMeanings[0].example;
            }
          }
          if (incomingPhonetic) {
            draft.phonetic = incomingPhonetic;
          }
          if (incomingAudio) {
            draft.audioUrl = incomingAudio;
          }
          if (incomingPos && !draft.partOfSpeech) {
            draft.partOfSpeech = incomingPos;
            draft.pos = incomingPos;
          }
          if (incomingSyn.length > 0) {
            freeApiSynonyms = incomingSyn;
            draft.synonyms = mergePrioritizedSynonyms(
              datamuseSynonyms,
              freeApiSynonyms,
              offlineSynonyms,
              lowerWord,
            );
          }
          if (incomingAnt.length > 0) {
            draft.antonyms = mergeUniqueStrings(draft.antonyms, incomingAnt, lowerWord);
          }
          if (incomingEty && !draft.etymology) {
            draft.etymology = incomingEty;
          }
          if (!isFreshBackground) {
            setPending((p) => ({
              ...p,
              definitions:
                incomingMeanings.length > 0 ? false : wiktionarySettled ? false : p.definitions,
            }));
          }
          flushDraft();
          return;
        }

        if (type === 'datamuse') {
          const incomingSyn = Array.isArray(ev.synonyms) ? (ev.synonyms as string[]) : [];
          const incomingAnt = Array.isArray(ev.antonyms) ? (ev.antonyms as string[]) : [];
          const incomingRel = Array.isArray(ev.relatedWords) ? (ev.relatedWords as string[]) : [];
          const diff =
            typeof ev.difficultyLevel === 'string'
              ? (ev.difficultyLevel as DictionaryResult['difficultyLevel'])
              : undefined;
          const freq =
            typeof ev.frequencyBand === 'string'
              ? (ev.frequencyBand as DictionaryResult['frequencyBand'])
              : undefined;
          const pDef = typeof ev.primaryDef === 'string' ? ev.primaryDef.trim() : '';
          const pPos = typeof ev.primaryPos === 'string' ? ev.primaryPos.trim() : '';

          if (incomingSyn.length || incomingAnt.length || incomingRel.length || diff) {
            sourceTags.add('datamuse');
            receivedContent = true;
          }
          if (incomingSyn.length) {
            datamuseSynonyms = incomingSyn;
            draft.synonyms = mergePrioritizedSynonyms(
              datamuseSynonyms,
              freeApiSynonyms,
              offlineSynonyms,
              lowerWord,
            );
          }
          if (incomingAnt.length) {
            draft.antonyms = mergeUniqueStrings(draft.antonyms, incomingAnt, lowerWord);
          }
          if (incomingRel.length) {
            draft.relatedWords = mergeUniqueStrings(draft.relatedWords, incomingRel, lowerWord);
          }
          if (diff) draft.difficultyLevel = diff;
          if (freq) draft.frequencyBand = freq;
          if (pDef && !draft.definition) draft.definition = pDef;
          if (pPos && !draft.partOfSpeech) {
            draft.partOfSpeech = pPos;
            draft.pos = pPos;
          }
          if (!isFreshBackground) {
            setPending((p) => ({
              ...p,
              chips: false,
              meta: false,
              definitions: freeApiSettled && wiktionarySettled ? false : p.definitions,
            }));
          }
          flushDraft();
          return;
        }

        if (type === 'wiktionary') {
          wiktionarySettled = true;
          const incomingMeanings = Array.isArray(ev.meanings) ? (ev.meanings as DictMeaning[]) : [];
          const incomingEty = typeof ev.etymology === 'string' ? ev.etymology.trim() : '';
          if (incomingMeanings.length > 0) {
            sourceTags.add('wiktionary');
            receivedContent = true;
            draft.meanings = mergeUniqueMeanings(draft.meanings, incomingMeanings);
            if (!draft.definition) draft.definition = incomingMeanings[0].definitionEn;
            if (!draft.example && incomingMeanings[0].example) {
              draft.example = incomingMeanings[0].example;
            }
          }
          if (incomingEty && !draft.etymology) {
            draft.etymology = incomingEty;
          }
          if (!isFreshBackground) {
            setPending((p) => ({
              ...p,
              definitions: incomingMeanings.length > 0 || freeApiSettled ? false : p.definitions,
            }));
          }
          flushDraft();
          return;
        }

        if (type === 'fallback') {
          const t = typeof ev.translation === 'string' ? ev.translation.trim() : '';
          if (t && !googleTranslation && !localTranslation) {
            fallbackTranslation = t;
            sourceTags.add('mymemory');
            receivedContent = true;
            recomputeTranslation();
            setIsUpgradingTranslation(false);
            if (!isFreshBackground) setPending((p) => ({ ...p, translation: false }));
            flushDraft();
          }
          return;
        }

        if (type === 'done' && ev.payload && typeof ev.payload === 'object') {
          const finalData = ev.payload as DictPayload;
          const merged: DictPayload = {
            ...finalData,
            contextTranslation: finalData.contextTranslation || draft.contextTranslation,
            dictionaryPrimaryTranslation:
              finalData.dictionaryPrimaryTranslation || draft.dictionaryPrimaryTranslation,
            wordForm: finalData.wordForm ?? draft.wordForm ?? instantForm,
            audioUrl: finalData.audioUrl || draft.audioUrl || ttsUrl,
          };
          if (merged.source && /offline-fa-v3\.1|google|ai/.test(merged.source)) {
            cacheSet(clean, merged, ctxKey);
          }
          setResult(merged);
          setPending(ALL_DONE);
          setIsUpgradingTranslation(false);
          setLoading(false);
          return;
        }

        if (type === 'error') {
          const msg =
            typeof ev.error === 'string' && ev.error.trim() ? ev.error : 'اطلاعات واژه یافت نشد.';
          if (!receivedContent && !isFreshBackground) {
            setError(msg);
          }
          setPending(ALL_DONE);
          setIsUpgradingTranslation(false);
          setLoading(false);
        }
      };

      (async () => {
        try {
          const r = await fetch('/api/dictionary?stream=1', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ word: clean, context, stream: true }),
            signal: ctrl.signal,
          });
          if (!r.ok) {
            const errJson = await r.json().catch(() => ({}));
            throw new Error(errJson.error || 'اطلاعات واژه یافت نشد.');
          }

          const contentType = r.headers.get('content-type') || '';
          if (!r.body || contentType.includes('application/json')) {
            const data = (await r.json().catch(() => ({}))) as DictPayload & { error?: string };
            if (!active || id !== requestId.current) return;
            if (data.error) throw new Error(data.error);
            if (data.source && /offline-fa-v3\.1|google|ai/.test(data.source)) {
              cacheSet(clean, data, ctxKey);
            }
            setResult({
              ...data,
              wordForm: data.wordForm ?? instantForm,
              audioUrl: data.audioUrl || ttsUrl,
            });
            setPending(ALL_DONE);
            setIsUpgradingTranslation(false);
            return;
          }

          const reader = r.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';

          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            if (!active || id !== requestId.current) {
              try {
                await reader.cancel();
              } catch {}
              return;
            }
            buffer += decoder.decode(value, { stream: true });
            let nlIdx = buffer.indexOf('\n');
            while (nlIdx !== -1) {
              const line = buffer.slice(0, nlIdx).trim();
              buffer = buffer.slice(nlIdx + 1);
              if (line) {
                try {
                  handleEvent(JSON.parse(line) as Record<string, unknown>);
                } catch {
                  // Ignore malformed stream chunks safely
                }
              }
              nlIdx = buffer.indexOf('\n');
            }
          }

          const tail = buffer.trim();
          if (tail) {
            try {
              handleEvent(JSON.parse(tail) as Record<string, unknown>);
            } catch {}
          }
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          if (active && id === requestId.current && !cached && !receivedContent) {
            setError(
              err instanceof Error && err.message ? err.message : 'خطا در دریافت اطلاعات دیکشنری.',
            );
          }
        } finally {
          if (active && id === requestId.current) {
            setPending(ALL_DONE);
            setIsUpgradingTranslation(false);
            setLoading(false);
          }
        }
      })();
    }

    return () => {
      active = false;
      ctrl.abort();
    };
  }, [word, context, retryNonce]);

  const speak = useCallback(
    (overrideWord?: string) => {
      const clean = (overrideWord ?? word).trim();
      if (!clean) return;
      spokenWordRef.current = clean;
      setSpokenWord(clean);
      // Route through the shared reader TTS so playback shows the reader's
      // audio player (bottom bar) with loading / play state, and benefits from
      // its caching + reliability instead of a fragile fire-and-forget Audio().
      void tts.speak(clean, 'en', undefined, { navMode: 'word' });
    },
    [word, tts],
  );

  // Load saved vocabulary entries for this book (merges server + offline local entries).
  const refreshBookVocab = useCallback(async () => {
    const localEntries: SavedVocabEntry[] = getOfflineVocab().filter(
      (entry) => !bookSlug || entry.bookSlug === bookSlug,
    );
    if (localEntries.length > 0) {
      setBookVocab((prev) => mergeVocabLists(prev, localEntries));
    }
    setVocabLoading(true);
    try {
      const url = bookSlug
        ? `/api/vocabulary?bookSlug=${encodeURIComponent(bookSlug)}`
        : '/api/vocabulary';
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) {
        setBookVocab(localEntries);
        return;
      }
      const data = await res.json();
      if (Array.isArray(data)) {
        setBookVocab(mergeVocabLists(data as SavedVocabEntry[], localEntries));
      }
    } catch {
      setBookVocab(localEntries);
    } finally {
      setVocabLoading(false);
    }
  }, [bookSlug]);

  useEffect(() => {
    if (!open) return;
    void refreshBookVocab();
  }, [open, refreshBookVocab]);

  const normalizedActiveWord = (result?.word || word || '').trim().toLowerCase();
  const savedEntry = useMemo(
    () =>
      normalizedActiveWord
        ? (bookVocab.find((v) => v.word.trim().toLowerCase() === normalizedActiveWord) ?? null)
        : null,
    [bookVocab, normalizedActiveWord],
  );
  const isSaved = Boolean(savedEntry);

  const removeVocabById = useCallback(
    async (entryId: string, entryWord?: string) => {
      if (!entryId || deletingVocabId) return;
      setDeletingVocabId(entryId);
      try {
        if (entryId.startsWith('local-')) {
          removeOfflineVocab(entryId);
          setBookVocab((prev) => prev.filter((item) => item.id !== entryId));
          toast.success(entryWord ? `«${entryWord}» از واژگان این کتاب حذف شد` : 'واژه حذف شد');
          onSaved?.();
          return;
        }
        const res = await fetch(`/api/vocabulary?id=${encodeURIComponent(entryId)}`, {
          method: 'DELETE',
        });
        if (!res.ok) throw new Error('خطا در حذف واژه');
        setBookVocab((prev) => prev.filter((item) => item.id !== entryId));
        dispatchVocabChanged(bookSlug);
        toast.success(entryWord ? `«${entryWord}» از واژگان این کتاب حذف شد` : 'واژه حذف شد');
        onSaved?.();
      } catch {
        toast.error('خطا در حذف واژه — دوباره تلاش کن');
      } finally {
        setDeletingVocabId(null);
      }
    },
    [bookSlug, deletingVocabId, onSaved],
  );

  const toggleVocab = useCallback(() => {
    if (!result || savingVocabRef.current) return;
    if (savedEntry) {
      void removeVocabById(savedEntry.id, savedEntry.word);
      return;
    }
    savingVocabRef.current = true;
    setSavingVocab(true);
    const translation = result.translation || result.persian || '';
    const targetWord = result.word || word;
    const definition = result.definition || '';
    const targetSlug = bookSlug || '';
    fetch('/api/vocabulary', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        word: targetWord,
        definition,
        translation,
        context,
        bookSlug: targetSlug,
      }),
    })
      .then(async (res) => {
        if (!res.ok) {
          const errBody = await res.json().catch(() => ({}));
          throw new Error(
            typeof errBody?.error === 'string' && errBody.error.trim()
              ? errBody.error
              : res.status === 429
                ? 'تعداد درخواست‌های شما بیش از حد مجاز است. کمی صبر کنید.'
                : 'خطا در ذخیره واژه',
          );
        }
        const created = (await res.json()) as SavedVocabEntry;
        setBookVocab((prev) => {
          if (
            prev.some(
              (x) => x.id === created.id || x.word.toLowerCase() === created.word.toLowerCase(),
            )
          ) {
            return prev;
          }
          return [created, ...prev];
        });
        dispatchVocabChanged(targetSlug);
        toast.success(
          translation
            ? `«${targetWord}» با معنی «${translation}» به واژگان اضافه شد ✓`
            : `«${targetWord}» به واژگان اضافه شد ✓`,
        );
        onSaved?.();
      })
      .catch((err) => {
        // Offline / transient network fallback: persist locally so zero words are ever lost!
        if (!(err instanceof Error) || /Failed to fetch|NetworkError/i.test(err.message)) {
          const localEntry = addOfflineVocab({
            word: targetWord,
            definition,
            translation,
            context: context ?? '',
            bookSlug: targetSlug,
          });
          setBookVocab((prev) =>
            prev.some((x) => x.word.toLowerCase() === localEntry.word.toLowerCase())
              ? prev
              : [localEntry, ...prev],
          );
          toast.success(`«${targetWord}» به‌صورت آفلاین ذخیره شد ✓`);
          onSaved?.();
          return;
        }
        toast.error(err.message || 'خطا در ذخیره واژه');
      })
      .finally(() => {
        savingVocabRef.current = false;
        setSavingVocab(false);
      });
  }, [result, word, context, bookSlug, onSaved, savedEntry, removeVocabById]);

  const navigateToWord = useCallback(
    (w: string) => {
      const clean = w.trim();
      if (!clean || clean.toLowerCase() === word.toLowerCase()) return;
      setHistory((h) => [...h, word]);
      setWord(clean);
    },
    [word],
  );

  const goBack = useCallback(() => {
    setHistory((h) => {
      if (!h.length) return h;
      setWord(h[h.length - 1]);
      return h.slice(0, -1);
    });
  }, []);

  const retry = useCallback(() => {
    setError(null);
    setRetryNonce((n) => n + 1);
  }, []);

  const wordForm = useMemo(
    () => result?.wordForm ?? analyzeWordForm(word),
    [result?.wordForm, word],
  );

  return {
    word,
    wordForm,
    hasDistinctContext,
    contextText: (context || '').trim(),
    loading,
    pending,
    isUpgradingTranslation,
    savingVocab,
    isSaved,
    bookVocab,
    vocabLoading,
    deletingVocabId,
    removeVocabById,
    result,
    error,
    isPlayingAudio,
    spokenWord,
    speak,
    addToVocab: toggleVocab,
    navigateToWord,
    goBack,
    canGoBack: history.length > 0,
    retry,
  };
}

// ── Component ──────────────────────────────────────────────────────────────
export function WordPopupDictionary({
  word: wordProp,
  context,
  theme,
  bookSlug,
  open,
  onClose,
  onSaved,
}: WordPopupDictionaryProps) {
  const isMobile = useIsMobile();
  const state = useWordPopupState(wordProp, context, bookSlug, onSaved, open);
  const s = THEME_STYLES[theme] || THEME_STYLES.light;

  const body = <DictionaryBody {...state} onClose={onClose} theme={theme} isMobile={isMobile} />;

  if (isMobile) {
    return (
      <Drawer
        open={open}
        onOpenChange={(o) => {
          if (!o) onClose();
        }}
      >
        <DrawerContent
          data-reader-theme={theme}
          className="rounded-t-3xl border-t-2 p-0 overflow-hidden shadow-2xl max-h-[92dvh]"
          style={{
            background: s.bg,
            color: s.text,
            borderColor: s.border,
            paddingBottom: 'env(safe-area-inset-bottom, 0px)',
          }}
        >
          <DrawerHandle className="opacity-40" style={{ background: s.accent }} />
          <DrawerTitle className="sr-only">
            دیکشنری {state.word ? `— ${state.word}` : ''}
          </DrawerTitle>
          <DrawerDescription className="sr-only">
            ترجمه فارسی، معانی چندگانه، تعریف انگلیسی، مترادف، متضاد و تلفظ صوتی
          </DrawerDescription>
          {body}
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent
        data-reader-theme={theme}
        showCloseButton={false}
        className="flex max-h-[92dvh] min-h-0 w-[96vw] max-w-[540px] flex-col gap-0 overflow-hidden rounded-2xl border-2 p-0 shadow-2xl sm:max-h-[86dvh] sm:w-[92vw] sm:min-h-[420px] md:max-w-[560px] lg:max-w-[580px]"
        style={{ background: s.bg, color: s.text, borderColor: s.border }}
      >
        <DialogTitle className="sr-only">دیکشنری {state.word ? `— ${state.word}` : ''}</DialogTitle>
        <DialogDescription className="sr-only">
          ترجمه فارسی، معانی چندگانه، تعریف انگلیسی، مترادف، متضاد و تلفظ صوتی
        </DialogDescription>
        {body}
      </DialogContent>
    </Dialog>
  );
}

function normalizeFaToken(text: string): string {
  return text
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ة/g, 'ه')
    .replace(/أ|إ|آ/g, 'ا')
    .replace(/\u200c/g, '')
    .trim();
}

function buildPersianMatchPattern(needle: string): string {
  const norm = normalizeFaToken(needle);
  if (norm.length < 2) return '';
  return Array.from(norm)
    .map((ch) => {
      if (ch === 'ی') return '[یي]';
      if (ch === 'ک') return '[کك]';
      if (ch === 'ا') return '[اأإآ]';
      if (ch === 'ه') return '[ههٔة]';
      return ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    })
    .join('[\\u200c\\u064B-\\u065F]*');
}

function renderHighlightedContext(
  sentence: string,
  candidates: string[],
  lang: 'fa' | 'en',
  accent: string,
): React.ReactNode {
  if (!sentence) return null;
  const baseCleaned = candidates
    .flatMap((c) => c.split(/[،,;؛/]+/))
    .map((c) => c.trim())
    .filter((c) => c.length >= 2);

  // Also include the main content stem of Persian compound verbs
  // (e.g. "کشف کنید" -> "کشف", "زمزمه کرد" -> "زمزمه") so inflected forms
  // like "کشف کند" inside the Google sentence always highlight cleanly!
  const expanded: string[] = [...baseCleaned];
  if (lang === 'fa') {
    const lightVerbTail =
      /\s+(?:ن?می[\u200c]?|ن|ب)?(?:کن|کرد|شو|شد|زن|زد|ده|داد|گیر|گرفت|دار|داشت|رو|رفت|آی|آمد|انداز|انداخت|کش|کشید|آور|آورد|بر|برد|خور|خورد|ساز|ساخت|باش|بود|است|هست)[\u0600-\u06FF]*$/u;
    for (const phrase of baseCleaned) {
      if (/\s/.test(phrase)) {
        const stem = phrase.replace(lightVerbTail, '').trim();
        if (stem.length >= 2 && !expanded.includes(stem)) {
          expanded.push(stem);
        }
      }
    }
  }
  const cleaned = expanded.sort((a, b) => b.length - a.length);

  if (cleaned.length === 0) return sentence;

  let regex: RegExp | null = null;
  if (lang === 'en') {
    const escaped = cleaned.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    regex = new RegExp(`\\b(${escaped.join('|')})\\b`, 'gi');
  } else {
    const patterns = cleaned.map(buildPersianMatchPattern).filter(Boolean);
    if (patterns.length > 0) {
      regex = new RegExp(`(${patterns.join('|')})`, 'g');
    }
  }

  if (!regex) return sentence;

  // Collect raw matches and expand Persian matches to full word boundaries
  // (including ZWNJ `\u200c` and trailing suffixes like `ی`, `ها`, `های`, `اند`, `ش`, `تر`...)
  // so a highlight NEVER cuts off mid-word.
  const isFaWordChar = (ch: string) => /[\p{L}\p{N}\u200c\u064B-\u065F\u0670]/u.test(ch);
  const rawSpans: Array<[number, number]> = [];
  for (const match of sentence.matchAll(regex)) {
    let start = match.index ?? 0;
    let end = start + match[0].length;
    if (lang === 'fa') {
      while (start > 0 && isFaWordChar(sentence[start - 1])) start--;
      while (end < sentence.length && isFaWordChar(sentence[end])) end++;
    }
    rawSpans.push([start, end]);
  }

  if (rawSpans.length === 0) return sentence;

  // Sort & merge any overlapping expanded word spans
  rawSpans.sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [];
  for (const [s, e] of rawSpans) {
    const prev = merged[merged.length - 1];
    if (prev && s <= prev[1]) {
      prev[1] = Math.max(prev[1], e);
    } else {
      merged.push([s, e]);
    }
  }

  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  for (const [start, end] of merged) {
    const hit = sentence.slice(start, end);
    if (start > lastIndex) {
      nodes.push(sentence.slice(lastIndex, start));
    }
    nodes.push(
      <mark
        key={`${start}-${hit}`}
        className="rounded px-1 py-0.5 font-bold"
        style={{ background: accent + '2e', color: accent }}
      >
        {hit}
      </mark>,
    );
    lastIndex = end;
  }
  if (lastIndex < sentence.length) {
    nodes.push(sentence.slice(lastIndex));
  }
  return nodes.length > 0 ? nodes : sentence;
}

// ── Shared body (mobile drawer / desktop dialog) ───────────────────────────
function DictionaryBody({
  word,
  wordForm,
  hasDistinctContext,
  contextText,
  loading,
  pending,
  isUpgradingTranslation,
  savingVocab,
  isSaved,
  bookVocab,
  vocabLoading,
  deletingVocabId,
  removeVocabById,
  result,
  error,
  isPlayingAudio,
  spokenWord,
  speak,
  addToVocab,
  navigateToWord,
  goBack,
  canGoBack,
  retry,
  onClose,
  theme,
  isMobile,
}: {
  word: string;
  wordForm: WordFormInfo | null;
  hasDistinctContext: boolean;
  contextText?: string;
  loading: boolean;
  pending: PendingSections;
  isUpgradingTranslation: boolean;
  savingVocab: boolean;
  isSaved: boolean;
  bookVocab: SavedVocabEntry[];
  vocabLoading: boolean;
  deletingVocabId: string | null;
  removeVocabById: (id: string, word?: string) => Promise<void>;
  result: DictPayload | null;
  error: string | null;
  isPlayingAudio: boolean;
  spokenWord: string | null;
  speak: (overrideWord?: string) => void;
  addToVocab: () => void;
  navigateToWord: (w: string) => void;
  goBack: () => void;
  canGoBack: boolean;
  retry: () => void;
  onClose: () => void;
  theme: ReaderTheme;
  isMobile?: boolean;
}) {
  const s = THEME_STYLES[theme] || THEME_STYLES.light;
  const [localQuery, setLocalQuery] = useState(word);
  const [activeTab, setActiveTab] = useState<'lookup' | 'vocab'>(() =>
    word.trim() ? 'lookup' : 'vocab',
  );
  const [copied, setCopied] = useState(false);
  const [contextLang, setContextLang] = useState<'fa' | 'en'>('fa');
  const bodyRef = useRef<HTMLDivElement>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setLocalQuery(word);
    if (word.trim()) {
      setActiveTab('lookup');
    }
  }, [word]);

  // Reset scroll when navigating to another word
  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [word]);

  const rawPersianGroups = useMemo(
    () => result?.persianMeaningsByPos || [],
    [result?.persianMeaningsByPos],
  );
  const rawDisplayTranslation = result?.translation || result?.persian || '';
  const contextTranslation = result?.contextTranslation;
  const contextualMatch = useMemo(
    () =>
      contextTranslation
        ? pickClientContextualSense(contextTranslation, rawPersianGroups, rawDisplayTranslation)
        : null,
    [contextTranslation, rawPersianGroups, rawDisplayTranslation],
  );
  const displayTranslation = contextualMatch?.persian || rawDisplayTranslation;
  const displayPos = contextualMatch?.partOfSpeech || result?.partOfSpeech || result?.pos || '';
  const commonDictMeaning = useMemo(() => {
    const candidate =
      result?.dictionaryPrimaryTranslation?.trim() ||
      rawPersianGroups[0]?.translations?.[0]?.persian?.trim() ||
      rawDisplayTranslation.trim();
    if (!candidate || !displayTranslation) return '';
    return normFaForMatch(candidate) !== normFaForMatch(displayTranslation) ? candidate : '';
  }, [
    result?.dictionaryPrimaryTranslation,
    rawPersianGroups,
    rawDisplayTranslation,
    displayTranslation,
  ]);
  const persianGroups = useMemo(
    () => orderPersianGroupsByContext(rawPersianGroups, contextualMatch),
    [rawPersianGroups, contextualMatch],
  );

  // Group English definitions by part of speech
  const defsByPos = useMemo(() => {
    const map = new Map<string, Array<{ definitionEn: string; example?: string }>>();
    for (const m of result?.meanings || []) {
      if (!m.definitionEn) continue;
      const key = m.pos || '';
      const list = map.get(key) || [];
      if (list.length < 3) list.push({ definitionEn: m.definitionEn, example: m.example });
      map.set(key, list);
    }
    return Array.from(map.entries());
  }, [result]);

  function copyTranslation() {
    if (!displayTranslation) return;
    navigator.clipboard
      ?.writeText(displayTranslation)
      .then(() => {
        setCopied(true);
        if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
        copyTimerRef.current = setTimeout(() => setCopied(false), 1500);
      })
      .catch(() => {});
  }

  const hasAnyChips =
    (result?.synonyms?.length ?? 0) > 0 ||
    (result?.antonyms?.length ?? 0) > 0 ||
    (result?.relatedWords?.length ?? 0) > 0;
  const canSaveVocab = Boolean(word.trim() && (displayTranslation || result?.definition));
  const contextLabel = 'ترجمه گوگل در جمله:';
  const transProviderLabel = contextualMatch
    ? 'معنی در جمله (گوگل ترنسلیت)'
    : providerLabelFa(result?.translationProvider);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* ── Sticky header: word hero ── */}
      <div
        className="sticky top-0 z-10 shrink-0 border-b px-3.5 pb-2.5 pt-2.5 sm:px-5 sm:pb-3 sm:pt-3"
        style={{ borderColor: s.border, background: s.bg }}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-3">
            {/* Back (word history) */}
            <AnimatePresence>
              {canGoBack && (
                <motion.button
                  initial={{ opacity: 0, x: 6 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 6 }}
                  onClick={goBack}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-black/5 dark:hover:bg-white/5"
                  style={{ color: s.text }}
                  aria-label="بازگشت به واژه قبلی"
                  title="بازگشت به واژه قبلی"
                >
                  <ChevronRight className="h-5 w-5" />
                </motion.button>
              )}
            </AnimatePresence>

            {/* Audio */}
            <button
              onClick={() => speak()}
              disabled={!word}
              className={cn(
                'flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-transform hover:scale-105 active:scale-95 disabled:opacity-30 disabled:pointer-events-none',
              )}
              style={{ background: s.accent + '22', color: s.accent }}
              aria-label="پخش تلفظ صوتی"
              title="پخش تلفظ با صدای طبیعی"
            >
              {isPlayingAudio ? (
                <AudioWaveBars count={3} className="h-5" />
              ) : (
                <Volume2 className="h-5 w-5" />
              )}
            </button>

            {/* Word + phonetic + POS */}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3
                  className="truncate text-xl font-extrabold tracking-tight sm:text-2xl"
                  dir="ltr"
                  lang="en"
                >
                  {word || 'دیکشنری'}
                </h3>
                {wordForm && (
                  <span
                    className="inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[10px] font-bold"
                    style={{
                      background: wordFormColor(wordForm.kind) + '1c',
                      color: wordFormColor(wordForm.kind),
                      border: `1px solid ${wordFormColor(wordForm.kind)}44`,
                    }}
                    title="نوع واژه (تشخیص فوری)"
                  >
                    {wordForm.labelFa}
                  </span>
                )}
              </div>
              {result?.phonetic || displayPos ? (
                <p className="mt-0.5 flex items-center gap-1.5 text-xs opacity-75">
                  {result?.phonetic && (
                    <span className="font-mono" dir="ltr" lang="en">
                      {result.phonetic}
                    </span>
                  )}
                  {displayPos && (
                    <span className="font-semibold" dir="rtl">
                      {POS_FA[displayPos.toLowerCase()] || displayPos}
                    </span>
                  )}
                </p>
              ) : pending.definitions && word.trim() ? (
                <div
                  className="mt-1 h-3 w-24 animate-pulse rounded-full opacity-20"
                  style={{ background: s.accent }}
                  aria-hidden
                />
              ) : null}
            </div>
          </div>

          <Button
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label="بستن پنجره"
            className="h-8 w-8 shrink-0 rounded-full"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* Instant root/singular link + CEFR & frequency badges */}
        {(wordForm?.baseWord ||
          result?.difficultyLevel ||
          result?.frequencyBand ||
          (pending.meta && word.trim())) && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 ps-1">
            {wordForm?.baseWord && (
              <button
                type="button"
                onClick={() => {
                  if (wordForm.baseWord) navigateToWord(wordForm.baseWord);
                }}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold transition-transform hover:scale-105 active:scale-95"
                style={{
                  background: s.accent + '18',
                  color: s.accent,
                  border: `1px solid ${s.accent}44`,
                }}
                title={`مشاهده معنی شکل پایه: ${wordForm.baseWord}`}
              >
                <span dir="rtl">{wordForm.noteFa?.split(':')[0] || 'ریشه'}:</span>
                <span dir="ltr" lang="en" className="font-mono underline underline-offset-2">
                  {wordForm.baseWord}
                </span>
              </button>
            )}
            {result?.difficultyLevel && (
              <Badge color={levelColor(result.difficultyLevel)} title="سطح استاندارد CEFR">
                {LEVEL_SHORT[result.difficultyLevel] || result.difficultyLevel}
              </Badge>
            )}
            {result?.frequencyBand && (
              <Badge color={freqColor(result.frequencyBand)} title="میزان کاربرد در زبان انگلیسی">
                {FREQ_LABEL[result.frequencyBand] || result.frequencyBand}
              </Badge>
            )}
            {pending.meta && !result?.difficultyLevel && !result?.frequencyBand && word.trim() && (
              <>
                <div
                  className="h-6 w-20 animate-pulse rounded-full opacity-15"
                  style={{ background: s.accent }}
                  aria-hidden
                />
                <div
                  className="h-6 w-16 animate-pulse rounded-full opacity-15"
                  style={{ background: s.accent }}
                  aria-hidden
                />
              </>
            )}
          </div>
        )}
      </div>

      {/* ── Unified search + tabs bar ── */}
      <div
        className="flex shrink-0 flex-col gap-2 border-b px-3.5 py-2 sm:flex-row sm:items-center sm:gap-2.5 sm:px-5 sm:py-2.5"
        style={{ borderColor: s.border, background: s.bg }}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (localQuery.trim()) navigateToWord(localQuery.trim());
          }}
          className="relative flex-1"
        >
          <Search className="pointer-events-none absolute start-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 opacity-50" />
          <input
            type="text"
            value={localQuery}
            onChange={(e) => setLocalQuery(e.target.value)}
            placeholder="جست‌وجوی واژه یا عبارت انگلیسی..."
            className="w-full rounded-xl border bg-transparent py-2 pe-3 ps-9 text-xs transition-colors focus:outline-hidden focus:ring-1"
            style={{ borderColor: s.border }}
            dir="ltr"
            lang="en"
            autoComplete="off"
            spellCheck={false}
          />
        </form>

        <div className="flex shrink-0 items-center gap-1.5 sm:w-auto">
          <button
            type="button"
            onClick={() => setActiveTab('lookup')}
            className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-colors sm:flex-initial"
            style={
              activeTab === 'lookup'
                ? { background: s.accent, color: s.accentFg }
                : { background: s.accent + '12', color: s.text }
            }
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span>جست‌وجو</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('vocab')}
            className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold whitespace-nowrap transition-colors sm:flex-initial"
            style={
              activeTab === 'vocab'
                ? { background: s.accent, color: s.accentFg }
                : { background: s.accent + '12', color: s.text }
            }
          >
            <BookmarkCheck className="h-3.5 w-3.5 shrink-0" />
            <span>واژگان کتاب ({toPersianDigits(bookVocab.length)})</span>
          </button>
        </div>
      </div>

      {/* ── Scrollable content ── */}
      <div
        ref={bodyRef}
        className={cn(
          'min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain scroll-warm px-3.5 py-3 sm:space-y-5 sm:px-5 sm:py-4',
          isMobile ? 'pb-6' : 'pb-5',
        )}
      >
        {activeTab === 'vocab' ? (
          <div className="space-y-2.5">
            {vocabLoading && bookVocab.length === 0 ? (
              <div className="py-10 text-center text-xs opacity-60">در حال بارگذاری واژگان...</div>
            ) : bookVocab.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 py-12 text-center opacity-70">
                <BookmarkPlus className="h-9 w-9 opacity-40" />
                <p className="text-sm font-medium">هنوز واژه‌ای از این کتاب ذخیره نشده</p>
                <p className="text-xs opacity-70">
                  روی هر کلمه کلیک کنید و «افزودن به واژگان» را بزنید تا اینجا لیست شود.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {bookVocab.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 transition-colors hover:shadow-sm"
                    style={{ borderColor: s.border, background: s.accent + '08' }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        navigateToWord(entry.word);
                        setActiveTab('lookup');
                      }}
                      className="min-w-0 flex-1 cursor-pointer text-start"
                    >
                      <div className="flex flex-wrap items-baseline gap-2">
                        <span
                          className="truncate text-sm font-bold"
                          dir="ltr"
                          lang="en"
                          style={{ color: s.accent }}
                        >
                          {entry.word}
                        </span>
                        {entry.translation && (
                          <span className="truncate text-xs opacity-85" style={{ color: s.text }}>
                            — {entry.translation}
                          </span>
                        )}
                      </div>
                    </button>
                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 rounded-lg"
                        onClick={() => speak(entry.word)}
                        aria-label={`تلفظ ${entry.word}`}
                        title="تلفظ"
                      >
                        <Volume2 className="h-4 w-4" style={{ color: s.accent }} />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 rounded-lg text-red-500 hover:bg-red-500/10 hover:text-red-600"
                        disabled={deletingVocabId === entry.id}
                        onClick={() => void removeVocabById(entry.id, entry.word)}
                        aria-label={`حذف ${entry.word}`}
                        title="حذف از واژگان"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <>
            {!word && !loading && <EmptyState />}

            {error && !loading && !displayTranslation && !result?.definition && (
              <div className="py-8 text-center">
                <p className="text-sm opacity-80">{error}</p>
                <Button variant="outline" size="sm" onClick={retry} className="mt-3">
                  تلاش مجدد
                </Button>
              </div>
            )}

            {word.trim() && !(error && !loading && !displayTranslation && !result?.definition) && (
              <div className="space-y-4">
                {/* 1. Primary Persian translation hero + context sentence */}
                <div className="space-y-2">
                  {displayTranslation ? (
                    <motion.button
                      key={`tr-${word}`}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.16 }}
                      type="button"
                      onClick={copyTranslation}
                      className="group flex w-full items-center justify-between gap-3 rounded-2xl border p-4 text-start shadow-xs transition-transform active:scale-[0.99]"
                      style={{
                        borderColor: s.accent + '55',
                        background: s.accent + '10',
                      }}
                      title="کپی ترجمه"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p
                            className="text-lg font-bold leading-relaxed sm:text-xl"
                            dir="rtl"
                            lang="fa"
                          >
                            {displayTranslation}
                          </p>
                          {contextualMatch && (
                            <span
                              className="inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[10px] font-bold"
                              style={{ background: s.accent, color: '#1c1917' }}
                            >
                              معنی در جمله
                            </span>
                          )}
                        </div>
                        {commonDictMeaning && (
                          <p className="text-xs opacity-75" dir="rtl" lang="fa">
                            <span className="opacity-70">معنی رایج دیکشنری: </span>
                            <span className="font-semibold">{commonDictMeaning}</span>
                          </p>
                        )}
                        {(transProviderLabel || isUpgradingTranslation) && (
                          <p className="flex items-center gap-1.5 text-[10px] opacity-60">
                            {transProviderLabel && <span>منبع: {transProviderLabel}</span>}
                            {isUpgradingTranslation && (
                              <span className="animate-pulse">• در حال بررسی ترجمه دقیق‌تر…</span>
                            )}
                          </p>
                        )}
                      </div>
                      <span
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full opacity-50 transition-opacity group-hover:opacity-100"
                        style={{ background: s.accent + '18', color: s.accent }}
                      >
                        {copied ? <Check className="h-4 w-4" /> : <Copy className="h-3.5 w-3.5" />}
                      </span>
                    </motion.button>
                  ) : pending.translation ? (
                    <div
                      className="flex h-16 items-center justify-between rounded-2xl border px-4"
                      style={{ borderColor: s.accent + '30', background: s.accent + '0c' }}
                      aria-hidden
                    >
                      <div className="w-2/3 space-y-2">
                        <div
                          className="h-4 w-3/4 animate-pulse rounded-full opacity-30"
                          style={{ background: s.accent }}
                        />
                        <div
                          className="h-2.5 w-28 animate-pulse rounded-full opacity-15"
                          style={{ background: s.accent }}
                        />
                      </div>
                      <div
                        className="h-8 w-8 animate-pulse rounded-full opacity-15"
                        style={{ background: s.accent }}
                      />
                    </div>
                  ) : null}

                  {result?.contextTranslation || (contextLang === 'en' && contextText) ? (
                    <motion.div
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.16 }}
                      className="rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed"
                      style={{ borderColor: s.border }}
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <span className="font-semibold opacity-75" style={{ color: s.muted }}>
                          {contextLang === 'fa' ? contextLabel : 'جمله اصلی در متن:'}
                        </span>
                        {contextText && (
                          <div
                            className="inline-flex shrink-0 items-center rounded-full border p-0.5 text-[10px] font-bold"
                            style={{ borderColor: s.border }}
                            role="tablist"
                            aria-label="زبان جمله نمونه"
                          >
                            <button
                              type="button"
                              role="tab"
                              aria-selected={contextLang === 'fa'}
                              onClick={() => setContextLang('fa')}
                              className="cursor-pointer rounded-full px-2 py-0.5 transition-colors"
                              style={
                                contextLang === 'fa'
                                  ? { background: s.accent + '28', color: s.accent }
                                  : { color: s.muted }
                              }
                            >
                              فارسی
                            </button>
                            <button
                              type="button"
                              role="tab"
                              aria-selected={contextLang === 'en'}
                              onClick={() => setContextLang('en')}
                              className="cursor-pointer rounded-full px-2 py-0.5 transition-colors"
                              style={
                                contextLang === 'en'
                                  ? { background: s.accent + '28', color: s.accent }
                                  : { color: s.muted }
                              }
                            >
                              EN
                            </button>
                          </div>
                        )}
                      </div>
                      <p
                        dir={contextLang === 'fa' ? 'rtl' : 'ltr'}
                        lang={contextLang}
                        style={{ color: s.text }}
                      >
                        {renderHighlightedContext(
                          (() => {
                            const enRaw = (contextText || '').replace(/\s+/g, ' ').trim();
                            const faRaw = (result?.contextTranslation || '')
                              .replace(/\s+/g, ' ')
                              .trim();
                            const enSents = enRaw
                              ? splitDialogueAwareSentences(enRaw, 0, enRaw.length, 'en').map(
                                  (u) => u.text,
                                )
                              : [];
                            const faSents = faRaw
                              ? splitDialogueAwareSentences(faRaw, 0, faRaw.length, 'fa').map(
                                  (u) => u.text,
                                )
                              : [];

                            const wEsc = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                            const enIdx =
                              enSents.length > 1
                                ? (() => {
                                    const exactIdx = enSents.findIndex((sent) =>
                                      new RegExp(`\\b${wEsc}\\b`, 'i').test(sent),
                                    );
                                    if (exactIdx >= 0) return exactIdx;
                                    const subIdx = enSents.findIndex((sent) =>
                                      sent.toLowerCase().includes(word.toLowerCase()),
                                    );
                                    return subIdx >= 0 ? subIdx : 0;
                                  })()
                                : 0;

                            if (contextLang === 'en') {
                              return enSents.length > 1 ? enSents[enIdx] : enRaw;
                            }

                            // Keep EN and FA strictly the same span:
                            // - Single English sentence: ALWAYS show full Persian translation
                            //   (never slice it in half if Google converted ";" into "."!).
                            if (enSents.length <= 1) {
                              return faRaw;
                            }
                            // - Same sentence count on both sides: exact 1-to-1 sentence match.
                            if (faSents.length === enSents.length) {
                              return faSents[enIdx];
                            }
                            // - Different sentence counts (e.g. Google split a semicolon):
                            //   prefer the sentence containing the word's meaning, otherwise
                            //   keep the full translation so the word's part is never lost.
                            if (faSents.length <= 1) return faRaw;
                            const terms = [
                              displayTranslation,
                              ...(result?.persianMeaningsByPos ?? []).flatMap((g) =>
                                g.translations.slice(0, 3).map((t) => t.persian),
                              ),
                            ].filter((x): x is string => Boolean(x));
                            const lightVerbTail =
                              /\s+(?:ن?می[\u200c]?|ن|ب)?(?:کن|کرد|شو|شد|زن|زد|ده|داد|گیر|گرفت|دار|داشت|رو|رفت|آی|آمد|انداز|انداخت|کش|کشید|آور|آورد|بر|برد|خور|خورد|ساز|ساخت|باش|بود|است|هست)[\u0600-\u06FF]*$/u;
                            const expandedTerms = terms.flatMap((t) => {
                              const out = [t];
                              if (/\s/.test(t)) {
                                const stem = t.replace(lightVerbTail, '').trim();
                                if (stem.length >= 2) out.push(stem);
                              }
                              return out;
                            });
                            return (
                              faSents.find((sent) =>
                                expandedTerms.some(
                                  (t) =>
                                    t.length >= 2 &&
                                    normalizeFaToken(sent).includes(normalizeFaToken(t)),
                                ),
                              ) || faRaw
                            );
                          })(),
                          contextLang === 'fa'
                            ? [
                                displayTranslation,
                                ...(result?.persianMeaningsByPos ?? []).flatMap((g) =>
                                  g.translations.slice(0, 3).map((t) => t.persian),
                                ),
                              ].filter((x): x is string => Boolean(x))
                            : [word].filter(Boolean),
                          contextLang,
                          s.accent,
                        )}
                      </p>
                    </motion.div>
                  ) : hasDistinctContext && pending.context ? (
                    <div
                      className="h-10 animate-pulse rounded-xl opacity-15"
                      style={{ background: s.accent }}
                      aria-hidden
                    />
                  ) : null}
                </div>

                {/* 2. Persian multi-meanings grouped by POS */}
                {persianGroups.length > 0 ? (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.18 }}
                  >
                    <Section label="معانی فارسی" accent={s.accent} icon={BookOpen}>
                      <div className="space-y-3">
                        {persianGroups.map((group) => (
                          <PersianMeaningRow
                            key={group.partOfSpeech}
                            group={group}
                            accent={s.accent}
                            highlightedMeaning={contextualMatch?.persian}
                          />
                        ))}
                      </div>
                    </Section>
                  </motion.div>
                ) : pending.persianMeanings ? (
                  <SectionSkeleton label="معانی فارسی" accent={s.accent} variant="chips" />
                ) : null}

                {/* 3. English definitions & usage examples */}
                {defsByPos.length > 0 ? (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.18 }}
                  >
                    <Section label="English definitions" accent={s.accent} icon={BookOpen} ltr>
                      <div className="space-y-3">
                        {defsByPos.map(([pos, defs]) => (
                          <div key={pos || 'x'} className="space-y-2">
                            {pos && <PosTag pos={pos} accent={s.accent} />}
                            <ol className="space-y-2" dir="ltr" lang="en">
                              {defs.map((d, i) => (
                                <li
                                  key={i}
                                  className="rounded-xl border p-3 text-[13px] leading-relaxed sm:text-sm"
                                  style={{ borderColor: s.border }}
                                >
                                  {d.definitionEn}
                                  {d.example && (
                                    <p
                                      className="mt-2 border-s-2 ps-2.5 text-xs italic opacity-70"
                                      style={{ borderColor: s.accent }}
                                    >
                                      “{d.example}”
                                    </p>
                                  )}
                                </li>
                              ))}
                            </ol>
                          </div>
                        ))}
                      </div>
                    </Section>
                  </motion.div>
                ) : result?.definition ? (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.18 }}
                  >
                    <Section label="English definition" accent={s.accent} icon={BookOpen} ltr>
                      <p className="text-sm leading-relaxed" dir="ltr" lang="en">
                        {result.definition}
                      </p>
                    </Section>
                  </motion.div>
                ) : pending.definitions ? (
                  <SectionSkeleton
                    label="English definitions"
                    accent={s.accent}
                    variant="cards"
                    ltr
                  />
                ) : null}

                {/* 4. Synonyms & Antonyms (paired cleanly when both exist) */}
                {((result?.synonyms?.length ?? 0) > 0 || (result?.antonyms?.length ?? 0) > 0) && (
                  <div
                    className={cn(
                      'grid grid-cols-1 gap-3.5',
                      (result?.synonyms?.length ?? 0) > 0 &&
                        (result?.antonyms?.length ?? 0) > 0 &&
                        'sm:grid-cols-2',
                    )}
                  >
                    {result?.synonyms && result.synonyms.length > 0 && (
                      <motion.div
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.16 }}
                      >
                        <Section
                          label="مترادف‌ها"
                          accent={s.accent}
                          icon={ArrowLeftRight}
                          hint="برای مشاهده کلیک کنید"
                        >
                          <WordChips
                            words={result.synonyms}
                            onClick={navigateToWord}
                            accent={s.accent}
                            border={s.border}
                            tone="syn"
                          />
                        </Section>
                      </motion.div>
                    )}

                    {result?.antonyms && result.antonyms.length > 0 && (
                      <motion.div
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.16 }}
                      >
                        <Section
                          label="متضادها"
                          accent={s.accent}
                          icon={ArrowLeftRight}
                          hint="برای مشاهده کلیک کنید"
                        >
                          <WordChips
                            words={result.antonyms}
                            onClick={navigateToWord}
                            accent={s.accent}
                            border={s.border}
                            tone="ant"
                          />
                        </Section>
                      </motion.div>
                    )}
                  </div>
                )}

                {result?.relatedWords && result.relatedWords.length > 0 && (
                  <motion.div
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.16 }}
                  >
                    <Section
                      label="واژه‌های مرتبط"
                      accent={s.accent}
                      icon={Network}
                      hint="برای مشاهده کلیک کنید"
                    >
                      <WordChips
                        words={result.relatedWords}
                        onClick={navigateToWord}
                        accent={s.accent}
                        border={s.border}
                        tone="rel"
                      />
                    </Section>
                  </motion.div>
                )}

                {pending.chips && !hasAnyChips && (
                  <SectionSkeleton
                    label="مترادف‌ها و واژه‌های مرتبط"
                    accent={s.accent}
                    variant="chips"
                  />
                )}

                {/* 5. Etymology */}
                {result?.etymology && result.etymology.trim() && (
                  <motion.div
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.16 }}
                  >
                    <Section label="ریشه‌شناسی" accent={s.accent} icon={History} ltr>
                      <p className="text-xs italic leading-relaxed opacity-80" dir="ltr" lang="en">
                        {result.etymology}
                      </p>
                    </Section>
                  </motion.div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* ── Sticky footer ── */}
      <div
        className="shrink-0 border-t px-3.5 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom,0px))] sm:px-5 sm:py-3"
        style={{ borderColor: s.border, background: s.bg }}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="truncate text-[10px] opacity-50" title={result?.source}>
              {loading
                ? 'در حال تکمیل اطلاعات…'
                : result?.source
                  ? `منابع: ${result.source}`
                  : 'دیکشنری هوشمند بوکزی'}
            </span>
            {word.trim() && (
              <a
                href={`https://translate.google.com/?sl=en&tl=fa&text=${encodeURIComponent(word.trim())}&op=translate`}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 text-[10px] font-medium opacity-60 underline-offset-2 hover:opacity-100 hover:underline"
                style={{ color: s.accent }}
                dir="ltr"
                title="باز کردن Google Translate"
              >
                Google Translate
              </a>
            )}
          </div>
          {activeTab === 'lookup' && (
            <Button
              size="sm"
              onClick={addToVocab}
              disabled={!canSaveVocab || savingVocab}
              className="group/vocab shrink-0 gap-1.5 rounded-xl px-4 font-bold shadow transition-colors duration-200"
              style={
                isSaved
                  ? { background: '#15803d', color: '#fff' }
                  : { background: s.accent, color: s.accentFg }
              }
              title={
                isSaved ? 'برای حذف این واژه از لیست کتاب کلیک کنید' : 'افزودن به واژگان این کتاب'
              }
            >
              {isSaved ? (
                <>
                  <BookmarkCheck className="h-4 w-4 group-hover/vocab:hidden" />
                  <Trash2 className="hidden h-4 w-4 group-hover/vocab:block" />
                  <span className="group-hover/vocab:hidden">اضافه شد ✓</span>
                  <span className="hidden group-hover/vocab:inline">حذف از واژگان</span>
                </>
              ) : (
                <>
                  <BookmarkPlus className="h-4 w-4" />
                  {savingVocab ? 'در حال ذخیره...' : 'افزودن به واژگان'}
                </>
              )}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Sub-components ─────────────────────────────────────────────────────────
function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-12 text-center opacity-70">
      <BookOpen className="h-10 w-10 opacity-40" />
      <p className="text-sm font-medium">واژه مورد نظر خود را در کادر بالا جست‌وجو کنید</p>
      <p className="text-xs opacity-70">ترجمه دو زبانه، معانی چندگانه، مترادف، متضاد و تلفظ صوتی</p>
    </div>
  );
}

function SectionSkeleton({
  label,
  accent,
  variant,
  ltr,
}: {
  label: string;
  accent: string;
  variant: 'chips' | 'cards';
  ltr?: boolean;
}) {
  return (
    <div className="space-y-2" aria-hidden>
      <div className="flex items-center gap-1.5" dir={ltr ? 'ltr' : undefined}>
        <div
          className="h-3.5 w-3.5 animate-pulse rounded-full opacity-20"
          style={{ background: accent }}
        />
        <span className="text-xs font-bold uppercase tracking-wide opacity-45">{label}</span>
      </div>
      {variant === 'chips' ? (
        <div className="flex flex-wrap gap-1.5" dir={ltr ? 'ltr' : 'rtl'}>
          {['w-20', 'w-16', 'w-24', 'w-14'].map((w, i) => (
            <div
              key={i}
              className={cn('h-7 animate-pulse rounded-full opacity-15', w)}
              style={{ background: accent }}
            />
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          <div
            className="h-14 animate-pulse rounded-xl opacity-12"
            style={{ background: accent }}
          />
          <div
            className="h-12 animate-pulse rounded-xl opacity-10"
            style={{ background: accent }}
          />
        </div>
      )}
    </div>
  );
}

function Badge({
  color,
  title,
  children,
}: {
  color: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className="inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-bold"
      style={{
        background: color + '1f',
        color,
        border: `1px solid ${color}55`,
      }}
      title={title}
    >
      {children}
    </span>
  );
}

function Section({
  label,
  children,
  accent,
  icon: Icon,
  hint,
  ltr,
}: {
  label: string;
  children: React.ReactNode;
  accent: string;
  icon?: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
  hint?: string;
  ltr?: boolean;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1.5" dir={ltr ? 'ltr' : undefined}>
        {Icon && <Icon className="h-3.5 w-3.5 shrink-0" style={{ color: accent }} />}
        <span className="text-xs font-bold uppercase tracking-wide opacity-75">{label}</span>
        {hint && <span className="text-[10px] font-normal opacity-50">({hint})</span>}
      </div>
      {children}
    </div>
  );
}

function PosTag({ pos, accent }: { pos: string; accent: string }) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold"
      style={{ background: accent + '1a', color: accent }}
    >
      {posFa(pos) !== pos ? (
        <>
          <span dir="rtl">{posFa(pos)}</span>
          <span dir="ltr" className="opacity-60">
            {pos}
          </span>
        </>
      ) : (
        <span dir="ltr">{pos}</span>
      )}
    </span>
  );
}

function PersianMeaningRow({
  group,
  accent,
  highlightedMeaning,
}: {
  group: PersianMeaningGroup;
  accent: string;
  highlightedMeaning?: string;
}) {
  const highlightedNorm = highlightedMeaning ? normFaForMatch(highlightedMeaning) : '';
  return (
    <div className="space-y-1.5">
      <PosTag pos={group.partOfSpeech} accent={accent} />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" dir="rtl">
        {group.translations.map((t, i) => {
          const isMatch = Boolean(highlightedNorm && normFaForMatch(t.persian) === highlightedNorm);
          return (
            <span
              key={`${t.persian}-${i}`}
              className={cn(
                'flex min-w-0 flex-col items-center justify-center rounded-xl border px-2.5 py-2 text-center transition-colors sm:px-3',
                isMatch && 'ring-2 shadow-xs',
              )}
              style={{
                borderColor: isMatch ? accent : accent + '40',
                background: isMatch ? accent + '26' : accent + '0d',
                ...(isMatch ? { ['--tw-ring-color' as string]: accent + '55' } : {}),
              }}
              title={t.backTranslations?.length ? `≈ ${t.backTranslations.join(', ')}` : undefined}
            >
              <span
                className="inline-flex items-center gap-1.5 text-sm font-bold leading-6"
                dir="rtl"
                lang="fa"
              >
                {t.persian}
                {isMatch && (
                  <span
                    className="rounded-full px-1.5 py-0 text-[9px] font-bold leading-4"
                    style={{ background: accent, color: '#1c1917' }}
                  >
                    در جمله
                  </span>
                )}
              </span>
              {t.backTranslations && t.backTranslations.length > 0 && (
                <span
                  className="line-clamp-2 max-w-full break-words text-center text-[10px] leading-4 opacity-55"
                  dir="ltr"
                  lang="en"
                >
                  ≈ {t.backTranslations.join(', ')}
                </span>
              )}
            </span>
          );
        })}
      </div>
    </div>
  );
}

function WordChips({
  words,
  onClick,
  accent,
  border,
  tone,
}: {
  words: string[];
  onClick: (w: string) => void;
  accent: string;
  border: string;
  tone: 'syn' | 'ant' | 'rel';
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {words.map((w, i) => (
        <button
          key={`${w}-${i}`}
          onClick={() => onClick(w)}
          className="rounded-full border px-3 py-1.5 text-xs font-semibold transition-[transform,opacity,colors,border-color,background-color] hover:scale-105 active:scale-95"
          style={{
            borderColor: border,
            background:
              tone === 'ant' ? accent + '0f' : tone === 'rel' ? accent + '18' : accent + '12',
          }}
          dir="ltr"
          lang="en"
          aria-label={`جست‌وجوی «${w}» در دیکشنری`}
          title={`جست‌وجوی «${w}» در دیکشنری`}
        >
          {w}
        </button>
      ))}
    </div>
  );
}
