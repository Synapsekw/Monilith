import { Skeleton } from "@/components/ui/skeleton";

/** Loading state for the goals page: header, tabs, summary cards, goal cards.
 *  Static, 0 data fetch. */
export function GoalsSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading goals"
      className="flex h-full flex-col"
    >
      <div
        data-testid="skeleton-header"
        className="flex items-center justify-between px-6 py-3 max-sm:px-4"
      >
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-6 w-24" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
        <Skeleton className="h-7 w-24" />
      </div>
      <div className="flex gap-4 border-b px-6 pb-2.5 max-sm:px-4">
        <Skeleton className="h-5 w-14" />
        <Skeleton className="h-5 w-20" />
      </div>
      <div
        data-scroll-container
        className="min-h-0 flex-1 overflow-auto px-6 pt-4 max-sm:px-4"
      >
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-28 rounded-lg" />
          ))}
        </div>
        <Skeleton className="my-3 h-8 w-full max-w-lg" />
        <div className="flex flex-col gap-2.5">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton
              key={i}
              data-testid="goal-row-skeleton"
              className="h-20 rounded-lg"
            />
          ))}
        </div>
      </div>
    </div>
  );
}
