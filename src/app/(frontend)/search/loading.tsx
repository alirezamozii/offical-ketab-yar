import { Skeleton } from '@/components/ui/skeleton';

/**
 * Search loading skeleton — mirrors the open-canvas layout of `search/page.tsx`
 * with zero nested boxes for clean visual continuity.
 */
export default function SearchLoading() {
  return (
    <div className="mx-auto max-w-5xl px-4 pb-24 pt-8 sm:px-6 sm:pt-10 md:pb-16">
      <header className="mb-7 space-y-2 border-b border-border/60 pb-6">
        <Skeleton className="h-9 w-52 sm:h-10 sm:w-64" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </header>

      <span className="sr-only">در حال بارگذاری جستجو…</span>

      <div className="space-y-6">
        <Skeleton className="h-12 w-full rounded-2xl sm:h-14" />

        <div className="flex items-center justify-between border-b border-border/60 pb-3">
          <div className="flex items-center gap-5">
            <Skeleton className="h-5 w-12" />
            <Skeleton className="h-5 w-14" />
            <Skeleton className="h-5 w-14" />
            <Skeleton className="h-5 w-16" />
          </div>
          <Skeleton className="hidden h-8 w-28 sm:block" />
        </div>

        <div className="divide-y divide-border/50">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="space-y-3 py-6">
              <div className="flex items-center gap-3.5">
                <Skeleton className="aspect-[2/3] w-12 shrink-0 rounded-md" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-1/2" />
                  <Skeleton className="h-3 w-1/3" />
                </div>
                <Skeleton className="h-9 w-20 rounded-lg" />
              </div>
              <div className="space-y-1.5 ps-0 sm:ps-[62px]">
                <Skeleton className="h-3.5 w-full" />
                <Skeleton className="h-3.5 w-4/5" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
