import { Skeleton } from '@/components/ui/skeleton';

export default function ProLoading() {
  return (
    <div className="mx-auto max-w-6xl px-4 pb-14 pt-6 sm:px-6">
      <div className="mx-auto flex max-w-2xl flex-col items-center space-y-3 text-center">
        <Skeleton className="h-6 w-28 rounded-full" />
        <Skeleton className="h-10 w-72 sm:w-96" />
        <div className="flex flex-wrap justify-center gap-2 pt-1">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-7 w-20 rounded-full" />
          ))}
        </div>
      </div>
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-80 w-full rounded-3xl" />
        ))}
      </div>
    </div>
  );
}
