'use client';

import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { getGenreLabelFa, type GenreInfo } from '@/lib/genres';
import { toPersianDigits } from '@/lib/typography';
import { cn } from '@/lib/utils';
import { Check, ChevronDown, Compass, Search, X } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';

/**
 * Scalable searchable multi-column genre picker popover.
 * Handles 5 to 500+ genres cleanly without horizontal rail clutter:
 *  - Instant Persian/English search
 *  - Toggle sort between book count and alphabetical
 *  - Uniform 2-column grid with tabular book counts & crisp checkmark state
 */
export function GenrePickerPopover({
  genres,
  selected,
  onSelect,
  triggerLabel,
  className,
}: {
  genres: GenreInfo[];
  selected: string;
  onSelect: (genre: string) => void;
  triggerLabel?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<'count' | 'alpha'>('count');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? genres.filter(
          (g) =>
            g.name.toLowerCase().includes(q) ||
            getGenreLabelFa(g.name).toLowerCase().includes(q),
        )
      : genres;

    return [...list].sort((a, b) => {
      if (sortBy === 'alpha') {
        return getGenreLabelFa(a.name).localeCompare(getGenreLabelFa(b.name), 'fa');
      }
      return b.count - a.count || getGenreLabelFa(a.name).localeCompare(getGenreLabelFa(b.name), 'fa');
    });
  }, [genres, query, sortBy]);

  const handlePick = (name: string) => {
    onSelect(selected === name ? '' : name);
    setOpen(false);
    setQuery('');
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery('');
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="فیلتر ژانر"
          className={cn(
            'inline-flex h-10 max-w-[165px] shrink-0 cursor-pointer items-center justify-between gap-2 whitespace-nowrap rounded-xl border px-3 text-xs font-medium transition-colors sm:h-11 sm:max-w-[210px] sm:px-3.5',
            selected
              ? 'border-primary/50 bg-primary/10 font-semibold text-primary'
              : 'border-border/70 bg-background text-foreground hover:border-foreground/35',
            className,
          )}
          aria-expanded={open}
        >
          <span className="truncate">
            {triggerLabel ??
              (selected
                ? getGenreLabelFa(selected)
                : `همه ژانرها (${toPersianDigits(genres.length)})`)}
          </span>
          <ChevronDown
            className={cn('h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform duration-150', open && 'rotate-180')}
            aria-hidden="true"
          />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        collisionPadding={16}
        dir="rtl"
        className="w-[380px] max-w-[92vw] overflow-hidden rounded-2xl border border-border/80 bg-popover p-0 shadow-2xl"
      >
        {/* Search & sort header */}
        <div className="space-y-2.5 border-b border-border/60 p-3">
          <div className="relative">
            <Search
              className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="جستجو در میان ژانرها..."
              aria-label="جستجو در میان ژانرها"
              className="h-9 rounded-lg border-border/70 bg-background ps-8 pe-8 text-xs shadow-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="پاک کردن جستجو"
                className="absolute end-2 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:text-foreground"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex items-center justify-between text-[11px]">
            <span className="text-muted-foreground tabular-nums">
              {toPersianDigits(filtered.length)} ژانر
            </span>
            <div className="flex items-center gap-1 rounded-md bg-muted/60 p-0.5">
              <button
                type="button"
                onClick={() => setSortBy('count')}
                className={cn(
                  'rounded px-2 py-0.5 font-medium transition-colors',
                  sortBy === 'count'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                پرکتاب‌ترین
              </button>
              <button
                type="button"
                onClick={() => setSortBy('alpha')}
                className={cn(
                  'rounded px-2 py-0.5 font-medium transition-colors',
                  sortBy === 'alpha'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                الفبا
              </button>
            </div>
          </div>
        </div>

        {/* Clean 2-column scrollable list */}
        <div className="max-h-72 overflow-y-auto p-2 overscroll-contain">
          {!query.trim() && (
            <button
              type="button"
              onClick={() => {
                onSelect('');
                setOpen(false);
              }}
              className={cn(
                'mb-1.5 flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium transition-colors',
                !selected
                  ? 'bg-primary/10 text-primary'
                  : 'text-foreground hover:bg-muted/70',
              )}
            >
              <span>نمایش همه ژانرها</span>
              {!selected && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
            </button>
          )}

          {filtered.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              ژانری با این نام پیدا نشد.
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-1">
              {filtered.map((g) => {
                const isActive = selected === g.name;
                return (
                  <button
                    key={g.name}
                    type="button"
                    onClick={() => handlePick(g.name)}
                    className={cn(
                      'flex min-w-0 items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-start text-xs transition-colors',
                      isActive
                        ? 'bg-primary/10 font-semibold text-primary'
                        : 'text-foreground/90 hover:bg-muted/70',
                    )}
                    title={getGenreLabelFa(g.name)}
                  >
                    <span className="truncate">{getGenreLabelFa(g.name)}</span>
                    <span className="flex shrink-0 items-center gap-1 tabular-nums text-[10px] text-muted-foreground">
                      {toPersianDigits(g.count)}
                      {isActive && <Check className="h-3 w-3 text-primary" aria-hidden="true" />}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Clean footer link to full genres index */}
        <div className="border-t border-border/60 bg-muted/20 px-3 py-2">
          <Link
            href="/library/genres"
            prefetch={false}
            onClick={() => setOpen(false)}
            className="flex items-center justify-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-primary"
          >
            <Compass className="h-3.5 w-3.5" aria-hidden="true" />
            مشاهده صفحه کامل ژانرها
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
