'use client';

/**
 * Hero app-download / open-app CTA.
 *
 * One single, simple button — no menus, no progress numbers, no update UI:
 *   • Before download: «دانلود برنامه». One tap starts the offline package
 *     download AND asks the browser to install the app (the install prompt is
 *     triggered synchronously inside the click gesture, before any await, so
 *     the browser accepts it). Only the user's own books are downloaded.
 *   • While downloading: spinner + simple «در حال آماده‌سازی…» label.
 *   • Once downloaded: «باز کردن برنامه» — opens the app / finishes install.
 *   • Inside the installed app (standalone display-mode): the download button
 *     is gone and the random-book button takes its place; any remaining
 *     offline setup runs automatically in the background. Updates always run
 *     automatically via `OfflinePackageSync`.
 */

import { CloudDownload, ExternalLink, Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { RandomBookButton } from '@/components/home/random-book-button';
import { Button } from '@/components/ui/button';
import { navigateOfflineSafe } from '@/lib/offline-nav';
import { downloadOfflinePackage, useOfflinePackage } from '@/lib/offline-package';
import { canPromptPwaInstall, isPwaStandalone, promptPwaInstall } from '@/lib/pwa-install';
import { cn } from '@/lib/utils';

const BASE_CLASS =
  'group relative h-11 w-full overflow-hidden rounded-[7px] border-gold-500/40 bg-card/80 px-4 text-xs font-semibold text-foreground shadow-sm transition-all duration-300 hover:border-gold-500/70 hover:bg-card active:scale-95 sm:h-12 sm:w-auto sm:rounded-[8px] sm:px-5 sm:text-sm';

export function OfflineDownloadButton({
  className,
}: {
  className?: string;
} = {}) {
  const router = useRouter();
  const { state } = useOfflinePackage();
  const [online, setOnline] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [standalone, setStandalone] = useState(false);
  const autoStartedRef = useRef(false);

  useEffect(() => {
    setStandalone(isPwaStandalone());
    setOnline(navigator.onLine);
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Inside the installed app there is no download button — if the offline
  // package was never finished, finish it silently in the background.
  useEffect(() => {
    if (!standalone || state.installed || downloading) return;
    if (!online) return;
    if (autoStartedRef.current) return;
    autoStartedRef.current = true;
    void downloadOfflinePackage().catch(() => {
      // retried on next online / mount
      autoStartedRef.current = false;
    });
  }, [standalone, state.installed, downloading, online]);

  function startDownload() {
    if (downloading) return;
    if (!online) {
      toast('برای دانلود برنامه، اول به اینترنت وصل شو.');
      return;
    }
    setDownloading(true);

    // Must be called synchronously in the click handler: Chrome only allows
    // the native install prompt while user activation is still fresh.
    const installPromise = isPwaStandalone()
      ? Promise.resolve('unavailable' as const)
      : promptPwaInstall();

    void (async () => {
      try {
        const [result, outcome] = await Promise.all([
          downloadOfflinePackage(),
          installPromise.catch(() => 'unavailable' as const),
        ]);

        if ((result.failedBooks ?? 0) > 0) {
          toast.warning(
            'برنامه آماده شد، اما بخشی از کتاب‌ها ذخیره نشد؛ در اتصال بعدی خودکار کامل می‌شود.',
          );
        } else if (outcome === 'accepted') {
          toast.success('برنامه نصب شد! ✨', {
            description: 'از این به بعد از صفحه اصلی بازش کن؛ کتاب‌هایت خودکار به‌روز می‌شوند.',
          });
        } else {
          toast.success('برنامه آماده شد! ✨', {
            description: 'از این به بعد بدون اینترنت هم کار می‌کند و خودکار به‌روز می‌شود.',
          });
        }
      } catch (err) {
        const raw = err instanceof Error ? err.message : '';
        toast.error(
          raw && !/^Failed to fetch/i.test(raw)
            ? raw
            : 'دانلود برنامه ناموفق بود؛ اتصال اینترنت را بررسی و دوباره تلاش کن.',
        );
      } finally {
        setDownloading(false);
      }
    })();
  }

  function openApp() {
    const goToDashboard = () => navigateOfflineSafe(router, '/dashboard');
    if (canPromptPwaInstall()) {
      void promptPwaInstall().then((outcome) => {
        if (outcome === 'accepted') {
          toast.success('برنامه نصب شد! ✨', {
            description: 'از این به بعد از صفحه اصلی بازش کن.',
          });
        }
        goToDashboard();
      });
      return;
    }
    goToDashboard();
  }

  // In the installed app: no download/update button — random book instead.
  if (standalone) {
    return <RandomBookButton className={cn(BASE_CLASS, className)} />;
  }

  const installed = state.installed;

  return (
    <Button
      type="button"
      variant="outline"
      className={cn(BASE_CLASS, className)}
      onClick={() => {
        if (downloading) return;
        if (!installed) {
          startDownload();
          return;
        }
        openApp();
      }}
      disabled={downloading}
      aria-live="polite"
      aria-label={
        downloading
          ? 'در حال آماده‌سازی برنامه'
          : installed
            ? 'باز کردن برنامه'
            : 'دانلود برنامه برای استفاده آفلاین'
      }
      title={
        installed
          ? 'برنامه آماده است؛ برای باز کردن بزن'
          : 'یک‌بار بزن؛ برنامه و کتاب‌هایی که می‌خوانی دانلود و نصب می‌شوند'
      }
    >
      {downloading ? (
        <>
          <Loader2
            aria-hidden="true"
            className="relative h-4 w-4 animate-spin text-gold-600 dark:text-gold-400 sm:h-[18px] sm:w-[18px]"
          />
          <span className="relative">در حال آماده‌سازی…</span>
        </>
      ) : installed ? (
        <>
          <ExternalLink
            aria-hidden="true"
            className="relative h-4 w-4 text-gold-600 dark:text-gold-400 sm:h-[18px] sm:w-[18px]"
          />
          <span className="relative">باز کردن برنامه</span>
        </>
      ) : (
        <>
          <CloudDownload
            aria-hidden="true"
            className="relative h-4 w-4 text-gold-600 transition-transform duration-300 group-hover:-translate-y-0.5 dark:text-gold-400 sm:h-[18px] sm:w-[18px]"
          />
          <span className="relative">دانلود برنامه</span>
        </>
      )}
    </Button>
  );
}
