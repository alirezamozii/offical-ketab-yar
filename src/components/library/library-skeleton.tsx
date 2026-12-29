import { Skeleton } from '@/components/ui/skeleton';

/**
 * Compact skeleton matching the real BookCard & BookListItemRow geometry
 * so there is zero layout shift when books stream in or filters update.
 */
export function LibrarySkeleton({
  count = 12,
  view = 'grid',
}: {
  count?: number;
  view?: 'grid' | 'list';
}) {
  if (view === 'list') {
    return (
      <div className="space-y-3" aria-hidden="true">
        {Array.from({ length: Math.min(count, 8) }).map((_, i) => (
          <ListRowSkeleton key={i} />
        ))}
      </div>
    );
  }
  return (
    <div
      className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6"
      aria-hidden="true"
    >
      {Array.from({ length: count }).map((_, i) => (
        <GridCardSkeleton key={i} />
      ))}
    </div>
  );
}

function GridCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-xl border border-border/60 bg-card">
      <Skeleton className="aspect-[2/3] w-full rounded-none" />
      <div className="space-y-1.5 p-2.5 sm:p-3">
        <Skeleton className="h-3.5 w-3/4 rounded" />
        <Skeleton className="h-2.5 w-1/2 rounded" />
      </div>
    </div>
  );
}

function ListRowSkeleton() {
  return (
    <div className="flex gap-3.5 rounded-xl border border-border/60 bg-card p-3 sm:gap-4 sm:p-4">
      <Skeleton className="aspect-[2/3] w-18 shrink-0 rounded-lg sm:w-22" />
      <div className="flex flex-1 flex-col gap-2 py-0.5">
        <Skeleton className="h-4 w-1/2 rounded" />
        <Skeleton className="h-3 w-1/3 rounded" />
        <Skeleton className="h-3 w-full rounded" />
        <Skeleton className="mt-auto h-3 w-2/5 rounded" />
      </div>
    </div>
  );
}
