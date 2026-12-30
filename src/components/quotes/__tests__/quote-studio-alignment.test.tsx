import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PaperQuoteCard } from '@/components/quotes/paper-quote-card';
import { QuoteStudioModal } from '@/components/quotes/quote-studio-modal';
import { QuotesPageClient } from '@/components/quotes/quotes-page-client';
import type { BookListItem } from '@/lib/data';
import type { CuratedQuote } from '@/lib/quotes';
import { buildQuoteDraftPayload, resolveDefaultQuoteScope } from '@/lib/reader/quote-draft';
import type { ReaderBook } from '@/lib/reader/types';
import type { QuoteDraftPayload } from '@/types/alignment';

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams('tab=highlights'),
}));

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children: React.ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

const BOOK_FIXTURE: BookListItem = {
  id: 'book-1',
  slug: 'of-mice-and-men',
  title: 'Of Mice and Men',
  author: 'John Steinbeck',
  description: '',
  coverFrom: '#b8956a',
  coverTo: '#6d523a',
  coverAccent: '#f4d35e',
  genres: ['Classics'],
  level: 'Intermediate',
  rating: 4.8,
  reviewCount: 10,
  viewCount: 100,
  pageCount: 120,
  isPremium: false,
  publishedYear: 1937,
};

const CURATED_FIXTURE: CuratedQuote = {
  id: 'q-1',
  text: 'Guys like us, that work on ranches, are the loneliest guys in the world.',
  textFa: 'آدم‌هایی مثل ما که توی مزرعه‌ها کار می‌کنند، تنهاترین آدم‌های دنیا هستند.',
  bookSlug: 'of-mice-and-men',
  bookTitle: 'Of Mice and Men',
  bookAuthor: 'John Steinbeck',
  pageNumber: 14,
  theme: ['دوستی'],
  length: 'متوسط',
};

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('PaperQuoteCard bidirectional alignment and title resolution', () => {
  it('renders English with dir="ltr" text-left and Persian with dir="rtl" text-right', () => {
    render(
      <PaperQuoteCard
        quote={{
          id: 'hl-1',
          text: 'The water is warm too.',
          textFa: 'آب گرم هم هست.',
          bookSlug: 'of-mice-and-men',
          bookTitle: 'of-mice-and-men',
          bookAuthor: 'John Steinbeck',
          pageNumber: 1,
        }}
        book={BOOK_FIXTURE}
      />,
    );

    const enEl = screen.getByText(/The water is warm too\./).closest('blockquote');
    const faEl = screen.getByText('آب گرم هم هست.');

    expect(enEl).toHaveAttribute('dir', 'ltr');
    expect(enEl).toHaveClass('text-left');
    expect(faEl).toHaveAttribute('dir', 'rtl');
    expect(faEl).toHaveClass('text-right');

    // Resolves real book title rather than raw slug
    expect(screen.getByText('Of Mice and Men')).toBeInTheDocument();
    expect(screen.queryByText('of-mice-and-men')).not.toBeInTheDocument();
  });

  it('handles Persian-only quote passed in text field without rendering an LTR English blockquote', () => {
    const { container } = render(
      <PaperQuoteCard
        quote={{
          id: 'hl-fa-only',
          text: 'آب گرم هم هست.',
          bookSlug: 'of-mice-and-men',
          bookTitle: 'Of Mice and Men',
        }}
      />,
    );

    expect(container.querySelector('blockquote')).toBeNull();
    const faEl = screen.getByText('آب گرم هم هست.');
    expect(faEl).toHaveAttribute('dir', 'rtl');
    expect(faEl).toHaveClass('text-right');
  });
});

describe('QuotesPageClient personal highlight cards alignment & pairing', () => {
  it('renders Persian and English counterparts with proper alignment and real book title', () => {
    localStorage.setItem(
      'ky_hl_of-mice-and-men',
      JSON.stringify([
        {
          id: 'hl_fa_1',
          page: 0,
          text: 'آب گرم هم هست.',
          mirrorText: 'The water is warm too.',
          color: 'gold',
          timestamp: 1000,
        },
      ]),
    );

    render(
      <QuotesPageClient
        initialQuotes={[CURATED_FIXTURE]}
        initialBookLookup={{ 'of-mice-and-men': BOOK_FIXTURE }}
        initialQuoteOfTheDay={CURATED_FIXTURE}
      />,
    );

    const enQuote = screen.getByText(/The water is warm too\./).closest('blockquote');
    const faQuote = screen.getByText('آب گرم هم هست.');

    expect(enQuote).toHaveAttribute('dir', 'ltr');
    expect(enQuote).toHaveClass('text-left');
    expect(faQuote).toHaveAttribute('dir', 'rtl');
    expect(faQuote).toHaveClass('text-right');
  });
});

describe('QuoteDraftPayload helpers', () => {
  const highConfidencePayload: QuoteDraftPayload = {
    phrase: { en: 'warm water', fa: 'آب گرم', confidence: 0.95 },
    sentence: { en: 'The water is warm too.', fa: 'آب گرم هم هست.' },
    paragraph: {
      en: 'The water is warm too. It flowed slowly down the river.',
      fa: 'آب گرم هم هست. به آرامی در رودخانه جاری بود.',
    },
    meta: { bookTitle: 'Of Mice and Men', author: 'John Steinbeck', chapter: 'فصل ۱' },
  };

  it('defaults to phrase when confidence is high and sentence when confidence is low', () => {
    expect(resolveDefaultQuoteScope(highConfidencePayload)).toBe('phrase');
    expect(
      resolveDefaultQuoteScope({
        ...highConfidencePayload,
        phrase: { ...highConfidencePayload.phrase, confidence: 0.4 },
      }),
    ).toBe('sentence');
  });

  it('builds all three levels and chapter metadata from ReaderBook', () => {
    const readerBook: ReaderBook = {
      id: 'b1',
      slug: 'of-mice-and-men',
      title: 'Of Mice and Men',
      author: 'John Steinbeck',
      chapters: [
        { id: 'ch1', title: 'Chapter 1', titleFa: 'فصل اول', slug: 'ch-1', order: 1, startPage: 1 },
      ],
      pages: [
        {
          pageNumber: 1,
          items: [
            {
              type: 'paragraph',
              english: 'The water is warm too. It flowed slowly.',
              farsi: 'آب گرم هم هست. به آرامی جاری بود.',
            },
          ],
        },
      ],
    };

    const payload = buildQuoteDraftPayload({
      book: readerBook,
      pageIndex: 0,
      selectedText: 'water is warm',
      primaryLang: 'english',
      draftSelection: {
        sourceLang: 'en',
        enSpans: [{ pId: 'p0', start: 4, end: 17 }],
        faSpans: [{ pId: 'p0', start: 0, end: 6 }],
        enText: 'water is warm',
        faText: 'آب گرم',
        pIds: ['p0'],
        confidence: 'exact',
        confidenceScore: 0.98,
      },
    });

    expect(payload.phrase).toEqual({ en: 'water is warm', fa: 'آب گرم', confidence: 0.98 });
    expect(payload.sentence.en).toContain('The water is warm too.');
    expect(payload.paragraph.en).toContain('It flowed slowly.');
    expect(payload.meta.chapter).toBe('فصل اول');
    expect(payload.meta.bookTitle).toBe('Of Mice and Men');
  });
});

describe('QuoteStudioModal scope, quick edit, and language controls', () => {
  const payload: QuoteDraftPayload = {
    phrase: { en: 'short phrase', fa: 'عبارت کوتاه', confidence: 0.45 },
    sentence: { en: 'A full sentence, said Dumbledore.', fa: 'یک جمله کامل، دامبلدور گفت.' },
    paragraph: {
      en: 'A full sentence, said Dumbledore. And then he smiled.',
      fa: 'یک جمله کامل، دامبلدور گفت. و بعد لبخند زد.',
    },
    meta: { bookTitle: 'Harry Potter', author: 'J.K. Rowling', chapter: 'فصل ۲' },
  };

  it('auto-selects sentence on low phrase confidence and allows switching scopes', () => {
    render(
      <QuoteStudioModal
        open
        onOpenChange={() => {}}
        draftPayload={payload}
        quote={{
          id: 'q-scope',
          text: payload.phrase.en,
          textFa: payload.phrase.fa,
          bookTitle: payload.meta.bookTitle,
          bookAuthor: payload.meta.author,
        }}
      />,
    );

    // Defaults to sentence because phrase.confidence is 0.45
    const sentenceRadio = screen.getByRole('radio', { name: 'جمله کامل' });
    expect(sentenceRadio).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText(/A full sentence, said Dumbledore\./)).toBeInTheDocument();

    // Switch to paragraph
    fireEvent.click(screen.getByRole('radio', { name: 'کل پاراگراف' }));
    expect(screen.getByText(/And then he smiled\./)).toBeInTheDocument();

    // Switch to phrase
    fireEvent.click(screen.getByRole('radio', { name: 'بخش انتخابی' }));
    expect(screen.getByText(/short phrase/)).toBeInTheDocument();
  });

  it('supports inline Quick Edit and language display mode switching', () => {
    render(
      <QuoteStudioModal
        open
        onOpenChange={() => {}}
        draftPayload={{
          ...payload,
          phrase: { ...payload.phrase, confidence: 0.95 },
        }}
        quote={{
          id: 'q-edit',
          text: payload.phrase.en,
          textFa: payload.phrase.fa,
          bookTitle: payload.meta.bookTitle,
          bookAuthor: payload.meta.author,
        }}
      />,
    );

    // Quick edit English text directly inside card
    fireEvent.click(screen.getByRole('button', { name: 'ویرایش متن انگلیسی' }));
    const editor = screen.getByLabelText('ویرایش مستقیم متن انگلیسی');
    fireEvent.change(editor, { target: { value: 'Edited quote text' } });
    fireEvent.mouseDown(screen.getByRole('button', { name: 'ثبت ویرایش انگلیسی' }));
    expect(screen.getByText(/Edited quote text/)).toBeInTheDocument();

    // Switch to Persian only
    fireEvent.click(screen.getByRole('radio', { name: 'فقط فارسی' }));
    expect(screen.queryByText(/Edited quote text/)).not.toBeInTheDocument();
    expect(screen.getByText('عبارت کوتاه')).toBeInTheDocument();

    // Switch to English only
    fireEvent.click(screen.getByRole('radio', { name: 'فقط انگلیسی' }));
    expect(screen.getByText(/Edited quote text/)).toBeInTheDocument();
    expect(screen.queryByText('عبارت کوتاه')).not.toBeInTheDocument();
  });
});
