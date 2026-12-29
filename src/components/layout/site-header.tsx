import Link from 'next/link';
import { cn } from '@/lib/utils';
import { SiteHeaderControls } from '@/components/layout/site-header-controls';
import { SiteHeaderMobileMenu } from '@/components/layout/site-header-mobile-menu';
import { FOCUS_RING, SITE_NAV_ITEMS, type SiteNavItem } from '@/components/layout/site-header-nav';
import { SiteHeaderRuntime } from '@/components/layout/site-header-runtime';

const PRIMARY_ITEMS = SITE_NAV_ITEMS.filter((item) => item.tier === 'primary');
const SECONDARY_ITEMS = SITE_NAV_ITEMS.filter((item) => item.tier === 'secondary');
const TERTIARY_ITEMS = SITE_NAV_ITEMS.filter((item) => item.tier === 'tertiary');

function NavLink({ item }: { item: SiteNavItem }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      prefetch={false}
      accessKey={item.accessKey}
      data-nav-href={item.href}
      title={`${item.label} (Alt+${item.accessKey.toUpperCase()})`}
      className={cn(
        'group/navlink relative flex items-center gap-1.5 whitespace-nowrap px-2 py-2 text-xs font-bold text-muted-foreground transition-colors duration-200 hover:text-foreground xl:px-2.5 xl:text-sm 2xl:px-3 data-[active=true]:text-gold-600 dark:data-[active=true]:text-gold-400',
        FOCUS_RING,
      )}
    >
      <Icon
        aria-hidden="true"
        className="h-4 w-4 shrink-0 transition-transform duration-300 group-hover/navlink:scale-110 group-data-[active=true]/navlink:text-gold-500 dark:group-data-[active=true]/navlink:text-gold-400"
      />
      <span className="relative z-10">{item.label}</span>
      {item.href === '/dashboard' && (
        <span
          data-dashboard-badge
          hidden
          className="absolute -top-0.5 start-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[9px] font-bold leading-none text-white ring-2 ring-background"
        />
      )}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-2 -bottom-px h-[2.5px] origin-center scale-x-0 overflow-hidden rounded-t-full bg-gradient-to-l from-gold-400 via-gold-500 to-gold-700 transition-transform duration-300 ease-[var(--ease-out-expo)] group-hover/navlink:scale-x-100 group-data-[active=true]/navlink:scale-x-100"
      />
    </Link>
  );
}

export function SiteHeader() {
  return (
    <>
      <SiteHeaderRuntime />
      <div className="fixed inset-x-0 top-0 z-[100] h-[3px] pointer-events-none" aria-hidden="true">
        <div
          id="site-scroll-progress"
          className="h-full w-full origin-right bg-gradient-to-l from-gold-400 via-gold-500 to-gold-700 shadow-[0_0_8px_rgba(244,211,94,0.5)] will-change-transform"
          style={{ transform: 'scaleX(0)' }}
        />
      </div>
      <div
        id="site-header-shell"
        data-scrolled="false"
        className="site-shell-header fixed inset-x-0 top-0 z-50 translate-y-0 px-0 pt-0 opacity-100 pointer-events-none transition-[padding] duration-300 ease-[var(--ease-out-expo)] motion-reduce:transition-none data-[scrolled=true]:px-3 data-[scrolled=true]:pt-2.5 sm:data-[scrolled=true]:px-6 sm:data-[scrolled=true]:pt-3.5"
      >
        <header
          id="site-header"
          data-scrolled="false"
          aria-label="سرصفحه اصلی"
          className="pointer-events-auto no-select mac-glass-header relative mx-auto flex h-16 w-full max-w-full items-center justify-between gap-2 overflow-visible rounded-none border border-transparent border-b-gold-500/20 px-4 motion-reduce:transition-none dark:border-b-border/40 sm:h-20 sm:gap-3 sm:px-8 lg:gap-4 data-[scrolled=true]:h-14 data-[scrolled=true]:max-w-5xl data-[scrolled=true]:rounded-2xl data-[scrolled=true]:border-gold-500/40 data-[scrolled=true]:px-4 dark:data-[scrolled=true]:border-gold-400/25 sm:data-[scrolled=true]:h-[68px] sm:data-[scrolled=true]:rounded-[36px] md:data-[scrolled=true]:px-5 lg:data-[scrolled=true]:max-w-6xl lg:data-[scrolled=true]:px-6"
        >
          <Link
            href="/"
            prefetch={false}
            aria-label="بوکزی — خانه"
            title="بوکزی — زیست‌بومِ کتاب‌های دوزبانه"
            className={cn('group/brand flex shrink-0 items-center gap-2.5 sm:gap-3', FOCUS_RING)}
          >
            <span
              aria-hidden="true"
              className="relative flex h-9 w-9 shrink-0 overflow-hidden rounded-full shadow-md shadow-gold-500/30 ring-2 ring-gold-400/40 sm:h-11 sm:w-11"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- tiny 3KB circular brand icon */}
              <img src="/icons/brand-icon.webp" alt="" width={44} height={44} decoding="async" className="h-full w-full object-cover" />
            </span>
            <span
              className="text-lg font-extrabold tracking-tight text-foreground sm:text-2xl"
              style={{ fontFamily: 'var(--font-vazirmatn), system-ui' }}
            >
              بوکزی
            </span>
          </Link>
          <nav
            aria-label="ناوبری اصلی"
            className="hidden min-w-0 items-center gap-0.5 md:flex lg:gap-1"
          >
            {PRIMARY_ITEMS.map((item) => (
              <NavLink key={item.href} item={item} />
            ))}
            <div className="hidden lg:contents">
              {SECONDARY_ITEMS.map((item) => (
                <NavLink key={item.href} item={item} />
              ))}
            </div>
            <div className="hidden xl:contents">
              {TERTIARY_ITEMS.map((item) => (
                <NavLink key={item.href} item={item} />
              ))}
            </div>
          </nav>
          <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
            <SiteHeaderControls />
            <SiteHeaderMobileMenu />
          </div>
        </header>
      </div>
      <div className="h-16 shrink-0 sm:h-20" aria-hidden="true" />
    </>
  );
}
