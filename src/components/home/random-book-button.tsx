'use client';

import { Button } from '@/components/ui/button';
import { getOfflineLibrarySnapshot } from '@/lib/offline-cache';
import { navigateOfflineSafe } from '@/lib/offline-nav';
import { Dices } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

/** Module-level slug cache so repeat taps are instantaneous (0ms network cost). */
let cachedSlugs: { slugs: string[]; ts: number } | null = null;
const CACHE_TTL_MS = 5 * 60 * 1000;

function extractSlugs(payload: unknown): string[] {
  const list = Array.isArray(payload)
    ? payload
    : payload &&
        typeof payload === 'object' &&
        Array.isArray((payload as { books?: unknown }).books)
      ? (payload as { books: unknown[] }).books
      : payload &&
          typeof payload === 'object' &&
          Array.isArray((payload as { itemListElement?: unknown }).itemListElement)
        ? (
            payload as { itemListElement: Array<{ url?: string; item?: { url?: string } }> }
          ).itemListElement.map((el) => {
            const url = el?.item?.url || el?.url || '';
            const m = /\/books\/([^/?#]+)/.exec(url);
            return m ? { slug: m[1] } : null;
          })
        : [];

  return list
    .map((b) =>
      b && typeof b === 'object' && typeof (b as { slug?: unknown }).slug === 'string'
        ? (b as { slug: string }).slug.trim()
        : '',
    )
    .filter(Boolean);
}

async function resolveAvailableSlugs(): Promise<string[]> {
  if (cachedSlugs && cachedSlugs.slugs.length > 0 && Date.now() - cachedSlugs.ts < CACHE_TTL_MS) {
    return cachedSlugs.slugs;
  }

  // 1. Live /api/books (accepts array OR { books: [...] })
  try {
    const res = await fetch('/api/books?limit=100');
    if (res.ok) {
      const slugs = extractSlugs(await res.json());
      if (slugs.length > 0) {
        cachedSlugs = { slugs, ts: Date.now() };
        return slugs;
      }
    }
  } catch {
    // Fall through to offline / static bookshelf
  }

  // 2. IndexedDB offline catalog snapshot (instant on offline/reloaded sessions)
  try {
    const snap = await getOfflineLibrarySnapshot();
    if (snap?.books?.length) {
      const slugs = snap.books.map((b) => b.slug).filter(Boolean);
      if (slugs.length > 0) {
        cachedSlugs = { slugs, ts: Date.now() };
        return slugs;
      }
    }
  } catch {
    // Ignore IDB errors
  }

  // 3. Static bookshelf.json feed fallback
  try {
    const res = await fetch('/api/bookshelf.json');
    if (res.ok) {
      const slugs = extractSlugs(await res.json());
      if (slugs.length > 0) {
        cachedSlugs = { slugs, ts: Date.now() };
        return slugs;
      }
    }
  } catch {
    // Ignore
  }

  return [];
}

function pickDifferentSlug(slugs: string[]): string {
  if (slugs.length === 1) return slugs[0];
  let last = '';
  try {
    last = sessionStorage.getItem('bz:last-random-slug') || '';
  } catch {}
  const pool = last && slugs.length > 1 ? slugs.filter((s) => s !== last) : slugs;
  const chosen = pool[Math.floor(Math.random() * pool.length)] || slugs[0];
  try {
    sessionStorage.setItem('bz:last-random-slug', chosen);
  } catch {}
  return chosen;
}

/**
 * Resolve the route for a random readable book. Works online (live API) and
 * offline (IndexedDB snapshot / cached static feed). Never throws.
 */
export async function resolveRandomBookPath(): Promise<string> {
  try {
    const slugs = await resolveAvailableSlugs();
    if (slugs.length === 0) return '/library';
    return `/books/read/${pickDifferentSlug(slugs)}`;
  } catch {
    return '/library';
  }
}

/**
 * RandomBookButton — picks a real random book from the live API, IndexedDB
 * offline snapshot, or static bookshelf feed, caches slugs in memory for
 * instant repeat taps, avoids repeating the same book back-to-back, and
 * navigates straight into `/books/read/[slug]`.
 */
export function RandomBookButton({
  className,
  size = 'default',
}: {
  className?: string;
  size?: 'default' | 'sm' | 'lg' | 'xl';
} = {}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  async function pickRandom() {
    if (loading) return;
    setLoading(true);
    try {
      const path = await resolveRandomBookPath();
      if (!aliveRef.current) return;
      navigateOfflineSafe(router, path);
    } catch {
      if (aliveRef.current) navigateOfflineSafe(router, '/library');
    } finally {
      if (aliveRef.current) setLoading(false);
    }
  }

  return (
    <Button
      type="button"
      size={size}
      variant="outline"
      className={className || 'w-full text-sm sm:text-base sm:w-auto'}
      onClick={pickRandom}
      disabled={loading}
      aria-label="کتاب تصادفی — مستقیم وارد ریدر شوید"
    >
      <Dices
        aria-hidden="true"
        className={loading ? 'h-4 w-4 sm:h-5 sm:w-5 animate-spin' : 'h-4 w-4 sm:h-5 sm:w-5'}
      />
      {loading ? 'در حال انتخاب…' : 'کتاب تصادفی'}
    </Button>
  );
}
