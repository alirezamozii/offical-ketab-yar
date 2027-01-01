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
 *   • Public catalog /api GETs    NetworkFirst(2s) → bookzi-public-api (180d)
 *     Only explicitly allowlisted public content routes (/api/books, /api/authors,
 *     /api/genres, /api/quotes, /api/blog, /api/reviews, /api/recommendations).
 *     Sync, auth, health, offline-manifest, and admin APIs are NEVER cached.
 *   • User dashboard GET APIs      NetworkFirst(2s) → bookzi-user-api
 *     Allowlisted read-only personal data (/api/xp, /api/achievements, /api/stats,
 *     /api/goals, /api/activity, /api/leaderboard, /api/vocabulary, /api/reading,
 *     /api/collections, /api/notifications, /api/settings) so dashboard, stats,
 *     achievements and vocabulary keep working offline. This cache is purged on
 *     sign-out (clearPrivateClientCaches) and never holds non-GET mutations.
 *   • Static assets               CacheFirst → bookzi-static (dev: NetworkFirst)
 *   • Images (same + cross-origin) CacheFirst → bookzi-images
 *   • Dictionary (POST)           StaleWhileRevalidate → bookzi-dictionary
 *   • OG images                   StaleWhileRevalidate → bookzi-og
 *   • Package prefetch requests   NetworkOnly + clean Cache Storage write
 *     (`X-Bookzi-Prefetch: 1` bypasses runtime handlers and stores a clean
 *     response, with `Vary` stripped, under the plain GET URL so offline hard
 *     navigations match. `X-Bookzi-Bypass-Cache: 1` is a pure network pass-through.)
 *
 * Account mutations (POST/PUT/PATCH/DELETE) bypass caching entirely and are
 * never replayed in the background — they simply fail offline and the app
 * re-syncs through appropriate sync endpoints when connectivity returns.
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

// The precache manifest + build revision are injected by scripts/build-sw.mjs
// at build time (esbuild `define`). They are not real globals at type-check
// time, so we declare them locally. Includes every `.next/static/**` file so
// cached route HTML works offline with all of its JS/CSS/font assets.
declare const __BUILD_REVISION__: string;
declare const __SW_MANIFEST__: (PrecacheEntry | string)[];

declare const self: ServiceWorkerGlobalScope;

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
  { url: '/highlights.css', revision: __BUILD_REVISION__ },
  { url: '/icons/brand-icon.webp', revision: __BUILD_REVISION__ },
  { url: '/icons/icon-192.png', revision: __BUILD_REVISION__ },
  { url: '/icons/icon-512.png', revision: __BUILD_REVISION__ },
  { url: '/icons/icon-maskable-512.png', revision: __BUILD_REVISION__ },
  { url: '/favicon-32.png', revision: __BUILD_REVISION__ },
  { url: '/apple-touch-icon.png', revision: __BUILD_REVISION__ },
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
  if (url.origin === self.location.origin) {
    if (request.destination === 'image') return true;
    if (url.pathname.startsWith('/_next/image')) return true;
    if (url.pathname.startsWith('/uploads/')) return true;
    if (url.pathname.startsWith('/covers/')) return true;
    return false;
  }
  // Cross-origin user avatars / remote covers (https only). Opaque no-cors
  // responses are cacheable and replayed offline.
  if (url.protocol !== 'https:') return false;
  if (request.destination === 'image') return true;
  return /\.(?:avif|webp|png|jpe?g|gif|svg)(?:$|[?#])/i.test(url.pathname);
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
  '/api/offline',
];

const PREFETCH_HEADER = 'X-Bookzi-Prefetch';
const BYPASS_CACHE_HEADER = 'X-Bookzi-Bypass-Cache';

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
 * Read-only personal GET APIs cached per-device for offline use. Kept in a
 * dedicated cache purged on sign-out so account data never leaks between users.
 * Must stay in sync with the client warm list in `src/lib/offline-package.ts`.
 */
const PRIVATE_API_PREFIXES = [
  '/api/xp',
  '/api/achievements',
  '/api/stats',
  '/api/goals',
  '/api/activity',
  '/api/leaderboard',
  '/api/vocabulary',
  '/api/reading',
  '/api/collections',
  '/api/notifications',
  '/api/settings',
];

const PRIVATE_API_MATCHER = ({ url, request }: { url: URL; request: Request }) => {
  if (url.origin !== self.location.origin) return false;
  if (request.method !== 'GET') return false;
  if (isBypassedPath(url.pathname)) return false;
  if (url.pathname.endsWith('/clear')) return false;
  return PRIVATE_API_PREFIXES.some(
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

/**
 * Session endpoint (`/api/auth/session`) — cached in the private user cache so
 * the signed-in UI survives an offline hard reload. Purged on sign-out with
 * the rest of `bookzi-user-api`. All other `/api/auth/*` routes stay bypassed.
 */
const SESSION_MATCHER = ({ url, request }: { url: URL; request: Request }) =>
  url.origin === self.location.origin &&
  request.method === 'GET' &&
  url.pathname === '/api/auth/session';

/**
 * Normalize navigation cache keys by dropping the query string + hash. Route
 * HTML shells (cached by the offline package or a previous visit) are
 * identical per pathname; without this, offline `/library?status=reading`
 * would miss the cached `/library` shell and drop to the home fallback.
 */
const IGNORE_SEARCH_KEY_PLUGIN = {
  cacheKeyWillBeUsed: async ({ request }: { request: Request }) => {
    try {
      const u = new URL(request.url);
      u.search = '';
      u.hash = '';
      return new Request(u.toString(), { method: 'GET' });
    } catch {
      return request;
    }
  },
};

const PACKAGE_FETCH_MATCHER = ({ url, request }: { url: URL; request: Request }) => {
  if (url.origin !== self.location.origin) return false;
  if (request.method !== 'GET') return false;
  if (isBypassedPath(url.pathname)) return false;
  return (
    request.headers.get(PREFETCH_HEADER) === '1' ||
    request.headers.get(BYPASS_CACHE_HEADER) === '1'
  );
};

/**
 * Package-manager fetch handler:
 *   • `X-Bookzi-Bypass-Cache: 1`  → pure network fetch (no runtime cache read/write).
 *   • `X-Bookzi-Prefetch: 1`      → network fetch, then store a clean copy (Vary
 *     stripped) in the stable runtime cache under the plain GET URL so offline
 *     hard navigations and API calls match it regardless of request headers.
 */
async function handlePackageFetch(request: Request): Promise<Response> {
  if (request.headers.get(BYPASS_CACHE_HEADER) === '1') {
    return fetch(request);
  }

  const response = await fetch(request);
  if (!response || !response.ok) return response;

  try {
    const accept = request.headers.get('Accept') || '';
    const url = new URL(request.url);
    const isHtml =
      accept.includes('text/html') ||
      (!url.pathname.startsWith('/api/') && !accept.includes('application/json'));
    const isPrivateApi =
      url.pathname.startsWith('/api/') &&
      PRIVATE_API_PREFIXES.some(
        (prefix) => url.pathname === prefix || url.pathname.startsWith(`${prefix}/`),
      );
    const cacheName = isHtml
      ? 'bookzi-nav'
      : isPrivateApi
        ? 'bookzi-user-api'
        : 'bookzi-public-api';
    const cache = await caches.open(cacheName);
    const keyUrl = new URL(url.toString());
    if (isHtml) {
      keyUrl.search = '';
      keyUrl.hash = '';
    }
    const key = new Request(keyUrl.toString(), { method: 'GET' });

    if (response.type === 'opaque') {
      await cache.put(key, response.clone());
    } else {
      const body = await response.clone().arrayBuffer();
      const headers = new Headers(response.headers);
      headers.delete('vary');
      headers.delete('content-length');
      headers.delete('content-encoding');
      await cache.put(
        key,
        new Response(body, {
          status: response.status,
          statusText: response.statusText,
          headers,
        }),
      );
    }
  } catch {
    // Cache Storage quota/unavailable — still return the network response.
  }

  return response;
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

// Deduplicate precache entries by URL so entries already present in the
// build-injected `__SW_MANIFEST__` (with their per-file content hash) never
// conflict with `HARDCODED_PRECACHE` (which uses `__BUILD_REVISION__`).
// A conflict throws `add-to-cache-list-conflicting-entries` and prevents the
// entire Service Worker from registering.
const injectedManifest: (PrecacheEntry | string)[] =
  typeof __SW_MANIFEST__ !== 'undefined' ? __SW_MANIFEST__ : [];
const injectedUrls = new Set(
  injectedManifest.map((entry) => (typeof entry === 'string' ? entry : entry.url)),
);
const mergedPrecacheEntries: (PrecacheEntry | string)[] = [
  ...injectedManifest,
  ...HARDCODED_PRECACHE.filter((entry) => !injectedUrls.has(entry.url)),
];

const serwist = new Serwist({
  precacheEntries: mergedPrecacheEntries,
  skipWaiting: true,
  clientsClaim: true,
  // Navigation preload makes the first navigation snappy: the browser
  // starts the network request in parallel with SW boot, so we don't pay
  // the SW startup cost on the critical path.
  navigationPreload: true,
  disableDevLogs: true,
  runtimeCaching: [
    // ─── Package manager pass-through / clean prefetch cache writer ──────
    {
      matcher: PACKAGE_FETCH_MATCHER,
      method: 'GET',
      handler: ({ request }) => handlePackageFetch(request),
    },
    // ─── CacheFirst: immutable static assets (JS/CSS/fonts) ─────────────
    // RegisterSW only registers /sw.js in production builds, where /_next/static/*
    // assets are content-hashed and safe to serve CacheFirst everywhere — including
    // localhost / 127.0.0.1 — eliminating offline stylesheet/chunk timeouts.
    {
      matcher: STATIC_ASSETS_MATCHER,
      handler: new CacheFirst({
        cacheName: 'bookzi-static',
        plugins: [
          new ExpirationPlugin({
            maxEntries: 400,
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
            maxEntries: 1500,
            maxAgeSeconds: 60 * 60 * 24 * 365, // 365 days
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
    // ─── NetworkFirst: signed-in session (offline hard reload) ──────────
    {
      matcher: SESSION_MATCHER,
      method: 'GET',
      handler: new NetworkFirst({
        cacheName: 'bookzi-user-api',
        networkTimeoutSeconds: 2,
        plugins: [
          IGNORE_SEARCH_KEY_PLUGIN,
          new ExpirationPlugin({
            maxEntries: 20,
            maxAgeSeconds: 60 * 60 * 24 * 30, // 30 days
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
          IGNORE_SEARCH_KEY_PLUGIN,
          new ExpirationPlugin({
            maxEntries: 1000,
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
            maxEntries: 1000,
            maxAgeSeconds: 60 * 60 * 24 * 180, // 180 days
          }),
        ],
      }),
    },
    // ─── NetworkFirst: public catalog/content GET APIs only ─────────────
    // Network-first keeps catalog data fresh while offline falls back to the
    // package-manager cached copy. Timeout keeps slow networks responsive.
    {
      matcher: PUBLIC_API_MATCHER,
      method: 'GET',
      handler: new NetworkFirst({
        cacheName: 'bookzi-public-api',
        networkTimeoutSeconds: 2,
        plugins: [
          new ExpirationPlugin({
            maxEntries: 400,
            maxAgeSeconds: 60 * 60 * 24 * 180, // 180 days
          }),
        ],
      }),
    },
    // ─── NetworkFirst: personal read-only GET APIs (offline dashboard) ──
    {
      matcher: PRIVATE_API_MATCHER,
      method: 'GET',
      handler: new NetworkFirst({
        cacheName: 'bookzi-user-api',
        networkTimeoutSeconds: 2,
        plugins: [
          new ExpirationPlugin({
            maxEntries: 150,
            maxAgeSeconds: 60 * 60 * 24 * 30, // 30 days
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
          IGNORE_SEARCH_KEY_PLUGIN,
          new ExpirationPlugin({
            maxEntries: 1000,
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

// ---------------------------------------------------------------------------
// Web Push + Notification Click handlers
// Ready for server-sent VAPID push notifications as well as local SW
// notifications shown when the user enables reminders in the installed PWA.
// ---------------------------------------------------------------------------
self.addEventListener('push', (event) => {
  if (!event.data) return;
  event.waitUntil(
    (async () => {
      let payload: {
        title?: string;
        body?: string;
        icon?: string;
        badge?: string;
        tag?: string;
        url?: string;
      } = {};
      try {
        payload = event.data!.json() as typeof payload;
      } catch {
        payload = { body: event.data!.text() };
      }
      const title = payload.title?.trim() || 'بوکزی';
      await self.registration.showNotification(title, {
        body: payload.body || '',
        icon: payload.icon || '/icons/icon-192.png',
        badge: payload.badge || '/icons/icon-192.png',
        tag: payload.tag || 'bookzi-notification',
        dir: 'rtl',
        lang: 'fa',
        data: { url: payload.url || '/dashboard' },
      });
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawUrl = (event.notification.data as { url?: unknown } | null)?.url;
  const targetUrl = typeof rawUrl === 'string' && rawUrl.startsWith('/') ? rawUrl : '/dashboard';
  event.waitUntil(
    (async () => {
      const windowClients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      for (const client of windowClients) {
        if ('focus' in client && client.url.startsWith(self.location.origin)) {
          await client.focus();
          if ('navigate' in client) {
            await client.navigate(targetUrl).catch(() => {});
          }
          return;
        }
      }
      await self.clients.openWindow(targetUrl);
    })(),
  );
});
