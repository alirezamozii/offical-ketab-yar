'use client';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Filter, Search, SlidersHorizontal, X } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { FilterChip } from '@/components/library/filter-chip';
import { getGenreLabelFa, type GenreInfo } from '@/lib/genres';
import { toPersianDigits } from '@/lib/typography';
import type { ActiveFilter } from '@/components/library/active-filter-chips';
import { useMemo, useState } from 'react';

export interface MobileFiltersDrawerProps<TStatus extends string = string> {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  activeFiltersCount: number;
  status: TStatus;
  setStatus: (status: TStatus) => void;
  minRating: number;
  setMinRating: (rating: number) => void;
  genre: string;
  setGenre: (genre: string) => void;
  genres: GenreInfo[];
  statusOptions: readonly { readonly value: TStatus; readonly label: string }[];
  ratingOptions: { value: number; label: string }[];
  activeFilters: ActiveFilter[];
  clearAll: () => void;
  filteredCount: number;
  level?: string;
  setLevel?: (level: string) => void;
  levels?: readonly string[];
  sort?: string;
  setSort?: (sort: string) => void;
  sortOptions?: readonly { readonly value: string; readonly label: string }[];
}

export function MobileFiltersDrawer<TStatus extends string = string>({
  open,
  onOpenChange,
  activeFiltersCount,
  status,
  setStatus,
  minRating,
  setMinRating,
  genre,
  setGenre,
  genres,
  statusOptions,
  ratingOptions,
  activeFilters,
  clearAll,
  filteredCount,
  level,
  setLevel,
  levels,
  sort,
  setSort,
  sortOptions,
}: MobileFiltersDrawerProps<TStatus>) {
  const [genreQuery, setGenreQuery] = useState('');

  const visibleGenres = useMemo(() => {
    const q = genreQuery.trim().toLowerCase();
    if (!q) return genres;
    return genres.filter(
      (g) =>
        g.name.toLowerCase().includes(q) ||
        getGenreLabelFa(g.name).toLowerCase().includes(q),
    );
  }, [genres, genreQuery]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-10 shrink-0 gap-1.5 rounded-xl border-border/70 bg-background sm:hidden"
        >
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          فیلتر
          {activeFiltersCount > 0 && (
            <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground tabular-nums">
              {toPersianDigits(activeFiltersCount)}
            </span>
          )}
        </Button>
      </SheetTrigger>
      <SheetContent
        side="bottom"
        dir="rtl"
        aria-describedby={undefined}
        className="inset-x-0 box-border flex max-h-[88dvh] w-full max-w-full flex-col gap-0 overflow-hidden rounded-t-2xl p-0"
      >
        <SheetHeader className="shrink-0 border-b border-border p-0 py-4 ps-[max(1.25rem,env(safe-area-inset-right))] pe-[max(3rem,env(safe-area-inset-left))] text-start">
          <SheetTitle className="flex items-center gap-2 text-base font-bold">
            <Filter className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            فیلترها
          </SheetTitle>
        </SheetHeader>

        <div className="min-h-0 w-full flex-1 space-y-5 overflow-y-auto overflow-x-hidden py-4 ps-[max(1.25rem,env(safe-area-inset-right))] pe-[max(1.25rem,env(safe-area-inset-left))] overscroll-contain">
          {/* Sort (optional) */}
          {sortOptions && setSort && sort !== undefined && (
            <div className="min-w-0 w-full space-y-2">
              <p className="text-xs font-semibold text-muted-foreground">مرتب‌سازی</p>
              <div className="flex min-w-0 w-full flex-wrap gap-2">
                {sortOptions.map((opt) => (
                  <FilterChip
                    key={opt.value}
                    active={sort === opt.value}
                    onClick={() => setSort(opt.value)}
                  >
                    {opt.label}
                  </FilterChip>
                ))}
              </div>
            </div>
          )}

          {/* Level (optional) */}
          {levels && setLevel && level !== undefined && (
            <div className="min-w-0 w-full space-y-2">
              <p className="text-xs font-semibold text-muted-foreground">سطح زبان</p>
              <div className="flex min-w-0 w-full flex-wrap gap-2">
                <FilterChip active={!level} onClick={() => setLevel('')}>
                  همه سطوح
                </FilterChip>
                {levels.map((lv) => (
                  <FilterChip
                    key={lv}
                    active={level === lv}
                    onClick={() => setLevel(level === lv ? '' : lv)}
                  >
                    {lv}
                  </FilterChip>
                ))}
              </div>
            </div>
          )}

          {/* Status pills */}
          <div className="min-w-0 w-full space-y-2">
            <p className="text-xs font-semibold text-muted-foreground">وضعیت مطالعه</p>
            <div className="flex min-w-0 w-full flex-wrap gap-2">
              {statusOptions.map((opt) => (
                <FilterChip
                  key={opt.value}
                  active={status === opt.value}
                  onClick={() => setStatus(opt.value)}
                >
                  {opt.label}
                </FilterChip>
              ))}
            </div>
          </div>

          {/* Rating chips */}
          <div className="min-w-0 w-full space-y-2">
            <p className="text-xs font-semibold text-muted-foreground">حداقل امتیاز</p>
            <div className="flex min-w-0 w-full flex-wrap gap-2">
              {ratingOptions.map((r) => (
                <FilterChip
                  key={r.value}
                  active={minRating === r.value}
                  onClick={() => setMinRating(r.value)}
                >
                  {r.label}
                </FilterChip>
              ))}
            </div>
          </div>

          {/* Genre chips — derived strictly from actual published books; searchable when > 8 */}
          {genres.length > 0 && (
            <div className="min-w-0 w-full space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-muted-foreground">ژانر</p>
                <span className="text-[11px] text-muted-foreground tabular-nums">
                  {toPersianDigits(visibleGenres.length)} مورد
                </span>
              </div>
              {genres.length > 8 && (
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    value={genreQuery}
                    onChange={(e) => setGenreQuery(e.target.value)}
                    placeholder="جستجوی ژانر..."
                    aria-label="جستجوی ژانر"
                    className="h-9 rounded-lg border-border/70 bg-background ps-8 pe-8 text-xs"
                  />
                  {genreQuery && (
                    <button
                      type="button"
                      onClick={() => setGenreQuery('')}
                      aria-label="پاک کردن جستجوی ژانر"
                      className="absolute end-2 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:text-foreground"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              )}
              <div className="flex min-w-0 w-full flex-wrap gap-2">
                {!genreQuery.trim() && (
                  <FilterChip active={!genre} onClick={() => setGenre('')}>
                    همه
                  </FilterChip>
                )}
                {visibleGenres.map((g) => (
                  <FilterChip
                    key={g.name}
                    active={genre === g.name}
                    onClick={() => setGenre(genre === g.name ? '' : g.name)}
                    ariaLabel={`${getGenreLabelFa(g.name)} (${toPersianDigits(g.count)} کتاب)`}
                  >
                    <span className="truncate">{getGenreLabelFa(g.name)}</span>
                    <span className="shrink-0 text-[10px] opacity-70 tabular-nums">
                      ({toPersianDigits(g.count)})
                    </span>
                  </FilterChip>
                ))}
                {visibleGenres.length === 0 && (
                  <p className="py-2 text-xs text-muted-foreground">ژانری با این نام پیدا نشد.</p>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="shrink-0 flex w-full min-w-0 items-center justify-between gap-3 border-t border-border bg-card/95 py-3.5 ps-[max(1.25rem,env(safe-area-inset-right))] pe-[max(1.25rem,env(safe-area-inset-left))] pb-[max(0.875rem,env(safe-area-inset-bottom))] backdrop-blur-sm">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setGenreQuery('');
              clearAll();
            }}
            disabled={activeFilters.length === 0}
            className="shrink-0 gap-1.5"
          >
            <X className="h-4 w-4" aria-hidden="true" />
            پاک کردن
          </Button>
          <Button
            size="sm"
            variant="glow"
            onClick={() => onOpenChange(false)}
            className="min-w-0 flex-1 max-w-[60%] tabular-nums"
          >
            نمایش {filteredCount.toLocaleString('fa-IR')} کتاب
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
