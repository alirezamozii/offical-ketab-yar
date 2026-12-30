'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { BookOpen, Menu } from 'lucide-react';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { FOCUS_RING, isNavHrefActive, SITE_NAV_ITEMS } from '@/components/layout/site-header-nav';

export function SiteHeaderMobileMenu() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname() || '/';

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button
          type="button"
          aria-label="باز کردن منوی ناوبری"
          aria-expanded={open}
          aria-controls="site-mobile-nav-drawer"
          title="منوی ناوبری"
          className={cn(
            'inline-flex h-9 w-9 items-center justify-center rounded-full border border-border/50 bg-background/55 text-foreground/80 transition-colors hover:border-gold-500/45 hover:bg-gold-500/10 hover:text-foreground sm:h-10 sm:w-10 xl:hidden',
            FOCUS_RING,
          )}
        >
          <Menu aria-hidden="true" strokeWidth={2.2} className="h-5 w-5" />
        </button>
      </SheetTrigger>

      <SheetContent
        id="site-mobile-nav-drawer"
        side="right"
        dir="rtl"
        closeLabel="بستن منوی ناوبری"
        className="w-[min(85vw,20rem)] gap-0 border-border/70 bg-background/95 p-0 backdrop-blur-xl"
      >
        <SheetHeader className="border-b border-border/60 px-5 py-4 text-start">
          <SheetTitle className="flex items-center gap-2.5 text-base font-extrabold">
            <span
              aria-hidden="true"
              className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-gold-400 via-gold-500 to-gold-700 text-white shadow-sm shadow-gold-500/30"
            >
              <BookOpen className="h-4 w-4" strokeWidth={2.2} />
            </span>
            <span style={{ fontFamily: 'var(--font-vazirmatn), system-ui' }}>بوکزی</span>
          </SheetTitle>
          <SheetDescription className="text-xs text-muted-foreground">
            دسترسی سریع به بخش‌های سایت
          </SheetDescription>
        </SheetHeader>

        <nav aria-label="منوی ناوبری موبایل" className="flex-1 overflow-y-auto px-3 py-3">
          <ul className="flex flex-col gap-1">
            {SITE_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = isNavHrefActive(item.href, pathname);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    data-nav-href={item.href}
                    data-active={String(active)}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => setOpen(false)}
                    className={cn(
                      'group/navlink relative flex min-h-11 items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-bold text-muted-foreground transition-colors duration-200 hover:bg-accent/60 hover:text-foreground data-[active=true]:bg-gold-500/10 data-[active=true]:text-gold-600 dark:data-[active=true]:text-gold-400',
                      FOCUS_RING,
                    )}
                  >
                    <Icon
                      aria-hidden="true"
                      className="h-4.5 w-4.5 shrink-0 transition-transform duration-200 group-hover/navlink:scale-110 group-data-[active=true]/navlink:text-gold-500 dark:group-data-[active=true]/navlink:text-gold-400"
                    />
                    <span className="flex-1">{item.label}</span>
                    {item.href === '/dashboard' && (
                      <span
                        data-dashboard-badge
                        hidden
                        className="flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1.5 text-[10px] font-bold leading-none text-white"
                      />
                    )}
                    {active && (
                      <span
                        aria-hidden="true"
                        className="h-2 w-2 rounded-full bg-gold-500 dark:bg-gold-400"
                      />
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </SheetContent>
    </Sheet>
  );
}
