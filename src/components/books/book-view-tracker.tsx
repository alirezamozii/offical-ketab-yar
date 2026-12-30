'use client';

import { useEffect, useRef } from 'react';

/**
 * Fires one lightweight POST /api/books/[slug]/view beacon per page visit
 * so ISR-cached book detail pages increment real database views every time.
 */
export function BookViewTracker({ slug }: { slug: string }) {
  const firedRef = useRef(false);

  useEffect(() => {
    if (firedRef.current || !slug) return;
    firedRef.current = true;
    void fetch(`/api/books/${encodeURIComponent(slug)}/view`, {
      method: 'POST',
      keepalive: true,
    }).catch(() => {});
  }, [slug]);

  return null;
}
