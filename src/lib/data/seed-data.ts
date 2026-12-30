export interface SeedPage {
  english: string;
  farsi: string;
  type?: string;
}

export interface SeedChapter {
  title: string;
  titleFa: string;
  order: number;
}

export interface SeedBook {
  slug: string;
  title: string;
  titleFa?: string;
  author: string;
  authorFa?: string;
  description: string;
  descriptionFa?: string;
  coverFrom: string;
  coverTo: string;
  coverAccent: string;
  coverImage?: string | null;
  coverImageUrl?: string;
  coverBlurhash?: string;
  genres: string[];
  level: string;
  rating: number;
  reviewCount: number;
  viewCount: number;
  publishedYear: number;
  isPremium: boolean;
  chapters?: SeedChapter[];
  pages: SeedPage[];
}

/**
 * Intentionally empty: fake/partial/demo books must never be served as a
 * fallback in place of real PostgreSQL records.
 */
export const SEED_BOOKS: SeedBook[] = [];

export const SEED_REVIEWS: Array<{
  bookSlug: string;
  userName: string;
  userAvatar: string;
  rating: number;
  comment: string;
}> = [];
