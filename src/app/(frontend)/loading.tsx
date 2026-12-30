import { Skeleton } from '@/components/ui/skeleton';

/**
 * Home & frontend loading skeleton matching the real Bookzi home layout:
 * Hero section -> Stats bar -> Book covers row -> Book of the Day -> Genres strip.
 */
export default function FrontendLoading() {
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-16 pt-6 sm:px-6 lg:px-8" dir="rtl">
      {/* Hero section skeleton */}
      <section className="grid items-center gap-8 pb-10 pt-4 lg:grid-cols-12 lg:gap-12">
        <div className="space-y-5 lg:col-span-7">
          <Skeleton className="h-7 w-40 rounded-full" />
          <div className="space-y-3">
            <Skeleton className="h-11 w-4/5 sm:h-14" />
            <Skeleton className="h-11 w-3/5 sm:h-14" />
          </div>
          <div className="space-y-2">
            <Skeleton className="h-4 w-full max-w-xl" />
            <Skeleton className="h-4 w-4/5 max-w-lg" />
          </div>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Skeleton className="h-12 w-40 rounded-xl" />
            <Skeleton className="h-12 w-36 rounded-xl" />
          </div>
        </div>
        <div className="hidden lg:col-span-5 lg:flex lg:justify-center">
          <Skeleton className="aspect-[3/4] w-full max-w-[300px] rounded-3xl" />
        </div>
      </section>

      {/* Stats bar skeleton */}
      <section className="mb-12 grid grid-cols-2 gap-3 rounded-2xl border border-border/60 bg-card/70 p-4 sm:grid-cols-4 sm:gap-4 sm:p-5">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex flex-col items-center gap-2 py-1">
            <Skeleton className="h-7 w-16" />
            <Skeleton className="h-3.5 w-24" />
          </div>
        ))}
      </section>

      {/* Most read / recently added books row skeleton */}
      <section className="mb-12 space-y-5">
        <div className="flex items-center justify-between">
          <Skeleton className="h-7 w-44" />
          <Skeleton className="h-5 w-24 rounded-full" />
        </div>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="space-y-2.5">
              <Skeleton className="aspect-[2/3] w-full rounded-2xl" />
              <Skeleton className="h-4 w-4/5" />
              <Skeleton className="h-3.5 w-1/2" />
            </div>
          ))}
        </div>
      </section>

      {/* Book of the day skeleton */}
      <section className="mb-12 grid gap-6 rounded-3xl border border-border/60 bg-card/70 p-6 sm:grid-cols-12 sm:p-8">
        <div className="flex justify-center sm:col-span-4">
          <Skeleton className="aspect-[2/3] w-full max-w-[200px] rounded-2xl" />
        </div>
        <div className="flex flex-col justify-center space-y-4 sm:col-span-8">
          <Skeleton className="h-6 w-28 rounded-full" />
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-4 w-full max-w-xl" />
          <Skeleton className="h-4 w-5/6 max-w-lg" />
          <div className="pt-2">
            <Skeleton className="h-11 w-36 rounded-xl" />
          </div>
        </div>
      </section>

      {/* Genres strip skeleton */}
      <section className="space-y-4">
        <Skeleton className="h-6 w-32" />
        <div className="flex flex-wrap gap-2.5">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-24 rounded-full" />
          ))}
        </div>
      </section>
    </div>
  );
}
