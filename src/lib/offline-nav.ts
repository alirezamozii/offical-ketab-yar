'use client';

/**
 * Offline-safe programmatic navigation.
 *
 * Next.js client navigation fetches an RSC payload which isn't available for
 * every route offline. While offline we force a real document navigation so
 * the service worker can serve the cached HTML shell (and query-string URLs
 * are normalized to their pathname cache key). Online we use the router as
 * usual — zero behaviour change.
 */

export interface OfflineNavRouter {
  push: (href: string) => void;
  replace: (href: string) => void;
}

function isOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function resolveSameOrigin(href: string): URL | null {
  if (typeof window === 'undefined') return null;
  try {
    const url = new URL(href, window.location.href);
    return url.origin === window.location.origin ? url : null;
  } catch {
    return null;
  }
}

function isHardNavigable(url: URL): boolean {
  return (
    !url.pathname.startsWith('/api') &&
    !url.pathname.startsWith('/admin') &&
    !url.pathname.startsWith('/_next')
  );
}

/** Force a hard navigation (used when offline or for full reloads). */
export function hardNavigate(href: string, opts?: { replace?: boolean }): void {
  if (typeof window === 'undefined') return;
  const url = resolveSameOrigin(href);
  if (!url) {
    if (opts?.replace) window.location.replace(href);
    else window.location.assign(href);
    return;
  }
  const target = `${url.pathname}${url.search}${url.hash}`;
  if (opts?.replace) window.location.replace(target);
  else window.location.assign(target);
}

export function navigateOfflineSafe(
  router: OfflineNavRouter,
  href: string,
  opts?: { replace?: boolean },
): void {
  if (isOffline()) {
    const url = resolveSameOrigin(href);
    if (url && isHardNavigable(url)) {
      hardNavigate(href, opts);
      return;
    }
  }
  if (opts?.replace) router.replace(href);
  else router.push(href);
}

/** Update the address bar without triggering any network/router fetch. */
export function replaceUrlLocal(href: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.history.replaceState(window.history.state, '', href);
  } catch {
    // ignore
  }
}
