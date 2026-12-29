import { Suspense } from 'react';
import { SearchClient } from '@/components/search/search-client';
import { getPublishedGenres } from '@/lib/data';
import { SITE } from '@/lib/site';
import type { Metadata } from 'next';

export const revalidate = 60; // ISR — edge-cached HTML + instant TTFB + bfcache support

export const metadata: Metadata = {
  alternates: { canonical: `${SITE.url}/search` },
  title: 'جستجو در کتاب‌ها',
  description: 'جستجوی تمام‌متن در محتوای انگلیسی و فارسی کتاب‌ها.',
  robots: {
    index: false,
    follow: true,
  },
};

function SearchFallback() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="در حال آماده‌سازی جستجو">
      <div className="h-12 w-full animate-pulse rounded-2xl bg-muted/60 sm:h-14" />
      <div className="flex items-center gap-4 border-b border-border/60 pb-3">
        <div className="h-5 w-16 animate-pulse rounded bg-muted/50" />
        <div className="h-5 w-16 animate-pulse rounded bg-muted/50" />
        <div className="h-5 w-16 animate-pulse rounded bg-muted/50" />
      </div>
      <div className="space-y-4">
        <div className="h-24 w-full animate-pulse rounded-xl bg-muted/40" />
        <div className="h-24 w-full animate-pulse rounded-xl bg-muted/40" />
      </div>
    </div>
  );
}

export default async function SearchPage() {
  const initialGenres = await getPublishedGenres('count');

  return (
    <div className="mx-auto max-w-5xl min-w-0 overflow-x-clip px-4 pb-24 pt-8 sm:px-6 sm:pt-10 md:pb-16">
      {/* Bold open-canvas editorial header — zero outer box */}
      <header className="mb-7 space-y-1.5 border-b border-border/60 pb-6">
        <h1 className="text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">
          جستجو در کتاب‌ها
        </h1>
        <p className="max-w-xl text-sm leading-relaxed text-muted-foreground">
          جستجوی آنی در عنوان، نویسنده و متن کامل انگلیسی و ترجمه فارسی کتاب‌ها.
        </p>
      </header>

      <Suspense fallback={<SearchFallback />}>
        <SearchClient initialGenres={initialGenres} />
      </Suspense>
    </div>
  );
}
