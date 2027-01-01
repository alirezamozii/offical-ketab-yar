'use client';

/**
 * Offline-resilient book lookups by slug.
 *
 * Many UI pieces resolve the metadata of a handful of books with
 * `/api/books?slugs=a,b,c`. That exact query string is rarely in the SW
 * runtime cache (it differs for every combination of slugs), so offline it
 * used to fail and leave cards empty. This helper tries the live/cached API
 * first, then fills any missing entries from the complete IndexedDB library
 * snapshot saved by the offline package — preserving the requested order.
 */

import type { BookListItem } from '@/lib/data';
import { getOfflineLibrarySnapshot } from '@/lib/offline-cache';

export async function getBooksFromOfflineSnapshot(slugs: string[]): Promise<BookListItem[]> {
  const wanted = Array.from(new Set(slugs.map((s) => s.trim()).filter(Boolean)));
  if (wanted.length === 0) return [];
  try {
    const snap = await getOfflineLibrarySnapshot();
    if (!snap?.books?.length) return [];
    const bySlug = new Map(snap.books.map((b) => [b.slug, b]));
    return wanted.map((s) => bySlug.get(s)).filter(Boolean) as BookListItem[];
  } catch {
    return [];
  }
}

export async function fetchBooksBySlugsResilient(slugs: string[]): Promise<BookListItem[]> {
  const wanted = Array.from(new Set(slugs.map((s) => s.trim()).filter(Boolean)));
  if (wanted.length === 0) return [];

  let apiBooks: BookListItem[] = [];
  try {
    const res = await fetch(`/api/books?slugs=${encodeURIComponent(wanted.join(','))}`);
    if (res.ok) {
      const data: unknown = await res.json();
      if (Array.isArray(data)) {
        apiBooks = (data as BookListItem[]).filter(
          (b) => b && typeof b === 'object' && typeof b.slug === 'string',
        );
      }
    }
  } catch {
    // Offline or network error — fall through to the IndexedDB snapshot.
  }

  const bySlug = new Map(apiBooks.map((b) => [b.slug, b]));
  const missing = wanted.filter((s) => !bySlug.has(s));

  if (missing.length > 0) {
    const fallback = await getBooksFromOfflineSnapshot(missing);
    for (const book of fallback) bySlug.set(book.slug, book);
  }

  if (bySlug.size === 0) return [];

  const ordered = wanted.map((s) => bySlug.get(s)).filter(Boolean) as BookListItem[];
  return ordered.length > 0 ? ordered : apiBooks;
}
