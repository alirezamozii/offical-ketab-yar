'use client';

/**
 * DailyWordsSection — unified "کلمات روزانه" & "بررسی روزانه" compact widget.
 *
 * Shows a daily practice set of up to 5 words picked deterministically from the
 * user's own saved vocabulary alongside the daily SRS review CTA, avoiding two
 * redundant stacked boxes above the vocabulary toolbar.
 */

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useTTSOrStandalone } from '@/hooks/tts-provider';
import { usePersianLocale } from '@/hooks/use-persian-locale';
import { cn } from '@/lib/utils';
import { BookOpen, CalendarDays, ChevronDown, RotateCw, Target, Volume2 } from 'lucide-react';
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

  // Deterministic per-day pick from the user's own saved words.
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
      className="rounded-2xl border border-gold-400/30 bg-gradient-to-br from-gold-500/[0.06] via-card to-gold-700/[0.04] p-3.5 shadow-sm sm:rounded-3xl sm:p-5"
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id="daily-words-heading"
              className="flex items-center gap-1.5 text-base font-extrabold tracking-tight sm:text-lg"
            >
              <CalendarDays className="h-4 w-4 shrink-0 text-gold-600 dark:text-gold-400 sm:h-5 sm:w-5" />
              کلمات روزانه
            </h2>
            {daily.length > 0 && (
              <Badge
                variant="secondary"
                className="h-5 bg-gold-500/15 px-2 text-[11px] font-semibold text-gold-800 dark:text-gold-300"
              >
                {toPersianDigits(daily.length)} کلمه
              </Badge>
            )}
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">{formatDate(new Date(), 'long')}</p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {daily.length === 0 ? (
            <Button asChild variant="outline" size="sm" className="h-8 gap-1.5 px-3 text-xs">
              <Link href="/library">
                <BookOpen className="h-3.5 w-3.5" />
                کتابخانه
              </Link>
            </Button>
          ) : (
            <>
              <Button
                asChild
                variant="ghost"
                size="sm"
                className="h-8 gap-1 px-2.5 text-xs text-muted-foreground hover:text-foreground"
              >
                <Link href="/library">
                  <BookOpen className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">کتابخانه</span>
                </Link>
              </Button>
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                aria-expanded={expanded}
                aria-label={expanded ? 'جمع‌کردن کلمات روزانه' : 'نمایش کلمات روزانه'}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-border/70 bg-background/70 px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                <span>{expanded ? 'بستن' : 'نمایش'}</span>
                <ChevronDown
                  className={cn(
                    'h-3.5 w-3.5 transition-transform duration-200',
                    expanded && 'rotate-180',
                  )}
                />
              </button>
            </>
          )}
        </div>
      </header>

      {/* Integrated daily SRS review bar */}
      {!loading && dailyReviewCount > 0 && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gold-400/35 bg-background/75 px-3 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gold-500/15 text-gold-700 dark:text-gold-300">
              <Target className="h-3.5 w-3.5" />
            </span>
            <p className="truncate text-xs font-semibold sm:text-sm">
              بررسی روزانه: {toPersianDigits(dailyReviewCount)} واژه آماده مرور
            </p>
          </div>
          <Button asChild variant="glow" size="sm" className="h-8 shrink-0 gap-1.5 px-3 text-xs">
            <Link href="/vocabulary/practice">
              <RotateCw className="h-3.5 w-3.5" />
              مرور همه
            </Link>
          </Button>
        </div>
      )}

      {daily.length === 0 ? (
        <div className="mt-3 rounded-xl border border-dashed border-border/80 bg-background/40 px-4 py-5 text-center text-xs leading-relaxed text-muted-foreground sm:text-sm">
          هنوز واژه‌ای ذخیره نکرده‌ای. موقع مطالعه، کلمه‌های ناآشنا را انتخاب کن تا هر روز برای مرور
          اینجا نمایش داده شوند.
        </div>
      ) : (
        expanded && (
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {daily.map((dw) => {
              const bookTitle = dw.bookSlug
                ? bookTitles[dw.bookSlug] || formatSlugFallback(dw.bookSlug)
                : '';
              return (
                <div
                  key={dw.id}
                  onClick={onSelectWord ? () => onSelectWord(dw) : undefined}
                  className={cn(
                    'flex flex-col gap-1.5 rounded-xl border border-border/60 bg-card/90 p-3 shadow-xs transition-colors hover:border-gold-400/50',
                    onSelectWord && 'cursor-pointer',
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-1 items-center gap-2">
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
                      <h3
                        className="min-w-0 truncate text-sm font-extrabold leading-tight sm:text-base"
                        dir="ltr"
                      >
                        {dw.word}
                      </h3>
                    </div>
                    {dw.translation && (
                      <Badge
                        variant="secondary"
                        className="max-w-[48%] shrink-0 truncate px-2 py-0.5 text-[11px]"
                      >
                        {dw.translation}
                      </Badge>
                    )}
                  </div>

                  {dw.context && (
                    <p className="line-clamp-1 text-[11px] italic text-muted-foreground" dir="ltr">
                      “{dw.context}”
                    </p>
                  )}

                  {dw.bookSlug && (
                    <div className="mt-auto pt-0.5">
                      <Link
                        href={`/books/${dw.bookSlug}`}
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex max-w-full items-center gap-1 text-[11px] text-muted-foreground hover:text-gold-700 dark:hover:text-gold-400"
                      >
                        <BookOpen className="h-3 w-3 shrink-0" />
                        <span className="truncate">{bookTitle}</span>
                      </Link>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )
      )}
    </section>
  );
}
