/**
 * Comprehensive 100-word verification suite (20 words x 5 categories)
 * for Bookzi's real offline SQLite dictionary (`data/dictionary/bookzi-offline.db`).
 *
 * Tests:
 *   1. 20 Hard / Literary / Rare words
 *   2. 20 Inflected / Irregular forms (plural, past, -ing, comparative, etc.)
 *   3. 20 Core Everyday / Polysemous words
 *   4. 20 Tech / Modern / Slang / Idioms
 *   5. 20 Words directly from Bookzi books (Of Mice and Men, Atomic Habits, Harry Potter)
 */

import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DB_PATH = path.join(process.cwd(), 'data', 'dictionary', 'bookzi-offline.db');
if (!fs.existsSync(DB_PATH)) {
  console.error('MISSING DB:', DB_PATH);
  process.exit(1);
}

const db = new DatabaseSync(DB_PATH, { readOnly: true });
const stmtFa = db.prepare('SELECT headword, display_word, definition, sections FROM en_fa WHERE headword = ? LIMIT 1');
const stmtForm = db.prepare('SELECT headword FROM en_fa_forms WHERE form = ? LIMIT 1');
const stmtEn = db.prepare('SELECT word, display_word, meanings_json FROM en_en WHERE word = ? LIMIT 1');

function stemCandidates(w) {
  const out = [];
  const push = (s) => {
    if (s && s !== w && !out.includes(s)) out.push(s);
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
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) push(stem.slice(0, -1));
  }
  if (w.endsWith('ing') && w.length > 4) {
    const stem = w.slice(0, -3);
    push(stem);
    push(`${stem}e`);
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) push(stem.slice(0, -1));
  }
  if (w.endsWith('ier') && w.length > 4) push(`${w.slice(0, -3)}y`);
  if (w.endsWith('er') && w.length > 4) {
    const stem = w.slice(0, -2);
    push(stem);
    push(w.slice(0, -1));
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) push(stem.slice(0, -1));
  }
  if (w.endsWith('iest') && w.length > 5) push(`${w.slice(0, -4)}y`);
  if (w.endsWith('est') && w.length > 5) {
    const stem = w.slice(0, -3);
    push(stem);
    push(w.slice(0, -1));
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) push(stem.slice(0, -1));
  }
  if (w.endsWith('ily') && w.length > 4) push(`${w.slice(0, -3)}y`);
  if (w.endsWith('ly') && w.length > 4) push(w.slice(0, -2));
  return out;
}

function lookupFa(word) {
  const key = word.trim().toLowerCase();
  let row = stmtFa.get(key);
  if (row) return { via: 'exact', ...row };
  const f = stmtForm.get(key);
  if (f?.headword) {
    row = stmtFa.get(f.headword);
    if (row) return { via: `form→${f.headword}`, ...row };
  }
  for (const c of stemCandidates(key)) {
    row = stmtFa.get(c);
    if (row) return { via: `stem→${c}`, ...row };
    const cf = stmtForm.get(c);
    if (cf?.headword) {
      row = stmtFa.get(cf.headword);
      if (row) return { via: `stem-form→${cf.headword}`, ...row };
    }
  }
  return null;
}

function lookupEn(word) {
  const key = word.trim().toLowerCase();
  let row = stmtEn.get(key);
  if (row) return { via: 'exact', count: JSON.parse(row.meanings_json).length, def: JSON.parse(row.meanings_json)[0].def };
  const f = stmtForm.get(key);
  if (f?.headword) {
    row = stmtEn.get(f.headword);
    if (row) return { via: `form→${f.headword}`, count: JSON.parse(row.meanings_json).length, def: JSON.parse(row.meanings_json)[0].def };
  }
  for (const c of stemCandidates(key)) {
    row = stmtEn.get(c);
    if (row) return { via: `stem→${c}`, count: JSON.parse(row.meanings_json).length, def: JSON.parse(row.meanings_json)[0].def };
  }
  return null;
}

const CATEGORIES = {
  'Hard / Literary / Rare (20)': [
    'ephemeral', 'serendipity', 'ubiquitous', 'melancholy', 'solitude',
    'perspicacious', 'obfuscate', 'sanguine', 'magnanimous', 'cacophony',
    'dichotomy', 'labyrinth', 'resilient', 'pragmatic', 'ineffable',
    'quintessential', 'verisimilitude', 'juxtapose', 'anomaly', 'paradigm',
  ],
  'Inflected / Irregular (20)': [
    'children', 'mice', 'walked', 'running', 'went',
    'better', 'worst', 'leaves', 'knives', 'analyses',
    'phenomena', 'written', 'spoke', 'thought', 'bought',
    'flies', 'stopped', 'happier', 'busiest', 'cities',
  ],
  'Core / Polysemous (20)': [
    'run', 'set', 'light', 'bank', 'spring',
    'bark', 'book', 'time', 'mind', 'heart',
    'play', 'break', 'fall', 'turn', 'head',
    'face', 'hand', 'work', 'love', 'home',
  ],
  'Tech / Modern / Slang / Idioms (20)': [
    'algorithm', 'podcast', 'smartphone', 'database', 'api',
    '2fa', '404', 'blockchain', 'javascript', 'encryption',
    'ghosting', 'binge', 'burnout', 'meme', 'clickbait',
    'break a leg', 'piece of cake', 'once in a blue moon', 'hit the nail on the head', 'give up',
  ],
  'Bookzi Books Vocab (20)': [
    'bindle', 'ranch', 'stiff', 'muttered', 'scowled',
    'habituation', 'dopamine', 'cue', 'craving', 'compound',
    'wand', 'muggle', 'cauldron', 'wizard', 'spell',
    'owl', 'cloak', 'scar', 'broomstick', 'potion',
  ],
};

// Print metadata
const meta = db.prepare('SELECT key, value FROM meta').all();
console.log('=== OFFLINE DB META ===');
for (const m of meta) console.log(`  ${m.key}: ${m.value}`);
console.log(`  size_mb: ${(fs.statSync(DB_PATH).size / 1024 / 1024).toFixed(2)} MB\n`);

let totalWords = 0;
let totalFaHits = 0;
let totalEnHits = 0;
const tStart = performance.now();

for (const [cat, words] of Object.entries(CATEGORIES)) {
  let faHits = 0;
  let enHits = 0;
  const faMisses = [];
  const enMisses = [];
  console.log(`\n### ${cat}`);
  for (const w of words) {
    totalWords++;
    const fa = lookupFa(w);
    const en = lookupEn(w);
    if (fa) faHits++; else faMisses.push(w);
    if (en) enHits++; else enMisses.push(w);
    const shortFa = fa ? fa.definition.replace(/\s+/g, ' ').slice(0, 72) : 'MISS';
    console.log(
      `  ${fa ? 'FA✓' : 'FA✗'} ${en ? 'EN✓' : 'EN✗'} | ${w.padEnd(23)} | ${fa ? `[${fa.via}] ` : ''}${shortFa}`,
    );
  }
  totalFaHits += faHits;
  totalEnHits += enHits;
  console.log(`  --> Summary: FA ${faHits}/${words.length} | EN ${enHits}/${words.length}` +
    (faMisses.length ? ` | FA miss: ${faMisses.join(', ')}` : '') +
    (enMisses.length ? ` | EN miss: ${enMisses.join(', ')}` : ''));
}

const elapsed = performance.now() - tStart;
console.log('\n=== GRAND TOTAL ===');
console.log(`  Tested: ${totalWords} words in ${elapsed.toFixed(1)} ms (${(elapsed / totalWords).toFixed(3)} ms/word)`);
console.log(`  EN→FA (shahabahreini v3.1 SQLite): ${totalFaHits}/${totalWords} (${((totalFaHits / totalWords) * 100).toFixed(1)}%)`);
console.log(`  EN→EN (Wordset/WordNet SQLite):    ${totalEnHits}/${totalWords} (${((totalEnHits / totalWords) * 100).toFixed(1)}%)`);
