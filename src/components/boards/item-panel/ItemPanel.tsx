"use client";

import { memo, useState } from "react";
import dynamic from "next/dynamic";
import { cn } from "@/lib/utils";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useItemCollab } from "@/lib/collaboration/use-item-collab";
import { ViewedUpdates } from "@/lib/collaboration/update-indicators";
import { useUpdateMutations } from "@/lib/collaboration/use-update-mutations";
import { useItemAttachments } from "@/lib/collaboration/use-item-attachments";
import { useAttachmentMutations } from "@/lib/collaboration/use-attachment-mutations";
import type { Column, Member } from "@/lib/collaboration/activity";
import { usePresenceFocus } from "@/lib/boards/use-presence-focus";
import { presenceTarget } from "@/lib/boards/presence-target";
import { itemPresenceTargetSchema } from "@/lib/validations/presence";
import { ItemViewersBar } from "@/components/boards/presence/ItemViewersBar";
import { ActivityTab } from "./ActivityTab";
import { UpdatesTab } from "./UpdatesTab";
import { FilesTab } from "./FilesTab";
import { ItemGroupLabel, ItemSummary } from "./ItemSummary";
import {
  CreatedByCell,
  CreatedAtCell,
  formatCreatedAt,
} from "@/components/boards/cells/created";
import { MetaChip } from "@/components/ui/meta-chip";
import type { MonoMemberMeta } from "@/lib/monos/types";
import { AgentChip } from "@/components/mono/MonoChip";
import { ownerPossessive } from "@/lib/monos/labels";
import type { TimelineViewConfig } from "@/lib/boards/schedule";
import type { EditorMember } from "@/components/boards/cells/editors";

// Lazy-load the AI assist panel (and its action/SDK imports) only when the
// fields tab is first opened — keeps opening the item panel / switching to
// updates|activity|files at 0 extra bundle/round-trip cost (gotcha-09).
const ItemAssistPanel = dynamic(
  () =>
    import("@/components/ai/item-assist/ItemAssistPanel").then(
      (m) => m.ItemAssistPanel,
    ),
  { ssr: false },
);

// Lazy like the assist panel — the "find similar" section (and its action/SDK
// imports) load only when the fields tab is first opened, so opening the panel
// or switching tabs stays 0 extra bundle/round-trip (gotcha-09).
const FindSimilar = dynamic(
  () =>
    import("@/components/boards/item-panel/FindSimilar").then(
      (m) => m.FindSimilar,
    ),
  { ssr: false },
);

// Lazy like FindSimilar — the dependencies section (and its search/action
// imports) loads only when the fields tab is first opened (gotcha-09). It reads
// the already-hydrated board cache, so opening it adds no round-trip unless
// the board has cross-board links.
const DependenciesSection = dynamic(
  () =>
    import("@/components/boards/item-panel/DependenciesSection").then(
      (m) => m.DependenciesSection,
    ),
  { ssr: false },
);

// The board's column values for this item, edited with the table's own cells.
// Lazy like the sections above: it pulls in every cell editor, and it renders
// from the already-hydrated board cache — 0 round-trips to open.
const FieldsSection = dynamic(
  () =>
    import("@/components/boards/item-panel/FieldsSection").then(
      (m) => m.FieldsSection,
    ),
  { ssr: false },
);

// Relation backlinks: one bounded, RLS-scoped read that fires when the fields
// tab first shows this item — never on board first paint.
const LinkedFromSection = dynamic(
  () =>
    import("@/components/boards/item-panel/LinkedFromSection").then(
      (m) => m.LinkedFromSection,
    ),
  { ssr: false },
);

/** Stable default so the memoized panel keeps its props when none are given. */
const NO_CELL_MEMBERS: EditorMember[] = [];

type Tab = "fields" | "updates" | "activity" | "files";

// Memoized: BoardViews re-renders on every presence sync, and every prop it
// passes here is referentially stable (see the memos there), so the panel —
// open or closed — skips those renders. Its own data arrives through hooks.
export const ItemPanel = memo(ItemPanelInner);

function ItemPanelInner({
  itemId,
  targetUpdateId,
  itemName,
  orgId,
  boardId,
  boardName,
  timelineConfig,
  canEdit,
  currentUserId,
  columns,
  members,
  cellMembers = NO_CELL_MEMBERS,
  createdBy,
  createdAt,
  onClose,
}: {
  itemId: string | null;
  targetUpdateId?: string | null;
  itemName: string;
  orgId: string;
  boardId: string;
  boardName: string;
  /** The board's first timeline view config — decides which dates mark "Late". */
  timelineConfig: TimelineViewConfig;
  /** False for view-only access: fields render read-only, and adding/removing
   *  dependencies, the update composer and the file upload are hidden (each
   *  mirrors its table's RLS). */
  canEdit: boolean;
  currentUserId: string;
  columns: readonly Column[];
  // Superset of activity's Member: the created-by row also renders the avatar
  // (optional so activity consumers passing bare {userId, fullName} still fit).
  members: readonly (Member & {
    avatarUrl?: string | null;
    mono?: MonoMemberMeta;
  })[];
  /** The board's members in the shape the cell editors take (people cells,
   *  pickers). The same list the board views hand to the table. */
  cellMembers?: EditorMember[];
  createdBy: string | null;
  createdAt: string | null;
  onClose: () => void;
}) {
  // Each newly opened item starts on Updates, including after viewing files
  // on another item. Keep the sheet itself mounted for its exit transition.
  const [selection, select] = useState<{ itemId: string | null; tab: Tab }>({
    itemId,
    tab: "updates",
  });
  if (selection.itemId !== itemId) select({ itemId, tab: "updates" });
  const tab = selection.tab;
  const { updates, activity, targetUnavailable } = useItemCollab(
    itemId,
    targetUpdateId,
  );
  const creator = members.find((m) => m.userId === createdBy);
  const creatorName = creator?.fullName;
  const mutations = useUpdateMutations(itemId ?? "none", currentUserId, {
    orgId,
    boardId,
  });
  // Files query is lazy — enabled only once the Files tab has been opened, so
  // opening the panel itself stays 0 round-trips (gotcha-09).
  const filesOpened = tab === "files";
  const {
    list: attachments,
    previewUrls,
    thumbUrls,
  } = useItemAttachments(itemId, filesOpened);
  const attachmentMutations = useAttachmentMutations(
    itemId ?? "none",
    currentUserId,
    { orgId, boardId },
  );

  // While the panel is open, broadcast a "viewing this item" focus over the
  // existing presence channel so other open panels can show us. Ephemeral —
  // no DB write, no server round-trip (gotcha-09 / spec perf budget). Validate
  // the id at the boundary before it flows into a presence-channel `track`.
  const validItemId =
    itemId && itemPresenceTargetSchema.safeParse(itemId).success
      ? itemId
      : null;
  usePresenceFocus(
    validItemId
      ? { viewKind: "panel", targetId: presenceTarget.item(validItemId) }
      : null,
    validItemId != null,
  );

  return (
    <Sheet open={!!itemId} onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        className="bg-surface focus:outline-none"
        // Focus the panel, not its first tab: a focus ring on Fields next to
        // the selected Updates tab reads as two selected tabs.
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          (event.currentTarget as HTMLElement).focus();
        }}
        onEscapeKeyDown={(event) => {
          // Radix listens in capture phase. Let Escape dismiss the open
          // suggestion list before it can dismiss the containing sheet.
          if (
            event.target instanceof HTMLTextAreaElement &&
            event.target.hasAttribute("aria-controls")
          )
            event.preventDefault();
        }}
      >
        <SheetHeader>
          {itemId ? <ItemGroupLabel itemId={itemId} boardId={boardId} /> : null}
          <div className="flex items-start justify-between gap-3 pr-6">
            <SheetTitle className="min-w-0 text-2xl font-bold tracking-tight text-balance break-words">
              {itemName}
            </SheetTitle>
            <ItemViewersBar itemId={itemId} />
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {creatorName ? (
              <MetaChip label="CREATED BY">
                {creator?.mono ? (
                  <span className="inline-flex items-center gap-1.5">
                    {creatorName}
                    <AgentChip />
                    <span className="text-muted-foreground font-normal">
                      {ownerPossessive(creator.mono.ownerName)}
                    </span>
                  </span>
                ) : (
                  creatorName
                )}
              </MetaChip>
            ) : null}
            {createdAt ? (
              <MetaChip label="CREATED">{formatCreatedAt(createdAt)}</MetaChip>
            ) : null}
          </div>
          <SheetDescription className="sr-only">
            Item details, updates, and activity.
          </SheetDescription>
        </SheetHeader>

        {itemId ? (
          <ItemSummary
            itemId={itemId}
            boardId={boardId}
            members={cellMembers}
          />
        ) : null}

        <div
          role="tablist"
          aria-label="Item panel sections"
          className="flex gap-1 border-b"
        >
          {(["fields", "updates", "activity", "files"] as const).map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              onClick={() => select({ itemId, tab: t })}
              className={cn(
                "focus-visible:ring-ring ease-keystone -mb-px border-b-2 px-3 py-2 text-sm capitalize transition-colors focus-visible:ring-2 focus-visible:outline-none pointer-coarse:min-h-11",
                tab === t
                  ? "border-primary text-foreground font-medium"
                  : "text-muted-foreground hover:text-foreground hover:border-border-hover border-transparent",
              )}
            >
              {t === "activity" ? "Activity Log" : t}
              {t === "updates" && (updates.data?.updates.length ?? 0) > 0 ? (
                <span className="text-primary ml-1 tabular-nums">
                  {String(updates.data!.updates.length).padStart(2, "0")}
                </span>
              ) : null}
            </button>
          ))}
        </div>

        <div data-scroll-container className="flex-1 overflow-y-auto">
          {/* Keyed by tab so each switch re-mounts the wrapper and plays the
              150ms fade (reduced-motion handled globally in globals.css). */}
          <div key={tab} className="animate-fadein">
            {tab === "fields" && (
              <div className="space-y-4 py-6">
                {itemId && (
                  <FieldsSection
                    itemId={itemId}
                    boardId={boardId}
                    canEdit={canEdit}
                    currentUserId={currentUserId}
                    members={cellMembers}
                  />
                )}
                {/* Every assist entry ends in a board write (a cell upsert or
                    new subitems), so view-only access does not get it. */}
                {itemId && canEdit && (
                  <ItemAssistPanel
                    itemId={itemId}
                    boardId={boardId}
                    columns={columns}
                  />
                )}
                {itemId && <FindSimilar itemId={itemId} />}
                {itemId && (
                  <DependenciesSection
                    itemId={itemId}
                    boardId={boardId}
                    boardName={boardName}
                    schedule={timelineConfig}
                    canEdit={canEdit}
                  />
                )}
                {itemId && (
                  <LinkedFromSection itemId={itemId} boardId={boardId} />
                )}
                <dl className="space-y-2 border-t pt-4">
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-muted-foreground text-sm">
                      Created by
                    </dt>
                    <dd>
                      <CreatedByCell
                        name={creator?.fullName ?? null}
                        avatarUrl={creator?.avatarUrl ?? null}
                        mono={creator?.mono}
                      />
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-muted-foreground text-sm">
                      Created at
                    </dt>
                    <dd>
                      <CreatedAtCell iso={createdAt} />
                    </dd>
                  </div>
                </dl>
              </div>
            )}
            {tab === "updates" &&
              itemId &&
              updates.isSuccess &&
              !updates.isFetching && (
                <ViewedUpdates itemId={itemId} updates={updates.data.updates} />
              )}
            {tab === "updates" && targetUnavailable && (
              <p className="text-muted-foreground mb-3 text-sm" role="status">
                This update is no longer available.
              </p>
            )}
            {tab === "updates" && (
              <UpdatesTab
                key={itemId}
                targetUpdateId={targetUpdateId}
                itemId={itemId ?? ""}
                cache={updates.data}
                isError={updates.isError}
                members={members}
                canEdit={canEdit}
                currentUserId={currentUserId}
                onAdd={mutations.addUpdate}
                onDelete={mutations.deleteUpdate}
              />
            )}
            {tab === "activity" && (
              <ActivityTab
                cache={activity.data}
                isError={activity.isError}
                columns={columns}
                members={members}
              />
            )}
            {tab === "files" && (
              <FilesTab
                cache={attachments.data}
                previewUrls={previewUrls}
                thumbUrls={thumbUrls}
                members={members}
                currentUserId={currentUserId}
                isUploading={attachmentMutations.isUploading}
                uploadError={attachmentMutations.uploadError}
                onUpload={attachmentMutations.uploadFile}
                onDelete={attachmentMutations.deleteAttachment}
                canEdit={canEdit}
              />
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
