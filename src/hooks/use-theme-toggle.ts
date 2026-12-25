'use client';

import type React from 'react';
import { useCallback, useEffect, useState } from 'react';
import {
  THEME_CHANGE_EVENT,
  THEME_STORAGE_KEY,
  applyRootDarkClass,
  getActiveWaveTargetIsDark,
  resolveThemeIsDark,
  startOrReverseThemeWave,
  syncWaveBaseTheme,
} from '@/lib/theme-transition';

export type ThemeToggleEvent =
  | React.MouseEvent
  | MouseEvent
  | TouchEvent
  | { clientX: number; clientY: number; currentTarget?: EventTarget | null }
  | null;

function readStoredTheme(): 'light' | 'dark' | 'system' {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return stored === 'light' || stored === 'dark' ? stored : 'system';
  } catch {
    return 'system';
  }
}

export function useThemeToggle() {
  const [theme, setThemeState] = useState<'light' | 'dark' | 'system'>('system');
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>('light');

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');

    const syncFromStorage = (suppressTransitions: boolean) => {
      const activeTarget = getActiveWaveTargetIsDark();
      if (activeTarget !== null) {
        setThemeState(readStoredTheme());
        setResolvedTheme(activeTarget ? 'dark' : 'light');
        return;
      }
      const currentSelected = readStoredTheme();
      const resolvedIsDark = resolveThemeIsDark(currentSelected);
      applyRootDarkClass(resolvedIsDark, suppressTransitions);
      syncWaveBaseTheme(resolvedIsDark);
      setThemeState(currentSelected);
      setResolvedTheme(resolvedIsDark ? 'dark' : 'light');
    };

    syncFromStorage(false);

    const onMediaChange = () => syncFromStorage(true);
    const onStorage = (event: StorageEvent) => {
      if (event.key === THEME_STORAGE_KEY || event.key === null) {
        syncFromStorage(true);
      }
    };
    const onThemeChange = (event: Event) => {
      const detail = (
        event as CustomEvent<{ theme: 'light' | 'dark' | 'system'; resolved: 'light' | 'dark' }>
      ).detail;
      if (!detail) return;
      setThemeState(detail.theme);
      setResolvedTheme(detail.resolved);
    };

    media.addEventListener('change', onMediaChange);
    window.addEventListener('storage', onStorage);
    window.addEventListener(THEME_CHANGE_EVENT, onThemeChange);
    return () => {
      media.removeEventListener('change', onMediaChange);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(THEME_CHANGE_EVENT, onThemeChange);
    };
  }, []);

  const setTheme = useCallback((nextTheme: string) => {
    const selected: 'light' | 'dark' | 'system' =
      nextTheme === 'light' || nextTheme === 'dark' ? nextTheme : 'system';
    const resolvedIsDark = resolveThemeIsDark(selected);

    setThemeState(selected);
    setResolvedTheme(resolvedIsDark ? 'dark' : 'light');
    startOrReverseThemeWave(selected, resolvedIsDark);
  }, []);

  const toggleTheme = useCallback(
    (targetThemeOrEvent?: string | ThemeToggleEvent, _eventArg?: ThemeToggleEvent) => {
      const targetTheme = typeof targetThemeOrEvent === 'string' ? targetThemeOrEvent : undefined;
      const activeTarget = getActiveWaveTargetIsDark();
      const currentIsDark =
        activeTarget !== null
          ? activeTarget
          : typeof document !== 'undefined'
            ? document.documentElement.classList.contains('dark')
            : resolvedTheme === 'dark';
      const current: 'light' | 'dark' = currentIsDark ? 'dark' : 'light';
      const nextTheme = targetTheme ?? (current === 'dark' ? 'light' : 'dark');

      if (
        targetTheme &&
        targetTheme === theme &&
        activeTarget === null &&
        (targetTheme !== 'system' || resolvedTheme === current)
      ) {
        return;
      }

      setTheme(nextTheme);
    },
    [resolvedTheme, theme, setTheme],
  );

  return {
    theme,
    resolvedTheme,
    systemTheme: undefined,
    setTheme,
    toggleTheme,
    isDark: resolvedTheme === 'dark',
    isTransitioning: false,
  };
}
