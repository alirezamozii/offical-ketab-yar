import { parseGenres } from '@/lib/books-query';

export interface GenreInfo {
  name: string;
  count: number;
  views: number;
}

/**
 * Persian translations for common genre tags so CMS-managed English genres
 * are presented to Persian users with native terminology while keeping the
 * canonical raw genre string for filtering and URL queries.
 */
export const GENRE_FA_MAP: Record<string, string> = {
  fiction: 'داستان و رمان',
  novel: 'رمان',
  literature: 'ادبیات',
  'classic literature': 'ادبیات کلاسیک',
  classic: 'کلاسیک',
  classics: 'کلاسیک',
  drama: 'درام و نمایشنامه',
  tragedy: 'تراژدی',
  adventure: 'ماجراجویی',
  fantasy: 'فانتزی و تخیلی',
  romance: 'عاشقانه',
  children: 'کودک و نوجوان',
  kids: 'کودک و نوجوان',
  'young adult': 'نوجوانان',
  mystery: 'معمایی و کارآگاهی',
  detective: 'کارآگاهی',
  thriller: 'هیجان‌انگیز',
  crime: 'جنایی',
  horror: 'وحشت و ترسناک',
  gothic: 'گوتیک',
  history: 'تاریخی',
  historical: 'تاریخی',
  philosophy: 'فلسفی',
  philosophical: 'فلسفی',
  psychology: 'روانشناسی',
  'self-help': 'خودیاری و توسعه فردی',
  'personal development': 'توسعه فردی',
  business: 'کسب‌وکار و مدیریت',
  economics: 'اقتصاد',
  science: 'علمی',
  'sci-fi': 'علمی‌تخیلی',
  'science fiction': 'علمی‌تخیلی',
  dystopian: 'پادآرمان‌شهری',
  biography: 'زندگی‌نامه',
  memoir: 'خاطرات',
  poetry: 'شعر و ادب منظوم',
  comedy: 'طنز و کمدی',
  satire: 'طنز و هجو',
  nature: 'طبیعت',
  'short stories': 'داستان کوتاه',
  'non-fiction': 'غیرداستانی',
  nonfiction: 'غیرداستانی',
  education: 'آموزشی',
  mythology: 'اسطوره‌شناسی',
  travel: 'سفرنامه',
  art: 'هنر',
  technology: 'فناوری',
  politics: 'سیاست',
  sociology: 'جامعه‌شناسی',
};

const PERSIAN_CHAR_RE = /[\u0600-\u06FF]/;

/**
 * Returns the clean Persian display label for a genre tag when a mapping
 * exists (or if the tag itself is already Persian), falling back to the
 * trimmed original genre name.
 */
export function getGenreLabelFa(genre: string): string {
  const trimmed = genre.trim();
  if (!trimmed) return '';
  if (PERSIAN_CHAR_RE.test(trimmed)) return trimmed;
  return GENRE_FA_MAP[trimmed.toLowerCase()] ?? trimmed;
}

/**
 * Aggregates distinct genres strictly from the provided list of books,
 * preserving exact genre keys for filtering and sorting cleanly by book count
 * or view count.
 */
export function aggregateGenresFromBooks(
  books: ReadonlyArray<{ genres: unknown; viewCount?: number | null }>,
  sort: 'count' | 'views' = 'count',
): GenreInfo[] {
  const map = new Map<string, { count: number; views: number }>();
  for (const b of books) {
    const views = Number(b.viewCount) || 0;
    for (const raw of parseGenres(b.genres)) {
      const g = raw.trim();
      if (!g) continue;
      const cur = map.get(g) ?? { count: 0, views: 0 };
      cur.count += 1;
      cur.views += views;
      map.set(g, cur);
    }
  }
  return Array.from(map.entries())
    .map(([name, v]) => ({ name, ...v }))
    .sort((a, b) =>
      sort === 'views'
        ? b.views - a.views || b.count - a.count || a.name.localeCompare(b.name, 'fa')
        : b.count - a.count || b.views - a.views || a.name.localeCompare(b.name, 'fa'),
    );
}
