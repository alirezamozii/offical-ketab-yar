'use client';

import { lazy, Suspense, useEffect, useState } from 'react';
import { Moon, Search, Sun } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { SiteHeaderAuth } from '@/components/layout/site-header-auth';
import { useThemeToggle } from '@/hooks/use-theme-toggle';

const HeaderSearchModal = lazy(() =>
  import('@/components/layout/header-search-modal').then((module) => ({
    default: module.HeaderSearchModal,
  })),
);

export function SiteHeaderControls() {
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const pathname = usePathname();
  const router = useRouter();
  const { resolvedTheme, toggleTheme } = useThemeToggle();

  useEffect(() => {
    setSearchOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (
        event.key === '/' &&
        !searchOpen &&
        !['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName || '')
      ) {
        event.preventDefault();
        setSearchOpen(true);
      } else if (event.key === 'Escape') setSearchOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [searchOpen]);

  const submit = (event?: React.FormEvent) => {
    event?.preventDefault();
    const value = query.trim();
    if (value) {
      setSearchOpen(false);
      router.push(`/search?q=${encodeURIComponent(value)}`);
    }
  };

  return (
    <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
      <button
        type="button"
        onClick={() => setSearchOpen(true)}
        aria-label="جستجو (/)"
        title="جستجو (/)"
        className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border/50 bg-background/55 text-foreground/80 transition-colors hover:border-gold-500/45 hover:bg-gold-500/10 hover:text-foreground sm:h-10 sm:w-10"
      >
        <Search aria-hidden="true" strokeWidth={2.2} className="h-4.5 w-4.5 sm:h-5 sm:w-5" />
      </button>
      <button
        id="theme-toggle"
        type="button"
        onClick={() => toggleTheme()}
        aria-pressed={resolvedTheme === 'dark'}
        aria-label="تغییر تم روشن/تاریک"
        title="تغییر تم روشن/تاریک"
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-full border border-border/50 bg-background/55 text-foreground/80 transition-colors hover:border-gold-500/45 hover:bg-gold-500/10 hover:text-foreground sm:h-10 sm:w-10"
      >
        <Sun
          aria-hidden="true"
          strokeWidth={2.2}
          className="h-4.5 w-4.5 rotate-0 scale-100 transition-transform duration-150 dark:-rotate-90 dark:scale-0 sm:h-5 sm:w-5"
        />
        <Moon
          aria-hidden="true"
          strokeWidth={2.2}
          className="absolute h-4.5 w-4.5 rotate-90 scale-0 transition-transform duration-150 dark:rotate-0 dark:scale-100 sm:h-5 sm:w-5"
        />
      </button>
      <SiteHeaderAuth />
      {searchOpen && (
        <Suspense fallback={null}>
          <HeaderSearchModal
            open
            query={query}
            setQuery={setQuery}
            onClose={() => setSearchOpen(false)}
            onSubmit={submit}
          />
        </Suspense>
      )}
    </div>
  );
}
