'use client';

import { getOfflineBookPages, saveOfflineBookPages } from '@/lib/offline-cache';

const CACHED_BOOKS_KEY = 'ky_fully_cached_books';

/**
 * Returns a list of slugs of books that are fully cached for offline use.
 */
export function getFullyCachedBooks(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(CACHED_BOOKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((slug): slug is string => typeof slug === 'string')
      : [];
  } catch {
    return [];
  }
}

/**
 * Checks if a specific book is marked as fully cached offline (sync fast-path).
 */
export function isBookFullyCached(slug: string): boolean {
  return getFullyCachedBooks().includes(slug);
}

/**
 * Verifies that a book marked as cached in localStorage actually still has
 * its pages stored in IndexedDB. Removes stale flags if IndexedDB was evicted.
 */
export async function verifyBookCachedOffline(slug: string): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (!isBookFullyCached(slug)) return false;
  const pages = await getOfflineBookPages(slug);
  if (Array.isArray(pages) && pages.length > 0) return true;
  try {
    const next = getFullyCachedBooks().filter((s) => s !== slug);
    localStorage.setItem(CACHED_BOOKS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return false;
}

/**
 * Marks a book as fully cached offline.
 */
export function setBookFullyCached(slug: string, _title: string) {
  if (typeof window === 'undefined') return;
  try {
    const cached = getFullyCachedBooks();
    if (!cached.includes(slug)) {
      cached.push(slug);
      localStorage.setItem(CACHED_BOOKS_KEY, JSON.stringify(cached));
    }
  } catch (err) {
    console.error('Failed to mark book as cached:', err);
  }
}

/** Extracts unique relative image URLs embedded inside page blocks (e.g. footnote illustrations). */
function collectPageImageUrls(pages: unknown[]): string[] {
  const urls = new Set<string>();
  for (const p of pages) {
    if (!p || typeof p !== 'object') continue;
    const rec = p as { meta?: unknown };
    const meta =
      typeof rec.meta === 'string'
        ? (() => {
            try {
              return JSON.parse(rec.meta) as { blocks?: unknown[] };
            } catch {
              return null;
            }
          })()
        : (rec.meta as { blocks?: unknown[] } | null | undefined);
    const blocks = meta?.blocks;
    if (!Array.isArray(blocks)) continue;
    for (const b of blocks) {
      if (!b || typeof b !== 'object') continue;
      const img = (b as { imageUrl?: unknown }).imageUrl;
      if (typeof img === 'string' && img.startsWith('/')) {
        urls.add(img);
      }
    }
  }
  return [...urls];
}

/**
 * Progressive prefetcher that fetches:
 *  1. Book details JSON
 *  2. Cover image (`/api/books/[slug]/cover` + real `coverImageUrl`)
 *  3. Reader shell HTML (`/books/read/[slug]`)
 *  4. All pages in chunks of 20 → persisted to IndexedDB
 *  5. Embedded page/note illustrations → warmed into SW image cache
 */
export async function prefetchBook(
  slug: string,
  title: string,
  pageCount: number,
  onProgress?: (progress: number) => void,
): Promise<void> {
  if (typeof window === 'undefined') return;
  if (!Number.isSafeInteger(pageCount) || pageCount <= 0) {
    throw new Error('Cannot prefetch a book without a valid page count');
  }

  try {
    if (onProgress) onProgress(5);

    // 1. Fetch book details.
    const detailsRes = await fetch(`/api/books/${encodeURIComponent(slug)}`);
    if (!detailsRes.ok) throw new Error('Failed to prefetch book details');
    const detailsJson = (await detailsRes.json().catch(() => null)) as {
      coverImageUrl?: string;
      coverImage?: string | null;
    } | null;

    // 2. Fetch cover image (both cover API and direct cover asset URL)
    const coverUrls = new Set<string>([`/api/books/${encodeURIComponent(slug)}/cover`]);
    if (detailsJson?.coverImageUrl && detailsJson.coverImageUrl.startsWith('/')) {
      coverUrls.add(detailsJson.coverImageUrl);
    } else if (detailsJson?.coverImage && detailsJson.coverImage.startsWith('/')) {
      coverUrls.add(detailsJson.coverImage);
    }
    await Promise.allSettled([...coverUrls].map((u) => fetch(u)));

    if (onProgress) onProgress(15);

    // 3. Fetch reader HTML. Persistence of this shell is handled by SW.
    const reader = await fetch(`/books/read/${encodeURIComponent(slug)}`);
    if (!reader.ok) throw new Error('Failed to prefetch reader HTML');

    if (onProgress) onProgress(22);

    // 4. Fetch the book pages in chunks of 20 and persist to IndexedDB
    const chunkSize = 20;
    const totalChunks = Math.ceil(pageCount / chunkSize);
    let completedChunks = 0;
    const collectedPages: unknown[] = [];

    for (let i = 0; i < totalChunks; i++) {
      const from = i * chunkSize + 1;
      const to = Math.min((i + 1) * chunkSize, pageCount);
      const url = `/api/books/${encodeURIComponent(slug)}/pages?from=${from}&to=${to}`;

      const res = await fetch(url);
      if (!res.ok) throw new Error(`Failed to prefetch pages ${from}-${to}`);
      const data = await res.json().catch(() => null);
      if (Array.isArray(data)) {
        collectedPages.push(...data);
      } else if (data && Array.isArray((data as { pages?: unknown[] }).pages)) {
        collectedPages.push(...(data as { pages: unknown[] }).pages);
      }
      completedChunks++;
      const percent = 22 + Math.round((completedChunks / totalChunks) * 58);
      if (onProgress) onProgress(percent);

      await new Promise((resolve) => setTimeout(resolve, 60));
    }

    if (collectedPages.length === 0) {
      throw new Error('No pages returned for offline download');
    }

    await saveOfflineBookPages(slug, collectedPages);

    // 5. Prefetch embedded page/footnote illustrations (bounded concurrency of 4)
    const imageUrls = collectPageImageUrls(collectedPages);
    if (imageUrls.length > 0) {
      const concurrency = 4;
      let done = 0;
      for (let i = 0; i < imageUrls.length; i += concurrency) {
        const batch = imageUrls.slice(i, i + concurrency);
        await Promise.allSettled(batch.map((imgUrl) => fetch(imgUrl)));
        done += batch.length;
        const percent = 80 + Math.round((done / imageUrls.length) * 19);
        if (onProgress) onProgress(Math.min(99, percent));
      }
    }

    // 6. Mark as fully cached only after IndexedDB write succeeded
    setBookFullyCached(slug, title);
    if (onProgress) onProgress(100);
  } catch (err) {
    console.error('Prefetch failed:', err);
    throw err;
  }
}
