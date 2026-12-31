import test from 'node:test';
import assert from 'node:assert/strict';
import { tagEnglishChunks } from './chunker';
import { extractPersianAlignment, normalizePersianForAlignment } from './extractor';

test('tagEnglishChunks splits on natural boundaries and round-trips exact UTF-16 slices', () => {
  const en =
    "Mr and Mrs Dursley, of number four, Privet Drive, were proud to say that they were perfectly normal, thank you very much.";
  const { tagged, chunks } = tagEnglishChunks(en);

  assert.ok(chunks.length >= 4, `expected >= 4 chunks, got ${chunks.length}`);
  assert.ok(tagged.startsWith('<1>'), 'should wrap first chunk in <1>');
  assert.ok(tagged.includes(`</${chunks.length}>`), 'should close final chunk tag');

  chunks.forEach(([s, e], i) => {
    const slice = en.slice(s, e);
    assert.ok(slice.length > 0, 'chunk must be non-empty');
    assert.ok(tagged.includes(`<${i + 1}>${slice}</${i + 1}>`), `tag ${i + 1} matches raw slice`);
  });
});

test('extractPersianAlignment supports reordered tags, split compound verbs, and Arabic normalization', () => {
  const en = "They were the last people you'd expect to be involved in anything strange or mysterious.";
  const { chunks } = tagEnglishChunks(en);
  // Simulate literary Persian output with Arabic ي/ك and split verb reusing tag <2>
  const taggedFa =
    '<1>آنها آخرين كساني بودند كه</1> <2>انتظار داشتيد سر و كارشان</2> <3>به ماجراهاي عجيب يا مرموز</3> <2>بيفتد</2>';

  const result = extractPersianAlignment(taggedFa, chunks);

  assert.equal(result.cleanFa.includes('<'), false, 'cleanFa must have zero XML tags');
  assert.equal(result.cleanFa.includes('ي'), false, 'Arabic yeh normalized to Persian');
  assert.equal(result.cleanFa.includes('ك'), false, 'Arabic kaf normalized to Persian');
  assert.equal(result.cleanFa, 'آنها آخرین کسانی بودند که انتظار داشتید سر و کارشان به ماجراهای عجیب یا مرموز بیفتد');

  // Verify split verb tag <2> captured TWO separate ranges
  const pair2 = result.alignment[1];
  assert.equal(pair2[1].length, 2, 'tag 2 should have two discontinuous Persian ranges');
  assert.equal(result.cleanFa.slice(pair2[1][0][0], pair2[1][0][1]), 'انتظار داشتید سر و کارشان');
  assert.equal(result.cleanFa.slice(pair2[1][1][0], pair2[1][1][1]), 'بیفتد');
});

test('extractPersianAlignment auto-repairs a single missing tag from stranded Persian text', () => {
  const enChunks: Array<[number, number]> = [
    [0, 10],
    [11, 20],
    [21, 30],
  ];
  const taggedFa = '<1>آقا و خانم دورسلی،</1> ساکن شماره چهار، <3>با افتخار می‌گفتند</3>';
  const result = extractPersianAlignment(taggedFa, enChunks);

  assert.equal(result.repaired, true, 'should trigger single-tag auto-repair');
  assert.equal(result.coverage, 1, 'coverage should recover to 100%');
  assert.equal(result.missingTagIds.length, 0);
  const repairedSlice = result.cleanFa.slice(result.alignment[1][1][0][0], result.alignment[1][1][0][1]);
  assert.equal(repairedSlice, 'ساکن شماره چهار،');
});

test('normalizePersianForAlignment handles whitespace and code fences before offset calculation', () => {
  const raw = '```xml\n<1>سلام   دنيا</1>\n<2>كتاب خوب</2>\n```';
  const normalized = normalizePersianForAlignment(raw);
  assert.equal(normalized, '<1>سلام دنیا</1> <2>کتاب خوب</2>');
});

test('extractPersianAlignment keeps UTF-16 offsets accurate with astral characters (emoji)', () => {
  const enChunks: Array<[number, number]> = [
    [0, 5],
    [6, 11],
  ];
  const taggedFa = '<1>سلام ✨</1> <2>دنیا</2>';
  const result = extractPersianAlignment(taggedFa, enChunks);
  assert.equal(result.cleanFa.slice(result.alignment[0][1][0][0], result.alignment[0][1][0][1]), 'سلام ✨');
  assert.equal(result.cleanFa.slice(result.alignment[1][1][0][0], result.alignment[1][1][0][1]), 'دنیا');
});

test('extractPersianAlignment preserves nested tags with stack parser', () => {
  const enChunks: Array<[number, number]> = [
    [0, 10],
    [11, 25],
    [26, 40],
  ];
  const taggedFa = '<1>آنها</1> <2>انتظار داشتید <3>به ماجراها</3> بیفتد</2>';
  const result = extractPersianAlignment(taggedFa, enChunks);
  assert.equal(result.coverage, 1);
  assert.equal(result.cleanFa, 'آنها انتظار داشتید به ماجراها بیفتد');
  assert.equal(result.alignment[1][1].length, 2, 'outer tag <2> keeps both split ranges');
  assert.equal(result.cleanFa.slice(result.alignment[1][1][0][0], result.alignment[1][1][0][1]), 'انتظار داشتید');
  assert.equal(result.cleanFa.slice(result.alignment[1][1][1][0], result.alignment[1][1][1][1]), 'بیفتد');
  assert.equal(result.cleanFa.slice(result.alignment[2][1][0][0], result.alignment[2][1][0][1]), 'به ماجراها');
});
