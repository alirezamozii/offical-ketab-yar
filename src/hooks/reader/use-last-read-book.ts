'use client';

import { useEffect, useState } from 'react';
import { getLocalProgress } from '@/hooks/reader/use-local-progress';
import { getOfflineLibrarySnapshot } from '@/lib/offline-cache';
import type { BookListItem } from '@/lib/data';

/**
 * useLastReadBook — returns the most recently read book (based on local
 * progress entries) WITH its cover colors so the bottom-nav FAB can render
 * a colored orb using the book's dominant colors.
 *
 * Offline-resilient: if `/api/books?slugs=...` fails or returns empty (e.g.
 * offline or DB unreachable), falls back to the IndexedDB catalog snapshot
 * and finally to the local progress entry itself so the mobile «ادامه کتاب»
 * button ALWAYS appears for an in-progress book.
 */
export interface LastReadBook {
  slug: string;
  title: string;
  author: string;
  coverFrom: string;
  coverTo: string;
  coverAccent: string;
  /** Uploaded cover image URL (admin upload) — preferred over gradient. */
  coverImage?: string | null;
  coverImageUrl?: string | null;
  percent: number;
  lastReadAt: number;
}

function humanizeSlug(slug: string): string {
  return slug.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function useLastReadBook(): {
  book: LastReadBook | null;
  loading: boolean;
} {
  const [book, setBook] = useState<LastReadBook | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const map = getLocalProgress();
      const entries = Object.entries(map).filter(
        ([, v]) => v && v.percent > 0 && (v.lastReadAt ?? v.ts ?? 0) > 0,
      );
      if (entries.length === 0) {
        if (!cancelled) {
          setBook(null);
          setLoading(false);
        }
        return;
      }
      // Sort by lastReadAt desc (most recent first).
      entries.sort((a, b) => (b[1].lastReadAt ?? b[1].ts ?? 0) - (a[1].lastReadAt ?? a[1].ts ?? 0));
      const [slug, progress] = entries[0];
      const lastReadAt = progress.lastReadAt ?? progress.ts ?? 0;

      // 1. Try live/SW-cached API first
      let found: BookListItem | undefined;
      try {
        const res = await fetch(`/api/books?slugs=${encodeURIComponent(slug)}`);
        if (res.ok) {
          const books: BookListItem[] = await res.json();
          if (Array.isArray(books)) {
            found = books.find((b) => b.slug === slug);
          }
        }
      } catch {
        // Offline — fall through to IndexedDB snapshot
      }

      // 2. Fallback to IndexedDB catalog snapshot
      if (!found) {
        const snap = await getOfflineLibrarySnapshot();
        found = snap?.books?.find((b) => b.slug === slug);
      }

      if (cancelled) return;

      // 3. Always surface the in-progress book even if metadata isn't cached yet
      setBook({
        slug,
        title: found?.title || humanizeSlug(slug),
        author: found?.author || '',
        coverFrom: found?.coverFrom || '#b8956a',
        coverTo: found?.coverTo || '#6d523a',
        coverAccent: found?.coverAccent || '#f4d35e',
        coverImage: found ? found.coverImageUrl || found.coverImage || null : null,
        percent: progress.percent,
        lastReadAt,
      });
      setLoading(false);
    }

    const onUpdate = () => {
      if (!cancelled) void load();
    };

    void load();
    window.addEventListener('bookzi:reconnected', onUpdate);
    window.addEventListener('storage', onUpdate);

    return () => {
      cancelled = true;
      window.removeEventListener('bookzi:reconnected', onUpdate);
      window.removeEventListener('storage', onUpdate);
    };
  }, []);

  return { book, loading };
}
