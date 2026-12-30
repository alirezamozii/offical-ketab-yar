'use client';

import { Button } from '@/components/ui/button';
import { BookOpen, Filter, Library, Lightbulb, Search, SearchX, Sparkles, Undo2 } from 'lucide-react';
import Link from 'next/link';
import { cn } from '@/lib/utils';
import { getGenreLabelFa } from '@/lib/genres';

/**
 * Polished "no results" state — explains what's blocking results, offers a
 * clear-filters CTA, suggests popular genres as one-tap chips, and surfaces
 * a couple of helpful tips so the user knows what to try next.
 */
export function LibraryEmptyState({
  hasFilters,
  popularGenres,
  onClearFilters,
  onPickGenre,
}: {
  hasFilters: boolean;
  popularGenres: string[];
  onClearFilters: () => void;
  onPickGenre: (g: string) => void;
}) {
  return (
    <div className="relative flex flex-col items-center gap-5 overflow-hidden rounded-2xl border border-dashed border-border/70 bg-card/40 px-6 py-14 text-center">
      {/* Ambient gold halo — zero-cost radial gradient for smooth low-end GPU performance. */}
      <div
        className="pointer-events-none absolute -top-12 left-1/2 -z-10 h-44 w-72 -translate-x-1/2 rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(217, 166, 56, 0.14) 0%, rgba(217, 166, 56, 0) 70%)',
        }}
        aria-hidden="true"
      />

      {/* Clean Lucide emblem with layered warm gold aura */}
      <div className="relative flex items-center justify-center">
        <span
          aria-hidden="true"
          className="absolute -inset-3 rounded-3xl bg-gradient-to-br from-gold-400/20 via-primary/10 to-transparent blur-lg"
        />
        <div className="relative flex h-20 w-20 items-center justify-center rounded-2xl border border-gold-500/25 bg-gradient-to-br from-gold-500/15 via-card to-primary/5 text-primary shadow-md shadow-gold-500/10 motion-safe:animate-in motion-safe:zoom-in-75 duration-300">
          {hasFilters ? (
            <SearchX className="h-9 w-9 text-gold-700 dark:text-gold-300" aria-hidden="true" />
          ) : (
            <Library className="h-9 w-9 text-gold-700 dark:text-gold-300" aria-hidden="true" />
          )}
          <span
            aria-hidden="true"
            className="absolute -bottom-1.5 -start-1.5 flex h-7 w-7 items-center justify-center rounded-xl border border-border/70 bg-background text-primary shadow-sm"
          >
            <BookOpen className="h-3.5 w-3.5" />
          </span>
        </div>
      </div>

      <div className="space-y-1.5">
        <h3 className="text-lg font-bold">
          {hasFilters ? 'کتابی با این فیلترها پیدا نشد' : 'هنوز کتابی موجود نیست'}
        </h3>
        <p className="mx-auto max-w-md text-sm text-muted-foreground">
          {hasFilters
            ? 'لطفاً فیلترها را تغییر دهید یا عبارت دیگری را جستجو کنید. می‌توانید از ژانرهای محبوب زیر هم شروع کنید.'
            : 'به‌زودی کتاب‌های جدید اضافه می‌شود. دوباره سر بزنید!'}
        </p>
      </div>

      {hasFilters && popularGenres.length > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-2">
          <span className="text-xs text-muted-foreground">ژانرهای محبوب:</span>
          {popularGenres.slice(0, 6).map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => onPickGenre(g)}
              className={cn(
                'rounded-full border border-border bg-background px-3 py-1 text-xs font-medium',
                'text-muted-foreground transition-all duration-200 hover:-translate-y-0.5 hover:border-gold-500/50 hover:bg-gold-500/5 hover:text-foreground active:scale-95',
              )}
            >
              {getGenreLabelFa(g)}
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
        {hasFilters && (
          <Button onClick={onClearFilters} variant="glow" className="gap-2">
            <Undo2 className="h-4 w-4" />
            پاک کردن همه فیلترها
          </Button>
        )}
        <Button asChild variant="outline" className="gap-2">
          <Link href="/library/genres">
            <Sparkles className="h-4 w-4" />
            مرور بر اساس ژانر
          </Link>
        </Button>
      </div>

      {/* Tip cards — helpful next-steps for the user. */}
      {hasFilters && (
        <div className="mt-2 grid w-full max-w-2xl grid-cols-1 gap-2 sm:grid-cols-2">
          <TipCard
            icon={<Filter className="h-4 w-4" />}
            title="سطح یا امتیاز را کمی بازتر کنید"
            body="گاهی یک سطح پایین‌تر یا امتیاز ۳ به بالا، نتایج بسیار بیشتری نشان می‌دهد."
          />
          <TipCard
            icon={<Search className="h-4 w-4" />}
            title="جستجوی پیشرفته را امتحان کنید"
            body="با تایپ دو حرف در نوار جستجو، تطابق‌های فازی را در همه کتاب‌ها ببینید."
          />
        </div>
      )}
    </div>
  );
}

function TipCard({ icon, title, body }: { icon: React.ReactNode; title: string; body: string }) {
  return (
    <div className="flex items-start gap-2.5 rounded-xl border border-border/60 bg-card/60 p-3 text-right">
      <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gold-500/10 text-gold-700 dark:text-gold-400">
        {icon}
      </span>
      <div className="space-y-0.5 text-right">
        <p className="text-xs font-semibold leading-snug">
          <Lightbulb className="me-1 inline h-3 w-3 text-gold-500" />
          {title}
        </p>
        <p className="text-[11px] leading-relaxed text-muted-foreground">{body}</p>
      </div>
    </div>
  );
}
