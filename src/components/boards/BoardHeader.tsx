"use client";

import { useContext, useEffect, useMemo, useState, useTransition } from "react";
import { QueryClientContext } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import Link from "next/link";
import { toast } from "sonner";
import {
  Download,
  Eye,
  FileText,
  ListChecks,
  MoreHorizontal,
  MoveHorizontal,
  Trash2,
  Upload,
  UserPlus,
  Zap,
} from "lucide-react";

import { BoardCapNotice } from "@/components/boards/BoardCapNotice";
import type { BoardTruncation } from "@/lib/boards/caps";
import { ViewSwitcher } from "@/components/boards/ViewSwitcher";
import { BoardToolbar } from "@/components/boards/BoardToolbar";
import { IntelligenceStrip } from "@/components/boards/IntelligenceStrip";
import { BoardPresenceBar } from "@/components/boards/presence/BoardPresenceBar";
import { ExportMenu, useBoardExport } from "@/components/boards/ExportMenu";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  PAGE_TITLE_CLASS,
  PAGE_TITLE_INPUT_CLASS,
} from "@/components/ui/page-header";
import { peopleOnly } from "@/lib/monos/people";
import { once, useEverOpened } from "@/lib/ui/lazy-dialog";
import { cn } from "@/lib/utils";
import type { BoardView } from "@/lib/boards/queries";
import type { BoardCache, CacheColumn } from "@/lib/boards/cache";
import type { BoardWorkSettings } from "@/lib/boards/overdue";
import { boardKey } from "@/lib/boards/use-board-cache";
import type { WorkTrackingSettings } from "@/components/boards/WorkTrackingDialog";
import type { BoardColumnRef } from "@/lib/boards/spreadsheet/match-columns";
import type { SynthOption } from "@/lib/boards/spreadsheet/types";
import { useBoardMutations } from "@/lib/boards/use-board-mutations";
import { useBoardIntelligenceStore } from "@/stores/board-intelligence";
import type { Draft } from "@/components/boards/automations/recipes";
import type { MonoMemberMeta } from "@/lib/monos/types";

// The four on-demand dialogs are code-split: each chunk is fetched the first
// time its dialog is opened (or a moment earlier — see the `prefetch*` helpers),
// so none of them (nor their Server Action / TanStack imports) sit in the board
// route's first-load JS. Same pattern as AiBoardWizard in NewBoardDialogBody.tsx.
// No `loading` fallback: a dialog has no in-flow footprint, so there is nothing
// to reserve space for.
//
// Each loader is memoised (`once`) so the intent-prefetch and the `dynamic`
// render share ONE in-flight `import()` instead of racing two.
const loadAutomationsDialog = once(() =>
  import("@/components/boards/automations/AutomationsDialog").then(
    (m) => m.AutomationsDialog,
  ),
);
const loadWorkTrackingDialog = once(() =>
  import("@/components/boards/WorkTrackingDialog").then(
    (m) => m.WorkTrackingDialog,
  ),
);
const loadShareDialog = once(() =>
  import("@/components/boards/ShareBoardDialog").then(
    (m) => m.ShareBoardDialog,
  ),
);
const loadTrashDialog = once(() =>
  import("@/components/boards/trash/BoardTrashDialog").then(
    (m) => m.BoardTrashDialog,
  ),
);
const loadImportWizard = once(() =>
  import("@/components/boards/import/ImportWizard").then((m) => m.ImportWizard),
);

const AutomationsDialog = dynamic(loadAutomationsDialog, { ssr: false });
const WorkTrackingDialog = dynamic(loadWorkTrackingDialog, { ssr: false });
const ShareBoardDialog = dynamic(loadShareDialog, { ssr: false });
const BoardTrashDialog = dynamic(loadTrashDialog, { ssr: false });
const ImportWizard = dynamic(loadImportWizard, { ssr: false });

// Warm a dialog chunk on intent (hover/focus of its trigger, or the overflow
// menu opening) so the first open is rarely gated on the network. A failed
// prefetch is swallowed here; the real open retries through `dynamic`.
const ignore = () => {};
function prefetchShareDialog() {
  loadShareDialog().catch(ignore);
}
function prefetchMenuDialogs() {
  loadAutomationsDialog().catch(ignore);
  loadImportWizard().catch(ignore);
  loadTrashDialog().catch(ignore);
}

// Stable empty defaults. A `= []` default parameter allocates a fresh array on
// every render, which defeats memoisation downstream (`importBoardColumns`,
// the toolbar, the dialogs).
const EMPTY = Object.freeze([]) as unknown as never[];

export type HeaderMember = {
  userId: string;
  fullName: string | null;
  email: string | null;
  /** Set when this row is a Mono (Personal Monos). */
  mono?: MonoMemberMeta;
  /** An org guest (share dialog badge). */
  isGuest?: boolean;
};

export type HeaderGrant = { userId: string; access: "viewer" | "editor" };

export type HeaderGroup = { id: string; name: string };

export type BoardAccess = "owner" | "editor" | "viewer";

export function BoardHeader({
  boardId,
  boardName,
  board,
  views,
  selectedViewId,
  columns = EMPTY,
  members = EMPTY,
  groups = EMPTY,
  truncation,
  access = "owner",
  grants = EMPTY,
  currentUserId = "",
  filterable = false,
  onFitAllColumns,
}: {
  boardId: string;
  boardName: string;
  /** The board row from the shared cache; only its work-tracking settings are read. */
  board: BoardWorkSettings;
  views: BoardView[];
  selectedViewId: string;
  columns?: CacheColumn[];
  members?: HeaderMember[];
  /** Board groups, threaded into the automations builder (move-to-group action). */
  groups?: HeaderGroup[];
  /** Capped reads that left rows behind, from the board cache. Drives the
   *  notice under the header. */
  truncation?: BoardTruncation;
  /** The current user's access to this board. Owners can share; viewers are read-only. */
  access?: BoardAccess;
  /** Existing share grants, seeding the share dialog. Only meaningful for owners. */
  grants?: HeaderGrant[];
  /** Signed-in user id — powers the "My items" people quick-filter in the toolbar. */
  currentUserId?: string;
  /** Show the filter/sort/search toolbar. Only the Table + Kanban views apply it. */
  filterable?: boolean;
  /** Table view only: clear every saved column width (and the Name width) so
   *  all columns fit their content. Absent in the other views. */
  onFitAllColumns?: () => void;
}) {
  const { renameBoard, applyWorkSettings } = useBoardMutations(boardId);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(boardName);
  const [isPending, startTransition] = useTransition();
  const { handleExport } = useBoardExport(boardId, (message) =>
    toast.error("Couldn't export the board.", { description: message }),
  );
  const [automationsOpen, setAutomationsOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);
  const [workTrackingOpen, setWorkTrackingOpen] = useState(false);
  const [seedDraft, setSeedDraft] = useState<Draft | undefined>();
  const automationsMounted = useEverOpened(automationsOpen);
  const shareMounted = useEverOpened(shareOpen);
  const importMounted = useEverOpened(importOpen);
  const trashMounted = useEverOpened(trashOpen);
  const workTrackingMounted = useEverOpened(workTrackingOpen);
  // Read straight from the shared board cache; a saved dialog patches it
  // (applyWorkSettings), so every view's header and any collaborator change agree.
  const workSettings: WorkTrackingSettings = {
    statusColumnId: board.work_status_column_id,
    doneOptionIds: board.work_done_option_ids,
    dueColumnId: board.work_due_column_id,
    ownerColumnId: board.work_owner_column_id,
    supportColumnId: board.work_support_column_id,
    startColumnId: board.work_start_column_id,
  };
  // Read on open, not subscribed: the header must not re-render per cell edit.
  const queryClient = useContext(QueryClientContext);
  const getPreviewData = () =>
    queryClient?.getQueryData<BoardCache>(boardKey(boardId)) ?? null;

  // Board Intelligence (spec §2.3): "Always do this" hands the header a
  // prefilled automation draft, opening straight into the builder.
  const ruleRequest = useBoardIntelligenceStore((s) => s.ruleRequest);
  const consumeRule = useBoardIntelligenceStore((s) => s.consumeRule);
  useEffect(() => {
    if (!ruleRequest || ruleRequest.boardId !== boardId) return;
    // Subscribing to an external store and reacting to what it asked for is
    // the sanctioned shape for an effect, not a cascading render — same
    // exemption as BoardDock's openRequest consumer: a nonce-stamped request
    // in the store is the only channel the dock has to reach the header, and
    // the request is consumed in the same pass, so this runs once per ask.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSeedDraft(ruleRequest.draft);
    setAutomationsOpen(true);
    consumeRule(ruleRequest.nonce);
  }, [boardId, ruleRequest, consumeRule]);

  // The import wizard's existing-board arm matches/targets columns by their
  // real board kind + synthesized options — the same shape the commit
  // Server Action reads off `columns.settings` (see `appendToExistingBoard`
  // in spreadsheet-actions.ts).
  const importBoardColumns: BoardColumnRef[] = useMemo(
    () =>
      columns.map((c) => {
        const settings = c.settings as { options?: SynthOption[] } | null;
        const options =
          (c.kind === "status" || c.kind === "dropdown") &&
          settings &&
          Array.isArray(settings.options)
            ? settings.options
            : [];
        return { id: c.id, name: c.name, kind: c.kind, options };
      }),
    [columns],
  );

  const isOwner = access === "owner";
  const isViewer = access === "viewer";

  function openRename() {
    setName(boardName);
    setEditing(true);
  }

  function commitRename() {
    const trimmed = name.trim();
    setEditing(false);
    if (!trimmed || trimmed === boardName) return;
    // `renameBoard` optimistically patches the shared BoardCache (React Query)
    // with the new name and rolls back on error, and `boardName` here is read
    // from that cache — so the header updates without a `router.refresh()`,
    // which would refetch the whole board (gotcha-09). The transition keeps the
    // input disabled while the mutation is in flight.
    startTransition(() => {
      renameBoard(trimmed);
    });
  }

  return (
    <>
      {/* Wide: one row. Narrow: title and actions, then views and tools.
          Measured on the header itself, not the window: the sidebar and the
          dock change how much room there is. */}
      <div className="@container">
        <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-4 py-2 md:px-6 @4xl:flex">
          {/* Title — compact, editable in place (stable h-7 line box). */}
          <div className="flex min-w-0 items-center gap-2 @4xl:min-w-28">
            {editing && !isViewer ? (
              <Input
                autoFocus
                value={name}
                disabled={isPending}
                onChange={(e) => setName(e.target.value)}
                onBlur={commitRename}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    commitRename();
                  } else if (e.key === "Escape") {
                    e.preventDefault();
                    setEditing(false);
                  }
                }}
                aria-label="Board name"
                className={cn(
                  PAGE_TITLE_INPUT_CLASS,
                  "h-7 w-56 max-w-full pointer-coarse:min-h-11",
                )}
              />
            ) : isViewer ? (
              <h1
                className={cn(
                  PAGE_TITLE_CLASS,
                  "h-7 min-w-0 truncate leading-7",
                )}
              >
                {boardName}
              </h1>
            ) : (
              <button
                type="button"
                onClick={openRename}
                className={cn(
                  PAGE_TITLE_CLASS,
                  "hover:text-muted-foreground focus-visible:ring-ring ease-keystone h-7 min-w-0 truncate rounded-sm text-left leading-7 transition-colors focus-visible:ring-2 focus-visible:outline-none pointer-coarse:min-h-11",
                )}
              >
                {boardName}
              </button>
            )}
            {isViewer ? (
              <span className="bg-surface text-muted-foreground inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium">
                <Eye className="size-3.5" />
                View only
              </span>
            ) : null}
          </div>

          {/* Divider + inline view tabs. */}
          <span
            className="bg-border hidden h-4 w-px shrink-0 @4xl:block"
            aria-hidden
          />
          <div
            className={cn(
              "order-3 flex min-w-0 @4xl:order-none",
              !filterable && "col-span-2",
            )}
          >
            <ViewSwitcher
              boardId={boardId}
              views={views}
              selectedViewId={selectedViewId}
              canEdit={!isViewer}
            />
          </div>

          {/* Filter / sort / search. In-page client state mirrored to the URL
            (History API) — 0 server round-trips; Table + Kanban read the same
            URL state and narrow/order the loaded cache in memory. */}
          {filterable ? (
            <div className="order-4 @4xl:order-none @4xl:ml-auto">
              <BoardToolbar
                columns={columns}
                members={members}
                currentUserId={currentUserId}
              />
            </div>
          ) : null}

          {/* Presence, primary Share, and an overflow menu for the low-frequency
            board actions. */}
          <div
            className={cn(
              "order-2 flex shrink-0 items-center justify-end gap-1 @4xl:order-none",
              !filterable && "@4xl:ml-auto",
            )}
          >
            <BoardPresenceBar />
            {/* Export and Report are reads, so viewers get them too. Both
            are always in the "…" menu; the shortcuts show when there is room. */}
            <div className="hidden items-center gap-1 @5xl:flex">
              <ExportMenu boardId={boardId} iconOnly />
              <Button type="button" variant="ghost" size="icon" asChild>
                <Link
                  href={`/boards/${boardId}/reports`}
                  aria-label="Report"
                  title="Report"
                >
                  <FileText className="size-4" />
                </Link>
              </Button>
            </div>
            {isOwner ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label="Share board"
                onPointerEnter={prefetchShareDialog}
                onFocus={prefetchShareDialog}
                onClick={() => setShareOpen(true)}
              >
                <UserPlus className="size-3.5" />
                <span className="max-sm:hidden">Share</span>
              </Button>
            ) : null}
            <DropdownMenu
              onOpenChange={(next) => {
                if (next) prefetchMenuDialogs();
              }}
            >
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="More board actions"
                >
                  <MoreHorizontal className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem asChild>
                  <Link href={`/boards/${boardId}/reports`}>
                    <FileText className="size-3.5" /> Report
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => handleExport("xlsx")}>
                  <Download className="size-3.5" /> Export to Excel
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => handleExport("csv")}>
                  <Download className="size-3.5" /> Export to CSV
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => setAutomationsOpen(true)}>
                  <Zap className="size-3.5" /> Automations
                </DropdownMenuItem>
                {/* Work tracking is a board write (RLS: can_edit_board) — hidden
                from viewers like Import and Trash. */}
                {!isViewer ? (
                  <DropdownMenuItem onSelect={() => setWorkTrackingOpen(true)}>
                    <ListChecks className="size-3.5" /> Work tracking
                  </DropdownMenuItem>
                ) : null}
                {/* Import/Trash are board writes — hidden from viewers (the RPCs
                also reject them server-side). */}
                {!isViewer ? (
                  <DropdownMenuItem onSelect={() => setImportOpen(true)}>
                    <Upload className="size-3.5" /> Import
                  </DropdownMenuItem>
                ) : null}
                {!isViewer && onFitAllColumns ? (
                  <DropdownMenuItem onSelect={() => onFitAllColumns()}>
                    <MoveHorizontal className="size-3.5" /> Fit all columns
                  </DropdownMenuItem>
                ) : null}
                {!isViewer ? (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={() => setTrashOpen(true)}>
                      <Trash2 className="size-3.5" /> Trash
                    </DropdownMenuItem>
                  </>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          {automationsMounted ? (
            <AutomationsDialog
              boardId={boardId}
              columns={columns}
              members={peopleOnly(members)}
              groups={groups}
              open={automationsOpen}
              onOpenChange={(next) => {
                setAutomationsOpen(next);
                if (!next) setSeedDraft(undefined);
              }}
              seedDraft={seedDraft}
              canEdit={!isViewer}
              workSettings={board}
            />
          ) : null}
          {!isViewer && workTrackingMounted ? (
            <WorkTrackingDialog
              boardId={boardId}
              columns={columns}
              current={workSettings}
              onSaved={applyWorkSettings}
              getPreviewData={getPreviewData}
              open={workTrackingOpen}
              onOpenChange={setWorkTrackingOpen}
            />
          ) : null}
          {importMounted ? (
            <ImportWizard
              destination={{
                type: "existing",
                boardId,
                boardColumns: importBoardColumns,
                groups,
              }}
              open={importOpen}
              onOpenChange={setImportOpen}
            />
          ) : null}
          {isOwner && shareMounted ? (
            <ShareBoardDialog
              boardId={boardId}
              members={peopleOnly(members)}
              grants={grants}
              open={shareOpen}
              onOpenChange={setShareOpen}
            />
          ) : null}
          {!isViewer && trashMounted ? (
            <BoardTrashDialog
              boardId={boardId}
              open={trashOpen}
              onOpenChange={setTrashOpen}
            />
          ) : null}
        </header>
      </div>
      {/* Board Intelligence strip (spec §2.1): its own ~32px row between the
          header and the view. Mounted HERE because every view renders its own
          BoardHeader, so this is the one place that appears exactly once in
          all four views. Renders nothing without a BoardIntelligenceProvider. */}
      <IntelligenceStrip />
      {/* Same reasoning: once per view, directly above the surface whose
          values a capped read left out. Nothing when no cap was hit. */}
      <BoardCapNotice truncation={truncation} />
    </>
  );
}
