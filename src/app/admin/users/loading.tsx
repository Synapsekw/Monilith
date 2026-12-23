import { AdminListSkeleton } from "@/components/admin/AdminListSkeleton";

/**
 * Instant loading fallback for the platform users list. Column template is
 * USER_ROW_GRID, spelled out here as a literal so Tailwind emits the tracks.
 * Static Server Component.
 */
export default function AdminUsersLoading() {
  return (
    <AdminListSkeleton
      label="users"
      gridClass="grid min-w-[36rem] grid-cols-[minmax(0,1.6fr)_minmax(0,2fr)_6rem_3rem] gap-3"
      cellWidths={["w-44", "w-40", "w-16", null]}
      rows={10}
      toolbar="search"
    />
  );
}
