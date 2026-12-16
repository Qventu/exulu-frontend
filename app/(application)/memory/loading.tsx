import { Skeleton } from "@/components/ui/skeleton";
import { PageShell } from "@/components/primitives/page-shell";

export default function Loading() {
  return (
    <PageShell>
      <div className="space-y-3">
        <Skeleton className="h-9 w-40" />
        <Skeleton className="h-5 w-96 max-w-full" />
      </div>
      <Skeleton className="h-12 w-full" />
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1.8fr)_minmax(290px,1fr)]">
        {[0, 1].map((i) => (
          <div key={i} className="space-y-4">
            <Skeleton className="h-9 w-40" />
            <Skeleton className="h-80 rounded-2xl" />
          </div>
        ))}
      </div>
    </PageShell>
  );
}
