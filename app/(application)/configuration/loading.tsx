import { PageShell } from "@/components/primitives/page-shell";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <PageShell className="space-y-5 md:space-y-8">
      <div className="flex justify-between gap-4">
        <div className="min-w-0 space-y-2">
          <Skeleton className="h-8 w-32" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <Skeleton className="h-10 w-10 shrink-0 md:w-32" />
      </div>
      <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_368px]">
        <div className="space-y-6">
          <Skeleton className="h-11 w-full sm:w-72" />
          <Skeleton className="h-10 w-full xl:hidden" />
          {[8, 7].map((count) => (
            <div className="space-y-3" key={count}>
              <Skeleton className="h-5 w-28" />
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {Array.from({ length: count }, (_, index) => (
                  <Skeleton
                    key={index}
                    className={count === 8 ? "h-20" : "h-36"}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
        <Skeleton className="hidden h-[32rem] w-full rounded-xl xl:block" />
      </div>
    </PageShell>
  );
}
