import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { analyzeWordForm } from '@/lib/dictionary/word-form';

export interface OfflinePersianMeaningGroup {
  partOfSpeech: string;
  translations: Array<{
    persian: string;
    backTranslations: string[];
  }>;
}

export interface OfflineEnFaEntry {
  word: string;
  headword: string;
  matchedForm?: string;
  persian: string;
  fullDefinition: string;
  persianMeaningsByPos: OfflinePersianMeaningGroup[];
  pos: string;
  sections: string[];
  source: 'offline-fa-v3.1';
}

export interface OfflineEnEnEntry {
  word: string;
  meanings: Array<{
    pos: string;
    definitionEn: string;
    example?: string;
  }>;
  synonyms: string[];
  source: 'offline-wordset';
}

export interface OfflineDictStatus {
  available: boolean;
  dbPath: string;
  sizeBytes: number;
  enFaCount: number;
  enFaFormsCount: number;
  enEnCount: number;
  ipaCount: number;
  freqCount: number;
  enFaSource: string;
  enEnSource: string;
  ipaSource: string;
  freqSource: string;
  builtAt: string;
}

interface SqliteStatement {
  get(...params: unknown[]): Record<string, unknown> | undefined;
  all(...params: unknown[]): Array<Record<string, unknown>>;
}

interface SqliteDatabase {
  prepare(sql: string): SqliteStatement;
  close(): void;
}

interface NodeSqliteModule {
  DatabaseSync: new (path: string, options?: { readOnly?: boolean }) => SqliteDatabase;
}

let cachedDb: SqliteDatabase | null = null;
let cachedDbPath = '';
let cachedMtimeMs = 0;
let sqliteMod: NodeSqliteModule | null | undefined;
let cachedStmts: {
  enFaExact: SqliteStatement;
  enFaForm: SqliteStatement;
  enEnExact: SqliteStatement;
  ipaExact: SqliteStatement | null;
  freqExact: SqliteStatement | null;
  metaAll: SqliteStatement;
} | null = null;

function resolveDbPath(): string {
  const custom = (process.env.OFFLINE_DICT_DB_PATH || '').trim();
  if (custom) return path.resolve(/* turbopackIgnore: true */ custom);
  return path.join(/* turbopackIgnore: true */ process.cwd(), 'data', 'dictionary', 'bookzi-offline.db');
}

function loadSqliteModule(): NodeSqliteModule | null {
  if (sqliteMod !== undefined) return sqliteMod;
  try {
    // Prefer Node 22 built-in loader so Next.js/Turbopack never rewrites `node:sqlite`
    const proc = process as unknown as {
      getBuiltinModule?: (id: string) => unknown;
    };
    const builtin = proc.getBuiltinModule?.('node:sqlite');
    if (builtin && typeof (builtin as NodeSqliteModule).DatabaseSync === 'function') {
      sqliteMod = builtin as NodeSqliteModule;
      return sqliteMod;
    }
    const req = createRequire(import.meta.url);
    sqliteMod = req('node:sqlite') as NodeSqliteModule;
    return sqliteMod;
  } catch (err) {
    console.warn('[dictionary/offline-db] node:sqlite unavailable:', err);
    sqliteMod = null;
    return null;
  }
}

function getDb(): {
  db: SqliteDatabase;
  stmts: NonNullable<typeof cachedStmts>;
} | null {
  const dbPath = resolveDbPath();
  let stat: fs.Stats;
  try {
    stat = fs.statSync(/* turbopackIgnore: true */ dbPath);
    if (!stat.isFile() || stat.size === 0) return null;
  } catch {
    return null;
  }

  if (cachedDb && cachedStmts && cachedDbPath === dbPath && cachedMtimeMs === stat.mtimeMs) {
    return { db: cachedDb, stmts: cachedStmts };
  }

  if (cachedDb) {
    try {
      cachedDb.close();
    } catch {}
    cachedDb = null;
    cachedStmts = null;
  }

  const mod = loadSqliteModule();
  if (!mod) return null;

  try {
    const db = new mod.DatabaseSync(dbPath, { readOnly: true });
    let ipaExact: SqliteStatement | null = null;
    let freqExact: SqliteStatement | null = null;
    try {
      ipaExact = db.prepare('SELECT phonetic FROM ipa WHERE word = ? LIMIT 1');
    } catch {
      ipaExact = null;
    }
    try {
      freqExact = db.prepare('SELECT rank FROM freq WHERE word = ? LIMIT 1');
    } catch {
      freqExact = null;
    }
    const stmts = {
      enFaExact: db.prepare(
        'SELECT headword, display_word, definition, sections, status FROM en_fa WHERE headword = ? LIMIT 1',
      ),
      enFaForm: db.prepare('SELECT headword FROM en_fa_forms WHERE form = ? LIMIT 1'),
      enEnExact: db.prepare(
        'SELECT word, display_word, meanings_json FROM en_en WHERE word = ? LIMIT 1',
      ),
      ipaExact,
      freqExact,
      metaAll: db.prepare('SELECT key, value FROM meta'),
    };
    cachedDb = db;
    cachedStmts = stmts;
    cachedDbPath = dbPath;
    cachedMtimeMs = stat.mtimeMs;
    return { db, stmts };
  } catch (err) {
    console.error('[dictionary/offline-db] Failed to open SQLite DB:', err);
    return null;
  }
}

function normalizeKey(raw: string): string {
  return raw
    .trim()
    .replace(/^['"“«([]+|[.,!?;:)'"»\]]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

const POS_TOKEN_MAP: Record<string, string> = {
  'n.': 'noun',
  n: 'noun',
  noun: 'noun',
  'v.': 'verb',
  v: 'verb',
  verb: 'verb',
  'vt.': 'verb',
  'vi.': 'verb',
  'adj.': 'adjective',
  adj: 'adjective',
  adjective: 'adjective',
  'adv.': 'adverb',
  adv: 'adverb',
  adverb: 'adverb',
  'prep.': 'preposition',
  prep: 'preposition',
  'conj.': 'conjunction',
  conj: 'conjunction',
  'pron.': 'pronoun',
  pron: 'pronoun',
  'interj.': 'interjection',
  interj: 'interjection',
  'int.': 'interjection',
  'art.': 'article',
  'det.': 'determiner',
  'num.': 'numeral',
  'abbr.': 'abbreviation',
  'phr.': 'phrase',
  'phr. v.': 'verb',
  'idiom': 'idiom',
};

function mapBracketLabelToPos(label: string): { pos: string; isGrammarPos: boolean } {
  const clean = label.trim().toLowerCase().replace(/\s+/g, ' ');
  if (POS_TOKEN_MAP[clean]) return { pos: POS_TOKEN_MAP[clean], isGrammarPos: true };
  // Handle combined tags like "n./v."
  const first = clean.split('/')[0]?.trim();
  if (first && POS_TOKEN_MAP[first]) return { pos: POS_TOKEN_MAP[first], isGrammarPos: true };
  return { pos: label.trim(), isGrammarPos: false };
}

function stripLeadingNoiseForHero(raw: string): string {
  return raw
    .replace(/^\[[^\]]+\]\s*/g, '')
    .replace(/^\(\s*(?:جمعِ?|گذشتهٔ?|اسم\s+مفعولِ?|سوم‌شخص|صفت\s+تفضیلیِ?|صفت\s+عالیِ?|م\.م\.|عامیانه|اینترنتی|ادبی|رسمی|قدیمی|امریکا|انگلیس|بریتانیا|مجازی|پزشکی|حقوق|ریاضی|کامپیوتر|رایانه|فلسفه|هنر|ورزش|موسیقی|شیمی|فیزیک|اقتصاد|بازرگانی|نامعمول|نادر|کم‌کاربرد)[^)]*\)\s*/g, '')
    .replace(/^\(=[^)]+\)\s*/g, '')
    .replace(/^[A-Za-z][A-Za-z0-9\s\-']+;\s*/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parse a structured shahabahreini v3.1 Persian definition string into:
 *   - clean primary translation (for the hero headline)
 *   - POS-grouped Persian translation chips (`persianMeaningsByPos`)
 *   - primary grammatical part of speech (`pos`)
 */
export function parseOfflinePersianDefinition(rawDef: string): {
  persian: string;
  pos: string;
  groups: OfflinePersianMeaningGroup[];
} {
  const def = rawDef.trim();
  if (!def) return { persian: '', pos: '', groups: [] };

  // Split top-level sense groups separated by `▪` or `|`
  const blocks = def
    .split(/\s*[▪|]\s*/)
    .map((b) => b.trim())
    .filter(Boolean);

  const groupsMap = new Map<string, string[]>();
  let primaryPos = '';
  let heroCandidate = '';

  for (const block of blocks) {
    let working = block;
    let blockLabel = '';

    // Extract leading [n.] / [v.] / [رایانه] tags
    while (working.startsWith('[')) {
      const closeIdx = working.indexOf(']');
      if (closeIdx === -1) break;
      const tag = working.slice(1, closeIdx).trim();
      working = working.slice(closeIdx + 1).trim();
      const mapped = mapBracketLabelToPos(tag);
      if (mapped.isGrammarPos) {
        if (!primaryPos) primaryPos = mapped.pos;
        blockLabel = mapped.pos;
      } else if (!blockLabel) {
        blockLabel = mapped.pos;
      }
    }

    // Split distinct senses on Persian/English semicolon
    const senses = working
      .split(/\s*[؛;]\s*/)
      .map((s) => s.trim())
      .filter(Boolean);

    const groupKey = blockLabel || 'general';
    const existingList = groupsMap.get(groupKey) || [];

    for (const sense of senses) {
      const cleanedSense = stripLeadingNoiseForHero(sense);
      if (!cleanedSense) continue;

      // Skip pure English cross-references unless nothing else exists
      const hasPersian = /[\u0600-\u06FF]/.test(cleanedSense);
      if (!hasPersian) continue;

      // Split comma-separated equivalents cleanly
      const parts = cleanedSense
        .split(/\s*،\s*/)
        .map((p) =>
          p
            .replace(/\s*\([^)]{25,}\)\s*/g, ' ')
            .replace(/\s+/g, ' ')
            .trim(),
        )
        .filter((p) => p.length > 0 && /[\u0600-\u06FF]/.test(p));

      for (const eq of parts) {
        if (!heroCandidate && eq.length <= 60) {
          heroCandidate = eq.replace(/\s*\([^)]*\)\s*$/g, '').trim() || eq;
        }
        if (eq.length <= 80 && !existingList.includes(eq) && existingList.length < 8) {
          existingList.push(eq);
        }
      }
    }

    if (existingList.length > 0) {
      groupsMap.set(groupKey, existingList);
    }
  }

  const groups: OfflinePersianMeaningGroup[] = [];
  for (const [key, list] of groupsMap.entries()) {
    if (!list.length) continue;
    groups.push({
      partOfSpeech: key === 'general' ? '' : key,
      translations: list.slice(0, 6).map((persian) => ({ persian, backTranslations: [] })),
    });
  }

  // Fallback hero if definition had long phrase or no commas
  const fallbackHero = stripLeadingNoiseForHero(
    def.split(/\s*[▪|؛;]\s*/)[0] || def,
  )
    .replace(/\s+/g, ' ')
    .trim();

  const firstGroupItems = groups[0]?.translations.slice(0, 2).map((t) => t.persian) || [];
  const persian =
    firstGroupItems.length > 0
      ? firstGroupItems.join('، ')
      : heroCandidate || fallbackHero.slice(0, 120);

  return {
    persian,
    pos: primaryPos,
    groups: groups.slice(0, 5),
  };
}

function buildStemCandidates(w: string): string[] {
  const candidates: string[] = [];
  const push = (s: string) => {
    const c = s.trim();
    if (c && c !== w && !candidates.includes(c)) candidates.push(c);
  };

  if (/['’]s$/.test(w) && w.length > 3) push(w.replace(/['’]s$/, ''));
  if (w.endsWith('ies') && w.length > 4) push(`${w.slice(0, -3)}y`);
  if (w.endsWith('es') && w.length > 3) push(w.slice(0, -2));
  if (w.endsWith('s') && w.length > 2) push(w.slice(0, -1));
  if (w.endsWith('ied') && w.length > 4) push(`${w.slice(0, -3)}y`);
  if (w.endsWith('ed') && w.length > 3) {
    const stem = w.slice(0, -2);
    push(stem);
    push(w.slice(0, -1));
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
      push(stem.slice(0, -1));
    }
  }
  if (w.endsWith('ing') && w.length > 4) {
    const stem = w.slice(0, -3);
    push(stem);
    push(`${stem}e`);
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
      push(stem.slice(0, -1));
    }
  }
  if (w.endsWith('ier') && w.length > 4) push(`${w.slice(0, -3)}y`);
  if (w.endsWith('er') && w.length > 4) {
    const stem = w.slice(0, -2);
    push(stem);
    push(w.slice(0, -1));
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
      push(stem.slice(0, -1));
    }
  }
  if (w.endsWith('iest') && w.length > 5) push(`${w.slice(0, -4)}y`);
  if (w.endsWith('est') && w.length > 5) {
    const stem = w.slice(0, -3);
    push(stem);
    push(w.slice(0, -1));
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
      push(stem.slice(0, -1));
    }
  }
  if (w.endsWith('ily') && w.length > 4) push(`${w.slice(0, -3)}y`);
  if (w.endsWith('ly') && w.length > 4) push(w.slice(0, -2));

  return candidates;
}

function rowToOfflineEnFa(
  row: Record<string, unknown>,
  matchedForm?: string,
): OfflineEnFaEntry | null {
  const headword = String(row.headword || '').trim();
  const displayWord = String(row.display_word || headword).trim();
  const definition = String(row.definition || '').trim();
  if (!headword || !definition) return null;

  const sectionsRaw = String(row.sections || '').trim();
  const sections = sectionsRaw
    ? sectionsRaw
        .split(/[,;]+/)
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  const parsed = parseOfflinePersianDefinition(definition);
  return {
    word: matchedForm || displayWord,
    headword: displayWord,
    ...(matchedForm && matchedForm.toLowerCase() !== displayWord.toLowerCase()
      ? { matchedForm }
      : {}),
    persian: parsed.persian,
    fullDefinition: definition,
    persianMeaningsByPos: parsed.groups,
    pos: parsed.pos,
    sections,
    source: 'offline-fa-v3.1',
  };
}

/**
 * Instant (<1ms) offline English→Persian lookup backed by SQLite
 * (`shahabahreini/English-Persian-Dictionary v3.1.0`, 164k+ entries, 31k+ inflected forms).
 */
export function lookupOfflineEnFa(rawWord: string): OfflineEnFaEntry | null {
  const handle = getDb();
  if (!handle) return null;
  const key = normalizeKey(rawWord);
  if (!key) return null;

  try {
    // 1. Exact headword match
    const exact = handle.stmts.enFaExact.get(key);
    if (exact) {
      return rowToOfflineEnFa(exact);
    }

    // 2. Indexed inflected form match (31k+ forms: walked -> walk, children -> child, ...)
    const formHit = handle.stmts.enFaForm.get(key);
    if (formHit?.headword) {
      const target = String(formHit.headword);
      const baseRow = handle.stmts.enFaExact.get(target);
      if (baseRow) {
        return rowToOfflineEnFa(baseRow, rawWord.trim());
      }
    }

    // 3. Morphological stem fallback
    for (const cand of buildStemCandidates(key)) {
      const candRow = handle.stmts.enFaExact.get(cand);
      if (candRow) {
        return rowToOfflineEnFa(candRow, rawWord.trim());
      }
      const candForm = handle.stmts.enFaForm.get(cand);
      if (candForm?.headword) {
        const baseRow = handle.stmts.enFaExact.get(String(candForm.headword));
        if (baseRow) {
          return rowToOfflineEnFa(baseRow, rawWord.trim());
        }
      }
    }
  } catch (err) {
    console.error('[dictionary/offline-db] en_fa query error:', err);
  }
  return null;
}

/**
 * Instant (<1ms) offline English→English lookup backed by SQLite
 * (`wordset/wordset-dictionary`, Princeton WordNet-derived).
 */
export function lookupOfflineEnEn(rawWord: string): OfflineEnEnEntry | null {
  const handle = getDb();
  if (!handle) return null;
  const key = normalizeKey(rawWord);
  if (!key) return null;

  const fetchByKey = (k: string): OfflineEnEnEntry | null => {
    const row = handle.stmts.enEnExact.get(k);
    if (!row?.meanings_json) return null;
    try {
      const parsed = JSON.parse(String(row.meanings_json)) as Array<{
        pos?: string;
        def?: string;
        ex?: string;
        syn?: string[];
      }>;
      if (!Array.isArray(parsed) || !parsed.length) return null;
      const meanings: OfflineEnEnEntry['meanings'] = [];
      const synSet = new Set<string>();
      for (const m of parsed) {
        if (!m?.def) continue;
        meanings.push({
          pos: m.pos || '',
          definitionEn: m.def,
          ...(m.ex ? { example: m.ex } : {}),
        });
        for (const s of m.syn || []) {
          const clean = s.trim();
          if (clean && clean.toLowerCase() !== key) synSet.add(clean);
        }
      }
      if (!meanings.length) return null;
      return {
        word: String(row.display_word || k),
        meanings,
        synonyms: Array.from(synSet).slice(0, 8),
        source: 'offline-wordset',
      };
    } catch {
      return null;
    }
  };

  try {
    const exact = fetchByKey(key);
    if (exact) return exact;

    const formHit = handle.stmts.enFaForm.get(key);
    if (formHit?.headword) {
      const viaForm = fetchByKey(String(formHit.headword));
      if (viaForm) return viaForm;
    }

    const wfBase = analyzeWordForm(key)?.baseWord;
    if (wfBase && wfBase !== key) {
      const viaBase = fetchByKey(wfBase);
      if (viaBase) return viaBase;
    }

    for (const cand of buildStemCandidates(key)) {
      const viaStem = fetchByKey(cand);
      if (viaStem) return viaStem;
    }
  } catch (err) {
    console.error('[dictionary/offline-db] en_en query error:', err);
  }
  return null;
}

/**
 * Instant (<1ms) offline American English IPA lookup backed by SQLite
 * (`open-dict-data/ipa-dict`, ~125k+ entries).
 */
export function lookupOfflineIpa(rawWord: string): string | null {
  const handle = getDb();
  if (!handle?.stmts.ipaExact) return null;
  const key = normalizeKey(rawWord);
  if (!key) return null;

  const query = (k: string): string | null => {
    const row = handle.stmts.ipaExact?.get(k);
    const val = row?.phonetic;
    return typeof val === 'string' && val.trim() ? val.trim() : null;
  };

  try {
    const exact = query(key);
    if (exact) return exact;

    const formHit = handle.stmts.enFaForm.get(key);
    if (formHit?.headword) {
      const viaForm = query(String(formHit.headword));
      if (viaForm) return viaForm;
    }

    const wfBase = analyzeWordForm(key)?.baseWord;
    if (wfBase && wfBase !== key) {
      const viaBase = query(wfBase);
      if (viaBase) return viaBase;
    }

    for (const cand of buildStemCandidates(key)) {
      const viaStem = query(cand);
      if (viaStem) return viaStem;
    }
  } catch (err) {
    console.error('[dictionary/offline-db] ipa query error:', err);
  }
  return null;
}

/**
 * Instant (<1ms) offline English corpus frequency rank (1 = most common)
 * backed by SQLite (`hermitdave/FrequencyWords` 2018 en_50k).
 */
export function lookupOfflineFreqRank(rawWord: string): number | null {
  const handle = getDb();
  if (!handle?.stmts.freqExact) return null;
  const key = normalizeKey(rawWord);
  if (!key) return null;

  const query = (k: string): number | null => {
    const row = handle.stmts.freqExact?.get(k);
    const num = Number(row?.rank);
    return Number.isFinite(num) && num > 0 ? num : null;
  };

  try {
    const exact = query(key);
    if (exact) return exact;

    const formHit = handle.stmts.enFaForm.get(key);
    if (formHit?.headword) {
      const viaForm = query(String(formHit.headword));
      if (viaForm) return viaForm;
    }

    const wfBase = analyzeWordForm(key)?.baseWord;
    if (wfBase && wfBase !== key) {
      const viaBase = query(wfBase);
      if (viaBase) return viaBase;
    }

    for (const cand of buildStemCandidates(key)) {
      const viaStem = query(cand);
      if (viaStem) return viaStem;
    }
  } catch (err) {
    console.error('[dictionary/offline-db] freq query error:', err);
  }
  return null;
}

export function getOfflineDictStatus(): OfflineDictStatus {
  const dbPath = resolveDbPath();
  let sizeBytes = 0;
  try {
    sizeBytes = fs.statSync(/* turbopackIgnore: true */ dbPath).size;
  } catch {
    return {
      available: false,
      dbPath,
      sizeBytes: 0,
      enFaCount: 0,
      enFaFormsCount: 0,
      enEnCount: 0,
      ipaCount: 0,
      freqCount: 0,
      enFaSource: '',
      enEnSource: '',
      ipaSource: '',
      freqSource: '',
      builtAt: '',
    };
  }

  const handle = getDb();
  if (!handle) {
    return {
      available: false,
      dbPath,
      sizeBytes,
      enFaCount: 0,
      enFaFormsCount: 0,
      enEnCount: 0,
      ipaCount: 0,
      freqCount: 0,
      enFaSource: '',
      enEnSource: '',
      ipaSource: '',
      freqSource: '',
      builtAt: '',
    };
  }

  const meta = new Map<string, string>();
  try {
    for (const row of handle.stmts.metaAll.all()) {
      meta.set(String(row.key), String(row.value));
    }
  } catch {}

  return {
    available: true,
    dbPath,
    sizeBytes,
    enFaCount: Number(meta.get('en_fa_count') || 0),
    enFaFormsCount: Number(meta.get('en_fa_forms_count') || 0),
    enEnCount: Number(meta.get('en_en_count') || 0),
    ipaCount: Number(meta.get('ipa_count') || 0),
    freqCount: Number(meta.get('freq_count') || 0),
    enFaSource: meta.get('en_fa_source') || '',
    enEnSource: meta.get('en_en_source') || '',
    ipaSource: meta.get('ipa_source') || '',
    freqSource: meta.get('freq_source') || '',
    builtAt: meta.get('built_at') || '',
  };
}
