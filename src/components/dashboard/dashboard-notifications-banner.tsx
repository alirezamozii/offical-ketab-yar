'use client';

import { Button } from '@/components/ui/button';
import {
  clearDashboardAlert,
  DASHBOARD_BADGE_EVENT,
  dismissAllDashboardBadgeItems,
  readDashboardBadgeState,
  type DashboardBadgeState,
} from '@/lib/dashboard-badge';
import {
  dismissDashboardNotification,
  dismissDueSrsBadgeForToday,
  markDashboardNotificationRead,
  REWARD_NOTIFICATIONS_EVENT,
} from '@/lib/reward-notifications';
import { toPersianDigits } from '@/lib/typography';
import { ArrowLeft, Bell, BookMarked, CheckCheck, Sparkles, Trophy, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';

const EMPTY_STATE: DashboardBadgeState = {
  dueCount: 0,
  visibleDueCount: 0,
  unreadRewardsCount: 0,
  unreadItems: [],
  hasCelebration: false,
  totalCount: 0,
  label: 'داشبورد',
};

/**
 * Transparent, dismissible notification center at the top of `/dashboard`.
 * Every number displayed on the Dashboard nav badge is explained here with
 * direct links and single-click dismissal so nothing feels stuck or mysterious.
 */
export function DashboardNotificationsBanner() {
  const [badgeState, setBadgeState] = useState<DashboardBadgeState>(EMPTY_STATE);

  useEffect(() => {
    const refresh = () => setBadgeState(readDashboardBadgeState());
    refresh();
    window.addEventListener('storage', refresh);
    window.addEventListener('ky_srs:change', refresh);
    window.addEventListener(REWARD_NOTIFICATIONS_EVENT, refresh);
    window.addEventListener(DASHBOARD_BADGE_EVENT, refresh);
    return () => {
      window.removeEventListener('storage', refresh);
      window.removeEventListener('ky_srs:change', refresh);
      window.removeEventListener(REWARD_NOTIFICATIONS_EVENT, refresh);
      window.removeEventListener(DASHBOARD_BADGE_EVENT, refresh);
    };
  }, []);

  const hasUnreadRewards = badgeState.unreadItems.length > 0;
  const hasDueSrs = badgeState.visibleDueCount > 0;
  const hasLegacyAlertOnly = badgeState.hasCelebration && !hasUnreadRewards;

  if (badgeState.totalCount === 0 && !hasUnreadRewards && !hasDueSrs && !hasLegacyAlertOnly) {
    return null;
  }

  return (
    <section
      aria-label="اعلان‌ها و یادآورهای داشبورد"
      data-testid="dashboard-notifications-banner"
      className="relative overflow-hidden rounded-2xl border border-gold-500/35 bg-card p-4 shadow-sm sm:p-5"
    >
      <span
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-l from-transparent via-gold-500/70 to-transparent"
        aria-hidden="true"
      />

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gold-500/15 text-gold-700 dark:text-gold-300">
            <Bell className="h-4.5 w-4.5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-foreground sm:text-base">
              اعلان‌ها و یادآورهای شما
            </h2>
            <p className="text-xs text-muted-foreground tabular-nums">
              {toPersianDigits(badgeState.totalCount)} مورد در انتظار توجه شماست
            </p>
          </div>
        </div>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => dismissAllDashboardBadgeItems()}
          className="h-8 gap-1.5 rounded-xl text-xs font-medium text-muted-foreground hover:bg-muted/70 hover:text-foreground"
        >
          <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
          <span>پاک کردن همه</span>
        </Button>
      </div>

      <div className="mt-3 space-y-2.5">
        {badgeState.unreadItems.map((item) => (
          <div
            key={item.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/60 bg-background/60 px-3.5 py-2.5"
          >
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gold-500/12 text-lg"
                aria-hidden="true"
              >
                {item.icon || (item.kind === 'level-up' ? '⭐' : '🏆')}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-foreground">{item.title}</p>
                <p className="truncate text-xs text-muted-foreground">{item.description}</p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <Button asChild variant="outline" size="sm" className="h-8 gap-1 rounded-lg text-xs">
                <Link
                  href={item.href}
                  onClick={() => markDashboardNotificationRead(item.id)}
                >
                  <span>{item.kind === 'achievement' ? 'مشاهده دستاوردها' : 'مشاهده امتیاز'}</span>
                  <ArrowLeft className="h-3 w-3" aria-hidden="true" />
                </Link>
              </Button>
              <button
                type="button"
                onClick={() => dismissDashboardNotification(item.id)}
                aria-label={`بستن اعلان ${item.title}`}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}

        {hasLegacyAlertOnly && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/60 bg-background/60 px-3.5 py-2.5">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gold-500/12 text-gold-700 dark:text-gold-300">
                <Trophy className="h-4.5 w-4.5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">پیشرفت و دستاورد جدید</p>
                <p className="text-xs text-muted-foreground">
                  دستاورد یا سطح جدیدی برای مطالعه شما ثبت شده است.
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <Button asChild variant="outline" size="sm" className="h-8 gap-1 rounded-lg text-xs">
                <Link href="/achievements" onClick={() => clearDashboardAlert()}>
                  <span>مشاهده</span>
                  <ArrowLeft className="h-3 w-3" aria-hidden="true" />
                </Link>
              </Button>
              <button
                type="button"
                onClick={() => clearDashboardAlert()}
                aria-label="بستن اعلان"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {hasDueSrs && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/60 bg-background/60 px-3.5 py-2.5">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/12 text-amber-700 dark:text-amber-300">
                <BookMarked className="h-4.5 w-4.5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground tabular-nums">
                  {toPersianDigits(badgeState.visibleDueCount)} واژه آماده مرور در بخش واژگان
                </p>
                <p className="text-xs text-muted-foreground">
                  این یادآور باعث نمایش عدد روی آیکون داشبورد شده است؛ می‌توانید الان مرور کنید یا برای امروز ببندید.
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <Button asChild variant="glow" size="sm" className="h-8 gap-1 rounded-lg text-xs font-semibold">
                <Link href="/vocabulary/practice">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>شروع مرور</span>
                </Link>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => dismissDueSrsBadgeForToday(badgeState.visibleDueCount)}
                className="h-8 rounded-lg px-2.5 text-xs text-muted-foreground hover:text-foreground"
              >
                پنهان کردن امروز
              </Button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
