'use client';

/**
 * Offline package management card (Settings → Data).
 * Fully localized in Persian, works without reloading: one download button
 * (offline setup + auto-updates run automatically, no manual update/progress
 * UI), installed stats, auto-update toggle and two-step removal confirmation.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CloudDownload,
  HardDrive,
  Loader2,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Separator } from '@/components/ui/separator';
import { usePersianLocale } from '@/hooks/use-persian-locale';
import { isPwaStandalone, promptPwaInstall } from '@/lib/pwa-install';
import {
  downloadOfflinePackage,
  getOfflineStorageInfo,
  removeOfflinePackage,
  setOfflinePackageAutoUpdate,
  useOfflinePackage,
} from '@/lib/offline-package';

function formatBytes(bytes: number, toPersianDigits: (input: string | number) => string): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return `${toPersianDigits(0)} بایت`;
  const units = ['بایت', 'کیلوبایت', 'مگابایت', 'گیگابایت'];
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex++;
  }
  const digits = unitIndex === 0 ? Math.round(value).toString() : value.toFixed(1);
  return `${toPersianDigits(digits)} ${units[unitIndex]}`;
}

export function OfflinePackageCard() {
  const { toPersianDigits, formatNumber, formatRelativeTime } = usePersianLocale();
  const { state, busy } = useOfflinePackage();

  const [online, setOnline] = useState(true);
  const [actionError, setActionError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [working, setWorking] = useState<'download' | 'delete' | null>(null);
  const [storage, setStorage] = useState<{ usage: number; quota: number; persisted: boolean } | null>(
    null,
  );

  useEffect(() => {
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

  const refreshStorage = useCallback(() => {
    void getOfflineStorageInfo()
      .then((info) => setStorage(info))
      .catch(() => {});
  }, []);

  useEffect(() => {
    refreshStorage();
  }, [refreshStorage, state.installed, state.updatedAt]);

  const installedBooks = useMemo(() => Object.keys(state.books).length, [state.books]);
  const failedBooks = useMemo(() => Object.keys(state.failed).length, [state.failed]);
  const totalSizeLabel = useMemo(
    () => (storage ? formatBytes(storage.usage, toPersianDigits) : null),
    [storage, toPersianDigits],
  );
  const active = busy || working !== null;

  async function handleDownload() {
    if (active || !online) return;
    setActionError(null);
    setStatusMessage(null);
    setWorking('download');
    const installPromise = isPwaStandalone()
      ? Promise.resolve('unavailable' as const)
      : promptPwaInstall();
    try {
      const [result] = await Promise.all([
        downloadOfflinePackage(),
        installPromise.catch(() => 'unavailable' as const),
      ]);
      if ((result.failedBooks ?? 0) > 0) {
        setStatusMessage(
          `${toPersianDigits(result.failedBooks ?? 0)} مورد ناموفق بود؛ در اتصال بعدی خودکار دوباره تلاش می‌شود.`,
        );
      } else {
        setStatusMessage('حالت آفلاین فعال شد. برنامه و کتاب‌هایت از این پس بدون اینترنت در دسترس‌اند.');
      }
      refreshStorage();
    } catch (err) {
      const raw = err instanceof Error ? err.message : '';
      setActionError(
        raw && !/^Failed to fetch/i.test(raw)
          ? raw
          : 'دانلود بسته آفلاین ناموفق بود. اتصال اینترنت را بررسی و دوباره تلاش کنید.',
      );
    } finally {
      setWorking(null);
    }
  }

  async function handleDelete() {
    if (active) return;
    setActionError(null);
    setStatusMessage(null);
    setWorking('delete');
    try {
      await removeOfflinePackage();
      setConfirmDelete(false);
      setStatusMessage('بسته آفلاین حذف شد. پیشرفت مطالعه، واژگان و هایلایت‌های شما دست‌نخورده باقی ماند.');
      refreshStorage();
    } catch (err) {
      setActionError(
        err instanceof Error && err.message ? err.message : 'حذف بسته آفلاین ناموفق بود.',
      );
    } finally {
      setWorking(null);
    }
  }

  async function handleAutoUpdateChange(enabled: boolean) {
    try {
      await setOfflinePackageAutoUpdate(enabled);
    } catch {
      setActionError('ذخیره تنظیم به‌روزرسانی خودکار ناموفق بود.');
    }
  }

  return (
    <div className="space-y-4">
      {!state.installed ? (
        <div className="flex flex-col gap-4 rounded-xl border border-gold-500/30 bg-gradient-to-l from-gold-500/10 via-card/60 to-emerald-500/10 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-gold-500/15 text-gold-700 dark:text-gold-400">
              <CloudDownload className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-semibold">برنامه و کتاب‌هایت را برای حالت آفلاین آماده کن</p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                همه بخش‌های برنامه، واژگان، دستاوردها و کتاب‌هایی که می‌خوانی یا باز می‌کنی یک‌بار
                ذخیره می‌شوند؛ کتاب‌های بعدی هم به‌صورت خودکار دانلود می‌شوند. تغییرات آفلاین بی‌صدا
                با سرور همگام می‌شوند.
              </p>
            </div>
          </div>
          <Button
            type="button"
            onClick={handleDownload}
            disabled={active || !online}
            className="shrink-0 gap-2 bg-gradient-to-l from-gold-600 to-amber-500 text-white shadow-sm hover:from-gold-700 hover:to-amber-600"
          >
            {working === 'download' || busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CloudDownload className="h-4 w-4" />
            )}
            {!online
              ? 'برای دانلود به اینترنت وصل شوید'
              : working === 'download' || busy
                ? 'در حال آماده‌سازی…'
                : 'دانلود برنامه'}
          </Button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-semibold">حالت آفلاین فعال است</p>
                <p className="text-xs text-muted-foreground">
                  همه بخش‌ها و کتاب‌های تو بدون اینترنت در دسترس‌اند و خودکار به‌روز می‌شوند
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary" className="tabular-nums">
                {toPersianDigits(formatNumber(installedBooks))} کتاب
              </Badge>
              <Badge variant="secondary" className="tabular-nums">
                {toPersianDigits(formatNumber(state.totalPages))} صفحه
              </Badge>
              {totalSizeLabel && (
                <Badge variant="secondary" className="tabular-nums">
                  {totalSizeLabel}
                </Badge>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
            <span>
              آخرین به‌روزرسانی:{' '}
              {state.updatedAt ? formatRelativeTime(state.updatedAt) : '—'}
              {state.lastCheckedAt
                ? ` · آخرین بررسی: ${formatRelativeTime(state.lastCheckedAt)}`
                : ''}
            </span>
            {failedBooks > 0 && (
              <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                <AlertTriangle className="h-3.5 w-3.5" />
                {toPersianDigits(failedBooks)} مورد ناموفق — در اتصال بعدی خودکار دوباره تلاش می‌شود
              </span>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {!confirmDelete ? (
              <Button
                type="button"
                variant="outline"
                className="gap-2 text-rose-600 hover:bg-rose-500/10 hover:text-rose-700 dark:text-rose-400"
                onClick={() => setConfirmDelete(true)}
                disabled={active}
              >
                <Trash2 className="h-4 w-4" />
                حذف بسته آفلاین
              </Button>
            ) : (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/5 px-3 py-2 text-xs">
                <span className="text-rose-700 dark:text-rose-300">
                  حذف بسته آفلاین؟ پیشرفت مطالعه، واژگان و هایلایت‌ها حفظ می‌شوند.
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  onClick={handleDelete}
                  disabled={active}
                >
                  {working === 'delete' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                  بله، حذف کن
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setConfirmDelete(false)}
                  disabled={working === 'delete'}
                >
                  انصراف
                </Button>
              </div>
            )}
          </div>

          <Separator />

          <div className="flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <p className="text-sm font-medium">به‌روزرسانی خودکار در پس‌زمینه</p>
              <p className="text-xs text-muted-foreground">
                کتاب‌های جدید و تغییرات بدون دخالت تو، بی‌صدا و بدون قطع شدن دریافت می‌شوند.
              </p>
            </div>
            <Switch
              aria-label="به‌روزرسانی خودکار بسته آفلاین"
              checked={state.autoUpdate}
              onCheckedChange={handleAutoUpdateChange}
            />
          </div>
        </>
      )}

      {!online && (
        <p className="inline-flex items-center gap-1.5 text-xs text-amber-600 dark:text-amber-400">
          <WifiOff className="h-3.5 w-3.5" />
          در حال حاضر آفلاین هستید؛ دانلود و به‌روزرسانی خودکار پس از اتصال انجام می‌شود.
        </p>
      )}

      {actionError && (
        <p className="text-xs font-medium text-rose-600 dark:text-rose-400" role="alert">
          {actionError}
        </p>
      )}
      {statusMessage && !actionError && (
        <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400" role="status">
          {statusMessage}
        </p>
      )}

      {storage && (
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
          <HardDrive className="h-3.5 w-3.5" />
          <span className="tabular-nums">
            فضای مصرف‌شده کل برنامه: {formatBytes(storage.usage, toPersianDigits)}
            {storage.quota > 0 ? ` از ${formatBytes(storage.quota, toPersianDigits)}` : ''}
            {storage.persisted ? ' · ذخیره‌سازی دائمی فعال است' : ''}
          </span>
        </div>
      )}
    </div>
  );
}
