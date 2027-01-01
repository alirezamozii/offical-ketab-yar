'use client';

/**
 * Hero app-download CTA.
 *
 * One single, simple button — no menus, no progress numbers, no update UI:
 *   • Before the offline content is cached: «دانلود برنامه». One tap starts
 *     the offline package download AND asks the browser to install the app
 *     (the install prompt is triggered synchronously inside the click gesture,
 *     before any await, so the browser accepts it). Only the user's own books
 *     are downloaded.
 *   • While downloading: spinner + simple «در حال آماده‌سازی…» label.
 *   • Once the offline content is cached: «نصب برنامه» — triggers the native
 *     install prompt, or explains how to add the app to the home screen when
 *     the browser has no prompt (iOS Safari / unsupported browsers).
 *   • Inside the installed app (any standalone display-mode, including
 *     window-controls-overlay): there is no download/update button — the
 *     random-book button takes its place and offline setup/updates run
 *     silently in the background via `OfflinePackageSync`.
 *
 * A regular browser tab cannot launch an installed PWA, so we never show a
 * fake "open app" label that just navigates to the dashboard. If the app is
 * not installed, the button downloads/installs it instead.
 */

import { CloudDownload, Loader2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { RandomBookButton } from '@/components/home/random-book-button';
import { Button } from '@/components/ui/button';
import { downloadOfflinePackage, useOfflinePackage } from '@/lib/offline-package';
import {
  PWA_INSTALL_STATE_EVENT,
  isPwaInstalledThisSession,
  isPwaStandalone,
  promptPwaInstall,
} from '@/lib/pwa-install';
import { cn } from '@/lib/utils';

const BASE_CLASS =
  'group relative h-11 w-full overflow-hidden rounded-[7px] border-gold-500/40 bg-card/80 px-4 text-xs font-semibold text-foreground shadow-sm transition-all duration-300 hover:border-gold-500/70 hover:bg-card active:scale-95 sm:h-12 sm:w-auto sm:rounded-[8px] sm:px-5 sm:text-sm';

function showManualInstallHelp(): void {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const iOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (/Macintosh/.test(ua) && (navigator.maxTouchPoints ?? 0) > 1);
  toast('نصب برنامه', {
    description: iOS
      ? 'در Safari روی دکمه اشتراک‌گذاری بزن و «افزودن به صفحه اصلی» را انتخاب کن.'
      : 'از منوی مرورگر گزینه «نصب برنامه» یا «افزودن به صفحه اصلی» را انتخاب کن. اگر قبلاً نصب کرده‌ای، از آیکون برنامه روی دستگاه بازش کن.',
  });
}

export function OfflineDownloadButton({
  className,
}: {
  className?: string;
} = {}) {
  const { state } = useOfflinePackage();
  const [online, setOnline] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [standalone, setStandalone] = useState(false);
  const [justInstalled, setJustInstalled] = useState(false);
  const autoStartedRef = useRef(false);

  useEffect(() => {
    const refresh = () => {
      setStandalone(isPwaStandalone());
      setJustInstalled(isPwaInstalledThisSession());
    };
    refresh();
    setOnline(navigator.onLine);

    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('appinstalled', refresh);
    window.addEventListener('beforeinstallprompt', refresh);
    window.addEventListener(PWA_INSTALL_STATE_EVENT, refresh);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('appinstalled', refresh);
      window.removeEventListener('beforeinstallprompt', refresh);
      window.removeEventListener(PWA_INSTALL_STATE_EVENT, refresh);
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

        if (outcome === 'accepted') {
          setJustInstalled(true);
        }

        if ((result.failedBooks ?? 0) > 0) {
          toast.warning(
            'برنامه آماده شد، اما بخشی از کتاب‌ها ذخیره نشد؛ در اتصال بعدی خودکار کامل می‌شود.',
          );
        } else if (outcome === 'accepted') {
          toast.success('برنامه نصب شد! ✨', {
            description: 'از این به بعد از آیکون برنامه روی دستگاه بازش کن؛ کتاب‌هایت خودکار به‌روز می‌شوند.',
          });
        } else {
          toast.success('محتوای آفلاین آماده شد! ✨', {
            description: 'برای نصب برنامه روی دکمه «نصب برنامه» بزن.',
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

  function installOnly() {
    if (!online) {
      toast('برای نصب برنامه، اول به اینترنت وصل شو.');
      return;
    }
    // Trigger synchronously inside the click gesture.
    void promptPwaInstall().then((outcome) => {
      if (outcome === 'accepted') {
        setJustInstalled(true);
        toast.success('برنامه نصب شد! ✨', {
          description: 'از این به بعد از آیکون برنامه روی دستگاه بازش کن.',
        });
      } else if (outcome === 'unavailable') {
        showManualInstallHelp();
      }
    });
  }

  // In the installed app: no download/update button — random book instead.
  if (standalone) {
    return <RandomBookButton className={cn(BASE_CLASS, className)} />;
  }

  const offlineReady = state.installed;
  const label = downloading
    ? 'در حال آماده‌سازی…'
    : justInstalled
      ? 'برنامه نصب شد'
      : offlineReady
        ? 'نصب برنامه'
        : 'دانلود برنامه';

  return (
    <Button
      type="button"
      variant="outline"
      className={cn(BASE_CLASS, className)}
      onClick={() => {
        if (downloading) return;
        if (justInstalled) {
          showManualInstallHelp();
          return;
        }
        if (!offlineReady) {
          startDownload();
          return;
        }
        installOnly();
      }}
      disabled={downloading}
      aria-live="polite"
      aria-label={
        downloading
          ? 'در حال آماده‌سازی برنامه'
          : justInstalled
            ? 'برنامه نصب شد؛ از آیکون دستگاه بازش کن'
            : offlineReady
              ? 'نصب برنامه'
              : 'دانلود برنامه برای استفاده آفلاین'
      }
      title={
        justInstalled
          ? 'برنامه نصب شد؛ از آیکون روی دستگاه بازش کن'
          : offlineReady
            ? 'برنامه را روی دستگاه نصب کن'
            : 'یک‌بار بزن؛ برنامه و کتاب‌هایی که می‌خوانی دانلود و نصب می‌شوند'
      }
    >
      {downloading ? (
        <>
          <Loader2
            aria-hidden="true"
            className="relative h-4 w-4 animate-spin text-gold-600 dark:text-gold-400 sm:h-[18px] sm:w-[18px]"
          />
          <span className="relative">{label}</span>
        </>
      ) : (
        <>
          <CloudDownload
            aria-hidden="true"
            className="relative h-4 w-4 text-gold-600 transition-transform duration-300 group-hover:-translate-y-0.5 dark:text-gold-400 sm:h-[18px] sm:w-[18px]"
          />
          <span className="relative">{label}</span>
        </>
      )}
    </Button>
  );
}
