import type { Metadata } from 'next';
import { getActiveQuotes, getQuoteOfTheDayFromDB } from '@/lib/cms';
import type { CuratedQuote } from '@/lib/quotes';
import type { BookListItem } from '@/lib/data';
import { getBooks } from '@/lib/data';
import { SITE } from '@/lib/site';
import { QuotesPageClient } from '@/components/quotes/quotes-page-client';

export const revalidate = 60; // ISR — instant CMS updates via revalidatePath in src/lib/revalidate.ts

export const metadata: Metadata = {
  title: 'کوت‌ها',
  description:
    'گالری کوت‌های برگزیده از کتاب‌های معروف جهان و هایلایت‌های شما در بوکزی. کوت روز، طراحی کارت، جستجو بر اساس نویسنده و کتاب و اشتراک‌گذاری.',
  keywords: [
    'کوت',
    'کوت‌ها',
    'کوت روز',
    'کوت کتاب',
    'سخنان بزرگان',
    'کوت',
    'کوت‌ها',
    'هایلایت',
    'بوکزی',
    'Bookzi',
    'استودیو کوت',
    'اشتراک‌گذاری کوت',
    'quotes',
    'highlights',
  ],
  alternates: { canonical: `${SITE.url}/quotes` },
  openGraph: {
    type: 'website',
    locale: 'fa_IR',
    url: `${SITE.url}/quotes`,
    title: 'کوت‌ها | بوکزی',
    description: 'گالری کوت‌های برگزیده از کتاب‌ها به‌همراه هایلایت‌های شما در بوکزی.',
    siteName: 'بوکزی',
    images: [
      {
        url: '/api/og?title=Quotes&subtitle=Curated%20highlights%20gallery',
        width: 1200,
        height: 630,
        alt: 'کوت‌ها | بوکزی',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'کوت‌ها | بوکزی',
    description: 'گالری کوت‌های برگزیده و هایلایت‌های شما در بوکزی.',
    images: ['/api/og?title=Quotes&subtitle=Curated%20highlights%20gallery'],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
};

/**
 * /quotes — server-component shell.
 *
 * Fetches the curated quote collection + a lookup of book covers server-side
 * (both now DB-backed — see `src/lib/cms.ts`), then hands both (plus the
 * deterministic quote of the day) to the client component. The client
 * component reads the user's highlights + saved-quote ids from localStorage
 * (no DB access needed for those, since they live in the browser per the
 * existing reader storage contract).
 *
 * Admin edits made through `/admin/quotes` show up here on the next render
 * (no deploy needed) — the Quote table is the single source of truth.
 */
export default async function QuotesPage() {
  const [allBooks, quotes, quoteOfTheDay] = await Promise.all([
    getBooks(),
    getActiveQuotes(),
    getQuoteOfTheDayFromDB(),
  ]);
  const curatedQuotes: CuratedQuote[] = quotes;
  const quoteOfDay: CuratedQuote | null = quoteOfTheDay ?? quotes[0] ?? null;

  // Include every book in the catalog so user highlights from any book
  // resolve their real title, author, and cover on /quotes.
  const bookLookup: Record<string, BookListItem> = {};
  for (const b of allBooks) {
    bookLookup[b.slug] = {
      ...b,
      description: '',
    };
  }
  for (const q of curatedQuotes) {
    if (q.bookSlug && !bookLookup[q.bookSlug]) {
      const normTitle = q.bookTitle.toLowerCase().replace(/[^a-z0-9]/g, '');
      const matched = allBooks.find(
        (b) =>
          q.bookSlug.startsWith(b.slug) ||
          b.slug.startsWith(q.bookSlug) ||
          b.title.toLowerCase().replace(/[^a-z0-9]/g, '') === normTitle,
      );
      if (matched) {
        bookLookup[q.bookSlug] = {
          ...matched,
          description: '',
        };
      }
    }
  }

  return (
    <div className="mx-auto max-w-7xl px-4 pt-20 sm:pt-24 pb-16 sm:px-6">
      <QuotesPageClient
        initialQuotes={curatedQuotes}
        initialBookLookup={bookLookup}
        initialQuoteOfTheDay={quoteOfDay}
      />
    </div>
  );
}
