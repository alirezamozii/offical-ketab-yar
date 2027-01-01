'use client';

/**
 * DailyWordsSection — single flat, unified "کلمات روزانه" & "بررسی روزانه" strip.
 *
 * Avoids nested box-in-box cards: one clean surface with a single header row
 * combining the daily word count, date, SRS due count, and primary "مرور همه" CTA,
 * plus a compact flat list of today's words separated by subtle hairlines.
 */

import { Button } from '@/components/ui/button';
import { useTTSOrStandalone } from '@/hooks/tts-provider';
import { usePersianLocale } from '@/hooks/use-persian-locale';
import { cn } from '@/lib/utils';
import { BookOpen, CalendarDays, ChevronDown, RotateCw, Volume2 } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';

export interface DailySavedWord {
  id: string;
  word: string;
  definition: string;
  translation: string;
  context: string;
  bookSlug: string;
  createdAt?: string;
}

const WORDS_PER_DAY = 5;

/** FNV-1a → mulberry32 deterministic PRNG from a string seed. */
function seededRandom(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let state = h >>> 0;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function todayKey(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatSlugFallback(slug: string): string {
  return slug
    .split('-')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function DailyWordsSection({
  savedWords,
  dailyReviewCount = 0,
  bookTitles = {},
  loading = false,
  onSelectWord,
}: {
  savedWords: DailySavedWord[];
  dailyReviewCount?: number;
  bookTitles?: Record<string, string>;
  loading?: boolean;
  onSelectWord?: (word: DailySavedWord) => void;
}) {
  const { toPersianDigits, formatDate } = usePersianLocale();
  const [expanded, setExpanded] = useState(true);
  const tts = useTTSOrStandalone();

  const daily = useMemo(() => {
    if (savedWords.length === 0) return [];
    const rng = seededRandom(`daily-words:${todayKey()}`);
    const pool = [...savedWords];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, Math.min(WORDS_PER_DAY, pool.length));
  }, [savedWords]);

  function speak(w: string) {
    if (!w) return;
    void tts.speak(w, 'en');
  }

  return (
    <section
      aria-labelledby="daily-words-heading"
      className="rounded-2xl border border-border/70 bg-card/85 shadow-xs"
    >
      {/* Unified header row — no inner nested banners */}
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 px-4 py-3 sm:px-5 sm:py-3.5">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <h2
              id="daily-words-heading"
              className="flex items-center gap-1.5 text-sm font-extrabold tracking-tight sm:text-base"
            >
              <CalendarDays className="h-4 w-4 shrink-0 text-gold-600 dark:text-gold-400" />
              کلمات روزانه
            </h2>
            {daily.length > 0 && (
              <span className="text-xs font-medium text-muted-foreground">
                {toPersianDigits(daily.length)} کلمه · {formatDate(new Date(), 'long')}
              </span>
            )}
            {daily.length === 0 && (
              <span className="text-xs text-muted-foreground">{formatDate(new Date(), 'long')}</span>
            )}
          </div>
          {!loading && dailyReviewCount > 0 && (
            <p className="text-xs font-semibold text-gold-700 dark:text-gold-300">
              بررسی روزانه: {toPersianDigits(dailyReviewCount)} واژه آماده مرور
            </p>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {!loading && dailyReviewCount > 0 && (
            <Button asChild variant="glow" size="sm" className="h-8 gap-1.5 px-3 text-xs">
              <Link href="/vocabulary/practice">
                <RotateCw className="h-3.5 w-3.5" />
                مرور همه
              </Link>
            </Button>
          )}
          <Button
            asChild
            variant="ghost"
            size="sm"
            className="h-8 gap-1 px-2.5 text-xs text-muted-foreground hover:text-foreground"
          >
            <Link href="/library">
              <BookOpen className="h-3.5 w-3.5" />
              <span className={daily.length > 0 ? 'hidden sm:inline' : ''}>کتابخانه</span>
            </Link>
          </Button>
          {daily.length > 0 && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={expanded}
              aria-label={expanded ? 'جمع‌کردن کلمات روزانه' : 'نمایش کلمات روزانه'}
              className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
            >
              <span>{expanded ? 'بستن' : 'نمایش'}</span>
              <ChevronDown
                className={cn(
                  'h-3.5 w-3.5 transition-transform duration-200',
                  expanded && 'rotate-180',
                )}
              />
            </button>
          )}
        </div>
      </header>

      {/* Content — flat hairline-separated rows (zero nested boxes) */}
      {daily.length === 0 ? (
        <p className="border-t border-border/50 px-4 py-4 text-center text-xs leading-relaxed text-muted-foreground sm:px-5 sm:text-sm">
          هنوز واژه‌ای ذخیره نکرده‌ای. موقع مطالعه، کلمه‌های ناآشنا را انتخاب کن تا هر روز برای مرور
          اینجا نمایش داده شوند.
        </p>
      ) : (
        expanded && (
          <ul className="divide-y divide-border/50 border-t border-border/50">
            {daily.map((dw) => {
              const bookTitle = dw.bookSlug
                ? bookTitles[dw.bookSlug] || formatSlugFallback(dw.bookSlug)
                : '';
              return (
                <li
                  key={dw.id}
                  onClick={onSelectWord ? () => onSelectWord(dw) : undefined}
                  className={cn(
                    'flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-4 py-2.5 transition-colors hover:bg-muted/40 sm:px-5',
                    onSelectWord && 'cursor-pointer',
                  )}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        speak(dw.word);
                      }}
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gold-500/15 text-gold-700 transition-transform hover:scale-105 dark:text-gold-400"
                      aria-label={`تلفظ ${dw.word}`}
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                    </button>
                    <div className="flex min-w-0 flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                      <span
                        className="truncate text-sm font-extrabold leading-tight sm:text-[15px]"
                        dir="ltr"
                      >
                        {dw.word}
                      </span>
                      {dw.translation && (
                        <span className="truncate text-xs font-medium text-muted-foreground sm:text-sm">
                          {dw.translation}
                        </span>
                      )}
                    </div>
                  </div>

                  {dw.bookSlug && (
                    <Link
                      href={`/books/${dw.bookSlug}`}
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex max-w-[45%] shrink-0 items-center gap-1 text-[11px] text-muted-foreground transition-colors hover:text-gold-700 dark:hover:text-gold-400 sm:text-xs"
                    >
                      <BookOpen className="h-3 w-3 shrink-0" />
                      <span className="truncate">{bookTitle}</span>
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        )
      )}
    </section>
  );
}
