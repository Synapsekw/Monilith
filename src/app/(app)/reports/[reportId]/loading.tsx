import { Skeleton } from "@/components/ui/skeleton";

/**
 * Instant loading fallback for the report builder. Static Server Component —
 * no hooks, no data fetch.
 *
 * Match the builder's initial configuration pane. A wide container can
 * show the preview alongside it.
 */
export default function ReportBuilderLoading() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading report builder"
      className="@container/report flex h-full min-w-0"
    >
      <div className="flex w-full flex-col gap-4 overflow-hidden p-4 @4xl/report:w-80 @4xl/report:border-r">
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-3 w-40" />
        </div>
        {Array.from({ length: 3 }).map((_, i) => (
          <div
            key={i}
            data-testid="builder-section-skeleton"
            className="bg-surface flex flex-col gap-2 rounded-lg border p-3"
          >
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/4" />
          </div>
        ))}
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-3 w-32" />
          <Skeleton className="h-28 w-full" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-9 w-20" />
          <Skeleton className="h-9 w-28" />
        </div>
      </div>

      <div className="hidden flex-1 justify-center overflow-hidden p-6 @4xl/report:flex">
        <Skeleton
          data-testid="builder-preview-skeleton"
          className="h-full w-full max-w-3xl"
        />
      </div>
    </div>
  );
}
