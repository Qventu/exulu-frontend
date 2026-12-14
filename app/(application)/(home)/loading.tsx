import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-8 p-4 md:p-8">
      {/* PageHeader */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
        <div className="space-y-2">
          <Skeleton className="h-8 w-32" />
        </div>
        <Skeleton className="h-9 w-full sm:w-32" />
      </div>

      {[3, 4].map((count) => (
        <div key={count} className="space-y-3">
          <Skeleton className="h-6 w-36" />
          {Array.from({ length: count }, (_, index) => (
            <Skeleton key={index} className="h-12 w-full" />
          ))}
        </div>
      ))}
    </div>
  );
}
