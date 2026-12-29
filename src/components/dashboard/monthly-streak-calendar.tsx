'use client';

/**
 * MonthlyStreakCalendar — unified Jalali study calendar on the dashboard.
 *
 * Combines the monthly Jalali calendar view with GitHub-style warm-gold
 * activity intensity levels, summary streak/time stats, and an interactive
 * day-detail pill for hover, focus, and mobile tap.
 */

import { motion, useReducedMotion } from 'framer-motion';
import {
  CalendarCheck,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flame,
  Trophy,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  readReaderSessionHistory,
  type ReaderSessionHistoryEntry,
} from '@/hooks/reader/use-reading-session-timer';
import { useReadingStreak } from '@/hooks/reader/use-reading-streak';
import { usePersianLocale } from '@/hooks/use-persian-locale';
import { readReadingHistory, type ReadingHistoryDay } from '@/lib/goals';
import {
  addMonths,
  formatJalaliDay,
  formatJalaliMonth,
  getJalaliMonthDays,
  getPersianWeekDay,
  isSameMonth,
  startOfMonth,
  subMonths,
  toGregorianKey,
} from '@/lib/jalali';
import { cn } from '@/lib/utils';

const PERSIAN_WEEKDAYS = [
  { short: 'ش', full: 'شنبه' },
  { short: 'ی', full: 'یکشنبه' },
  { short: 'د', full: 'دوشنبه' },
  { short: 'س', full: 'سه‌شنبه' },
  { short: 'چ', full: 'چهارشنبه' },
  { short: 'پ', full: 'پنجشنبه' },
  { short: 'ج', full: 'جمعه' },
] as const;

export type IntensityLevel = 0 | 1 | 2 | 3 | 4;

export interface DayActivitySummary {
  active: boolean;
  seconds: number;
  minutes: number;
  pages: number;
  sessions: number;
}

export interface DayCell {
  date: Date;
  key: string;
  jalaliDay: string;
  isCurrentMonth: boolean;
  isToday: boolean;
  isFuture: boolean;
  activity: DayActivitySummary;
  level: IntensityLevel;
}

const EMPTY_ACTIVITY: DayActivitySummary = {
  active: false,
  seconds: 0,
  minutes: 0,
  pages: 0,
  sessions: 0,
};

const LEVEL_CLASSES: Record<IntensityLevel, string> = {
  0: 'border border-border/40 bg-muted/45 text-muted-foreground hover:bg-muted/70',
  1: 'border border-gold-500/25 bg-gold-500/20 text-gold-900 hover:bg-gold-500/30 dark:border-gold-400/25 dark:bg-gold-500/20 dark:text-gold-200 dark:hover:bg-gold-500/30',
  2: 'border border-gold-500/40 bg-gold-500/40 text-gold-950 hover:bg-gold-500/50 dark:border-gold-400/40 dark:bg-gold-500/40 dark:text-gold-100 dark:hover:bg-gold-500/50',
  3: 'border border-gold-600/50 bg-gold-500/70 font-semibold text-gold-950 hover:bg-gold-500/80 dark:border-gold-400/50 dark:bg-gold-500/75 dark:text-gold-950 dark:hover:bg-gold-400/90',
  4: 'border border-gold-700/60 bg-gradient-to-br from-gold-600 to-gold-800 font-bold text-white shadow-sm shadow-gold-500/25 hover:brightness-105 dark:border-gold-400/60 dark:from-gold-500 dark:to-gold-700',
};

const LEVEL_SWATCH_CLASSES: Record<IntensityLevel, string> = {
  0: 'border border-border/50 bg-muted/55',
  1: 'border border-gold-500/30 bg-gold-500/20',
  2: 'border border-gold-500/45 bg-gold-500/40',
  3: 'border border-gold-600/55 bg-gold-500/70',
  4: 'border border-gold-700/60 bg-gradient-to-br from-gold-600 to-gold-800 dark:from-gold-500 dark:to-gold-700',
};

/**
 * Compute GitHub-style warm-gold intensity level (0..4) for a calendar day.
 */
export function getActivityLevel(summary: DayActivitySummary): IntensityLevel {
  if (!summary.active && summary.seconds <= 0 && summary.pages <= 0 && summary.sessions <= 0) {
    return 0;
  }
  const mins = summary.minutes;
  if (mins >= 40) return 4;
  if (mins >= 20) return 3;
  if (mins >= 10) return 2;
  return 1;
}

/**
 * Merge streak activeDays, per-day reading history, and session logs into a
 * single per-day activity map keyed by local YYYY-MM-DD.
 */
export function buildDayActivityMap(opts: {
  activeDays: string[];
  history: ReadingHistoryDay[];
  sessions: ReaderSessionHistoryEntry[];
  todayKey: string;
  todaySeconds: number;
}): Map<string, DayActivitySummary> {
  const map = new Map<string, DayActivitySummary>();

  const getOrInit = (key: string): DayActivitySummary => {
    const existing = map.get(key);
    if (existing) return existing;
    const fresh: DayActivitySummary = { ...EMPTY_ACTIVITY };
    map.set(key, fresh);
    return fresh;
  };

  for (const key of opts.activeDays) {
    if (!key) continue;
    const entry = getOrInit(key);
    entry.active = true;
  }

  for (const h of opts.history) {
    if (!h.date) continue;
    const entry = getOrInit(h.date);
    entry.pages = Math.max(entry.pages, h.pages || 0);
    entry.seconds = Math.max(entry.seconds, h.seconds || 0);
    if (entry.pages > 0 || entry.seconds > 0) {
      entry.active = true;
    }
  }

  const sessionSecondsByDay = new Map<string, number>();
  for (const s of opts.sessions) {
    const parsed = new Date(s.startedAt);
    if (Number.isNaN(parsed.getTime())) continue;
    const key = toGregorianKey(parsed);
    const entry = getOrInit(key);
    entry.sessions += 1;
    const sec = Math.max(0, s.seconds || 0);
    sessionSecondsByDay.set(key, (sessionSecondsByDay.get(key) ?? 0) + sec);
    if (sec > 0) {
      entry.active = true;
    }
  }

  for (const [key, sec] of sessionSecondsByDay) {
    const entry = getOrInit(key);
    entry.seconds = Math.max(entry.seconds, sec);
  }

  if (opts.todaySeconds > 0) {
    const todayEntry = getOrInit(opts.todayKey);
    todayEntry.seconds = Math.max(todayEntry.seconds, opts.todaySeconds);
    todayEntry.active = true;
  }

  for (const entry of map.values()) {
    entry.minutes = Math.floor(entry.seconds / 60);
  }

  return map;
}

function noonOf(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0);
}

/**
 * Build the complete Sat–Fri Jalali month grid including leading/trailing days.
 */
export function buildMonthGrid(
  viewDate: Date,
  activityMap: Map<string, DayActivitySummary>,
  referenceToday = new Date(),
): DayCell[] {
  const days = getJalaliMonthDays(viewDate);
  if (days.length === 0) return [];

  const todayKey = toGregorianKey(referenceToday);

  const makeCell = (d: Date, isCurrentMonth: boolean): DayCell => {
    const anchored = noonOf(d);
    const key = toGregorianKey(anchored);
    const activity = activityMap.get(key) ?? EMPTY_ACTIVITY;
    return {
      date: anchored,
      key,
      jalaliDay: formatJalaliDay(anchored),
      isCurrentMonth,
      isToday: key === todayKey,
      isFuture: key > todayKey,
      activity,
      level: getActivityLevel(activity),
    };
  };

  const leadingDays: DayCell[] = [];
  const firstDay = noonOf(days[0]);
  const startIdx = getPersianWeekDay(firstDay);
  for (let i = startIdx; i > 0; i--) {
    const d = new Date(firstDay.getFullYear(), firstDay.getMonth(), firstDay.getDate() - i, 12);
    leadingDays.push(makeCell(d, false));
  }

  const currentDays = days.map((d) => makeCell(d, true));
  const cells = [...leadingDays, ...currentDays];

  const lastDay = noonOf(days[days.length - 1]);
  const trailingCount = (7 - (cells.length % 7)) % 7;
  for (let i = 1; i <= trailingCount; i++) {
    const d = new Date(lastDay.getFullYear(), lastDay.getMonth(), lastDay.getDate() + i, 12);
    cells.push(makeCell(d, false));
  }

  return cells;
}

function formatDurationLabel(
  seconds: number,
  minutes: number,
  active: boolean,
  toPersianDigits: (input: string | number) => string,
): string {
  if (seconds > 0 && minutes === 0) return 'کمتر از ۱ دقیقه مطالعه';
  if (minutes > 0) return `${toPersianDigits(minutes)} دقیقه مطالعه`;
  if (active) return 'روز فعال مطالعه';
  return 'بدون فعالیت ثبت‌شده';
}

function StatTile({
  icon: Icon,
  value,
  label,
  sub,
}: {
  icon: typeof Flame;
  value: string;
  label: string;
  sub?: string;
}) {
  return (
    <div className="flex items-center gap-2.5 rounded-xl border border-border/50 bg-muted/25 px-3 py-2.5">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gold-500/15 text-gold-700 dark:text-gold-400">
        <Icon className="h-4 w-4" aria-hidden="true" />
      </div>
      <div className="min-w-0">
        <div className="truncate text-sm font-extrabold tabular-nums text-foreground sm:text-base">
          {value}
        </div>
        <div className="truncate text-[11px] text-muted-foreground">
          {label}
          {sub ? ` · ${sub}` : ''}
        </div>
      </div>
    </div>
  );
}

export function MonthlyStreakCalendar() {
  const { data } = useReadingStreak();
  const { formatDate, toPersianDigits } = usePersianLocale();
  const reduceMotion = useReducedMotion();

  const [mounted, setMounted] = useState(false);
  const [viewDate, setViewDate] = useState<Date | null>(null);
  const [history, setHistory] = useState<ReadingHistoryDay[]>([]);
  const [sessions, setSessions] = useState<ReaderSessionHistoryEntry[]>([]);
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  useEffect(() => {
    const now = new Date();
    setViewDate(noonOf(startOfMonth(now)));
    setHistory(readReadingHistory());
    setSessions(readReaderSessionHistory());
    setMounted(true);
  }, []);

  const todayKey = useMemo(() => toGregorianKey(new Date()), []);

  const activityMap = useMemo(() => {
    if (!mounted) return new Map<string, DayActivitySummary>();
    return buildDayActivityMap({
      activeDays: data.activeDays,
      history,
      sessions,
      todayKey,
      todaySeconds: data.todaySeconds,
    });
  }, [mounted, data.activeDays, data.todaySeconds, history, sessions, todayKey]);

  const cells = useMemo(() => {
    if (!mounted || !viewDate) return [];
    return buildMonthGrid(viewDate, activityMap);
  }, [mounted, viewDate, activityMap]);

  const monthStats = useMemo(() => {
    let activeDays = 0;
    let totalMinutes = 0;
    for (const c of cells) {
      if (!c.isCurrentMonth) continue;
      if (c.activity.active) activeDays += 1;
      totalMinutes += c.activity.minutes;
    }
    return { activeDays, totalMinutes };
  }, [cells]);

  const goToPrevMonth = useCallback(() => {
    setSelectedKey(null);
    setHoveredKey(null);
    setViewDate((prev) => (prev ? noonOf(startOfMonth(subMonths(prev, 1))) : null));
  }, []);

  const goToNextMonth = useCallback(() => {
    setSelectedKey(null);
    setHoveredKey(null);
    setViewDate((prev) => (prev ? noonOf(startOfMonth(addMonths(prev, 1))) : null));
  }, []);

  const goToToday = useCallback(() => {
    const now = new Date();
    setSelectedKey(todayKey);
    setHoveredKey(null);
    setViewDate(noonOf(startOfMonth(now)));
  }, [todayKey]);

  if (!mounted || !viewDate) {
    return (
      <div className="rounded-2xl border border-border/60 bg-card/50 p-5 sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <div className="h-7 w-40 animate-pulse rounded bg-muted/50" />
          <div className="h-8 w-36 animate-pulse rounded-xl bg-muted/50" />
        </div>
        <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
          {Array.from({ length: 35 }).map((_, i) => (
            <div key={i} className="h-11 animate-pulse rounded-xl bg-muted/40 sm:h-13" />
          ))}
        </div>
      </div>
    );
  }

  const isViewingCurrentMonth = isSameMonth(viewDate, new Date());
  const inspectedKey = hoveredKey ?? selectedKey ?? (isViewingCurrentMonth ? todayKey : null);
  const inspectedCell = inspectedKey ? (cells.find((c) => c.key === inspectedKey) ?? null) : null;

  const totalActiveDays = Math.max(data.totalReadingDays, activityMap.size);
  const todayMinutes = Math.floor(data.todaySeconds / 60);
  const todayValue =
    data.todaySeconds > 0 && todayMinutes === 0
      ? 'کمتر از ۱ دقیقه'
      : `${toPersianDigits(todayMinutes)} دقیقه`;

  return (
    <section
      dir="rtl"
      aria-label="تقویم مطالعه"
      className="relative overflow-hidden rounded-2xl border border-border/60 bg-card p-4 shadow-sm sm:p-6"
    >
      {/* Gilded top hairline */}
      <span
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-l from-transparent via-gold-500/60 to-transparent"
        aria-hidden="true"
      />

      {/* Header */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gold-500/15 text-gold-700 dark:text-gold-400">
            <CalendarDays className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base font-bold text-foreground sm:text-lg">تقویم مطالعه</h2>
            <p className="text-xs text-muted-foreground">
              {monthStats.activeDays > 0
                ? `${toPersianDigits(monthStats.activeDays)} روز فعال این ماه${
                    monthStats.totalMinutes > 0
                      ? ` · ${toPersianDigits(monthStats.totalMinutes)} دقیقه`
                      : ''
                  }`
                : 'این ماه هنوز مطالعه‌ای ثبت نشده'}
            </p>
          </div>
        </div>

        {/* RTL Month navigation: right = previous month, left = next month */}
        <div className="flex flex-wrap items-center gap-2">
          {!isViewingCurrentMonth && (
            <button
              type="button"
              onClick={goToToday}
              className="rounded-lg border border-gold-500/30 bg-gold-500/10 px-2.5 py-1.5 text-xs font-semibold text-gold-700 transition-colors hover:bg-gold-500/20 dark:text-gold-300"
            >
              امروز
            </button>
          )}
          <div className="flex items-center gap-1 rounded-xl border border-border/60 bg-muted/30 p-1">
            <button
              type="button"
              onClick={goToPrevMonth}
              aria-label="ماه قبل"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="min-w-[96px] px-1 text-center text-xs font-bold text-foreground sm:min-w-[112px] sm:text-sm">
              {toPersianDigits(formatJalaliMonth(viewDate))}
            </span>
            <button
              type="button"
              onClick={goToNextMonth}
              aria-label="ماه بعد"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Day-of-week header (Persian week: Saturday -> Friday) */}
      <div className="mb-2 grid grid-cols-7 gap-1.5 sm:gap-2">
        {PERSIAN_WEEKDAYS.map((d) => (
          <div
            key={d.short}
            className="py-1 text-center text-[11px] font-bold text-muted-foreground sm:text-xs"
          >
            <span className="sm:hidden">{d.short}</span>
            <span className="hidden sm:inline">{d.full}</span>
          </div>
        ))}
      </div>

      {/* Calendar grid */}
      <div className="grid grid-cols-7 gap-1.5 p-0.5 sm:gap-2">
        {cells.map((cell, i) => {
          const isSelected = selectedKey === cell.key;
          const activityDesc = formatDurationLabel(
            cell.activity.seconds,
            cell.activity.minutes,
            cell.activity.active,
            toPersianDigits,
          );
          const ariaLabel = `${formatDate(cell.date, 'long')} — ${activityDesc}${
            cell.activity.sessions > 0 ? ` (${toPersianDigits(cell.activity.sessions)} جلسه)` : ''
          }`;

          return (
            <motion.button
              key={cell.key}
              type="button"
              initial={reduceMotion ? false : { opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{
                duration: 0.16,
                delay: reduceMotion ? 0 : Math.min(i * 0.008, 0.2),
              }}
              onMouseEnter={() => setHoveredKey(cell.key)}
              onMouseLeave={() => setHoveredKey((prev) => (prev === cell.key ? null : prev))}
              onFocus={() => setHoveredKey(cell.key)}
              onBlur={() => setHoveredKey((prev) => (prev === cell.key ? null : prev))}
              onClick={() => setSelectedKey((prev) => (prev === cell.key ? null : cell.key))}
              aria-label={ariaLabel}
              aria-pressed={isSelected}
              className={cn(
                'flex h-11 w-full flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-xs transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-500 sm:h-13 sm:text-sm',
                LEVEL_CLASSES[cell.level],
                !cell.isCurrentMonth && 'opacity-45',
                cell.isCurrentMonth && cell.isFuture && !cell.activity.active && 'opacity-55',
                cell.isToday &&
                  'font-extrabold ring-2 ring-gold-500 ring-offset-2 ring-offset-card',
                isSelected &&
                  !cell.isToday &&
                  'ring-2 ring-gold-700/75 ring-offset-1 ring-offset-card dark:ring-gold-300/80',
              )}
            >
              <span className="leading-none tabular-nums">{toPersianDigits(cell.jalaliDay)}</span>
              {cell.activity.active && (
                <>
                  {cell.activity.minutes > 0 ? (
                    <>
                      <span className="hidden text-[10px] leading-none opacity-90 sm:inline">
                        {toPersianDigits(cell.activity.minutes)}د
                      </span>
                      <Check className="h-2.5 w-2.5 opacity-85 sm:hidden" aria-hidden="true" />
                    </>
                  ) : (
                    <Check className="h-2.5 w-2.5 opacity-85" aria-hidden="true" />
                  )}
                </>
              )}
            </motion.button>
          );
        })}
      </div>

      {/* Interactive detail pill + GitHub-style gold intensity legend */}
      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          className="flex min-h-[38px] items-center gap-2 rounded-xl border border-gold-500/20 bg-gold-500/5 px-3 py-2 text-xs text-foreground"
          role="status"
          aria-live="polite"
        >
          {inspectedCell ? (
            <>
              <span
                className={cn(
                  'h-3 w-3 shrink-0 rounded-[4px]',
                  LEVEL_SWATCH_CLASSES[inspectedCell.level],
                )}
                aria-hidden="true"
              />
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="font-bold">
                  {formatDate(inspectedCell.date, 'long')}
                  {inspectedCell.isToday ? ' (امروز)' : ''}
                </span>
                <span className="text-muted-foreground">
                  {formatDurationLabel(
                    inspectedCell.activity.seconds,
                    inspectedCell.activity.minutes,
                    inspectedCell.activity.active,
                    toPersianDigits,
                  )}
                </span>
                {inspectedCell.activity.sessions > 0 && (
                  <span className="rounded-full bg-gold-500/15 px-2 py-0.5 text-[11px] font-semibold text-gold-700 dark:text-gold-300">
                    {toPersianDigits(inspectedCell.activity.sessions)} جلسه
                  </span>
                )}
                {inspectedCell.activity.pages > 0 && (
                  <span className="rounded-full bg-gold-500/15 px-2 py-0.5 text-[11px] font-semibold text-gold-700 dark:text-gold-300">
                    {toPersianDigits(inspectedCell.activity.pages)} صفحه
                  </span>
                )}
              </div>
            </>
          ) : (
            <span className="text-muted-foreground">
              روی هر روز بزنید یا اشاره‌گر را ببرید تا جزئیات مطالعه را ببینید.
            </span>
          )}
        </div>

        {/* Gold intensity legend */}
        <div
          className="flex shrink-0 items-center justify-end gap-1.5 text-[11px] text-muted-foreground"
          aria-label="راهنمای شدت فعالیت مطالعه"
        >
          <span>کمتر</span>
          {([0, 1, 2, 3, 4] as const).map((lvl) => (
            <span
              key={lvl}
              className={cn('h-3.5 w-3.5 rounded-[4px]', LEVEL_SWATCH_CLASSES[lvl])}
              aria-hidden="true"
            />
          ))}
          <span>بیشتر</span>
        </div>
      </div>

      {/* Summary stats */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-border/50 pt-4 sm:grid-cols-4 sm:gap-3">
        <StatTile
          icon={CalendarCheck}
          value={`${toPersianDigits(totalActiveDays)} روز`}
          label="کل روزهای فعال"
        />
        <StatTile
          icon={Flame}
          value={`${toPersianDigits(data.currentStreak)} روز`}
          label="زنجیره فعلی"
        />
        <StatTile
          icon={Trophy}
          value={`${toPersianDigits(data.longestStreak)} روز`}
          label="طولانی‌ترین زنجیره"
        />
        <StatTile
          icon={Clock}
          value={todayValue}
          label="مطالعه امروز"
          sub={
            monthStats.totalMinutes > 0
              ? `این ماه ${toPersianDigits(monthStats.totalMinutes)}د`
              : undefined
          }
        />
      </div>
    </section>
  );
}
