import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDraftQuoteFromSelections,
  buildRenderSegments,
  joinDiscontinuousSpans,
  mapSelectionToTarget,
  resolveTargetWithConfidence,
  resolveTier1FromGraph,
  snapToWordBoundaries,
} from './highlight-engine';
import { splitDialogueAwareSentences } from './alignment-segmentation';
import { buildAlignmentFromPhrasePairs, hydrateBlocksWithPageProse } from './page-meta';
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

test('Persian 2-letter verbs before period split sentences cleanly', () => {
  const fa = 'هوا تاریک شد. در باز شد. او داخل آمد. شب. آرام بود.';
  const units = splitDialogueAwareSentences(fa, 0, fa.length, 'fa');
  assert.ok(units.length >= 4, `expected >= 4 sentences, got ${units.length}`);
  assert.equal(units[0].text, 'هوا تاریک شد.');
  assert.equal(units[1].text, 'در باز شد.');

  const withInit = 'پروفسور م. مک‌گوناگل ایستاد. هوا سرد بود.';
  const initUnits = splitDialogueAwareSentences(withInit, 0, withInit.length, 'fa');
  assert.equal(initUnits.length, 2, 'single-letter initial must NOT split sentence');
});

test('Short proper nouns (Harry <-> هری, Ron <-> ران) match in Tier 3', () => {
  const en = 'Harry looked at Ron in silence.';
  const fa = 'هری با سکوت به ران نگاه کرد.';
  const harryRes = resolveTargetWithConfidence(rangeOf(en, 'Harry'), 'en', undefined, fa, en);
  assert.equal(harryRes.confidence, 'phonetic');
  assert.equal(fa.slice(harryRes.ranges[0][0], harryRes.ranges[0][1]), 'هری');

  const ronRes = resolveTargetWithConfidence(rangeOf(en, 'Ron'), 'en', undefined, fa, en);
  assert.equal(ronRes.confidence, 'phonetic');
  assert.equal(fa.slice(ronRes.ranges[0][0], ronRes.ranges[0][1]), 'ران');
});

test('Tier 1 Anti-Bleed keeps short split-verb piece بیفتد when selected from Persian', () => {
  const src = rangeOf(HP_EN, 'expect to be involved');
  const faPart = rangeOf(HP_FA, 'بیفتد');
  const mapped = mapSelectionToTarget(faPart, 'fa', HP_ALIGNMENT, HP_EN, HP_FA);
  assert.equal(mapped.length, 1);
  assert.deepEqual(mapped[0], src);
});

test('Offline core-lexicon matches opened <-> باز کرد without dictionary', () => {
  const en = 'She quietly opened the heavy wooden door.';
  const fa = 'او به آرامی در سنگین چوبی را باز کرد.';
  const res = resolveTargetWithConfidence(rangeOf(en, 'opened'), 'en', undefined, fa, en);
  assert.equal(res.confidence, 'anchor');
  assert.equal(fa.slice(res.ranges[0][0], res.ranges[0][1]), 'باز کرد');
});

test('Full quoted/dashed short paragraph avoids INCOMPLETE_FULL_PARA', () => {
  const en = '‘– yes, their son, Harry –’';
  const fa = '«– بله، پسرشان، هری –»';
  const inner = rangeOf(en, 'yes, their son, Harry');
  const res = resolveTargetWithConfidence(inner, 'en', undefined, fa, en);
  assert.deepEqual(res.ranges, [[0, fa.length]]);
  assert.equal(res.confidence, 'sentence');
});

test('hydrateBlocksWithPageProse preserves data.a when only whitespace differs', () => {
  const blocks = [
    {
      id: 'p1',
      type: 'paragraph' as const,
      english: HP_EN,
      farsi: HP_FA,
      a: HP_ALIGNMENT,
    },
  ];
  const hydrated = hydrateBlocksWithPageProse(blocks, `  ${HP_EN}  `, `${HP_FA}\n`);
  assert.equal(hydrated[0].type, 'paragraph');
  assert.deepEqual((hydrated[0] as { a?: AlignmentPair[] }).a, HP_ALIGNMENT);
});

test('buildAlignmentFromPhrasePairs handles SOV order, ZWNJ, and split ... phrases', () => {
  const en = 'They expected to be involved in strange things.';
  const fa = 'انتظار داشتند سر و كارشان به چيزهاي عجيب بيفتد.';
  const pairs: Array<[string, string]> = [
    ['expected to be involved', 'انتظار داشتند سر و کارشان ... بیفتد'],
    ['in strange things', 'به چیزهای عجیب'],
  ];
  const alignment = buildAlignmentFromPhrasePairs(en, fa, pairs);
  assert.equal(alignment.length, 2);
  assert.equal(alignment[0][1].length, 2);
  assert.equal(fa.slice(alignment[0][1][0][0], alignment[0][1][0][1]), 'انتظار داشتند سر و كارشان');
  assert.equal(fa.slice(alignment[0][1][1][0], alignment[0][1][1][1]), 'بيفتد');
});

test('resolveTier1FromGraph maps compact token graph edges accurately', () => {
  const en = 'Cats chase mice';
  const fa = 'گربه‌ها موش‌ها را تعقیب می‌کنند';
  const ranges = resolveTier1FromGraph(rangeOf(en, 'chase'), 'en', en, fa, '0:0 1:3-4 2:1');
  assert.equal(ranges.length, 1);
  assert.equal(fa.slice(ranges[0][0], ranges[0][1]), 'تعقیب می‌کنند');
});

test('Live HP regression: something -> چیزی (never چیزی است)', () => {
  const en =
    'It was staring down Privet Drive as though it was waiting for something.';
  const fa = 'به خیابان پرایوت درایو خیره شده بود، انگار منتظر چیزی است.';
  const res = resolveTargetWithConfidence(rangeOf(en, 'something'), 'en', undefined, fa, en);
  assert.equal(fa.slice(res.ranges[0][0], res.ranges[0][1]), 'چیزی');
});

test('Live HP regression: amuse -> سرگرمش کرد (never bare کرد)', () => {
  const en = 'For some reason, the sight of the cat seemed to amuse him.';
  const fa = 'به دلیلی، دیدن گربه سرگرمش کرد.';
  const res = resolveTargetWithConfidence(rangeOf(en, 'amuse'), 'en', undefined, fa, en);
  assert.equal(fa.slice(res.ranges[0][0], res.ranges[0][1]), 'سرگرمش کرد');
});

test('Live HP regression: it all over in his mind drops leading و and keeps trailing و رو کرد', () => {
  const en =
    'The Dursleys got into bed. Mrs Dursley fell asleep quickly but Mr Dursley lay awake, turning it all over in his mind.';
  const fa =
    'دورسلی‌ها رفتند توی تخت. خانم دورسلی سریع خوابش برد، اما آقای دورسلی بیدار دراز کشید و همه‌چیز را در ذهنش زیر و رو کرد.';
  const res = resolveTargetWithConfidence(
    rangeOf(en, 'it all over in his mind'),
    'en',
    undefined,
    fa,
    en,
  );
  const mapped = fa.slice(res.ranges[0][0], res.ranges[0][1]);
  assert.ok(!mapped.startsWith('و '), `should not start with leading و: "${mapped}"`);
  assert.ok(mapped.endsWith('کرد'), `should include trailing light verb کرد: "${mapped}"`);
});
