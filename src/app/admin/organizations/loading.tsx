import { AdminListSkeleton } from "@/components/admin/AdminListSkeleton";

/**
 * Instant loading fallback for the platform organizations list. Static Server
 * Component.
 */
export default function AdminOrganizationsLoading() {
  return (
    <AdminListSkeleton
      label="organizations"
      gridClass="grid min-w-[39rem] grid-cols-[minmax(0,2fr)_minmax(0,1.4fr)_6rem_5rem_5rem] gap-3"
      cellWidths={["w-48", "w-32", "w-20", "w-8", null]}
      rows={10}
      toolbar="search"
    />
  );
}
