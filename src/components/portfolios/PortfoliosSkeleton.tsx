import { Skeleton } from "@/components/ui/skeleton";

/** Loading state for the index: header and cards. Static, 0 data fetch. */
export function PortfoliosSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading portfolios"
      className="flex h-full flex-col"
    >
      <div className="flex items-center justify-between px-6 py-3 max-sm:px-4">
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-6 w-32" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
        <Skeleton className="h-7 w-28" />
      </div>
      <div
        data-scroll-container
        className="min-h-0 flex-1 overflow-auto px-6 pt-1 max-sm:px-4"
      >
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 2xl:grid-cols-3">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton
              key={i}
              data-testid="portfolio-card-skeleton"
              className="h-56 rounded-lg"
            />
          ))}
        </div>
      </div>
    </div>
  );
}

/** Loading state for one portfolio: header, tabs, summary cards, boards. */
export function PortfolioSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading portfolio"
      className="flex h-full flex-col"
    >
      <div className="flex items-center justify-between px-6 py-3 max-sm:px-4">
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-6 w-48" />
        </div>
        <Skeleton className="h-7 w-28" />
      </div>
      <div className="flex gap-4 border-b px-6 pb-2.5 max-sm:px-4">
        <Skeleton className="h-5 w-20" />
        <Skeleton className="h-5 w-16" />
        <Skeleton className="h-5 w-18" />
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
        <Skeleton className="mt-3 h-80 rounded-lg" />
      </div>
    </div>
  );
}
