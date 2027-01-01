/**
 * Shared types + constants for the full offline package feature.
 *
 * Safe to import from both server (manifest API route) and client
 * (offline package manager / settings UI) — no runtime dependencies here.
 */

import type { BookListItem } from '@/lib/data';
import type { GenreInfo } from '@/lib/genres';

export interface OfflineManifestBook extends BookListItem {
  /** Server-side last-modified timestamp (ISO). */
  updatedAt: string;
  /** Per-book content revision derived from updatedAt + content-affecting fields. */
  revision: string;
  /** Author photo/avatar URL (may be relative or remote). */
  authorPhotoUrl?: string;
  /** Author page slug. */
  authorSlug?: string;
}

export interface OfflineManifestAuthor {
  slug: string;
  name: string;
  nameFa?: string;
  photoUrl?: string;
  bookCount: number;
}

export interface OfflineManifestBlogPost {
  slug: string;
  title: string;
  updatedAt: string;
  coverUrl?: string;
  authorImage?: string;
}

export interface OfflineManifest {
  revision: string;
  generatedAt: string;
  /** Origin of the catalog payload. Deletion pruning only runs for `'db'`. */
  source?: 'db' | 'seed';
  books: OfflineManifestBook[];
  authors: OfflineManifestAuthor[];
  genres: GenreInfo[];
  blog: OfflineManifestBlogPost[];
  /** Every image URL referenced by the catalog (covers, author photos, blog images). */
  images: string[];
}

/** Custom request header used by the service worker for cache-bypassing fetches. */
export const BYPASS_CACHE_HEADER = 'X-Bookzi-Bypass-Cache';

/** Custom request header asking the SW to fetch + store a clean copy in the matching stable cache. */
export const PREFETCH_HEADER = 'X-Bookzi-Prefetch';

/**
 * Static app routes that should always be reachable offline once the full
 * offline package has been downloaded.
 */
export const OFFLINE_CORE_ROUTES: string[] = [
  '/',
  '/library',
  '/library/genres',
  '/discover',
  '/search',
  '/authors',
  '/quotes',
  '/blog',
  '/vocabulary',
  '/vocabulary/practice',
  '/vocabulary/match',
  '/vocabulary/sentence',
  '/vocabulary/spell',
  '/vocabulary/listen',
  '/vocabulary/game',
  '/dashboard',
  '/goals',
  '/achievements',
  '/collections',
  '/stats',
  '/profile',
  '/settings',
  '/leaderboard',
  '/about',
  '/help',
  '/pro',
  '/support',
  '/privacy',
  '/terms',
  '/cookies',
  '/dmca',
  '/onboarding',
];
