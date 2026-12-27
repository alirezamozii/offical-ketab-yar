export type WordFormKind =
  | 'plural'
  | 'singular'
  | 'verb-ing'
  | 'verb-past'
  | 'verb-3sg'
  | 'comparative'
  | 'superlative'
  | 'adverb'
  | 'possessive'
  | 'phrase';

export interface WordFormInfo {
  kind: WordFormKind;
  /** Short Persian badge label, e.g. "جمع", "مفرد", "فعل (ing)" */
  labelFa: string;
  /** Optional base/singular/infinitive word users can click to inspect */
  baseWord?: string;
  /** Optional quick note in Persian, e.g. "مفرد: book" or "ریشه: run" */
  noteFa?: string;
}

const IRREGULAR_PLURALS: Record<string, string> = {
  children: 'child',
  men: 'man',
  women: 'woman',
  people: 'person',
  feet: 'foot',
  teeth: 'tooth',
  mice: 'mouse',
  geese: 'goose',
  oxen: 'ox',
  lice: 'louse',
  cacti: 'cactus',
  fungi: 'fungus',
  nuclei: 'nucleus',
  radii: 'radius',
  syllabi: 'syllabus',
  phenomena: 'phenomenon',
  criteria: 'criterion',
  data: 'datum',
  indices: 'index',
  matrices: 'matrix',
  appendices: 'appendix',
  analyses: 'analysis',
  axes: 'axis',
  bases: 'basis',
  crises: 'crisis',
  diagnoses: 'diagnosis',
  hypotheses: 'hypothesis',
  oases: 'oasis',
  parentheses: 'parenthesis',
  syntheses: 'synthesis',
  theses: 'thesis',
  lives: 'life',
  knives: 'knife',
  wives: 'wife',
  wolves: 'wolf',
  leaves: 'leaf',
  halves: 'half',
  shelves: 'shelf',
  thieves: 'thief',
  loaves: 'loaf',
  calves: 'calf',
  elves: 'elf',
  scarves: 'scarf',
  sheaves: 'sheaf',
  selves: 'self',
};

const IRREGULAR_VERBS: Record<string, { base: string; labelFa: string }> = {
  was: { base: 'be', labelFa: 'گذشته' },
  were: { base: 'be', labelFa: 'گذشته' },
  been: { base: 'be', labelFa: 'اسم‌مفعول' },
  am: { base: 'be', labelFa: 'حال ساده' },
  is: { base: 'be', labelFa: 'حال ساده' },
  are: { base: 'be', labelFa: 'حال ساده' },
  had: { base: 'have', labelFa: 'گذشته' },
  has: { base: 'have', labelFa: 'سوم‌شخص' },
  did: { base: 'do', labelFa: 'گذشته' },
  done: { base: 'do', labelFa: 'اسم‌مفعول' },
  does: { base: 'do', labelFa: 'سوم‌شخص' },
  went: { base: 'go', labelFa: 'گذشته' },
  gone: { base: 'go', labelFa: 'اسم‌مفعول' },
  saw: { base: 'see', labelFa: 'گذشته' },
  seen: { base: 'see', labelFa: 'اسم‌مفعول' },
  came: { base: 'come', labelFa: 'گذشته' },
  took: { base: 'take', labelFa: 'گذشته' },
  taken: { base: 'take', labelFa: 'اسم‌مفعول' },
  made: { base: 'make', labelFa: 'گذشته' },
  said: { base: 'say', labelFa: 'گذشته' },
  got: { base: 'get', labelFa: 'گذشته' },
  gotten: { base: 'get', labelFa: 'اسم‌مفعول' },
  gave: { base: 'give', labelFa: 'گذشته' },
  given: { base: 'give', labelFa: 'اسم‌مفعول' },
  knew: { base: 'know', labelFa: 'گذشته' },
  known: { base: 'know', labelFa: 'اسم‌مفعول' },
  thought: { base: 'think', labelFa: 'گذشته' },
  told: { base: 'tell', labelFa: 'گذشته' },
  became: { base: 'become', labelFa: 'گذشته' },
  left: { base: 'leave', labelFa: 'گذشته' },
  felt: { base: 'feel', labelFa: 'گذشته' },
  kept: { base: 'keep', labelFa: 'گذشته' },
  began: { base: 'begin', labelFa: 'گذشته' },
  begun: { base: 'begin', labelFa: 'اسم‌مفعول' },
  wrote: { base: 'write', labelFa: 'گذشته' },
  written: { base: 'write', labelFa: 'اسم‌مفعول' },
  spoke: { base: 'speak', labelFa: 'گذشته' },
  spoken: { base: 'speak', labelFa: 'اسم‌مفعول' },
  broke: { base: 'break', labelFa: 'گذشته' },
  broken: { base: 'break', labelFa: 'اسم‌مفعول' },
  chose: { base: 'choose', labelFa: 'گذشته' },
  chosen: { base: 'choose', labelFa: 'اسم‌مفعول' },
  drove: { base: 'drive', labelFa: 'گذشته' },
  driven: { base: 'drive', labelFa: 'اسم‌مفعول' },
  ate: { base: 'eat', labelFa: 'گذشته' },
  eaten: { base: 'eat', labelFa: 'اسم‌مفعول' },
  fell: { base: 'fall', labelFa: 'گذشته' },
  fallen: { base: 'fall', labelFa: 'اسم‌مفعول' },
  found: { base: 'find', labelFa: 'گذشته' },
  flew: { base: 'fly', labelFa: 'گذشته' },
  flown: { base: 'fly', labelFa: 'اسم‌مفعول' },
  forgot: { base: 'forget', labelFa: 'گذشته' },
  forgotten: { base: 'forget', labelFa: 'اسم‌مفعول' },
  grew: { base: 'grow', labelFa: 'گذشته' },
  grown: { base: 'grow', labelFa: 'اسم‌مفعول' },
  heard: { base: 'hear', labelFa: 'گذشته' },
  held: { base: 'hold', labelFa: 'گذشته' },
  bought: { base: 'buy', labelFa: 'گذشته' },
  brought: { base: 'bring', labelFa: 'گذشته' },
  caught: { base: 'catch', labelFa: 'گذشته' },
  taught: { base: 'teach', labelFa: 'گذشته' },
  fought: { base: 'fight', labelFa: 'گذشته' },
  ran: { base: 'run', labelFa: 'گذشته' },
  sat: { base: 'sit', labelFa: 'گذشته' },
  stood: { base: 'stand', labelFa: 'گذشته' },
  understood: { base: 'understand', labelFa: 'گذشته' },
  lost: { base: 'lose', labelFa: 'گذشته' },
  met: { base: 'meet', labelFa: 'گذشته' },
  paid: { base: 'pay', labelFa: 'گذشته' },
  sent: { base: 'send', labelFa: 'گذشته' },
  spent: { base: 'spend', labelFa: 'گذشته' },
  slept: { base: 'sleep', labelFa: 'گذشته' },
  won: { base: 'win', labelFa: 'گذشته' },
  wore: { base: 'wear', labelFa: 'گذشته' },
  worn: { base: 'wear', labelFa: 'اسم‌مفعول' },
  built: { base: 'build', labelFa: 'گذشته' },
  drew: { base: 'draw', labelFa: 'گذشته' },
  drawn: { base: 'draw', labelFa: 'اسم‌مفعول' },
  drank: { base: 'drink', labelFa: 'گذشته' },
  drunk: { base: 'drink', labelFa: 'اسم‌مفعول' },
  sang: { base: 'sing', labelFa: 'گذشته' },
  sung: { base: 'sing', labelFa: 'اسم‌مفعول' },
  swam: { base: 'swim', labelFa: 'گذشته' },
  swum: { base: 'swim', labelFa: 'اسم‌مفعول' },
  threw: { base: 'throw', labelFa: 'گذشته' },
  thrown: { base: 'throw', labelFa: 'اسم‌مفعول' },
  woke: { base: 'wake', labelFa: 'گذشته' },
  woken: { base: 'wake', labelFa: 'اسم‌مفعول' },
  better: { base: 'good', labelFa: 'تفضیلی' },
  best: { base: 'good', labelFa: 'عالی' },
  worse: { base: 'bad', labelFa: 'تفضیلی' },
  worst: { base: 'bad', labelFa: 'عالی' },
};

const NON_PLURAL_S_WORDS = new Set([
  'this', 'that', 'his', 'its', 'has', 'was', 'as', 'us', 'yes', 'thus', 'plus',
  'bus', 'gas', 'glass', 'class', 'grass', 'pass', 'mass', 'brass', 'less', 'mess',
  'dress', 'press', 'stress', 'guess', 'cross', 'loss', 'boss', 'toss', 'moss',
  'kiss', 'miss', 'bliss', 'news', 'lens', 'atlas', 'bonus', 'focus', 'bonus',
  'campus', 'census', 'chorus', 'circus', 'campus', 'genius', 'minus', 'status',
  'virus', 'always', 'sometimes', 'perhaps', 'across', 'towards', 'series', 'species',
  'means', 'analysis', 'basis', 'crisis', 'thesis', 'axis', 'diagnosis', 'oasis',
  'business', 'happiness', 'kindness', 'darkness', 'weakness', 'illness', 'fitness',
  'witness', 'address', 'success', 'process', 'progress', 'access', 'express',
  'princess', 'actress', 'goddess', 'unless', 'nonetheless', 'nevertheless', 'whereas',
  'ethics', 'physics', 'politics', 'economics', 'mathematics', 'linguistics', 'comics',
]);

const NON_PAST_ED_WORDS = new Set([
  'bed', 'red', 'fed', 'led', 'wed', 'shed', 'sled', 'bred', 'fled', 'sped', 'bled',
  'need', 'seed', 'feed', 'weed', 'deed', 'speed', 'breed', 'bleed', 'greed', 'creed',
  'hundred', 'naked', 'wicked', 'sacred', 'beloved', 'hatred', 'kindred',
]);

const NON_ING_WORDS = new Set([
  'thing', 'king', 'ring', 'sing', 'wing', 'bring', 'spring', 'string', 'swing', 'cling',
  'fling', 'sting', 'sling', 'during', 'morning', 'evening', 'ceiling', 'nothing',
  'something', 'anything', 'everything', 'anything', 'sibling', 'darling', 'shilling',
]);

const NON_LY_WORDS = new Set([
  'only', 'early', 'daily', 'family', 'reply', 'apply', 'supply', 'comply', 'rely',
  'holy', 'ugly', 'silly', 'belly', 'jelly', 'rally', 'alley', 'ally', 'bully', 'july',
  'fly', 'sky', 'try', 'cry', 'dry', 'fry', 'shy', 'spy', 'why', 'buy', 'guy', 'joy',
  'friendly', 'lonely', 'lovely', 'likely', 'lively', 'deadly', 'costly', 'monthly',
  'weekly', 'yearly', 'hourly',
]);

/**
 * Instant, zero-latency heuristic English word-form analyzer.
 * Runs synchronously on both client (0ms on popup open) and server.
 */
export function analyzeWordForm(rawWord: string): WordFormInfo | null {
  const clean = rawWord
    .trim()
    .replace(/^['"“«([]+|[.,!?;:)'"»\]]+$/g, '')
    .trim();
  if (!clean) return null;

  if (/\s+/.test(clean)) {
    const wordsCount = clean.split(/\s+/).filter(Boolean).length;
    return {
      kind: 'phrase',
      labelFa: wordsCount <= 3 ? 'عبارت' : 'جمله',
    };
  }

  const w = clean.toLowerCase();
  if (!/^[a-z'’-]+$/.test(w)) return null;

  // Possessive (e.g. George's, workers')
  if (/['’]s$/.test(w) && w.length > 3) {
    const base = w.replace(/['’]s$/, '');
    return {
      kind: 'possessive',
      labelFa: 'ملکی',
      baseWord: base,
      noteFa: `پایه: ${base}`,
    };
  }

  // Irregular plurals
  if (IRREGULAR_PLURALS[w]) {
    const base = IRREGULAR_PLURALS[w];
    return {
      kind: 'plural',
      labelFa: 'جمع بی‌قاعده',
      baseWord: base,
      noteFa: `مفرد: ${base}`,
    };
  }

  // Irregular verbs / comparatives
  if (IRREGULAR_VERBS[w]) {
    const info = IRREGULAR_VERBS[w];
    return {
      kind:
        info.labelFa === 'تفضیلی'
          ? 'comparative'
          : info.labelFa === 'عالی'
            ? 'superlative'
            : info.labelFa === 'سوم‌شخص'
              ? 'verb-3sg'
              : 'verb-past',
      labelFa: info.labelFa,
      baseWord: info.base,
      noteFa: `ریشه: ${info.base}`,
    };
  }

  // -ing form
  if (w.endsWith('ing') && w.length > 5 && !NON_ING_WORDS.has(w)) {
    let base = w.slice(0, -3);
    if (base.length >= 3 && base[base.length - 1] === base[base.length - 2]) {
      base = base.slice(0, -1); // running -> run
    } else if (base.endsWith('y') && base.length >= 2 && w.endsWith('ying')) {
      if (base === 'ly') base = 'lie';
      else if (base === 'dy') base = 'die';
      else if (base === 'ty') base = 'tie';
    }
    return {
      kind: 'verb-ing',
      labelFa: 'حالت -ing',
      baseWord: base,
      noteFa: `ریشه: ${base}`,
    };
  }

  // -ed form
  if (w.endsWith('ed') && w.length > 4 && !NON_PAST_ED_WORDS.has(w)) {
    let base = w.slice(0, -2);
    if (w.endsWith('ied') && w.length > 4) {
      base = `${w.slice(0, -3)}y`;
    } else if (base.length >= 3 && base[base.length - 1] === base[base.length - 2]) {
      base = base.slice(0, -1); // stopped -> stop
    }
    return {
      kind: 'verb-past',
      labelFa: 'گذشته / صفت مفعولی',
      baseWord: base,
      noteFa: `ریشه: ${base}`,
    };
  }

  // Regular plural / 3rd-person singular (-ies, -es, -s)
  if (!NON_PLURAL_S_WORDS.has(w) && !w.endsWith('ss') && !w.endsWith('is') && !w.endsWith('us')) {
    if (w.endsWith('ies') && w.length > 4) {
      const base = `${w.slice(0, -3)}y`;
      return {
        kind: 'plural',
        labelFa: 'جمع / سوم‌شخص',
        baseWord: base,
        noteFa: `مفرد / ریشه: ${base}`,
      };
    }
    if (/(ches|shes|xes|zes|oes)$/.test(w) && w.length > 4) {
      const base = w.slice(0, -2);
      return {
        kind: 'plural',
        labelFa: 'جمع / سوم‌شخص',
        baseWord: base,
        noteFa: `مفرد / ریشه: ${base}`,
      };
    }
    if (w.endsWith('s') && w.length > 3) {
      const base = w.slice(0, -1);
      return {
        kind: 'plural',
        labelFa: 'جمع / سوم‌شخص',
        baseWord: base,
        noteFa: `مفرد / ریشه: ${base}`,
      };
    }
  }

  // -est superlative
  if (w.endsWith('est') && w.length > 5 && !w.endsWith('interest') && !w.endsWith('forest')) {
    let base = w.slice(0, -3);
    if (w.endsWith('iest')) base = `${w.slice(0, -4)}y`;
    else if (base.length >= 3 && base[base.length - 1] === base[base.length - 2]) {
      base = base.slice(0, -1);
    }
    return {
      kind: 'superlative',
      labelFa: 'صفت عالی',
      baseWord: base,
      noteFa: `پایه: ${base}`,
    };
  }

  // -ly adverb
  if (w.endsWith('ly') && w.length > 4 && !NON_LY_WORDS.has(w)) {
    const base = w.endsWith('ily') ? `${w.slice(0, -3)}y` : w.slice(0, -2);
    return {
      kind: 'adverb',
      labelFa: 'قید',
      baseWord: base,
      noteFa: `صفت / پایه: ${base}`,
    };
  }

  // Default: base / singular form
  return {
    kind: 'singular',
    labelFa: 'مفرد / پایه',
  };
}
