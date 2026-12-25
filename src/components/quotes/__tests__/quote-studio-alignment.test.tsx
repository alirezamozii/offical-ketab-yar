import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PaperQuoteCard } from '@/components/quotes/paper-quote-card';
import { QuotesPageClient } from '@/components/quotes/quotes-page-client';
import type { BookListItem } from '@/lib/data';
import type { CuratedQuote } from '@/lib/quotes';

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
