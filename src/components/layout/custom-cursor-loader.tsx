'use client';

import { useEffect, useState, type ComponentType } from 'react';

/**
 * Tiny desktop-only loader (~0.3 KB).
 * On phones/tablets (coarse pointer), the CustomCursor SVG chunk
 * is NEVER fetched or downloaded.
 */
export function CustomCursorLoader() {
  const [CursorComp, setCursorComp] = useState<ComponentType | null>(null);

  useEffect(() => {
    const mq = window.matchMedia('(pointer: fine) and (hover: hover)');
    if (!mq.matches) return;

    let cancelled = false;
    import('./custom-cursor').then((mod) => {
      if (!cancelled) setCursorComp(() => mod.CustomCursor);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  if (!CursorComp) return null;
  return <CursorComp />;
}
