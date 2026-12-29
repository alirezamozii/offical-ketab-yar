import { parseGenres } from '@/lib/books-query';

export interface GenreInfo {
  name: string;
  count: number;
  views: number;
}

export interface BilingualGenreCatalogItem {
  name: string;
  labelFa: string;
  count: number;
  isCustom?: boolean;
}

export const CUSTOM_GENRES_STORAGE_KEY = 'bookzi:custom-bilingual-genres';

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
  'short story': 'داستان کوتاه',
  'non-fiction': 'غیرداستانی',
  nonfiction: 'غیرداستانی',
  education: 'آموزشی',
  mythology: 'اسطوره‌شناسی',
  travel: 'سفرنامه',
  art: 'هنر',
  technology: 'فناوری',
  politics: 'سیاست',
  sociology: 'جامعه‌شناسی',
  'behavioral science': 'علوم رفتاری',
  productivity: 'بهره‌وری و مدیریت زمان',
};

export const STANDARD_GENRE_CATALOG: Array<{ en: string; fa: string }> = [
  { en: 'Fiction', fa: 'داستان و رمان' },
  { en: 'Classic', fa: 'کلاسیک' },
  { en: 'Classic Literature', fa: 'ادبیات کلاسیک' },
  { en: 'Novel', fa: 'رمان' },
  { en: 'Short Story', fa: 'داستان کوتاه' },
  { en: 'Drama', fa: 'درام و نمایشنامه' },
  { en: 'Tragedy', fa: 'تراژدی' },
  { en: 'Romance', fa: 'عاشقانه' },
  { en: 'Mystery', fa: 'معمایی و کارآگاهی' },
  { en: 'Thriller', fa: 'هیجان‌انگیز' },
  { en: 'Fantasy', fa: 'فانتزی و تخیلی' },
  { en: 'Science Fiction', fa: 'علمی‌تخیلی' },
  { en: 'Adventure', fa: 'ماجراجویی' },
  { en: 'Self-Help', fa: 'خودیاری و توسعه فردی' },
  { en: 'Psychology', fa: 'روانشناسی' },
  { en: 'Behavioral Science', fa: 'علوم رفتاری' },
  { en: 'Business', fa: 'کسب‌وکار و مدیریت' },
  { en: 'Productivity', fa: 'بهره‌وری و مدیریت زمان' },
  { en: 'Philosophy', fa: 'فلسفی' },
  { en: 'History', fa: 'تاریخی' },
  { en: 'Biography', fa: 'زندگی‌نامه' },
  { en: 'Science', fa: 'علمی' },
  { en: 'Non-Fiction', fa: 'غیرداستانی' },
  { en: 'Young Adult', fa: 'نوجوانان' },
  { en: 'Poetry', fa: 'شعر و ادب منظوم' },
  { en: 'Sociology', fa: 'جامعه‌شناسی' },
];

const PERSIAN_CHAR_RE = /[\u0600-\u06FF]/;

/**
 * Loads user-saved custom bilingual genre labels from localStorage (browser only).
 */
export function loadCustomGenresFa(): Record<string, { en: string; fa: string }> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(CUSTOM_GENRES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, { en: string; fa: string }> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (v && typeof v === 'object') {
        const rec = v as { en?: unknown; fa?: unknown };
        const en = String(rec.en || k).trim();
        const fa = String(rec.fa || '').trim();
        if (en && fa) out[en.toLowerCase()] = { en, fa };
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function saveCustomGenreFa(en: string, fa: string): { key: string; fa: string } {
  const cleanEn = en.trim();
  const cleanFa = fa.trim();
  const key = cleanEn || cleanFa;
  if (typeof window !== 'undefined' && key && cleanFa) {
    try {
      const existing = loadCustomGenresFa();
      existing[key.toLowerCase()] = { en: key, fa: cleanFa };
      window.localStorage.setItem(CUSTOM_GENRES_STORAGE_KEY, JSON.stringify(existing));
    } catch {
      // ignore storage errors
    }
  }
  return { key, fa: cleanFa };
}

/**
 * Splits "English | فارسی" composite genre format if present.
 */
export function splitBilingualGenre(genre: string): { en: string; fa: string } {
  const trimmed = genre.trim();
  if (!trimmed) return { en: '', fa: '' };
  const pipeIdx = trimmed.indexOf('|');
  if (pipeIdx > 0) {
    const left = trimmed.slice(0, pipeIdx).trim();
    const right = trimmed.slice(pipeIdx + 1).trim();
    if (PERSIAN_CHAR_RE.test(right)) {
      return { en: left, fa: right };
    }
    if (PERSIAN_CHAR_RE.test(left)) {
      return { en: right || left, fa: left };
    }
    return { en: left, fa: right || left };
  }
  return { en: trimmed, fa: getGenreLabelFa(trimmed) };
}

/**
 * Extracts the English/canonical part when formatted as "English | فارسی".
 */
export function getGenreLabelEn(genre: string): string {
  const trimmed = genre.trim();
  if (!trimmed) return '';
  const pipeIdx = trimmed.indexOf('|');
  if (pipeIdx > 0) {
    const left = trimmed.slice(0, pipeIdx).trim();
    const right = trimmed.slice(pipeIdx + 1).trim();
    if (PERSIAN_CHAR_RE.test(left) && right) return right;
    return left;
  }
  return trimmed;
}

/**
 * Returns the clean Persian display label for a genre tag when a mapping
 * exists (or if the tag itself is already Persian / uses "EN | FA"), falling
 * back to the trimmed original genre name.
 */
export function getGenreLabelFa(genre: string): string {
  const trimmed = genre.trim();
  if (!trimmed) return '';
  const pipeIdx = trimmed.indexOf('|');
  if (pipeIdx > 0) {
    const left = trimmed.slice(0, pipeIdx).trim();
    const right = trimmed.slice(pipeIdx + 1).trim();
    if (PERSIAN_CHAR_RE.test(right)) return right;
    if (PERSIAN_CHAR_RE.test(left)) return left;
  }
  if (PERSIAN_CHAR_RE.test(trimmed)) return trimmed;
  const lower = trimmed.toLowerCase();
  if (GENRE_FA_MAP[lower]) return GENRE_FA_MAP[lower];
  const customMap = loadCustomGenresFa();
  if (customMap[lower]?.fa) return customMap[lower].fa;
  return trimmed;
}

/**
 * Builds a unified bilingual genre catalog dynamically from existing books,
 * selected book genres, custom saved bilingual genres, and standard catalog.
 */
export function buildDynamicGenreCatalog(
  books: ReadonlyArray<{ genres: unknown; viewCount?: number | null }>,
  selectedGenres: ReadonlyArray<string> = [],
): BilingualGenreCatalogItem[] {
  const customMap = loadCustomGenresFa();
  const byLower = new Map<string, BilingualGenreCatalogItem>();

  const register = (raw: string, countDelta: number, isCustom?: boolean) => {
    const clean = raw.trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    const labelFa = getGenreLabelFa(clean);
    const existing = byLower.get(key);
    if (existing) {
      existing.count += countDelta;
      if (labelFa && (!PERSIAN_CHAR_RE.test(existing.labelFa) || PERSIAN_CHAR_RE.test(labelFa))) {
        existing.labelFa = labelFa;
      }
    } else {
      byLower.set(key, {
        name: clean,
        labelFa,
        count: countDelta,
        isCustom,
      });
    }
  };

  for (const b of books) {
    for (const g of parseGenres(b.genres)) {
      register(g, 1);
    }
  }

  for (const entry of Object.values(customMap)) {
    register(entry.en, 0, true);
  }

  for (const item of STANDARD_GENRE_CATALOG) {
    register(item.en, 0, false);
  }

  for (const s of selectedGenres) {
    register(s, 0);
  }

  return Array.from(byLower.values()).sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    return a.labelFa.localeCompare(b.labelFa, 'fa');
  });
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
