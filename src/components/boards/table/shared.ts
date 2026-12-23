"use client";

import { type EditorMember } from "@/components/boards/cells/editors";
import type { BoardWorkRule } from "@/lib/boards/overdue";
import {
  cellKey,
  type BoardCache,
  type CacheAttachment,
  type CacheCellValue,
} from "@/lib/boards/cache";
import {
  COLUMN_FIT_COARSE_MIN,
  COLUMN_FIT_DEFAULT,
} from "@/lib/boards/fit-column-width";
import type { Column } from "@/lib/boards/queries";
import { buildMeasureFont } from "@/lib/text-measure";
import { type RelationLink } from "@/lib/boards/relations";
import type { AggregationId, ColumnKind } from "@/lib/validations/boards";

/**
 * Where an editable cell is rendered. The board table is the default (absent);
 * the item panel's Fields section is `"panel"`. Part of the edit-mode key: the
 * panel opens OVER the table, so the same (item, column) cell is mounted twice
 * and only the one that was activated may open its editor.
 */
export type CellSurface = "panel";

/** The cell currently in edit mode, keyed by row + column (+ surface). */
export type EditingCell = {
  itemId: string;
  columnId: string;
  surface?: CellSurface;
};

/**
 * Props threaded down to each editable cell.
 *
 * Deliberately does NOT carry the cell currently in edit mode: entering edit
 * mode is per-cell state, and holding it here handed every visible cell a new
 * bundle on each click. Cells subscribe to it individually instead — see
 * `useIsCellEditing` in ./editing-store.
 */
export type CellControls = {
  /**
   * The board's one edit bit (`access !== "viewer"`, computed in
   * {@link BoardTable} from a direct board grant or a folder grant). False =
   * view only: every cell, name, row, subitem and menu under this bundle
   * renders its value without anything that writes. RLS refuses the write
   * either way; this is what keeps a viewer from being offered it.
   */
  canEdit: boolean;
  setEditing: (cell: EditingCell | null) => void;
  setCell: (vars: { itemId: string; columnId: string; value: unknown }) => void;
  clearCellValue: (vars: { itemId: string; columnId: string }) => void;
  members: EditorMember[];
  boardId: string;
  /** The signed-in user's id — threaded from the board page server component. */
  currentUserId: string;
  addItem: (
    vars: { groupId: string; name: string },
    callbacks?: { onSuccess?: () => void; onError?: (err: Error) => void },
  ) => void;
  renameItemInCache: (vars: { itemId: string; name: string }) => void;
  addSubitem: (
    parentId: string,
    name: string,
    callbacks?: {
      onSuccess?: (id: string) => void;
      onError?: (err: Error) => void;
    },
  ) => void;
  deleteItem: (itemId: string) => void;
  reorderItem: (itemId: string, position: number) => void;
  moveItemToGroup: (itemId: string, groupId: string, position?: number) => void;
  /** Live board cache — read by Files cells to resolve their attachments. */
  cache: BoardCache;
  /**
   * Direct-dependent counts for priority cells: one O(edges) pass over the
   * board's dependency set, computed once in {@link BoardTable} and threaded
   * down (same pattern as cellMap) instead of recomputed inside every visible
   * row. Priority cells read `dependentsByItem.get(item.id) ?? 0`.
   */
  dependentsByItem: Map<string, number>;
  /**
   * The board's Work tracking rule (status column, done options, the ONE due
   * column), resolved ONCE per table render from the columns and the board's
   * settings. Date cells derive their overdue tint from it (see
   * @/lib/boards/overdue): resolving it per cell was a filter + sort over
   * every column on every render.
   */
  workRule: BoardWorkRule;
  /** Upload a file into a Files-column cell. */
  uploadColumnFile: (itemId: string, columnId: string, file: File) => void;
  /** Open the Files lightbox over a cell's attachments at the given index. */
  openFilesLightbox: (files: readonly CacheAttachment[], index: number) => void;
  /**
   * Full-res + thumbnail signed URLs for the attachments of the cell whose
   * lightbox was last opened (keyed by attachment id). Lazily minted on
   * lightbox open (0 round-trips on first paint); Files-cell chips read these
   * to upgrade from a kind icon to an image thumbnail, falling back to full-res.
   */
  filesPreviewUrls?: Record<string, string>;
  filesThumbUrls?: Record<string, string>;
  // ─── Time-tracking callbacks ───────────────────────────────────────────────
  startTimer: (itemId: string, columnId: string) => void;
  stopTimer: (entryId: string) => void;
  addManualEntry: (
    itemId: string,
    columnId: string,
    date: string,
    durationSecs: number,
  ) => void;
  editEntry: (entryId: string, date: string, durationSecs: number) => void;
  deleteEntry: (entryId: string) => void;
  setEstimate: (
    itemId: string,
    columnId: string,
    estimateSeconds: number | null,
  ) => void;
  // ─── Relation callbacks ──────────────────────────────────────────────────────
  setRelationLinks: (vars: {
    itemId: string;
    columnId: string;
    links: RelationLink[];
  }) => void;
};

/**
 * The slice of {@link CellControls} one {@link EditableCell} reads: its edit
 * bit, the cell writes, and the side-table (files, time, relation) callbacks.
 * No row or group actions. The table passes its whole bundle; the item
 * panel's Fields section builds exactly this from the same board mutations.
 */
export type EditableCellControls = Pick<
  CellControls,
  | "canEdit"
  | "setEditing"
  | "setCell"
  | "clearCellValue"
  | "members"
  | "currentUserId"
  | "cache"
  | "workRule"
  | "uploadColumnFile"
  | "openFilesLightbox"
  | "filesPreviewUrls"
  | "filesThumbUrls"
  | "startTimer"
  | "stopTimer"
  | "addManualEntry"
  | "editEntry"
  | "deleteEntry"
  | "setEstimate"
  | "setRelationLinks"
>;

/**
 * Every {@link BoardCache} slice EXCEPT `cellValues`.
 *
 * A cell edit (local or realtime) replaces `cache.cellValues` and therefore the
 * whole cache object, so plain identity on `controls.cache` reports "changed"
 * for every row on the board on every keystroke-commit. The row subtree reads
 * cell values only through the `cellMap` prop (compared per row — see
 * {@link rowCellsEqual}); everything else it reads off the cache lives in these
 * slices, so comparing them is what makes a row's memo honest AND effective.
 *
 * The invariant this rests on: nothing under a memoized row may read
 * `controls.cache.cellValues`. If it does, the row keeps a stale cache when a
 * foreign cell changes. (That was `isItemComplete`'s old call site; it now
 * reads `controls.workRule` + its own `cellMap` entry instead.)
 */
export const CACHE_SLICES = [
  "board",
  "groups",
  "columns",
  "items",
  "dependencies",
  "attachments",
  "timeEntries",
  "relationLinks",
  "mirrorTargetCells",
  "mirrorTargetColumns",
] as const satisfies readonly (keyof BoardCache)[];

/**
 * Props-equality for the {@link CellControls} bundle: identity on every field,
 * except `cache`, which is compared slice-by-slice minus `cellValues` (see
 * {@link CACHE_SLICES}).
 */
export function cellControlsEqual(a: CellControls, b: CellControls): boolean {
  if (a === b) return true;
  const keys = Object.keys(a) as (keyof CellControls)[];
  if (keys.length !== Object.keys(b).length) return false;
  for (const key of keys) {
    // Same count is not the same SET of keys — check membership, or a bundle
    // that swapped one optional field for another would compare equal.
    if (!(key in b)) return false;
    if (key === "cache") continue;
    if (!Object.is(a[key], b[key])) return false;
  }
  if (a.cache === b.cache) return true;
  return CACHE_SLICES.every((slice) =>
    Object.is(a.cache[slice], b.cache[slice]),
  );
}

/**
 * True when every (item × column) cell value the caller owns is unchanged
 * between two cell maps. `itemIds` is the row itself plus any subitems it rolls
 * up — the exact set of values a row renders — so a sibling row's edit compares
 * equal and the row's memo can skip it.
 */
export function rowCellsEqual(
  prev: Map<string, CacheCellValue["value"]>,
  next: Map<string, CacheCellValue["value"]>,
  itemIds: readonly string[],
  columns: readonly { id: string }[],
): boolean {
  if (prev === next) return true;
  for (const itemId of itemIds) {
    for (const column of columns) {
      const key = cellKey(itemId, column.id);
      if (!Object.is(prev.get(key), next.get(key))) return false;
    }
  }
  return true;
}

/**
 * Item-row height on a fine pointer (mouse / trackpad). Dense 28 (was 42).
 * Do not read this in a component: rows and the virtualizer take their height
 * from `useRowHeight()` (./use-row-height), which returns COARSE_ROW_HEIGHT on
 * touch. This constant is the fine-pointer value and the SSR / skeleton value.
 */
export const ROW_HEIGHT = 28;

/** Subitem rows sit one step tighter than their parent. */
export const SUBITEM_ROW_HEIGHT = 26;

/**
 * Row height on a coarse pointer, for item AND subitem rows: the row controls
 * are 44px targets there (`pointer-coarse:size-11`) and cannot fit in less.
 */
export const COARSE_ROW_HEIGHT = 44;

/**
 * The row separator. Quiet Grid has NO vertical rules, so the horizontal one
 * is inset to start at the name text (16px) rather than the frame edge, at 70%
 * alpha — a full-bleed `border-b` re-draws the cage this design removes.
 *
 * `before:z-20`: the frozen Name cell is `sticky left-0 z-10` with an opaque
 * background (NameCell), so without a z the row's own `::before` — a sibling
 * box in the SAME stacking context, since this element is only `relative`
 * (z-auto), which does not open one of its own — loses to that z-10 cell and
 * the 1px line reads as missing for the Name column's width. `z-20` matches
 * the precedent already in globals.css for "rule above a z-10 frozen column"
 * (`.intel-rule`'s host `::after`), and is high enough to win while staying
 * row-local: it only has to beat the Name cell's z-10, never anything above
 * row-level chrome (menus, dialogs). Safe against the two things that live at
 * y=0 inside that cell: `.intel-rule` (globals.css — `left-0`, `width: 2px`,
 * so it occupies x=[0, 2]) and NameCell's selected-state accent bar
 * (`before:inset-y-1.5`, i.e. 6px inset top/bottom — it never reaches y=0, so
 * there is no pixel to collide with regardless of z).
 *
 * CORRECTION (measured, not assumed — see
 * .superpowers/intel-notch-report.md): an earlier version of this comment
 * claimed raising this z-index to above `.intel-rule` cuts "a deliberate 1px
 * notch" into it where the separator crosses. That never happens. This
 * hairline is inset via `before:left-4` (`--spacing * 4` = 16px), so it
 * occupies x=[16, row-width] — entirely clear of `.intel-rule`'s x=[0, 2].
 * The two boxes never share a horizontal pixel, so no z-index relationship
 * between them is ever evaluated; `before:z-20` only has to (and does) win
 * against the Name cell's own z-10 background. Verified with a Playwright
 * repro against the real compiled CSS + component markup: the tone rule
 * reads as one unbroken 2px bar down every matched row, scrolled or not.
 * Enforced by the "row hairline clears the frozen intel-rule lane" test
 * below, which fails if either constant ever moves close enough to overlap.
 */
export const ROW_HAIRLINE =
  "relative before:pointer-events-none before:absolute before:top-0 before:right-0 before:left-4 before:z-20 before:h-px before:bg-border before:opacity-70 before:content-['']";

/**
 * Horizontal centering for a VALUE cell's wrapper (never the Name cell).
 * Append it to the wrapper's own class string.
 *  - `justify-center-safe` centers the wrapper's flex child (pill, avatars,
 *    date...). "safe" matters: a child wider than a narrow column would be
 *    clipped on BOTH sides by plain centering (measured in a browser on a
 *    115px Status column holding "Decision Required"); safe centering falls
 *    back to start alignment so the beginning stays readable.
 *  - `text-center` is inherited by a truncating text span: short text is
 *    centered, overflowing text still fills the cell and ends in an ellipsis.
 *  - `*:justify-center-safe` centers the content of a child that is itself a
 *    full-width flex box (PercentBar's `flex w-full`, a wrapped DropdownCell).
 *
 * It lives on the table's wrappers, NOT in cells/index.tsx: those renderers
 * are shared with Kanban cards and the Calendar agenda, which stay as they
 * are. A literal, never assembled at runtime: Tailwind only emits classes it
 * can read in source.
 */
export const CELL_CENTER =
  "justify-center-safe text-center *:justify-center-safe";

/**
 * Start alignment for a value cell outside the table grid (the item panel's
 * Fields list, where values line up on one left edge next to their label).
 * Same three parts as {@link CELL_CENTER}; a literal for the same reason.
 */
export const CELL_START = "justify-start text-left *:justify-start";

/**
 * Name-cell type scale, as canvas-font tokens. MUST stay in sync with what
 * NameCell actually renders (`text-item font-medium`) — a drift here mis-sizes
 * the frozen column's auto-fit width, and nothing in typecheck or jsdom
 * catches it.
 */
export const NAME_MEASURE_FONT_WEIGHT = "500";
export const NAME_MEASURE_FONT_SIZE = "13px";

/** The generic fallback stack `font-sans` itself falls back to. */
const NAME_MEASURE_FONT_FALLBACK_STACK = "ui-sans-serif, system-ui, sans-serif";

/**
 * Canvas font for the Name-column auto-fit measurement in BoardTableInner,
 * using the literal family name "Inter" — kept only as the value
 * {@link buildNameMeasureFont} itself falls back to. Do NOT hand this to
 * `ctx.font` directly in the browser: `next/font/google` self-hosts Inter
 * under a generated family name (`__Inter_<hash>`), exposed only through the
 * `--font-inter` CSS custom property (see src/app/layout.tsx) — the bare
 * literal "Inter" never resolves to that font face, so canvas measurement
 * would silently fall through to `ui-sans-serif` instead.
 */
export const NAME_MEASURE_FONT = `${NAME_MEASURE_FONT_WEIGHT} ${NAME_MEASURE_FONT_SIZE} Inter, ${NAME_MEASURE_FONT_FALLBACK_STACK}`;

/**
 * Builds the canvas font string from the LIVE `--font-inter` custom property
 * value (read via `getComputedStyle(document.documentElement).getPropertyValue`
 * by the caller — this function stays DOM-free so it's trivially testable).
 * Falls back to the {@link NAME_MEASURE_FONT} literal when the variable is
 * empty (e.g. in jsdom, or before next/font registers it).
 */
export function buildNameMeasureFont(fontInterVar: string): string {
  return buildMeasureFont(
    fontInterVar,
    NAME_MEASURE_FONT_WEIGHT,
    NAME_MEASURE_FONT_SIZE,
  );
}

/** Width of a value column that has neither a saved nor a fitted width yet. */
export const VALUE_COL_WIDTH = COLUMN_FIT_DEFAULT;
const ADD_COL_WIDTH = 44;

// The two virtual creation-metadata columns are fixed: an avatar plus a
// truncating name, and "Nov 14, 2026, 10:32 AM" in the 12px mono face.
const CREATED_BY_WIDTH = 160;
const CREATED_AT_WIDTH = 176;

const NO_AUTO_FIT: Record<string, number> = {};

/**
 * The width a value column renders at, in priority order:
 *   1. the live width of a drag in progress,
 *   2. the width the user saved by dragging (`columns.width`),
 *   3. the auto-fitted width (no saved width = fit the content, exactly like
 *      the Name column - see table/use-column-auto-fit),
 *   4. 180, before hydration, when nothing has been measured yet.
 * The header and every row must resolve through this one function.
 */
export function resolveColumnWidth(
  column: { id: string; width: number | null },
  liveWidths: Record<string, number>,
  autoFitWidths: Record<string, number> = NO_AUTO_FIT,
  coarse = false,
): number {
  return Math.max(
    coarse ? COLUMN_FIT_COARSE_MIN : 0,
    liveWidths[column.id] ??
      column.width ??
      autoFitWidths[column.id] ??
      VALUE_COL_WIDTH,
  );
}

/** CSS grid template: pinned Name + one fixed px track per column + the add-column slot. */
export function gridTemplate(
  columns: { id: string; width: number | null }[],
  liveWidths: Record<string, number>,
  nameWidth: number,
  autoFitWidths: Record<string, number> = NO_AUTO_FIT,
  coarse = false,
): string {
  const tracks = columns
    .map((c) => `${resolveColumnWidth(c, liveWidths, autoFitWidths, coarse)}px`)
    .join(" ");
  return `${nameWidth}px ${tracks} ${CREATED_BY_WIDTH}px ${CREATED_AT_WIDTH}px ${ADD_COL_WIDTH}px`;
}

/**
 * Board-level column-management surface, shared by every group's header row.
 * Columns are board-scoped, so a resize/add/rename/delete from ANY group must
 * reflow all groups + the footer — the width state (`liveWidths`/name width)
 * therefore lives in {@link BoardTable} and is threaded down through this bundle
 * (mirrors the {@link CellControls} pattern).
 */
/**
 * Per-group summary-row wiring shared by every {@link GroupSection}: the
 * aggregation choice is per column and board-global (D1), so the edit
 * permission, the "now" snapshot, and the persist callback are built once in
 * {@link BoardTable} and threaded down — the group rows differ only in scope
 * (their own top-level `items`).
 */
/**
 * Group-scoped actions, id-keyed so ONE bundle serves every group.
 *
 * The per-group inline closures this replaces (`onRenameGroup={(name) =>
 * renameGroup(group.id, name)}` and friends) were rebuilt on every
 * {@link BoardTable} render, which defeated {@link GroupSection}'s memo — and a
 * re-rendered group re-renders every row and cell under it.
 */
export type GroupControls = {
  rename: (groupId: string, name: string) => void;
  setColor: (groupId: string, color: string) => void;
  remove: (groupId: string) => void;
  toggleCollapsed: (groupId: string) => void;
  /** Clears the board-level "this group opened in rename mode" marker. */
  onRenameSettled: () => void;
};

export type GroupSummaryControls = {
  canEdit: boolean;
  nowMs: number;
  onChange: (col: Column, agg: AggregationId | null) => void;
};

export type ColumnHeaderControls = {
  /** Same bit as {@link CellControls.canEdit}. False = no column menu, drag
   *  reorder or add-column, and a resize lasts for the session only. */
  canEdit: boolean;
  nameWidth: number;
  coarse: boolean;
  liveWidths: Record<string, number>;
  autoFitWidths: Record<string, number>;
  setLiveWidths: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  setLiveNameWidth: (w: number | null) => void;
  renameColumn: (id: string, name: string) => void;
  deleteColumn: (id: string) => void;
  /** `null` clears the saved width: the column goes back to auto-fit. */
  resizeColumn: (id: string, w: number | null) => void;
  reorderColumn: (id: string, position: number) => void;
  resizeNameColumn: (w: number | null) => void;
  onAddColumn: (kind: ColumnKind) => void;
  onEditOptions: (col: Column) => void;
  onEditCurrency: (col: Column) => void;
  onSmartFill: (col: Column) => void;
};
