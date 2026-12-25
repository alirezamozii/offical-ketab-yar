'use client';

import { Wifi, WifiOff, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { getQueryClient } from '@/components/providers/query-provider';

/**
 * Non-blocking offline/reconnect status indicator.
 *
 * When the connection returns:
 *   • Silently invalidates active TanStack Query caches (no hard reload).
 *   • Triggers `router.refresh()` so Server Component routes (books, authors,
 *     blog, quotes, reader) fetch fresh data in the background without losing
 *     client state or scroll position.
 *   • Dispatches `bookzi:reconnected` so custom client stores refresh silently.
 */
export function OfflineBanner() {
  const router = useRouter();
  const [status, setStatus] = useState<'online' | 'offline' | 'reconnected'>('online');
  const [dismissed, setDismissed] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setStatus(navigator.onLine ? 'online' : 'offline');

    const goOnline = () => {
      setDismissed(false);
      setStatus('reconnected');

      // Silent background refresh — zero hard reload, zero UI wipe
      try {
        const qc = getQueryClient();
        void qc.refetchQueries({ type: 'active', stale: false });
      } catch {
        // ignore if QueryClient isn't ready
      }
      try {
        router.refresh();
      } catch {
        // ignore
      }
      window.dispatchEvent(new CustomEvent('bookzi:reconnected'));

      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        setStatus('online');
      }, 2800);
    };

    const goOffline = () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      setStatus('offline');
      setDismissed(false);
    };

    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [router]);

  if (status === 'online' || dismissed) return null;

  const isReconnected = status === 'reconnected';

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-16 z-50 flex justify-center px-4 md:bottom-4 animate-in fade-in slide-in-from-bottom-5 duration-300"
    >
      <div className="pointer-events-auto flex w-full max-w-lg items-center justify-between gap-3 rounded-xl border border-gold-500/30 bg-background/95 p-3 shadow-lg-warm backdrop-blur-md">
        <div className="flex items-center gap-2 text-right">
          <span
            className={
              isReconnected
                ? 'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                : 'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gold-500/10 text-gold-600 dark:text-gold-400'
            }
          >
            {isReconnected ? <Wifi className="h-4 w-4" /> : <WifiOff className="h-4 w-4" />}
          </span>
          <div>
            <p className="text-xs font-bold leading-tight">
              {isReconnected ? 'اتصال برقرار شد' : 'حالت آفلاین فعال است'}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {isReconnected
                ? 'داده‌های جدید به‌صورت خودکار در پس‌زمینه دریافت می‌شوند.'
                : 'تمام صفحات و کتاب‌هایی که قبلاً باز کرده‌اید همچنان در دسترس هستند.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="بستن"
          className="rounded-md p-1 text-muted-foreground transition hover:bg-muted hover:text-foreground"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
