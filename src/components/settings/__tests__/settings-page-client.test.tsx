import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Switch } from '@/components/ui/switch';
import { SettingsPageClient } from '@/components/settings/settings-page-client';

vi.mock('next-auth/react', () => ({
  useSession: () => ({ status: 'unauthenticated', data: null }),
  signOut: vi.fn(),
}));

vi.mock('@/hooks/use-theme-toggle', () => ({
  useThemeToggle: () => ({
    theme: 'light',
    resolvedTheme: 'light',
    toggleTheme: vi.fn(),
  }),
}));

vi.mock('@/hooks/use-persian-locale', () => ({
  usePersianLocale: () => ({
    toPersianDigits: (val: string | number) => String(val),
  }),
}));

vi.mock('@/lib/notifications', () => ({
  getNotificationPermission: () => 'default',
  notificationsSupported: () => false,
  requestNotificationPermission: vi.fn(),
  sendTestNotification: vi.fn(),
  setNotifBannerDismissed: vi.fn(),
}));

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('Switch', () => {
  it('uses :dir(rtl) thumb positioning with symmetric track padding', () => {
    render(<Switch aria-label="کاهش حرکت" defaultChecked={false} />);
    const root = screen.getByRole('switch', { name: 'کاهش حرکت' });
    const thumb = root.querySelector('[data-slot="switch-thumb"]');

    expect(root.className).toContain('h-5');
    expect(root.className).toContain('w-9');
    expect(root.className).toContain('p-0.5');
    expect(thumb).not.toBeNull();
    expect(thumb?.className).toContain('size-4');
    expect(thumb?.className).toContain('data-[state=unchecked]:translate-x-0');
    expect(thumb?.className).toContain('data-[state=checked]:translate-x-full');
    expect(thumb?.className).toContain('[&:dir(rtl)]:data-[state=checked]:-translate-x-full');
    expect(thumb?.className).not.toContain('rtl:data-[state=checked]');

    expect(root).toHaveAttribute('aria-checked', 'false');
    expect(thumb).toHaveAttribute('data-state', 'unchecked');

    fireEvent.click(root);
    expect(root).toHaveAttribute('aria-checked', 'true');
    expect(thumb).toHaveAttribute('data-state', 'checked');
  });
});

describe('SettingsPageClient', () => {
  it('removes the "درباره" tab from both desktop and mobile navigation and sets dir="rtl" on Tabs', () => {
    render(<SettingsPageClient />);

    const desktopList = screen.getByRole('tablist', { name: 'بخش‌های تنظیمات' });
    const mobileList = screen.getByRole('tablist', { name: 'بخش‌های تنظیمات (موبایل)' });

    expect(desktopList.closest('[data-slot="tabs"]')).toHaveAttribute('dir', 'rtl');

    expect(within(desktopList).queryByRole('tab', { name: /درباره/ })).toBeNull();
    expect(within(mobileList).queryByRole('tab', { name: /درباره/ })).toBeNull();
    expect(screen.queryByText('درباره بوکزی')).toBeNull();

    expect(within(desktopList).getAllByRole('tab')).toHaveLength(6);
    expect(within(mobileList).getAllByRole('tab')).toHaveLength(6);
  });

  it('toggles "کاهش حرکت" switch in Accessibility section cleanly', () => {
    render(<SettingsPageClient />);

    const desktopList = screen.getByRole('tablist', { name: 'بخش‌های تنظیمات' });
    const accTab = within(desktopList).getByRole('tab', { name: /دسترسی‌پذیری/ });
    fireEvent.mouseDown(accTab, { button: 0 });
    fireEvent.click(accTab);

    const reducedMotionSwitch = screen.getByRole('switch', { name: 'کاهش حرکت' });
    expect(reducedMotionSwitch).toHaveAttribute('aria-checked', 'false');

    fireEvent.click(reducedMotionSwitch);
    expect(reducedMotionSwitch).toHaveAttribute('aria-checked', 'true');
    expect(reducedMotionSwitch.querySelector('[data-slot="switch-thumb"]')).toHaveAttribute(
      'data-state',
      'checked',
    );
  });

  it('retains onboarding reset inside Data section', () => {
    render(<SettingsPageClient />);

    const desktopList = screen.getByRole('tablist', { name: 'بخش‌های تنظیمات' });
    const dataTab = within(desktopList).getByRole('tab', { name: /داده‌ها/ });
    fireEvent.mouseDown(dataTab, { button: 0 });
    fireEvent.click(dataTab);

    expect(screen.getByRole('button', { name: /بازنشانی معرفی/ })).toBeInTheDocument();
  });
});
