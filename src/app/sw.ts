/// <reference lib="webworker" />
/**
 * Service worker — offline-first for Bookzi.
 *
 * Strategy matrix (all cache names are STABLE across builds so previously
 * cached pages/books keep working after a deploy):
 *
 *   • Navigations (HTML)          NetworkFirst(3s) → bookzi-nav
 *     Every visited page is replayable offline; when nothing is cached the
 *     precached home page (app shell) is served instead.
 *   • RSC payloads (SPA nav)      NetworkFirst(3s) → bookzi-rsc
 *     Client-side <Link> navigation works offline for visited/prefetched
 *     routes instead of dying with a router error.
 *   • /api/books/<slug>/pages     StaleWhileRevalidate → bookzi-book-content (90d)
 *     The offline-reading workhorse — filled by the prefetcher/download flow.
 *   • Public catalog /api GETs    StaleWhileRevalidate → bookzi-public-api (7d)
 *     Only explicitly allowlisted public content routes (/api/books, /api/authors,
 *     /api/genres, /api/quotes, /api/blog, /api/reviews, /api/recommendations).
 *     Private user, sync, auth, health, and admin APIs are NEVER cached.
 *   • Static assets               CacheFirst → bookzi-static (dev: NetworkFirst)
 *   • Dictionary (POST)           StaleWhileRevalidate → bookzi-dictionary
 *   • OG images                   StaleWhileRevalidate → bookzi-og
 *
 * Account mutations (POST/PUT/PATCH/DELETE) bypass caching entirely and are
 * never replayed in the background — they simply fail offline and the app
 * re-syncs through normal usage when connectivity returns.
 */

import {
  BackgroundSyncQueueStore,
  CacheFirst,
  ExpirationPlugin,
  NetworkFirst,
  Serwist,
  StaleWhileRevalidate,
  type PrecacheEntry,
} from 'serwist';

const isDev =
  typeof self !== 'undefined' &&
  (self.location.hostname === 'localhost' || self.location.hostname === '127.0.0.1');

// The precache manifest is injected by @serwist/next at build time (the
// placeholder below is replaced with the actual asset list). It's not a
// real global at type-check time, so we declare it locally.
declare const __BUILD_REVISION__: string;

declare const self: ServiceWorkerGlobalScope & {
  __SW_MANIFEST?: (PrecacheEntry | string)[];
};

// ---------------------------------------------------------------------------
// Precache — build-injected assets + the hard-coded "must-work-offline" app
// shell. Precaching `/` guarantees the offline fallback always has the real
// app to serve, never an interstitial.
// ---------------------------------------------------------------------------
const HARDCODED_PRECACHE: PrecacheEntry[] = [
  // The app shell: when a navigation can't be served from the network or
  // runtime caches, we serve the real home page — the user keeps using the
  // app offline; there is no separate "offline" interstitial page.
  { url: '/', revision: __BUILD_REVISION__ },
  { url: '/manifest.json', revision: __BUILD_REVISION__ },
  { url: '/icons/brand-icon.webp', revision: __BUILD_REVISION__ },
  { url: '/icons/icon-192.png', revision: __BUILD_REVISION__ },
  { url: '/icons/icon-512.png', revision: __BUILD_REVISION__ },
];

// ---------------------------------------------------------------------------
// Runtime caching — see file header for the strategy matrix.
// ---------------------------------------------------------------------------
const STATIC_ASSETS_MATCHER = ({ url, request }: { url: URL; request: Request }) => {
  // Next.js fingerprinted build assets — immutable URLs, safe to cache
  // essentially forever (with a generous cap to prevent eviction).
  if (url.origin !== self.location.origin) return false;
  if (url.pathname.startsWith('/_next/static/')) return true;
  // PWA icons, favicons, apple-touch-icon — versioned by `revision` in
  // the precache; runtime cache is just a fast path.
  if (url.pathname.startsWith('/icons/')) return true;
  // next/font self-hosted fonts (woff2) are served from /_next/static/media
  // and would already match above; the destination check catches any
  // edge-case fonts loaded from elsewhere.
  if (request.destination === 'font') return true;
  return false;
};

const IMAGES_MATCHER = ({ url, request }: { url: URL; request: Request }) => {
  if (url.origin !== self.location.origin) return false;
  if (request.destination === 'image') return true;
  if (url.pathname.startsWith('/_next/image')) return true;
  if (url.pathname.startsWith('/uploads/')) return true;
  if (/^\/api\/books\/[^/]+\/cover/.test(url.pathname)) return true;
  return false;
};

const BOOK_CONTENT_MATCHER = ({ url }: { url: URL }) =>
  // `/api/books/<slug>/pages?from=...&to=...` — chunked reader content.
  // Caching this is what makes a previously-opened book readable offline.
  /^\/api\/books\/[^/]+\/pages/.test(url.pathname);

const DICTIONARY_MATCHER = ({ url }: { url: URL }) =>
  url.pathname === '/api/dictionary' &&
  url.searchParams.get('stream') !== '1' &&
  url.searchParams.get('fast') !== '1';

const TTS_AUDIO_MATCHER = ({ url, request }: { url: URL; request: Request }) =>
  url.origin === self.location.origin && url.pathname === '/api/tts' && request.method === 'GET';

const OG_IMAGE_MATCHER = ({ url }: { url: URL }) => url.pathname.startsWith('/api/og/');

const READER_PAGE_MATCHER = ({ url }: { url: URL }) =>
  url.origin === self.location.origin && url.pathname.startsWith('/books/read/');

const BYPASS_SW_PREFIXES = [
  '/admin',
  '/api/admin',
  '/api/auth',
  '/api/health',
  '/api/sync',
];

const isBypassedPath = (pathname: string): boolean =>
  BYPASS_SW_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));

/**
 * RSC flight-payload requests (App Router client navigation and <Link>
 * prefetch). Both carry the `RSC: 1` header; navigations never do. URLs are
 * distinguished by Next's `?_rsc=` parameter, so plain URL cache keys are
 * already per-route.
 */
const RSC_MATCHER = ({ url, request }: { url: URL; request: Request }) =>
  url.origin === self.location.origin &&
  request.method === 'GET' &&
  request.headers.get('RSC') === '1' &&
  !isBypassedPath(url.pathname);

/**
 * Explicit allowlist of public, non-personalized catalog/content GET APIs.
 * Private user routes (/api/sync/*, /api/vocabulary, /api/stats, /api/reading/*,
 * /api/collections/*, /api/goals/*, /api/notifications, /api/admin/*, /api/auth/*)
 * must never be cached in Cache Storage to prevent stale mutations and cross-account
 * leaks on shared devices.
 */
const PUBLIC_API_PREFIXES = [
  '/api/books',
  '/api/authors',
  '/api/genres',
  '/api/quotes',
  '/api/blog',
  '/api/reviews',
  '/api/recommendations',
  '/api/challenges',
];

const PUBLIC_API_MATCHER = ({ url }: { url: URL }) => {
  if (url.origin !== self.location.origin) return false;
  if (url.pathname.endsWith('/download')) return false;
  return PUBLIC_API_PREFIXES.some(
    (prefix) => url.pathname === prefix || url.pathname.startsWith(`${prefix}/`),
  );
};

/**
 * Build a synthetic GET cache key for POST /api/dictionary BEFORE `fetch()`
 * consumes the request body (avoids `Request body is already used` errors
 * during Workbox/Serwist `cachePut` cloning).
 */
async function buildDictionaryCacheRequest(request: Request): Promise<Request | null> {
  if (request.method !== 'POST') return null;
  try {
    const cloned = request.clone();
    const body = (await cloned.json().catch(() => null)) as {
      word?: unknown;
      context?: unknown;
    } | null;
    const word = body && typeof body.word === 'string' ? body.word.trim().toLowerCase() : '';
    if (!word) return null;
    const ctx =
      body && typeof body.context === 'string'
        ? body.context.replace(/\s+/g, ' ').trim().slice(0, 280).toLowerCase()
        : '';
    const keyUrl = `/api/dictionary?w=${encodeURIComponent(word)}&c=${encodeURIComponent(ctx)}`;
    return new Request(keyUrl, { method: 'GET' });
  } catch {
    return null;
  }
}

async function handleDictionaryPost(
  request: Request,
  event: ExtendableEvent,
): Promise<Response> {
  // Clone & derive cache key BEFORE fetching so the POST body is never reused.
  const cacheKeyReq = await buildDictionaryCacheRequest(request);
  const fetchReq = request.clone();

  if (!cacheKeyReq) {
    return fetch(fetchReq);
  }

  const cache = await caches.open('bookzi-dictionary-v2');
  const cached = await cache.match(cacheKeyReq);

  const networkPromise = fetch(fetchReq)
    .then(async (res) => {
      if (res.ok && res.status === 200) {
        try {
          await cache.put(cacheKeyReq, res.clone());
        } catch {
          // Best-effort offline cache write
        }
      }
      return res;
    })
    .catch((err) => {
      if (cached) return cached;
      throw err;
    });

  if (cached) {
    event.waitUntil(networkPromise.then(() => undefined).catch(() => undefined));
    return cached;
  }

  return networkPromise;
}

// Retire the background-sync queue (mutations are never replayed) and delete
// caches from retired strategies: pre-stable-name caches and the per-build
// `bookzi-reader-<revision>` caches, which stranded every offline book after
// each deploy.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const queue = new BackgroundSyncQueueStore('bookzi-sync-queue');
      for (const entry of await queue.getAll()) await queue.deleteEntry(entry.id);
      const legacyExact = ['bookzi-pages', 'bookzi-fresh-api', 'bookzi-api', 'ketab-pages', 'bookzi-dictionary'];
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => legacyExact.includes(name) || /^bookzi-reader-/.test(name))
          .map((name) => caches.delete(name)),
      );
      // Evict any previously cached /admin HTML or RSC entries so updated admin
      // views always load fresh from the server.
      for (const cacheName of ['bookzi-nav', 'bookzi-rsc']) {
        if (!names.includes(cacheName)) continue;
        const cache = await caches.open(cacheName);
        const keys = await cache.keys();
        await Promise.all(
          keys
            .filter((req) => {
              try {
                return isBypassedPath(new URL(req.url).pathname);
              } catch {
                return false;
              }
            })
            .map((req) => cache.delete(req)),
        );
      }
    })(),
  );
});

const serwist = new Serwist({
  precacheEntries: [...(self.__SW_MANIFEST || []), ...HARDCODED_PRECACHE],
  skipWaiting: true,
  clientsClaim: true,
  // Navigation preload makes the first navigation snappy: the browser
  // starts the network request in parallel with SW boot, so we don't pay
  // the SW startup cost on the critical path.
  navigationPreload: true,
  disableDevLogs: true,
  runtimeCaching: [
    // ─── CacheFirst: immutable static assets (NetworkFirst in development to avoid stale dev content) ───
    {
      matcher: STATIC_ASSETS_MATCHER,
      handler: isDev
        ? new NetworkFirst({
            cacheName: 'bookzi-static',
            networkTimeoutSeconds: 3,
            plugins: [
              new ExpirationPlugin({
                maxEntries: 200,
                maxAgeSeconds: 60 * 60 * 24 * 180, // 180 days
              }),
            ],
          })
        : new CacheFirst({
            cacheName: 'bookzi-static',
            plugins: [
              new ExpirationPlugin({
                maxEntries: 200,
                maxAgeSeconds: 60 * 60 * 24 * 180, // 180 days
              }),
            ],
          }),
    },
    // ─── CacheFirst: dedicated image cache (covers, author photos, blog) ─
    // Kept separate from `bookzi-static` so images never evict JS/CSS bundles.
    {
      matcher: IMAGES_MATCHER,
      method: 'GET',
      handler: new CacheFirst({
        cacheName: 'bookzi-images',
        plugins: [
          new ExpirationPlugin({
            maxEntries: 500,
            maxAgeSeconds: 60 * 60 * 24 * 180, // 180 days
          }),
        ],
      }),
    },
    // ─── StaleWhileRevalidate: book content (offline reading) ───────────
    {
      matcher: BOOK_CONTENT_MATCHER,
      method: 'GET',
      handler: new StaleWhileRevalidate({
        cacheName: 'bookzi-book-content',
        plugins: [
          new ExpirationPlugin({
            maxEntries: 500,
            maxAgeSeconds: 60 * 60 * 24 * 180, // 180 days
          }),
        ],
      }),
    },
    // ─── StaleWhileRevalidate: dictionary (POST with pre-fetch GET key) ─
    {
      matcher: DICTIONARY_MATCHER,
      method: 'POST',
      handler: ({ request, event }) => handleDictionaryPost(request, event),
    },
    // ─── CacheFirst: offline TTS audio clips & word pronunciations ─────
    {
      matcher: TTS_AUDIO_MATCHER,
      method: 'GET',
      handler: new CacheFirst({
        cacheName: 'bookzi-tts-audio',
        plugins: [
          new ExpirationPlugin({
            maxEntries: 600,
            maxAgeSeconds: 60 * 60 * 24 * 180, // 180 days
          }),
        ],
      }),
    },
    // ─── StaleWhileRevalidate: OG images ────────────────────────────────
    {
      matcher: OG_IMAGE_MATCHER,
      method: 'GET',
      handler: new StaleWhileRevalidate({
        cacheName: 'bookzi-og',
        plugins: [
          new ExpirationPlugin({
            maxEntries: 200,
            maxAgeSeconds: 60 * 60 * 24 * 180, // 180 days
          }),
        ],
      }),
    },
    // ─── NetworkFirst: reader pages (HTML + the prefetcher's plain GET) ─
    // Stable cache name — this is what keeps downloaded books readable
    // across deploys (the old per-revision name stranded them).
    {
      matcher: READER_PAGE_MATCHER,
      method: 'GET',
      handler: new NetworkFirst({
        cacheName: 'bookzi-nav',
        networkTimeoutSeconds: 2,
        plugins: [
          new ExpirationPlugin({
            maxEntries: 250,
            maxAgeSeconds: 60 * 60 * 24 * 180, // 180 days
          }),
        ],
      }),
    },
    // ─── NetworkFirst: RSC payloads (offline client-side navigation) ────
    {
      matcher: RSC_MATCHER,
      method: 'GET',
      handler: new NetworkFirst({
        cacheName: 'bookzi-rsc',
        networkTimeoutSeconds: 2,
        plugins: [
          new ExpirationPlugin({
            maxEntries: 250,
            maxAgeSeconds: 60 * 60 * 24 * 180, // 180 days
          }),
        ],
      }),
    },
    // ─── StaleWhileRevalidate: public catalog/content GET APIs only ─────
    {
      matcher: PUBLIC_API_MATCHER,
      method: 'GET',
      handler: new StaleWhileRevalidate({
        cacheName: 'bookzi-public-api',
        plugins: [
          new ExpirationPlugin({
            maxEntries: 400,
            maxAgeSeconds: 60 * 60 * 24 * 180, // 180 days
          }),
        ],
      }),
    },
    // ─── NetworkFirst: all other HTML navigations ───────────────────────
    // Visited pages replay offline; when even that fails, the precached
    // app shell (home) is served by the fallback below instead of the
    // browser's "no internet" screen.
    {
      matcher: ({ url, request }) =>
        request.mode === 'navigate' && !isBypassedPath(url.pathname),
      handler: new NetworkFirst({
        cacheName: 'bookzi-nav',
        networkTimeoutSeconds: 2,
        plugins: [
          new ExpirationPlugin({
            maxEntries: 250,
            maxAgeSeconds: 60 * 60 * 24 * 180, // 180 days
          }),
        ],
      }),
    },
  ],
  // When a navigation fails entirely (offline + nothing cached), serve the
  // precached app shell (home page) so the user keeps using the app — cached
  // books and pages are reachable from there via the cached RSC payloads.
  // There is deliberately no separate "offline" page in this chain.
  fallbacks: {
    entries: [
      {
        url: '/',
        matcher: ({ request }) => {
          if (request.mode !== 'navigate') return false;
          try {
            return !isBypassedPath(new URL(request.url).pathname);
          } catch {
            return true;
          }
        },
      },
    ],
  },
});

serwist.addEventListeners();
