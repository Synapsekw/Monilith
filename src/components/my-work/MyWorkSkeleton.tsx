import { Skeleton } from "@/components/ui/skeleton";

/** Rows per placeholder due-bucket section (Overdue / Today / Upcoming …). */
const SECTION_ROWS = [3, 4, 2];

/** Placeholder rows in the Today block (it shows up to 7). */
const TODAY_ROWS = 5;

/**
 * Loading state for the My Work page: the header, the Today block, then the
 * "All my work" heading, its filters and the first groups. Same column, rows
 * and gutters as the real page, so nothing jumps. Static, no data fetch.
 */
export function MyWorkSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading my work"
      className="flex h-full flex-col"
    >
      <div
        data-testid="skeleton-header"
        className="flex items-center justify-between px-6 py-3 max-sm:px-4"
      >
        <div className="flex flex-col gap-1">
          <Skeleton className="h-5 w-24" />
          <Skeleton className="h-3 w-64" />
        </div>
      </div>
      <div data-scroll-container className="min-h-0 flex-1 overflow-auto">
        <div
          data-testid="today-skeleton"
          className="mx-auto max-w-[51rem] px-6 pt-6 max-sm:px-4"
        >
          <div className="mb-3 flex flex-col gap-2 px-1">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-3 w-56" />
          </div>
          <div className="bg-surface divide-y overflow-hidden rounded-lg border">
            {Array.from({ length: TODAY_ROWS }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 px-4 py-2.5">
                <Skeleton className="h-3 w-5 shrink-0" />
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <Skeleton className="h-4 w-48" />
                  <Skeleton className="h-3 w-32" />
                  <Skeleton className="h-3 w-40" />
                </div>
                <Skeleton className="h-3 w-10 shrink-0" />
              </div>
            ))}
          </div>
        </div>
        <div className="mx-auto max-w-[51rem] px-6 pt-8 pb-12 max-sm:px-4">
          <div className="flex items-baseline justify-between px-1">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-3 w-40" />
          </div>
          <div className="flex flex-col gap-2 py-3">
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-7 w-80 max-w-full" />
          </div>
          <div className="flex flex-col gap-5">
            {SECTION_ROWS.map((rows, s) => (
              <section key={s} data-testid="bucket-section-skeleton">
                <div className="mb-2 flex items-baseline justify-between px-1">
                  <Skeleton className="h-3 w-20" />
                  <Skeleton className="h-3 w-6" />
                </div>
                <ul className="bg-surface divide-y overflow-hidden rounded-lg border">
                  {Array.from({ length: rows }).map((_, i) => (
                    <li
                      key={i}
                      data-testid="my-work-row-skeleton"
                      className="flex items-center gap-3 px-4 py-2.5"
                    >
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <Skeleton className="h-4 w-48" />
                        <Skeleton className="h-3 w-32" />
                      </div>
                      <Skeleton className="h-5 w-16 shrink-0" />
                      <Skeleton className="h-3 w-10 shrink-0" />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
