import { describe, expect, it } from 'vitest';
import {
  normalizeBilingualQuote,
  resolveBilingualCounterpart,
  resolveBookTitle,
} from '@/lib/reader/bilingual-pair';
import type { ReaderBook } from '@/lib/reader/types';

const SAMPLE_BOOK: ReaderBook = {
  slug: 'of-mice-and-men',
  title: 'Of Mice and Men',
  author: 'John Steinbeck',
  pages: [
    {
      pageNumber: 1,
      items: [
        {
          type: 'text',
          english:
            'A few miles south of Soledad, the Salinas River drops in close to the hillside bank. The water is warm too.',
          farsi: 'چند مایلی جنوب سولداد، رود سالیناس به دامنه تپه نزدیک می‌شود. آب گرم هم هست.',
        },
      ],
    },
    {
      pageNumber: 2,
      items: [
        {
          type: 'text',
          english:
            'George unslung his bindle. "Looks kinda scummy."\n\nLennie dabbled his big paw in the water.',
          farsi:
            'جرج بقچه‌اش را باز کرد و گفت: «یه جورایی کدر به نظر می‌رسه.»\n\nلنی پنجه بزرگش را در آب چرخاند.',
        },
      ],
    },
  ],
};

describe('bilingual-pair helpers', () => {
  it('pairs English selection with its Persian sentence when primaryLang is english', () => {
    const mirror = resolveBilingualCounterpart({
      book: SAMPLE_BOOK,
      pageIndex: 0,
      selectedText: 'The water is warm too.',
      primaryLang: 'english',
      itemIndex: 0,
      pairIds: ['pair-1'],
    });

    expect(mirror).toBe('آب گرم هم هست.');
  });

  it('pairs Persian selection with its English sentence when primaryLang is english', () => {
    const mirror = resolveBilingualCounterpart({
      book: SAMPLE_BOOK,
      pageIndex: 0,
      selectedText: 'آب گرم هم هست.',
      primaryLang: 'english',
      itemIndex: 0,
      pairIds: ['pair-1'],
    });

    expect(mirror).toBe('The water is warm too.');
  });

  it('pairs Persian selection with its English sentence when primaryLang is farsi', () => {
    const mirror = resolveBilingualCounterpart({
      book: SAMPLE_BOOK,
      pageIndex: 0,
      selectedText: 'چند مایلی جنوب سولداد، رود سالیناس به دامنه تپه نزدیک می‌شود.',
      primaryLang: 'farsi',
      itemIndex: 0,
      pairIds: ['pair-0'],
    });

    expect(mirror).toBe(
      'A few miles south of Soledad, the Salinas River drops in close to the hillside bank.',
    );
  });

  it('falls back to matching paragraph when pairIds are not provided', () => {
    const mirror = resolveBilingualCounterpart({
      book: SAMPLE_BOOK,
      pageIndex: 1,
      selectedText: 'لنی پنجه بزرگش را در آب چرخاند.',
      primaryLang: 'english',
    });

    expect(mirror).toBe('Lennie dabbled his big paw in the water.');
  });

  it('handles 2-to-1 sentence alignment fallback without returning empty counterpart', () => {
    const mirror = resolveBilingualCounterpart({
      book: SAMPLE_BOOK,
      pageIndex: 1,
      selectedText: '"Looks kinda scummy."',
      primaryLang: 'english',
      itemIndex: 0,
      pairIds: ['pair-1'],
    });

    expect(mirror).toContain('جرج بقچه‌اش را باز کرد');
  });

  it('normalizes bilingual quotes so English is in text and Persian is in textFa', () => {
    const fromEn = normalizeBilingualQuote({
      text: 'The water is warm too.',
      mirrorText: 'آب گرم هم هست.',
    });
    expect(fromEn).toEqual({
      text: 'The water is warm too.',
      textFa: 'آب گرم هم هست.',
    });

    const fromFa = normalizeBilingualQuote({
      text: 'آب گرم هم هست.',
      mirrorText: 'The water is warm too.',
    });
    expect(fromFa).toEqual({
      text: 'The water is warm too.',
      textFa: 'آب گرم هم هست.',
    });

    const faOnly = normalizeBilingualQuote({
      text: 'آب گرم هم هست.',
    });
    expect(faOnly).toEqual({
      text: '',
      textFa: 'آب گرم هم هست.',
    });
  });

  it('prefers real book title over raw slug in resolveBookTitle', () => {
    expect(
      resolveBookTitle('of-mice-and-men', 'of-mice-and-men', {
        title: 'Of Mice and Men',
      }),
    ).toBe('Of Mice and Men');
    expect(resolveBookTitle(undefined, 'of-mice-and-men', { title: 'Of Mice and Men' })).toBe(
      'Of Mice and Men',
    );
    expect(resolveBookTitle('The Great Gatsby', 'the-great-gatsby')).toBe('The Great Gatsby');
  });
});
