'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';

function NavigationProgressInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchKey = searchParams?.toString() ?? '';

  const [state, setState] = useState<'idle' | 'loading' | 'finishing'>('idle');
  const finishTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const watchdogTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeRef = useRef(false);

  const clearTimers = useCallback(() => {
    if (finishTimerRef.current) {
      clearTimeout(finishTimerRef.current);
      finishTimerRef.current = null;
    }
    if (watchdogTimerRef.current) {
      clearTimeout(watchdogTimerRef.current);
      watchdogTimerRef.current = null;
    }
  }, []);

  const done = useCallback(() => {
    if (!activeRef.current) return;
    activeRef.current = false;
    clearTimers();
    delete document.documentElement.dataset.navigating;
    setState('finishing');
    finishTimerRef.current = setTimeout(() => {
      setState('idle');
    }, 220);
  }, [clearTimers]);

  const start = useCallback(() => {
    clearTimers();
    activeRef.current = true;
    document.documentElement.dataset.navigating = 'true';
    setState('loading');
    watchdogTimerRef.current = setTimeout(() => {
      done();
    }, 10000);
  }, [clearTimers, done]);

  // Complete immediately whenever App Router commits the new pathname/query
  useEffect(() => {
    done();
  }, [pathname, searchKey, done]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
        return;
      }
      const target = e.target as Element | null;
      const anchor = target?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!anchor) return;
      if (anchor.target && anchor.target !== '_self') return;
      if (anchor.hasAttribute('download')) return;

      const rawHref = anchor.getAttribute('href');
      if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('mailto:') || rawHref.startsWith('tel:')) {
        return;
      }

      let dest: URL;
      try {
        dest = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }

      if (dest.origin !== window.location.origin) return;
      // Ignore pure hash scrolls on the exact same page
      if (dest.pathname === window.location.pathname && dest.search === window.location.search) {
        return;
      }

      start();
    };

    const onPopState = () => {
      start();
    };

    document.addEventListener('click', onClick, true);
    window.addEventListener('popstate', onPopState);
    return () => {
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('popstate', onPopState);
      clearTimers();
      delete document.documentElement.dataset.navigating;
    };
  }, [start, clearTimers]);

  if (state === 'idle') return null;

  return (
    <div
      id="navigation-progress"
      role="progressbar"
      aria-label="در حال بارگذاری صفحه"
      aria-valuetext={state === 'finishing' ? 'تکمیل شد' : 'در حال انتقال'}
      className="pointer-events-none fixed inset-x-0 top-0 z-[110] h-[3px] overflow-hidden"
    >
      <div
        className={
          state === 'finishing'
            ? 'h-full w-full bg-gradient-to-l from-gold-300 via-gold-500 to-gold-600 shadow-[0_0_12px_rgba(244,211,94,0.85)] transition-[transform,opacity] duration-200 ease-out opacity-0'
            : 'h-full w-full origin-right bg-gradient-to-l from-gold-300 via-gold-500 to-gold-700 shadow-[0_0_12px_rgba(244,211,94,0.8)] animate-[nav-progress_1.4s_cubic-bezier(0.16,1,0.3,1)_forwards]'
        }
      />
    </div>
  );
}

export function NavigationProgress() {
  return (
    <Suspense fallback={null}>
      <NavigationProgressInner />
    </Suspense>
  );
}
