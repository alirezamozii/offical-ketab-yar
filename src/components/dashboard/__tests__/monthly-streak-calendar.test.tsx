import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildDayActivityMap,
  buildMonthGrid,
  getActivityLevel,
  MonthlyStreakCalendar,
} from '../monthly-streak-calendar';
import { STORAGE_KEYS } from '@/lib/storage-keys';
import { toGregorianKey } from '@/lib/jalali';

vi.mock('framer-motion', () => ({
  motion: {
    button: ({
      children,
      initial: _initial,
      animate: _animate,
      transition: _transition,
      ...rest
    }: React.ButtonHTMLAttributes<HTMLButtonElement> & {
      initial?: unknown;
      animate?: unknown;
      transition?: unknown;
    }) => <button {...rest}>{children}</button>,
  },
  useReducedMotion: () => true,
}));

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.useRealTimers();
});

describe('getActivityLevel', () => {
  it('returns 0 for inactive days and 1..4 for increasing reading minutes', () => {
    expect(getActivityLevel({ active: false, seconds: 0, minutes: 0, pages: 0, sessions: 0 })).toBe(
      0,
    );
    expect(getActivityLevel({ active: true, seconds: 0, minutes: 0, pages: 0, sessions: 0 })).toBe(
      1,
    );
    expect(
      getActivityLevel({ active: true, seconds: 300, minutes: 5, pages: 2, sessions: 1 }),
    ).toBe(1);
    expect(
      getActivityLevel({ active: true, seconds: 600, minutes: 10, pages: 4, sessions: 1 }),
    ).toBe(2);
    expect(
      getActivityLevel({ active: true, seconds: 1500, minutes: 25, pages: 8, sessions: 2 }),
    ).toBe(3);
    expect(
      getActivityLevel({ active: true, seconds: 2700, minutes: 45, pages: 15, sessions: 3 }),
    ).toBe(4);
  });
});

describe('buildMonthGrid', () => {
  it('aligns Jalali month grids on Sat–Fri 7-day rows with accurate day counts', () => {
    const view = new Date(2026, 11, 3, 12, 0, 0); // 12 Azar 1405
    const activityMap = buildDayActivityMap({
      activeDays: ['2026-12-03'],
      history: [{ date: '2026-12-03', pages: 6, seconds: 1500, byHour: new Array(24).fill(0) }],
      sessions: [],
      todayKey: '2026-12-03',
      todaySeconds: 1500,
    });

    const cells = buildMonthGrid(view, activityMap, new Date(2026, 11, 3, 12, 0, 0));
    expect(cells.length % 7).toBe(0);

    const currentMonthCells = cells.filter((c) => c.isCurrentMonth);
    expect(currentMonthCells).toHaveLength(30); // Azar has 30 days
    expect(currentMonthCells[0]?.jalaliDay).toBe('1');
    expect(currentMonthCells[29]?.jalaliDay).toBe('30');

    const todayCell = cells.find((c) => c.isToday);
    expect(todayCell?.key).toBe('2026-12-03');
    expect(todayCell?.level).toBe(3);
    expect(todayCell?.activity.minutes).toBe(25);
  });
});

describe('MonthlyStreakCalendar', () => {
  it('renders gold intensity levels, stats, historical active days, and interactive day details', () => {
    vi.useFakeTimers();
    const now = new Date(2026, 11, 3, 12, 0, 0); // 12 Azar 1405
    vi.setSystemTime(now);
    const todayKey = toGregorianKey(now);
    const oldDate = '2026-04-10'; // Farvardin 1405 — > 12 weeks before Azar!

    localStorage.setItem(
      STORAGE_KEYS.streak,
      JSON.stringify({
        activeDays: [oldDate, todayKey],
        currentStreak: 3,
        longestStreak: 9,
        totalReadingDays: 14,
        todayStartedAt: now.getTime(),
        todaySeconds: 2700, // 45 mins -> level 4
        dailyGoalSeconds: 600,
      }),
    );

    localStorage.setItem(
      'ky_reading_history',
      JSON.stringify([
        {
          date: todayKey,
          pages: 12,
          seconds: 2700,
          byHour: new Array(24).fill(0),
        },
        {
          date: oldDate,
          pages: 5,
          seconds: 900, // 15 mins -> level 2
          byHour: new Array(24).fill(0),
        },
      ]),
    );

    localStorage.setItem(
      STORAGE_KEYS.readerSessionHistory,
      JSON.stringify([
        {
          startedAt: new Date(2026, 11, 3, 9, 0, 0).toISOString(),
          endedAt: new Date(2026, 11, 3, 9, 25, 0).toISOString(),
          seconds: 1500,
          bookSlug: 'of-mice-and-men',
          bookTitle: 'موش‌ها و آدم‌ها',
        },
        {
          startedAt: new Date(2026, 11, 3, 11, 0, 0).toISOString(),
          endedAt: new Date(2026, 11, 3, 11, 20, 0).toISOString(),
          seconds: 1200,
          bookSlug: 'of-mice-and-men',
          bookTitle: 'موش‌ها و آدم‌ها',
        },
      ]),
    );

    render(<MonthlyStreakCalendar />);

    // Title & Jalali month with Persian digits
    expect(screen.getByRole('heading', { name: 'تقویم مطالعه' })).toBeTruthy();
    expect(screen.getByText('آذر ۱۴۰۵')).toBeTruthy();

    // Legend (GitHub style: کمتر -> بیشتر)
    expect(screen.getByText('کمتر')).toBeTruthy();
    expect(screen.getByText('بیشتر')).toBeTruthy();

    // Summary stats
    expect(screen.getByText('کل روزهای فعال')).toBeTruthy();
    expect(screen.getByText('۱۴ روز')).toBeTruthy();
    expect(screen.getByText('زنجیره فعلی')).toBeTruthy();
    expect(screen.getByText('۳ روز')).toBeTruthy();
    expect(screen.getByText('طولانی‌ترین زنجیره')).toBeTruthy();
    expect(screen.getByText('۹ روز')).toBeTruthy();
    expect(screen.getByText(/مطالعه امروز/)).toBeTruthy();
    expect(screen.getAllByText(/۴۵ دقیقه/).length).toBeGreaterThan(0);

    // Detail pill defaults to today when mounted in current month
    const status = screen.getByRole('status');
    expect(status.textContent).toContain('۴۵ دقیقه مطالعه');
    expect(status.textContent).toContain('۲ جلسه');
    expect(status.textContent).toContain('۱۲ صفحه');

    // Ensure no heatmap orange/rose gradient classes exist anywhere
    const section = screen.getByRole('region', { name: 'تقویم مطالعه' });
    expect(section.innerHTML).not.toContain('rose-500');
    expect(section.innerHTML).not.toContain('orange-500');

    // Navigate back 8 months to Farvardin 1405 (April 2026, >12 weeks ago)
    const prevBtn = screen.getByRole('button', { name: 'ماه قبل' });
    for (let i = 0; i < 8; i++) {
      fireEvent.click(prevBtn);
    }
    expect(screen.getByText('فروردین ۱۴۰۵')).toBeTruthy();

    // Historical active day (21 Farvardin = 2026-04-10) must still show its activity!
    const oldDayBtn = screen.getByRole('button', { name: /۲۱ فروردین ۱۴۰۵/ });
    fireEvent.click(oldDayBtn);
    expect(screen.getByRole('status').textContent).toContain('۱۵ دقیقه مطالعه');
    expect(screen.getByRole('status').textContent).toContain('۵ صفحه');

    // Jump back to today
    fireEvent.click(screen.getByRole('button', { name: 'امروز' }));
    expect(screen.getByText('آذر ۱۴۰۵')).toBeTruthy();
  });
});
