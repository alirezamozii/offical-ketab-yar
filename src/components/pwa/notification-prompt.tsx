'use client';

/**
 * Post-install / standalone notification permission prompt.
 *
 * Browsers block unsolicited notification permission dialogs; this card only
 * appears after the user installs the app (or opens the installed PWA) when
 * permission is still `'default'` and they haven't dismissed it before.
 * Clicking «فعال‌سازی» calls `requestNotificationPermission()` directly
 * inside the user click gesture.
 */

import { Bell, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  getNotificationPermission,
  notificationsSupported,
  requestNotificationPermission,
} from '@/lib/notifications';
import {
  PWA_INSTALL_STATE_EVENT,
  isPwaInstalledThisSession,
  isPwaStandalone,
} from '@/lib/pwa-install';

const DISMISS_KEY = 'bz:notif-prompt:dismissed';

function isDismissed(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return localStorage.getItem(DISMISS_KEY) === '1';
  } catch {
    return false;
  }
}

function setDismissed(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(DISMISS_KEY, '1');
  } catch {
    // ignore
  }
}

export function NotificationPrompt() {
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const evaluate = () => {
      if (!notificationsSupported()) {
        setVisible(false);
        return;
      }
      if (getNotificationPermission() !== 'default') {
        setVisible(false);
        return;
      }
      if (isDismissed()) {
        setVisible(false);
        return;
      }
      if (isPwaStandalone() || isPwaInstalledThisSession()) {
        setVisible(true);
      }
    };

    const timer = setTimeout(evaluate, 1800);
    window.addEventListener('appinstalled', evaluate);
    window.addEventListener(PWA_INSTALL_STATE_EVENT, evaluate);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('appinstalled', evaluate);
      window.removeEventListener(PWA_INSTALL_STATE_EVENT, evaluate);
    };
  }, []);

  if (!visible) return null;

  async function handleEnable() {
    if (busy) return;
    setBusy(true);
    try {
      const result = await requestNotificationPermission();
      setVisible(false);
      if (result === 'granted') {
        toast.success('اعلان‌های بوکزی فعال شدند! 🔔', {
          description: 'یادآور مطالعه و خبرهای مهم برای شما ارسال می‌شوند.',
        });
        // Show a gentle welcome notification via SW when available.
        try {
          if ('serviceWorker' in navigator) {
            const reg = await navigator.serviceWorker.ready;
            await reg.showNotification('اعلان‌های بوکزی فعال شد', {
              body: 'یادآورهای مطالعه و دستاوردهای جدیدت را از اینجا می‌گیری.',
              icon: '/icons/icon-192.png',
              badge: '/icons/icon-192.png',
              tag: 'bookzi-welcome',
              dir: 'rtl',
              lang: 'fa',
              data: { url: '/dashboard' },
            });
          }
        } catch {
          // Non-fatal — permission is already granted.
        }
      } else {
        setDismissed();
      }
    } finally {
      setBusy(false);
    }
  }

  function handleDismiss() {
    setDismissed();
    setVisible(false);
  }

  return (
    <div
      role="dialog"
      aria-label="فعال‌سازی اعلان‌های بوکزی"
      className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex justify-center px-4 md:bottom-6 animate-in fade-in slide-in-from-bottom-4 duration-300"
    >
      <div className="pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-2xl border border-gold-500/30 bg-background/95 p-4 shadow-xl backdrop-blur-md">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gold-500/15 text-gold-700 dark:text-gold-400">
          <Bell className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1 space-y-2.5 text-right">
          <div>
            <p className="text-sm font-bold leading-snug">اعلان‌های بوکزی را فعال می‌کنی؟</p>
            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
              برای یادآور روزانه مطالعه، حفظ استریک و دستاوردهای جدیدت بدون مزاحمت اطلاع می‌دهیم.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              disabled={busy}
              onClick={handleEnable}
              className="bg-primary text-primary-foreground hover:bg-primary/90"
            >
              فعال‌سازی اعلان‌ها
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={handleDismiss}>
              فعلاً نه
            </Button>
          </div>
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="بستن"
          className="rounded-md p-1 text-muted-foreground transition hover:bg-muted hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
