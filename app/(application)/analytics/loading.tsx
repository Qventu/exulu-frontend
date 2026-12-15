import { Skeleton } from "@/components/ui/skeleton";

/**
 * Mirror the header, filter row and responsive chart layout.
 */
export default function Loading() {
  return (
    <div className="mx-auto w-full max-w-7xl space-y-8 p-4 md:p-8">
      <div className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-1">
            <Skeleton className="h-8 w-32" />
            <Skeleton className="h-4 w-72 max-w-full" />
          </div>
          <Skeleton className="h-9 w-full sm:w-72" />
        </div>
        <div className="flex flex-wrap justify-between gap-2">
          <Skeleton className="h-10 w-full sm:w-56" />
          <Skeleton className="h-10 w-full sm:w-72" />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-28 rounded-lg" />
        ))}
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Skeleton className="h-9 w-full sm:w-56" />
        <Skeleton className="h-9 w-full sm:w-40" />
      </div>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(24rem,1fr)]">
        <Skeleton className="h-72 rounded-lg" />
        <Skeleton className="h-72 rounded-lg" />
      </div>
    </div>
  );
}
