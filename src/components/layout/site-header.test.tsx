import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

let mockPathname = '/';

vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

vi.mock('@/components/layout/site-header-controls', () => ({
  SiteHeaderControls: () => <div data-testid="site-header-controls" />,
}));

import { SiteHeader } from './site-header';
import { SITE_NAV_ITEMS } from './site-header-nav';

describe('SiteHeader', () => {
  beforeEach(() => {
    mockPathname = '/';
  });

  it('removes the "بیشتر" details dropdown and scopes NavLink hover underlines with group/navlink', () => {
    const { container } = render(<SiteHeader />);

    expect(container.querySelector('details')).toBeNull();
    expect(screen.queryByText('بیشتر')).not.toBeInTheDocument();

    const nav = screen.getByRole('navigation', { name: 'ناوبری اصلی' });
    const links = within(nav).getAllByRole('link');
    expect(links).toHaveLength(SITE_NAV_ITEMS.length);

    for (const link of links) {
      expect(link.className).toContain('group/navlink');
      expect(link.className).not.toMatch(/(?:^|\s)group(?:\s|$)/);

      const underline = link.querySelector('span[aria-hidden="true"]:last-child');
      expect(underline).not.toBeNull();
      expect(underline?.className).toContain('group-hover/navlink:scale-x-100');
      expect(underline?.className).toContain('group-data-[active=true]/navlink:scale-x-100');
      expect(underline?.className).not.toMatch(/(?:^|\s)group-hover:scale-x-100(?:\s|$)/);
    }
  });

  it('prioritizes desktop nav links across md, lg, and xl breakpoints and marks active route via SiteHeaderRuntime', () => {
    mockPathname = '/library';
    render(<SiteHeader />);

    const nav = screen.getByRole('navigation', { name: 'ناوبری اصلی' });
    expect(nav.className).toContain('hidden');
    expect(nav.className).toContain('md:flex');

    const secondaryContainer = within(nav).getByText('بلاگ').closest('div');
    const tertiaryContainer = within(nav).getByText('واژگان').closest('div');
    expect(secondaryContainer?.className).toContain('hidden lg:contents');
    expect(tertiaryContainer?.className).toContain('hidden xl:contents');

    const libraryLink = within(nav).getByRole('link', { name: 'کتابخانه' });
    const homeLink = within(nav).getByRole('link', { name: 'خانه' });
    expect(libraryLink).toHaveAttribute('data-active', 'true');
    expect(libraryLink).toHaveAttribute('aria-current', 'page');
    expect(homeLink).toHaveAttribute('data-active', 'false');
    expect(homeLink).not.toHaveAttribute('aria-current');
  });

  it('opens the RTL mobile hamburger drawer on smaller screens, highlights active link, and closes on link click', () => {
    mockPathname = '/quotes';
    render(<SiteHeader />);

    const menuButton = screen.getByRole('button', { name: 'باز کردن منوی ناوبری' });
    expect(menuButton.className).toContain('xl:hidden');
    expect(menuButton).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(menuButton);

    expect(menuButton).toHaveAttribute('aria-expanded', 'true');
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('dir', 'rtl');

    const mobileNav = within(dialog).getByRole('navigation', { name: 'منوی ناوبری موبایل' });
    const mobileLinks = within(mobileNav).getAllByRole('link');
    expect(mobileLinks).toHaveLength(SITE_NAV_ITEMS.length);

    const activeMobileLink = within(mobileNav).getByRole('link', { name: 'کوت‌ها' });
    expect(activeMobileLink).toHaveAttribute('data-active', 'true');
    expect(activeMobileLink).toHaveAttribute('aria-current', 'page');

    fireEvent.click(activeMobileLink);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
