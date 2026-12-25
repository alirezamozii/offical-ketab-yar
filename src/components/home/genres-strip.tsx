import { GenreCard } from '@/components/library/genre-card';
import { SectionHeader } from '@/components/layout/section-header';
import { LazyReveal } from '@/components/home/lazy-reveal';
import { getPublishedGenres } from '@/lib/data';
import type { GenreInfo } from '@/lib/genres';
import Link from 'next/link';
import { ChevronLeft, Compass } from 'lucide-react';

export async function GenresStrip() {
  let genres: GenreInfo[] = [];
  try {
    genres = (await getPublishedGenres('count')).slice(0, 8);
  } catch {
    console.warn('[GenresStrip] DB offline or query skipped.');
    return null;
  }

  if (genres.length === 0) return null;

  return (
    <LazyReveal>
      <section className="mx-auto max-w-7xl px-3.5 py-6 sm:px-6 sm:py-12">
        <SectionHeader
          icon={Compass}
          title="بر اساس موضوع"
          subtitle="کتابی متناسب با سلیقه‌تان پیدا کنید"
          action={
            <Link
              href="/library/genres"
              prefetch={false}
              className="group/more inline-flex items-center gap-0.5 text-xs font-semibold text-gold-700 hover:text-gold-800 dark:text-gold-400 dark:hover:text-gold-300 sm:text-sm"
              aria-label="همه ژانرها — مرور کامل موضوعات"
            >
              <span>همه ژانرها</span>
              <ChevronLeft className="h-3.5 w-3.5 transition-transform duration-300 ease-out-expo group-hover/more:-translate-x-1 sm:h-4 sm:w-4" />
            </Link>
          }
        />
        <div className="scroll-x-mobile flex snap-x snap-mandatory gap-3 sm:grid sm:grid-cols-3 sm:gap-4 sm:snap-none sm:overflow-visible lg:grid-cols-4">
          {genres.map((g, i) => (
            <div
              key={g.name}
              className="group/genre w-[58%] shrink-0 snap-start motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-out-expo motion-safe:hover:scale-[1.03] motion-safe:hover:saturate-150 sm:w-auto sm:shrink sm:hover:scale-105"
            >
              <GenreCard genre={g} index={i} />
            </div>
          ))}
        </div>
        <div
          aria-hidden="true"
          className="mt-3 flex items-center justify-center gap-2 text-[11px] text-muted-foreground sm:hidden"
        >
          <span className="inline-block h-1 w-6 rounded-full bg-gold-400/50" />
          برای دیدن ژانرهای بیشتر بکشید
          <ChevronLeft className="h-3 w-3" />
        </div>
      </section>
    </LazyReveal>
  );
}
