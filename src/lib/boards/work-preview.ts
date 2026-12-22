import type { CacheCellValue, CacheItem } from "@/lib/boards/cache";
import { dueDateOf, type WorkRule } from "@/lib/boards/work-guess";

type Id = { id: string };

export type WorkPreviewData = {
  items: readonly Pick<CacheItem, "id" | "parent_id">[];
  cellValues: readonly Pick<
    CacheCellValue,
    "item_id" | "column_id" | "value"
  >[];
};

export type WorkRolesPreview = {
  /** Top-level items looked at. */
  total: number;
  /** Items with at least one owner. */
  owned: number;
  /** Items with someone supporting but no owner. */
  supportOnly: number;
  /** Items that start after they are due (Workload ignores that start). */
  startAfterDue: number;
};

function hasPeople(value: unknown): boolean {
  const ids = (value as { userIds?: unknown } | null | undefined)?.userIds;
  return Array.isArray(ids) && ids.length > 0;
}

/**
 * What a Work tracking choice would mean for the items already on screen, so
 * the dialog can show it before Save. Pure and in-memory: one pass over the
 * loaded cells, no request.
 */
export function previewWorkRoles(
  { items, cellValues }: WorkPreviewData,
  rule: Pick<
    WorkRule<Id>,
    "ownerColumn" | "supportColumn" | "startColumn" | "dueColumn"
  >,
): WorkRolesPreview {
  const owned = new Set<string>();
  const supported = new Set<string>();
  const start = new Map<string, string>();
  const due = new Map<string, string>();
  for (const cell of cellValues) {
    if (cell.column_id === rule.ownerColumn?.id) {
      if (hasPeople(cell.value)) owned.add(cell.item_id);
    } else if (cell.column_id === rule.supportColumn?.id) {
      if (hasPeople(cell.value)) supported.add(cell.item_id);
    } else if (cell.column_id === rule.dueColumn?.id) {
      const d = dueDateOf(cell.value);
      if (d) due.set(cell.item_id, d);
    } else if (cell.column_id === rule.startColumn?.id) {
      // A range's start, not its end: read `date` alone.
      const date = (cell.value as { date?: unknown } | null)?.date;
      const d = dueDateOf({ date });
      if (d) start.set(cell.item_id, d);
    }
  }

  const preview = { total: 0, owned: 0, supportOnly: 0, startAfterDue: 0 };
  for (const item of items) {
    if (item.parent_id) continue;
    preview.total += 1;
    if (owned.has(item.id)) preview.owned += 1;
    else if (supported.has(item.id)) preview.supportOnly += 1;
    const from = start.get(item.id);
    const to = due.get(item.id);
    if (from && to && from > to) preview.startAfterDue += 1;
  }
  return preview;
}
