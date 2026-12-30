import { Skeleton } from '@/components/ui/skeleton';

/**
 * Universal fallback loading boundary for any frontend route without a
 * dedicated loading.tsx so clicks transition instantly instead of freezing
 * on the outgoing page.
 */
export default function FrontendLoading() {
  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6">
      <div className="mb-8 space-y-3">
        <Skeleton className="h-5 w-28 rounded-full" />
        <Skeleton className="h-9 w-56 sm:w-72" />
        <Skeleton className="h-4 w-full max-w-xl" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="space-y-3 rounded-2xl border border-border/60 bg-card/70 p-5">
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-4/5" />
          </div>
        ))}
      </div>
    </div>
  );
}
