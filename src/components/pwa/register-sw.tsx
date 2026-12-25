'use client';

/**
 * src/components/pwa/register-sw.tsx
 * ---------------------------------------------------------------
 * Registers the service worker (`/sw.js`) on the client for ALL
 * browsers (desktop & mobile, even without installing as a PWA).
 *
 * Also:
 *   • Warms ALL core routes, public APIs, book details, book covers,
 *     author profiles, and blog posts in gentle idle batches so the
 *     entire site works offline after a single visit.
 *   • Respects `saveData` / slow 2G connections.
 *   • On reconnect (`online`), silently checks for SW updates and
 *     re-warms core caches WITHOUT forcing a hard reload.
 * ---------------------------------------------------------------
 */

import { useEffect } from 'react';

const CORE_ROUTES = [
  '/',
  '/library',
  '/library/genres',
  '/authors',
  '/blog',
  '/quotes',
  '/vocabulary',
  '/collections',
  '/dashboard',
  '/stats',
  '/leaderboard',
  '/achievements',
  '/goals',
  '/search',
  '/about',
  '/help',
];

const CORE_PUBLIC_APIS = [
  '/api/books',
  '/api/genres',
  '/api/authors',
  '/api/blog',
  '/api/quotes',
  '/api/challenges',
];

function isConstrainedConnection(): boolean {
  if (typeof navigator === 'undefined') return false;
  const connection = (
    navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    }
  ).connection;
  return Boolean(
    connection?.saveData || ['slow-2g', '2g'].includes(connection?.effectiveType ?? ''),
  );
}

async function warmDynamicDetails() {
  if (!navigator.onLine || isConstrainedConnection()) return;

  const urlsToWarm: string[] = [];

  try {
    const booksRes = await fetch('/api/books', { credentials: 'same-origin' });
    if (booksRes.ok) {
      const books = (await booksRes.json().catch(() => null)) as Array<{
        slug?: string;
        coverImageUrl?: string;
      }> | null;
      if (Array.isArray(books)) {
        for (const b of books.slice(0, 20)) {
          if (!b?.slug) continue;
          urlsToWarm.push(`/books/${encodeURIComponent(b.slug)}`);
          urlsToWarm.push(`/api/books/${encodeURIComponent(b.slug)}/cover`);
          if (b.coverImageUrl && b.coverImageUrl.startsWith('/')) {
            urlsToWarm.push(b.coverImageUrl);
          }
        }
      }
    }
  } catch {}

  try {
    const authorsRes = await fetch('/api/authors', { credentials: 'same-origin' });
    if (authorsRes.ok) {
      const authors = (await authorsRes.json().catch(() => null)) as
        | Array<{ slug?: string; photoUrl?: string }>
        | { authors?: Array<{ slug?: string; photoUrl?: string }> }
        | null;
      const list = Array.isArray(authors) ? authors : (authors?.authors ?? []);
      for (const a of list.slice(0, 20)) {
        if (!a?.slug) continue;
        urlsToWarm.push(`/authors/${encodeURIComponent(a.slug)}`);
        if (a.photoUrl && a.photoUrl.startsWith('/')) {
          urlsToWarm.push(a.photoUrl);
        }
      }
    }
  } catch {}

  try {
    const blogRes = await fetch('/api/blog?page=1', { credentials: 'same-origin' });
    if (blogRes.ok) {
      const blog = (await blogRes.json().catch(() => null)) as {
        posts?: Array<{ slug?: string; coverUrl?: string }>;
      } | null;
      for (const p of (blog?.posts ?? []).slice(0, 12)) {
        if (!p?.slug) continue;
        urlsToWarm.push(`/blog/${encodeURIComponent(p.slug)}`);
        if (p.coverUrl && p.coverUrl.startsWith('/')) {
          urlsToWarm.push(p.coverUrl);
        }
      }
    }
  } catch {}

  // Gentle sequential batches so we never saturate user bandwidth or server
  const uniqueUrls = Array.from(new Set(urlsToWarm));
  for (let i = 0; i < uniqueUrls.length; i += 4) {
    if (!navigator.onLine) break;
    const batch = uniqueUrls.slice(i, i + 4);
    await Promise.allSettled(batch.map((url) => fetch(url, { credentials: 'same-origin' })));
    await new Promise((r) => setTimeout(r, 250));
  }
}

function warmCoreCaches() {
  if (typeof window === 'undefined' || !navigator.onLine || isConstrainedConnection()) return;
  const run = () => {
    for (const route of CORE_ROUTES) {
      void fetch(route, { credentials: 'same-origin' }).catch(() => {});
    }
    for (const api of CORE_PUBLIC_APIS) {
      void fetch(api, { credentials: 'same-origin' }).catch(() => {});
    }
    void warmDynamicDetails();
  };
  if ('requestIdleCallback' in window) {
    window.requestIdleCallback(run, { timeout: 6000 });
  } else {
    setTimeout(run, 2500);
  }
}

export function RegisterSW() {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!('serviceWorker' in navigator)) return;

    if (process.env.NODE_ENV !== 'production') {
      void navigator.serviceWorker
        .getRegistrations()
        .then((registrations) => {
          for (const registration of registrations) {
            if (registration.active?.scriptURL === new URL('/sw.js', location.origin).href) {
              void registration.unregister();
            }
          }
        })
        .catch(() => {});
      return;
    }

    let swReg: ServiceWorkerRegistration | null = null;

    const register = () => {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .then((reg) => {
          swReg = reg;
          // eslint-disable-next-line no-console
          console.log('[SW] registered with scope:', reg.scope);
          warmCoreCaches();
        })
        .catch((err) => {
          console.warn('[SW] registration failed:', err);
        });
    };

    const onOnline = () => {
      if (swReg) {
        void swReg.update().catch(() => {});
      }
      warmCoreCaches();
    };

    if (document.readyState === 'complete') {
      register();
    } else {
      window.addEventListener('load', register);
    }
    window.addEventListener('online', onOnline);

    return () => {
      window.removeEventListener('load', register);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  return null;
}
