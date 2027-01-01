'use client';

import dynamic from 'next/dynamic';
import { BookCard } from '@/components/books/book-card';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { BookListItem } from '@/lib/data';

const DesktopHoverPreview = dynamic(
  () => import('./desktop-hover-preview').then((m) => m.DesktopHoverPreview),
  { ssr: false },
);

const snippetCache = new Map<string, { en: string; fa: string }>();
const snippetInFlight = new Map<string, Promise<{ en: string; fa: string }>>();

async function fetchSnippet(slug: string): Promise<{ en: string; fa: string }> {
  if (snippetCache.has(slug)) return snippetCache.get(slug)!;
  if (snippetInFlight.has(slug)) return snippetInFlight.get(slug)!;
  const p = fetch(`/api/books/${encodeURIComponent(slug)}/snippet`)
    .then((r) => (r.ok ? r.json() : null))
    .then((data: { snippet?: string; snippetFa?: string } | null) => {
      const value = { en: data?.snippet ?? '', fa: data?.snippetFa ?? '' };
      snippetCache.set(slug, value);
      snippetInFlight.delete(slug);
      return value;
    })
    .catch(() => {
      snippetInFlight.delete(slug);
      return { en: '', fa: '' };
    });
  snippetInFlight.set(slug, p);
  return p;
}

export function BookCardWithPreview({
  book,
  progress,
  priority = false,
}: {
  book: BookListItem;
  progress?: number;
  priority?: boolean;
}) {
  const [snippet, setSnippet] = useState<string>('');
  const [snippetFa, setSnippetFa] = useState<string>('');
  const [snippetLoaded, setSnippetLoaded] = useState(false);
  const fetchStartedRef = useRef(false);
  const aliveRef = useRef(true);
  const [isDesktop, setIsDesktop] = useState(false);

  useEffect(() => {
    aliveRef.current = true;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(hover: hover) and (pointer: fine)').matches
    ) {
      setIsDesktop(true);
    }
    return () => {
      aliveRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (fetchStartedRef.current) return;
    if (snippetCache.has(book.slug)) {
      const hit = snippetCache.get(book.slug)!;
      setSnippet(hit.en);
      setSnippetFa(hit.fa);
      setSnippetLoaded(true);
    }
  }, [book.slug]);

  const onHoverStart = useCallback(() => {
    if (fetchStartedRef.current || snippetLoaded) return;
    fetchStartedRef.current = true;
    fetchSnippet(book.slug).then((hit) => {
      if (!aliveRef.current) return;
      setSnippet(hit.en);
      setSnippetFa(hit.fa);
      setSnippetLoaded(true);
    });
  }, [book.slug, snippetLoaded]);

  if (!isDesktop) {
    return (
      <div className="block h-full min-w-0">
        <BookCard book={book} progress={progress} priority={priority} />
      </div>
    );
  }

  return (
    <DesktopHoverPreview
      book={book}
      progress={progress}
      snippet={snippet}
      snippetFa={snippetFa}
      snippetLoaded={snippetLoaded}
      onHoverStart={onHoverStart}
    >
      <BookCard book={book} progress={progress} priority={priority} />
    </DesktopHoverPreview>
  );
}
