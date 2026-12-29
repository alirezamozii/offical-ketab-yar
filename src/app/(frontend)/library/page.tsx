import { Library } from 'lucide-react';
import { Suspense } from 'react';
import { LibraryClient } from '@/components/library/library-client';
import { LibrarySkeleton } from '@/components/library/library-skeleton';
import {
  getBooksCount,
  getMostReadBooks,
  getPublishedGenres,
  getRecentlyAddedBooks,
} from '@/lib/data';
import type { Metadata } from 'next';
import { SITE } from '@/lib/site';

export const revalidate = 60; // ISR — instant CDN cache + bfcache support + CMS revalidation

export const metadata: Metadata = {
  title: 'کتابخانه دوزبانه',
  description:
    'کتابخانه بوکزی: مرور کتاب‌های انگلیسی با ترجمه فارسی، قابل جستجو و فیلتر بر اساس ژانر و سطح. مطالعه رایگان دوزبانه با دیکشنری هوشمند و هوش مصنوعی.',
  keywords: [
    'کتابخانه آنلاین',
    'کتاب انگلیسی با ترجمه',
    'کتاب دوزبانه انگلیسی',
    'فهرست کتاب‌ها',
    'مطالعه انگلیسی',
    'کتاب بر اساس سطح CEFR',
    'کتابخانه دوزبانه',
  ],
  alternates: { canonical: `${SITE.url}/library` },
  openGraph: {
    type: 'website',
    locale: 'fa_IR',
    url: `${SITE.url}/library`,
    title: 'کتابخانه دوزبانه بوکزی — هزاران صفحه کتاب انگلیسی و فارسی',
    description: 'مرور کتاب‌های انگلیسی با ترجمه فارسی، قابل جستجو و فیلتر بر اساس ژانر و سطح.',
    siteName: 'بوکزی',
    images: [
      {
        url: '/api/og?title=Library&subtitle=Bilingual%20book%20catalog',
        width: 1200,
        height: 630,
        alt: 'کتابخانه دوزبانه بوکزی',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'کتابخانه دوزبانه بوکزی',
    description: 'مرور کتاب‌های انگلیسی با ترجمه فارسی، قابل جستجو و فیلتر بر اساس ژانر و سطح.',
    images: ['/api/og?title=Library&subtitle=Bilingual%20book%20catalog'],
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

export default async function LibraryPage() {
  const [total, trending, initialBooks, initialGenres] = await Promise.all([
    getBooksCount(),
    getMostReadBooks(10),
    getRecentlyAddedBooks(24),
    getPublishedGenres('count'),
  ]);

  return (
    <div className="mx-auto max-w-7xl min-w-0 overflow-x-clip px-4 pb-16 pt-7 sm:px-6 sm:pt-10">
      {/* Open-canvas editorial header with Home-consistent solid gold icon chip */}
      <header className="mb-7 flex flex-col gap-3 border-b border-border/60 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-center gap-3 sm:gap-3.5">
          <div className="relative flex h-11 w-11 shrink-0 items-center justify-center sm:h-12 sm:w-12">
            <span
              aria-hidden="true"
              className="absolute inset-0 rounded-2xl bg-gradient-to-br from-gold-400 to-gold-600 opacity-30 blur-md"
            />
            <div className="relative flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-gold-500 via-gold-600 to-gold-700 text-white shadow-md sm:h-12 sm:w-12">
              <Library className="h-5 w-5 sm:h-6 sm:w-6" aria-hidden="true" />
            </div>
          </div>
          <div className="space-y-1">
            <h1 className="text-2xl font-extrabold tracking-tight text-foreground sm:text-4xl">
              کتابخانه
            </h1>
            <p className="max-w-xl text-xs leading-relaxed text-muted-foreground sm:text-sm">
              کتاب‌های انگلیسی همراه با ترجمه فارسی — آماده جستجو، فیلتر و مطالعه دوزبانه.
            </p>
          </div>
        </div>
        <p className="shrink-0 text-xs font-medium text-muted-foreground tabular-nums sm:text-sm">
          <span className="font-extrabold text-foreground">{total.toLocaleString('fa-IR')}</span>{' '}
          کتاب منتشرشده
        </p>
      </header>

      <Suspense fallback={<LibrarySkeleton count={12} />}>
        <LibraryClient
          initial={initialBooks}
          initialGenres={initialGenres}
          totalCount={total}
          trending={trending}
        />
      </Suspense>
    </div>
  );
}
