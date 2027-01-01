'use client';

/**
 * src/components/pwa/register-sw.tsx
 * ---------------------------------------------------------------
 * Registers the service worker (`/sw.js`) on the client for ALL
 * browsers (desktop & mobile, even without installing as a PWA).
 *
 * Smart performance strategy (low-end phones & slow networks):
 *   • NEVER bursts 40+ background fetches on initial page load.
 *   • Skips proactive cache warming on saveData, slow-2g/2g/3g,
 *     low-memory (<= 2 GB), or low-core (<= 2 CPU) devices — those
 *     devices still cache every page/book they actually visit via SW.
 *   • On fast connections, waits until 15s idle after `load` and
 *     warms core public JSON APIs + key pages in tiny low-priority
 *     batches so initial LCP, TBT, and bandwidth stay 100% untouched.
 * ---------------------------------------------------------------
 */

import { useEffect } from 'react';
import { initPwaInstallCapture } from '@/lib/pwa-install';

const CORE_ROUTES = ['/library', '/library/genres', '/authors', '/quotes', '/vocabulary'];

const CORE_PUBLIC_APIS = ['/api/books', '/api/genres', '/api/authors', '/api/quotes'];

function isConstrainedDeviceOrNetwork(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    hardwareConcurrency?: number;
    connection?: { saveData?: boolean; effectiveType?: string };
  };
  if (nav.connection?.saveData) return true;
  if (['slow-2g', '2g', '3g'].includes(nav.connection?.effectiveType ?? '')) return true;
  if (typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 2) return true;
  if (typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency <= 2) return true;
  return false;
}

function lowPriorityFetch(url: string): Promise<Response> {
  return fetch(url, {
    credentials: 'same-origin',
    priority: 'low',
  } as RequestInit);
}

async function runGentleWarming(isCancelled: () => boolean) {
  if (!navigator.onLine || isConstrainedDeviceOrNetwork() || isCancelled()) return;

  const targets = [...CORE_PUBLIC_APIS, ...CORE_ROUTES];
  for (let i = 0; i < targets.length; i += 2) {
    if (!navigator.onLine || isCancelled()) return;
    const batch = targets.slice(i, i + 2);
    await Promise.allSettled(batch.map((url) => lowPriorityFetch(url)));
    await new Promise((r) => setTimeout(r, 800));
  }
}

export function RegisterSW() {
  useEffect(() => {
    initPwaInstallCapture();
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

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
    let cancelled = false;
    let warmTimer: ReturnType<typeof setTimeout> | undefined;
    const hadController = Boolean(navigator.serviceWorker.controller);
    let reloadedForUpdate = false;

    const onControllerChange = () => {
      // Only reload tabs that were already controlled by an older SW version
      // (never reload on a user's very first visit/install).
      if (!hadController || reloadedForUpdate || cancelled) return;
      reloadedForUpdate = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);

    const scheduleWarming = () => {
      if (cancelled || isConstrainedDeviceOrNetwork()) return;
      if (warmTimer) clearTimeout(warmTimer);
      warmTimer = setTimeout(() => {
        if (cancelled) return;
        const start = () => {
          void runGentleWarming(() => cancelled);
        };
        if ('requestIdleCallback' in window) {
          window.requestIdleCallback(start, { timeout: 10000 });
        } else {
          start();
        }
      }, 15000);
    };

    const register = () => {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .then((reg) => {
          swReg = reg;
          scheduleWarming();
        })
        .catch((err) => {
          console.warn('[SW] registration failed:', err);
        });
    };

    const onOnline = () => {
      if (swReg) {
        void swReg.update().catch(() => {});
      }
      scheduleWarming();
    };

    // Register immediately so the browser fires `beforeinstallprompt` as early
    // as possible (even before slow images finish loading), letting the very
    // first click on «دانلود برنامه» trigger the native PWA install prompt.
    register();
    window.addEventListener('online', onOnline);

    return () => {
      cancelled = true;
      if (warmTimer) clearTimeout(warmTimer);
      window.removeEventListener('online', onOnline);
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
    };
  }, []);

  return null;
}
