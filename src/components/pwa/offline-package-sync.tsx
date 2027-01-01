'use client';

/**
 * src/components/pwa/offline-package-sync.tsx
 * ---------------------------------------------------------------------------
 * Invisible background coordinator mounted once per app session:
 *
 *   • Silently delta-updates the downloaded offline package on idle, on
 *     reconnect, when the tab becomes visible, and periodically.
 *   • Reconciles all offline user data (collections, goals, history, reading
 *     progress, vocabulary, highlights, queued XP) with the server when the
 *     connection returns — push local then merge server.
 *   • Refreshes active TanStack queries + RSC data without reloading or
 *     wiping any UI state, and dispatches `bookzi:package-updated` so local
 *     stores can re-read newly synced content.
 *   • Forces hard navigations for same-origin links while offline so cached
 *     HTML shells are served by the service worker instead of failing RSC
 *     prefetches.
 *   • Checks for a newer service worker version on reconnect (no reload).
 *
 * Zero toasts, zero user-facing errors: any failure is swallowed and retried
 * on the next sync opportunity.
 */

import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { getQueryClient } from '@/components/providers/query-provider';
import { syncOfflinePackage } from '@/lib/offline-package';
import { reconcileOfflineData } from '@/lib/offline-reconcile';

const PERIODIC_SYNC_MS = 5 * 60 * 1000;
const SW_UPDATE_INTERVAL_MS = 30 * 60 * 1000;

function scheduleIdle(task: () => void, timeout = 3500): () => void {
  let cancelled = false;
  let idleId: number | undefined;

  const run = () => {
    if (cancelled) return;
    task();
  };

  const timer = setTimeout(() => {
    if (cancelled) return;
    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      idleId = window.requestIdleCallback(run, { timeout });
    } else {
      run();
    }
  }, 1200);

  return () => {
    cancelled = true;
    if (timer) clearTimeout(timer);
    if (idleId !== undefined && typeof window !== 'undefined' && 'cancelIdleCallback' in window) {
      window.cancelIdleCallback(idleId);
    }
  };
}

export function OfflinePackageSync() {
  const router = useRouter();
  const routerRef = useRef(router);

  useEffect(() => {
    routerRef.current = router;
  }, [router]);

  // ── Background package delta-sync + data reconciliation ───────────────────
  useEffect(() => {
    let cancelled = false;
    let running = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    const refreshUi = () => {
      if (cancelled) return;
      try {
        const qc = getQueryClient();
        void qc.invalidateQueries();
      } catch {
        // QueryClient may not be mounted yet (rare) — safe to ignore.
      }
      try {
        routerRef.current.refresh();
      } catch {
        // ignore
      }
    };

    const runSync = async (opts: {
      checkPackage?: boolean;
      minPackageIntervalMs?: number;
      reconcileForce?: boolean;
    }) => {
      if (cancelled || running) return;
      if (typeof navigator === 'undefined' || !navigator.onLine) return;
      running = true;
      try {
        let packageUpdated = false;
        if (opts.checkPackage !== false) {
          try {
            const result = await syncOfflinePackage({
              silent: true,
              force: false,
              minIntervalMs: opts.minPackageIntervalMs ?? 60_000,
            });
            if (result.updated || (result.downloadedBooks ?? 0) > 0) {
              packageUpdated = true;
            }
          } catch {
            // silent — retried later
          }
        }

        let dataChanged = false;
        try {
          const reconciled = await reconcileOfflineData({
            force: Boolean(opts.reconcileForce),
          });
          dataChanged = reconciled.changed;
        } catch {
          // silent
        }

        if (packageUpdated) {
          try {
            window.dispatchEvent(new CustomEvent('bookzi:package-updated'));
          } catch {
            // ignore
          }
        }

        if ((packageUpdated || dataChanged) && !cancelled) {
          refreshUi();
        }
      } finally {
        running = false;
      }
    };

    const nudgeServiceWorker = () => {
      if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
      void navigator.serviceWorker
        .getRegistration()
        .then((reg) => reg?.update())
        .catch(() => {});
    };

    const scheduleReconnectRun = () => {
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = setTimeout(() => {
        retryTimer = undefined;
        if (cancelled) return;
        nudgeServiceWorker();
        void runSync({
          checkPackage: true,
          minPackageIntervalMs: 0,
          reconcileForce: true,
        });
      }, 250);
    };

    const onOnline = () => scheduleReconnectRun();
    const onReconnected = () => scheduleReconnectRun();
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      void runSync({
        checkPackage: true,
        minPackageIntervalMs: 60_000,
        reconcileForce: false,
      });
    };

    // When the user opens a new book, starts reading, favorites a book, or
    // updates a collection, quietly pull the book's full content into the
    // offline package (debounced).
    let wantedTimer: ReturnType<typeof setTimeout> | undefined;
    const onBookActivity = () => {
      if (wantedTimer) clearTimeout(wantedTimer);
      wantedTimer = setTimeout(() => {
        wantedTimer = undefined;
        if (cancelled || document.visibilityState !== 'visible') return;
        void runSync({
          checkPackage: true,
          minPackageIntervalMs: 0,
          reconcileForce: false,
        });
      }, 3500);
    };
    const onStorageChange = (event: Event) => {
      const key = (event as CustomEvent<{ key?: string }>).detail?.key;
      if (key === 'ky_favorites' || key === 'ky_collections') {
        onBookActivity();
      }
    };

    // Initial idle run on mount (online only).
    const cancelIdle =
      typeof navigator !== 'undefined' && navigator.onLine
        ? scheduleIdle(() => {
            void runSync({
              checkPackage: true,
              minPackageIntervalMs: 30_000,
              reconcileForce: true,
            });
          })
        : () => {};

    window.addEventListener('online', onOnline);
    window.addEventListener('bookzi:reconnected', onReconnected);
    window.addEventListener('bookzi:offline-book-wanted', onBookActivity);
    window.addEventListener('ky:progress-updated', onBookActivity);
    window.addEventListener('ky:storage', onStorageChange);
    document.addEventListener('visibilitychange', onVisible);

    const periodicTimer = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      void runSync({ checkPackage: true, minPackageIntervalMs: 60_000 });
    }, PERIODIC_SYNC_MS);

    const swTimer = setInterval(() => {
      if (typeof navigator !== 'undefined' && navigator.onLine) nudgeServiceWorker();
    }, SW_UPDATE_INTERVAL_MS);

    return () => {
      cancelled = true;
      cancelIdle();
      if (retryTimer) clearTimeout(retryTimer);
      if (wantedTimer) clearTimeout(wantedTimer);
      clearInterval(periodicTimer);
      clearInterval(swTimer);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('bookzi:reconnected', onReconnected);
      window.removeEventListener('bookzi:offline-book-wanted', onBookActivity);
      window.removeEventListener('ky:progress-updated', onBookActivity);
      window.removeEventListener('ky:storage', onStorageChange);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  // ── Offline hard-navigation link interceptor ──────────────────────────────
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented) return;
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.onLine) return;
      const target = event.target as Element | null;
      const anchor = target?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!anchor) return;
      if (anchor.target && anchor.target !== '_self') return;
      if (anchor.hasAttribute('download') || anchor.dataset.noHardNav === 'true') return;
      const rawHref = anchor.getAttribute('href') || '';
      if (
        !rawHref ||
        rawHref.startsWith('#') ||
        rawHref.startsWith('mailto:') ||
        rawHref.startsWith('tel:') ||
        rawHref.startsWith('javascript:')
      ) {
        return;
      }
      let url: URL;
      try {
        url = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) return;
      if (
        url.pathname.startsWith('/api') ||
        url.pathname.startsWith('/admin') ||
        url.pathname.startsWith('/_next')
      ) {
        return;
      }
      // Same exact page — let the browser default (hash/no-op) handle it.
      if (
        url.pathname === window.location.pathname &&
        url.search === window.location.search &&
        url.hash
      ) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      window.location.assign(`${url.pathname}${url.search}${url.hash}`);
    };

    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);

  return null;
}
