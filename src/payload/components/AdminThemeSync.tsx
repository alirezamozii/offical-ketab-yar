'use client';

import { useEffect } from 'react';

/**
 * Keeps the admin panel's `dark` class and `data-theme` attribute in sync with
 * the user's saved theme / system preference. Implemented as a client effect
 * instead of an inline `<script>` so React never warns about a script tag
 * rendered inside the component tree.
 */
export function AdminThemeSync() {
  useEffect(() => {
    try {
      const stored = localStorage.getItem('theme');
      const dark =
        stored === 'dark' ||
        (stored !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
      const el = document.documentElement;
      el.classList.toggle('dark', dark);
      el.setAttribute('data-theme', dark ? 'dark' : 'light');

      const observer = new MutationObserver((mutations) => {
        for (const mutation of mutations) {
          if (mutation.attributeName === 'class') {
            const classDark = el.classList.contains('dark');
            if (el.getAttribute('data-theme') !== (classDark ? 'dark' : 'light')) {
              el.setAttribute('data-theme', classDark ? 'dark' : 'light');
            }
          } else if (mutation.attributeName === 'data-theme') {
            const attrDark = el.getAttribute('data-theme') === 'dark';
            if (el.classList.contains('dark') !== attrDark) {
              el.classList.toggle('dark', attrDark);
            }
          }
        }
      });
      observer.observe(el, {
        attributes: true,
        attributeFilter: ['class', 'data-theme'],
      });

      return () => observer.disconnect();
    } catch {
      // Ignore storage / matchMedia failures in restricted environments.
      return undefined;
    }
  }, []);

  return null;
}
