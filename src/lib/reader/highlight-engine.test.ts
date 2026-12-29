import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDraftQuoteFromSelections,
  buildRenderSegments,
  joinDiscontinuousSpans,
  mapSelectionToTarget,
  snapToWordBoundaries,
} from './highlight-engine';
import type { AlignmentPair, BilingualParagraphData } from '@/types/alignment';

const HP_EN =
  'Mr and Mrs Dursley, of number four, Privet Drive, were proud to say that they were perfectly normal, thank you very much. They were the last people you’d expect to be involved in anything strange or mysterious, because they just didn’t hold with such nonsense.';
const HP_FA =
  'آقا و خانم دورسلی، ساکن شماره چهار، خیابان پرایوت درایو، با افتخار می‌گفتند که آدم‌های کاملاً عادی‌ای هستند، خیلی هم ممنون. آنها آخرین کسانی بودند که انتظار داشتید سر و کارشان به ماجراهای عجیب یا مرموز بیفتد، چون از این‌جور چرندیات خوششان نمی‌آمد.';

function rangeOf(text: string, sub: string): [number, number] {
  const idx = text.indexOf(sub);
  assert.ok(idx !== -1, `missing substring "${sub}"`);
  return [idx, idx + sub.length];
}

const HP_ALIGNMENT: AlignmentPair[] = [
  [rangeOf(HP_EN, 'Mr and Mrs Dursley,'), [rangeOf(HP_FA, 'آقا و خانم دورسلی،')]],
  [rangeOf(HP_EN, 'of number four, Privet Drive,'), [rangeOf(HP_FA, 'ساکن شماره چهار، خیابان پرایوت درایو،')]],
  [rangeOf(HP_EN, 'were proud to say'), [rangeOf(HP_FA, 'با افتخار می‌گفتند')]],
  [rangeOf(HP_EN, 'that they were perfectly normal, thank you very much.'), [rangeOf(HP_FA, 'که آدم‌های کاملاً عادی‌ای هستند، خیلی هم ممنون.')]],
  [rangeOf(HP_EN, 'They were the last people you’d'), [rangeOf(HP_FA, 'آنها آخرین کسانی بودند که')]],
  [
    rangeOf(HP_EN, 'expect to be involved'),
    [rangeOf(HP_FA, 'انتظار داشتید سر و کارشان'), rangeOf(HP_FA, 'بیفتد')],
  ],
  [rangeOf(HP_EN, 'in anything strange or mysterious,'), [rangeOf(HP_FA, 'به ماجراهای عجیب یا مرموز')]],
  [rangeOf(HP_EN, 'because they just didn’t hold with such nonsense.'), [rangeOf(HP_FA, 'چون از این‌جور چرندیات خوششان نمی‌آمد.')]],
];

test('Harry Potter regression: Mr and Mrs Dursley highlights ONLY آقا و خانم دورسلی', () => {
  const src = rangeOf(HP_EN, 'Mr and Mrs Dursley');
  const mapped = mapSelectionToTarget(src, 'en', HP_ALIGNMENT, HP_FA);

  assert.equal(mapped.length, 1);
  assert.equal(HP_FA.slice(mapped[0][0], mapped[0][1]), 'آقا و خانم دورسلی،');
});

test('Harry Potter split-verb: expect to be involved keeps two discontinuous Persian spans', () => {
  const src = rangeOf(HP_EN, 'expect to be involved');
  const mapped = mapSelectionToTarget(src, 'en', HP_ALIGNMENT, HP_FA);

  assert.equal(mapped.length, 2, 'middle unrelated phrase must NOT be merged');
  assert.equal(HP_FA.slice(mapped[0][0], mapped[0][1]), 'انتظار داشتید سر و کارشان');
  assert.equal(HP_FA.slice(mapped[1][0], mapped[1][1]), 'بیفتد');
  assert.equal(joinDiscontinuousSpans(HP_FA, mapped), 'انتظار داشتید سر و کارشان ... بیفتد');
});

test('Anti-bleed drops grazed edge chunk with overlap < 20%', () => {
  const grazedEnd = HP_ALIGNMENT[1][0][0] + 3; // only 3 chars into "of number four, Privet Drive," (~10%)
  const src: [number, number] = [HP_ALIGNMENT[0][0][0], grazedEnd];
  const mapped = mapSelectionToTarget(src, 'en', HP_ALIGNMENT, HP_FA);

  assert.equal(mapped.length, 1);
  assert.equal(HP_FA.slice(mapped[0][0], mapped[0][1]), 'آقا و خانم دورسلی،');
});

test('Short-gap bridging merges adjacent Persian spans separated by و or whitespace', () => {
  const en = 'cats and dogs';
  const fa = 'گربه‌ها و سگ‌ها';
  const alignment: AlignmentPair[] = [
    [[0, 4], [[0, 7]]],
    [[9, 13], [[10, 15]]],
  ];
  const mapped = mapSelectionToTarget([0, 13], 'en', alignment, fa);
  assert.equal(mapped.length, 1);
  assert.equal(fa.slice(mapped[0][0], mapped[0][1]), 'گربه‌ها و سگ‌ها');
});

test('Legacy fallback highlights full target paragraph when alignment is absent', () => {
  const mapped = mapSelectionToTarget([0, 10], 'en', undefined, HP_FA);
  assert.deepEqual(mapped, [[0, HP_FA.length]]);
});

test('snapToWordBoundaries protects Persian ZWNJ compound words and trims spaces', () => {
  const fa = 'کتاب غبار\u200cگرفته روی میز';
  // Select mid-word inside "غبار‌گرفته"
  const start = fa.indexOf('ار');
  const end = fa.indexOf('رف') + 1;
  const snapped = snapToWordBoundaries(fa, [start, end], 'fa');
  assert.equal(fa.slice(snapped[0], snapped[1]), 'غبار\u200cگرفته');

  const en = '  normal   people  ';
  const enSnapped = snapToWordBoundaries(en, [1, 10], 'en');
  assert.equal(en.slice(enSnapped[0], enSnapped[1]), 'normal');
});

test('buildRenderSegments flattens overlapping highlights with top color winning', () => {
  const segments = buildRenderSegments('abcdef', [
    { id: 'q1', start: 0, end: 4, color: 'yellow' },
    { id: 'q2', start: 2, end: 6, color: 'pink' },
  ]);

  assert.deepEqual(
    segments.map((s) => ({ text: s.text, ids: s.quoteIds, color: s.color })),
    [
      { text: 'ab', ids: ['q1'], color: 'yellow' },
      { text: 'cd', ids: ['q1', 'q2'], color: 'pink' },
      { text: 'ef', ids: ['q2'], color: 'pink' },
    ],
  );
});

test('buildDraftQuoteFromSelections splits multi-paragraph selections into one unified quote', () => {
  const p1: BilingualParagraphData = {
    id: 'p1',
    en: 'Hello world.',
    fa: 'سلام دنیا.',
    a: [
      [[0, 5], [[0, 4]]],
      [[6, 12], [[5, 10]]],
    ],
  };
  const p2: BilingualParagraphData = {
    id: 'p2',
    en: 'Good morning.',
    fa: 'صبح بخیر.',
    a: [
      [[0, 4], [[0, 3]]],
      [[5, 13], [[4, 9]]],
    ],
  };
  const map = new Map<string, BilingualParagraphData>([
    ['p1', p1],
    ['p2', p2],
  ]);

  const draft = buildDraftQuoteFromSelections(
    [
      { pId: 'p1', range: [6, 12] },
      { pId: 'p2', range: [0, 4] },
    ],
    'en',
    map,
  );

  assert.ok(draft);
  assert.deepEqual(draft.pIds, ['p1', 'p2']);
  assert.equal(draft.enSpans.length, 2);
  assert.equal(draft.faSpans.length, 2);
  assert.equal(draft.enText, 'world.\nGood');
  assert.equal(draft.faText, 'دنیا.\nصبح');
});
