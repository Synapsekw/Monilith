import { BOARD_GRID_CLASS } from "@/components/boards/BoardGallery";
import { PAGE_CLASS } from "@/components/ui/page-shell";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Loading state for the `/boards` index: heading and description, the card
 * grid, and the collapsed "Archived boards" row. Static — 0 data fetch.
 */
export function BoardsIndexSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading boards"
      className={PAGE_CLASS}
    >
      <div data-testid="skeleton-header" className="flex flex-col gap-1">
        <Skeleton className="h-5 w-20" />
        <Skeleton className="mt-1 h-3 w-72 max-w-full" />
      </div>

      <div className={BOARD_GRID_CLASS}>
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            data-testid="board-card-skeleton"
            className="bg-surface flex min-h-32 flex-col justify-between rounded-lg border p-4"
          >
            <Skeleton className="h-4 w-40" />
            <div className="flex flex-col gap-2.5">
              <Skeleton className="h-1.5 w-full" />
              <Skeleton className="h-4 w-24" />
            </div>
          </div>
        ))}
      </div>

      <section
        data-testid="archived-section-skeleton"
        className="bg-surface rounded-lg border"
      >
        <div className="flex items-center gap-2 px-3 py-2">
          <Skeleton className="size-4 shrink-0" />
          <Skeleton className="size-4 shrink-0" />
          <Skeleton className="h-4 w-32" />
          <Skeleton className="ml-auto h-3 w-6" />
        </div>
      </section>
    </div>
  );
}
