'use client';

/**
 * Hero app-download CTA.
 *
 * One single, simple button — no menus, no progress numbers, no update UI:
 *   • Before the offline content is cached: «دانلود اپلیکیشن». One tap starts
 *     the offline package download AND asks the browser to install the app
 *     (the install prompt is triggered synchronously inside the click gesture,
 *     before any await, so the browser accepts it). Only the user's own books
 *     are downloaded.
 *   • While downloading: spinner + simple «در حال آماده‌سازی…» label.
 *   • Once the offline content is cached (not yet installed): «نصب اپلیکیشن».
 *   • Once installed (persisted until the browser fires `beforeinstallprompt`
 *     again after an uninstall): «ورود به اپلیکیشن» — navigates to `/dashboard`.
 *   • Inside the installed app (any standalone display-mode, including
 *     window-controls-overlay): there is no download/update button — the
 *     random-book button takes its place and offline setup/updates run
 *     silently in the background via `OfflinePackageSync`.
 */

import { CloudDownload, ExternalLink, Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { RandomBookButton } from '@/components/home/random-book-button';
import { Button } from '@/components/ui/button';
import { navigateOfflineSafe } from '@/lib/offline-nav';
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
  toast('نصب اپلیکیشن', {
    description: iOS
      ? 'در Safari روی دکمه اشتراک‌گذاری بزن و «افزودن به صفحه اصلی» را انتخاب کن.'
      : 'از آیکون نصب / «Open in Bookzi» در سمت راست نوار آدرس مرورگر یا منوی مرورگر («نصب اپلیکیشن» / «افزودن به صفحه اصلی») استفاده کن.',
  });
}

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
  const [installed, setInstalled] = useState(false);
  const autoStartedRef = useRef(false);

  useEffect(() => {
    const refresh = () => {
      setStandalone(isPwaStandalone());
      setInstalled(isPwaInstalledThisSession());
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
      toast('برای دانلود اپلیکیشن، اول به اینترنت وصل شو.');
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
          setInstalled(true);
        }

        if ((result.failedBooks ?? 0) > 0) {
          toast.warning(
            'اپلیکیشن آماده شد، اما بخشی از کتاب‌ها ذخیره نشد؛ در اتصال بعدی خودکار کامل می‌شود.',
          );
        } else if (outcome === 'accepted') {
          toast.success('اپلیکیشن نصب شد! ✨', {
            description: 'برای باز کردن اپلیکیشن، روی آیکون بوکزی روی دسکتاپ/منوی Start یا آیکون «Open in Bookzi» در نوار آدرس کروم بزن.',
          });
        } else {
          toast.success('محتوای آفلاین آماده شد! ✨', {
            description: 'برای نصب اپلیکیشن روی دکمه «نصب اپلیکیشن» بزن.',
          });
        }
      } catch (err) {
        const raw = err instanceof Error ? err.message : '';
        toast.error(
          raw && !/^Failed to fetch/i.test(raw)
            ? raw
            : 'دانلود اپلیکیشن ناموفق بود؛ اتصال اینترنت را بررسی و دوباره تلاش کن.',
        );
      } finally {
        setDownloading(false);
      }
    })();
  }

  function installOnly() {
    if (!online) {
      toast('برای نصب اپلیکیشن، اول به اینترنت وصل شو.');
      return;
    }
    // Trigger synchronously inside the click gesture.
    void promptPwaInstall().then((outcome) => {
      if (outcome === 'accepted') {
        setInstalled(true);
        toast.success('اپلیکیشن نصب شد! ✨', {
          description: 'برای باز کردن اپلیکیشن، روی آیکون بوکزی روی دسکتاپ/منوی Start یا آیکون «Open in Bookzi» در نوار آدرس کروم بزن.',
        });
      } else if (outcome === 'unavailable') {
        showManualInstallHelp();
      }
    });
  }

  function openApp() {
    // On Chromium browsers with the PWA installed, `web+bookzi://open` triggers
    // the browser's native "Open بوکزی?" prompt (with an "Always allow" option)
    // that launches the standalone app window directly. If the browser doesn't
    // handle it (Safari/Firefox or not installed), fall back to `/dashboard`.
    let appOpened = false;
    const markOpened = () => {
      appOpened = true;
    };
    window.addEventListener('blur', markOpened, { once: true });
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) markOpened();
      },
      { once: true },
    );

    try {
      const link = document.createElement('a');
      link.href = 'web+bookzi://open';
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch {
      window.removeEventListener('blur', markOpened);
      navigateOfflineSafe(router, '/dashboard');
      return;
    }

    toast('در حال باز کردن اپلیکیشن…', {
      description: 'اگر پنجره تأیید مرورگر باز شد، گزینه «Open بوکزی» را بزنید (می‌توانید همیشه مجاز را تیک بزنید).',
    });

    window.setTimeout(() => {
      window.removeEventListener('blur', markOpened);
      if (!appOpened && !document.hidden) {
        navigateOfflineSafe(router, '/dashboard');
      }
    }, 1200);
  }

  // In the installed app: no download/update button — random book instead.
  if (standalone) {
    return <RandomBookButton className={cn(BASE_CLASS, className)} />;
  }

  const offlineReady = state.installed;
  const label = downloading
    ? 'در حال آماده‌سازی…'
    : installed
      ? 'ورود به اپلیکیشن'
      : 'نصب اپلیکیشن';

  return (
    <Button
      type="button"
      variant="outline"
      className={cn(BASE_CLASS, className)}
      onClick={() => {
        if (downloading) return;
        if (installed) {
          openApp();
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
          ? 'در حال آماده‌سازی اپلیکیشن'
          : installed
            ? 'ورود به اپلیکیشن'
            : offlineReady
              ? 'نصب اپلیکیشن'
              : 'دانلود اپلیکیشن برای استفاده آفلاین'
      }
      title={
        installed
          ? 'ورود به اپلیکیشن (برای اجرای مستقل از آیکون روی دستگاه بازش کن)'
          : offlineReady
            ? 'اپلیکیشن را روی دستگاه نصب کن'
            : 'یک‌بار بزن؛ اپلیکیشن و کتاب‌هایی که می‌خوانی دانلود و نصب می‌شوند'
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
      ) : installed ? (
        <>
          <ExternalLink
            aria-hidden="true"
            className="relative h-4 w-4 text-gold-600 dark:text-gold-400 sm:h-[18px] sm:w-[18px]"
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
