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
      accessKey={item.accessKey}
      data-nav-href={item.href}
      title={`${item.label} (Alt+${item.accessKey.toUpperCase()})`}
      className={cn(
        'group/navlink relative flex items-center gap-1.5 whitespace-nowrap rounded-xl px-2 py-2 text-[13px] font-extrabold text-muted-foreground transition-colors duration-200 hover:bg-gold-500/8 hover:text-foreground lg:text-sm xl:px-2.5 xl:text-[15px] 2xl:gap-2 2xl:px-3.5 data-[active=true]:bg-gold-500/10 data-[active=true]:text-gold-700 dark:data-[active=true]:text-gold-300',
        FOCUS_RING,
      )}
    >
      <Icon
        aria-hidden="true"
        strokeWidth={2.25}
        className="h-[17px] w-[17px] shrink-0 transition-transform duration-300 group-hover/navlink:scale-110 group-data-[active=true]/navlink:text-gold-600 dark:group-data-[active=true]/navlink:text-gold-400 xl:h-[18px] xl:w-[18px]"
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
        className="pointer-events-none absolute inset-x-2.5 -bottom-0.5 h-[3px] origin-center scale-x-0 overflow-hidden rounded-t-full bg-gradient-to-l from-gold-400 via-gold-500 to-gold-700 transition-transform duration-300 ease-[var(--ease-out-expo)] group-hover/navlink:scale-x-100 group-data-[active=true]/navlink:scale-x-100"
      />
    </Link>
  );
}

export function SiteHeader() {
  return (
    <>
      <SiteHeaderRuntime />
      <div className="fixed inset-x-0 top-0 z-[100] h-[3.5px] pointer-events-none" aria-hidden="true">
        <div
          id="site-scroll-progress"
          className="h-full w-full origin-right bg-gradient-to-l from-gold-400 via-gold-500 to-gold-700 shadow-[0_0_10px_rgba(244,211,94,0.6)] will-change-transform"
          style={{ transform: 'scaleX(0)' }}
        />
      </div>
      <div
        id="site-header-shell"
        data-scrolled="false"
        className="site-shell-header fixed inset-x-0 top-0 z-50 translate-y-0 px-0 pt-0 opacity-100 pointer-events-none transition-[padding] duration-300 ease-[var(--ease-out-expo)] motion-reduce:transition-none data-[scrolled=true]:px-3 data-[scrolled=true]:pt-2.5 sm:data-[scrolled=true]:px-5 sm:data-[scrolled=true]:pt-4"
      >
        <header
          id="site-header"
          data-scrolled="false"
          aria-label="سرصفحه اصلی"
          className="pointer-events-auto no-select mac-glass-header relative mx-auto flex h-[72px] w-full max-w-full items-center justify-between gap-2.5 overflow-visible rounded-none border border-transparent border-b-gold-500/25 px-4 motion-reduce:transition-none dark:border-b-border/50 sm:h-[88px] sm:gap-3.5 sm:px-8 lg:gap-4 lg:px-10 xl:gap-5 data-[scrolled=true]:h-16 data-[scrolled=true]:max-w-6xl data-[scrolled=true]:rounded-2xl data-[scrolled=true]:border-gold-500/45 data-[scrolled=true]:px-4 dark:data-[scrolled=true]:border-gold-400/30 sm:data-[scrolled=true]:h-[76px] sm:data-[scrolled=true]:rounded-[36px] md:data-[scrolled=true]:px-6 lg:data-[scrolled=true]:max-w-7xl 2xl:data-[scrolled=true]:px-7"
        >
          <Link
            href="/"
            aria-label="بوکزی — خانه"
            title="بوکزی — زیست‌بومِ کتاب‌های دوزبانه"
            className={cn('group/brand flex shrink-0 items-center gap-2.5 sm:gap-3.5', FOCUS_RING)}
          >
            <span
              aria-hidden="true"
              className="relative flex h-10 w-10 shrink-0 overflow-hidden rounded-full shadow-lg shadow-gold-500/35 ring-2 ring-gold-400/55 transition-transform duration-300 group-hover/brand:scale-105 sm:h-12 sm:w-12"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- tiny 3KB circular brand icon */}
              <img src="/icons/brand-icon.webp" alt="" width={48} height={48} decoding="async" className="h-full w-full object-cover" />
            </span>
            <span
              className="text-xl font-black tracking-tight text-foreground sm:text-[26px]"
              style={{ fontFamily: 'var(--font-vazirmatn), system-ui' }}
            >
              بوکزی
            </span>
          </Link>
          <nav
            aria-label="ناوبری اصلی"
            className="hidden min-w-0 items-center gap-0.5 md:flex lg:gap-1 2xl:gap-1.5"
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
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <SiteHeaderControls />
            <SiteHeaderMobileMenu />
          </div>
        </header>
      </div>
      <div className="h-[72px] shrink-0 sm:h-[88px]" aria-hidden="true" />
    </>
  );
}
