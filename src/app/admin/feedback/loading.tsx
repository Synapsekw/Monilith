import { AdminListSkeleton } from "@/components/admin/AdminListSkeleton";

/**
 * Instant loading fallback for the feedback triage list. Mirrors
 * FeedbackFilters' kind/status chip strip and its five-column table, so the
 * real list swaps in without shifting the page. Static Server Component.
 */
export default function AdminFeedbackLoading() {
  return (
    <AdminListSkeleton
      label="feedback"
      gridClass="grid min-w-[39rem] grid-cols-[4rem_minmax(0,1fr)_6rem_6rem_5rem] gap-3"
      cellWidths={["w-10", "w-56", "w-20", "w-16", null]}
      rows={8}
      toolbar="filters"
    />
  );
}
