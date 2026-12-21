"use client";

import { useRef } from "react";
import { AskAiMark } from "@/components/brand/ask-ai-mark";
import { MonolithMark } from "@/components/brand/monolith-mark";
import { MonoAvatar } from "@/components/mono/MonoAvatar";
import { DEFAULT_MONO_COLOR } from "@/components/mono/mono-palette";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { DockTab } from "@/stores/board-intelligence";

/** What a tile stands for. Everything the reader can consult is one of these. */
export type DockTile =
  { kind: "intelligence" } | { kind: "ask" } | { kind: "mono" };

export type DockTilesProps = {
  /** Which section is open (persisted, `use-dock-state`). */
  tab: DockTab;
  /** Unresolved Intelligence suggestions. 0 hides the chip. */
  badge: number;
  /** `vertical` is the mini rail: Up/Down move, the edge bar sits on the
   *  right edge (the left rail's bar sits on its left — mirrored twins). */
  orientation?: "horizontal" | "vertical";
  /** Id namespace for this row's tiles. Defaults to the band's; the rail
   *  passes its own so the two layers never mint the same id mid-fold. */
  idPrefix?: string;
  /** Is the panel these tabs control actually in the document? The rail shows
   *  the tiles with NO panel mounted, and `aria-controls` pointing at a node
   *  that is not there is a dangling reference. */
  panelMounted?: boolean;
  /** The viewer's own Mono, for its tile face. Null before it exists. */
  mono?: { color: string; asleep: boolean } | null;
  onSelect: (tile: DockTile) => void;
};

/** The three tiles, in order: the same on the band and on the mini rail. */
const TILES: readonly DockTile[] = [
  { kind: "intelligence" },
  { kind: "ask" },
  { kind: "mono" },
];

/** The band's id namespace — the one a mounted panel's `aria-labelledby`
 *  points into. The mini rail renders the SAME tiles in a second,
 *  simultaneously-mounted layer during a fold, so it needs its own. */
export const DOCK_TILE_ID_PREFIX = "dock-tab";
export const DOCK_RAIL_TILE_ID_PREFIX = "dock-rail-tab";

/** The tab's element id — also what the mounted panel's `aria-labelledby`
 *  names, so the id is shared here rather than spelled in two files.
 *
 *  `prefix` keeps the two layers apart. For ~360ms of every fold BOTH the band
 *  and the rail are mounted; with one namespace each tile id existed twice and
 *  the panel's `aria-labelledby` resolved to whichever came first in DOM order
 *  — on a close, the `aria-hidden` layer that is leaving. */
export function dockTileId(
  tile: DockTile,
  prefix: string = DOCK_TILE_ID_PREFIX,
): string {
  switch (tile.kind) {
    case "intelligence":
      return `${prefix}-intelligence`;
    case "ask":
      return `${prefix}-ask`;
    case "mono":
      return `${prefix}-mono`;
  }
}

/** Only the OPEN section is mounted (DockBody), so only the selected tile has
 *  a panel to point at. */
function panelIdFor(tile: DockTile): string {
  if (tile.kind === "mono") return "dock-panel-mono";
  return tile.kind === "intelligence"
    ? "dock-panel-intelligence"
    : "dock-panel-chat";
}

function isActive(tile: DockTile, tab: DockTab) {
  return tile.kind === "intelligence"
    ? tab === "intelligence"
    : tile.kind === "mono"
      ? tab === "mono"
      : tab === "chat";
}

/** The accessible name — and the tooltip. The badge is said in words here so
 *  it is not colour-only (spec §8). */
function labelFor(tile: DockTile, badge: number): string {
  if (tile.kind === "mono") return "My Mono";
  if (tile.kind === "ask") return "Ask";
  if (badge <= 0) return "Intelligence";
  return `Intelligence · ${badge} suggestion${badge === 1 ? "" : "s"}`;
}

/** The 26px face inside the 32px tab: a mark on the chrome fill. */
function TileFace({
  tile,
  mono,
}: {
  tile: DockTile;
  mono: { color: string; asleep: boolean } | null;
}) {
  if (tile.kind === "mono") {
    // The tab button already carries the name, so the face is decorative:
    // hidden from AT rather than an unnamed `role="img"`.
    return (
      <span
        aria-hidden="true"
        className="bg-chrome-fill flex size-6.5 items-center justify-center rounded-sm border"
      >
        <MonoAvatar
          color={mono?.color ?? DEFAULT_MONO_COLOR}
          mood={!mono || mono.asleep ? "dozing" : "idle"}
          size={18}
          label=""
        />
      </span>
    );
  }
  if (tile.kind === "intelligence") {
    return (
      <span className="bg-chrome-fill text-brand flex size-6.5 items-center justify-center rounded-sm border">
        <AskAiMark className="size-3.5" />
      </span>
    );
  }
  return (
    <span className="bg-chrome-fill text-foreground flex size-6.5 items-center justify-center rounded-sm border">
      <MonolithMark small className="size-3.5" />
    </span>
  );
}

/**
 * The dock's one tab row: Intelligence, Ask and My Mono.
 *
 * Icon-only tiles, 32px, hairline that brightens on hover; the active one gets
 * a `border-border` hairline and the sidebar's 3px edge bar — under the tile
 * in the band, on the right edge on the mini rail. Names are tooltips AND the
 * tile's aria-label; the only colour on an idle tile is the accent count.
 *
 * Arrow keys move from the FOCUSED tile, not from the selection: the component
 * is controlled, so a parent that ignores `onSelect` would otherwise pin every
 * arrow press to the same origin — and the two reads disagree for exactly one
 * frame on every real switch, which is the frame the user is pressing in.
 * Roving tabindex: the tablist is ONE tab stop. Moving is free; ACTIVATING is
 * the deliberate act — see `move`.
 */
export function DockTiles({
  tab,
  badge,
  orientation = "horizontal",
  idPrefix = DOCK_TILE_ID_PREFIX,
  panelMounted = true,
  mono = null,
  onSelect,
}: DockTilesProps) {
  const vertical = orientation === "vertical";
  const tiles = TILES;
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const activeIndex = tiles.findIndex((t) => isActive(t, tab));

  /**
   * MANUAL activation (ARIA APG): an arrow MOVES FOCUS ONLY — Enter, Space or
   * a click activate, which the native `<button>` already does through
   * `onClick`.
   *
   * Automatic activation (select-on-arrow) is only correct when activating is
   * free. Here it is not: arrowing onto Intelligence can kick off a metered
   * model call.
   */
  const move = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const focused = refs.current.findIndex(
      (el) => el === document.activeElement,
    );
    const from = focused === -1 ? Math.max(activeIndex, 0) : focused;
    const back = vertical ? "ArrowUp" : "ArrowLeft";
    const forward = vertical ? "ArrowDown" : "ArrowRight";
    let next: number;
    if (e.key === forward) next = (from + 1) % tiles.length;
    else if (e.key === back) next = (from - 1 + tiles.length) % tiles.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = tiles.length - 1;
    else return;
    e.preventDefault();
    refs.current[next]?.focus();
  };

  return (
    <TooltipProvider delayDuration={200}>
      <div
        role="tablist"
        aria-label="Dock sections"
        aria-orientation={vertical ? "vertical" : undefined}
        onKeyDown={move}
        className={cn(
          "flex min-w-0 shrink-0",
          // Horizontal: `items-stretch` (the default, spelled out) lets each
          // tile's button — see below — stretch to the row's own height,
          // which DockBody gives a real, definite value (`h-full` on its
          // scroll wrapper). That is what lets the active bar anchor to the
          // BUTTON's own bottom edge and land flush with the band regardless
          // of tile size or a reserved scrollbar. Vertical (the rail) is
          // unchanged: a fixed square, centred in the column.
          vertical ? "flex-col items-center gap-2" : "items-stretch gap-1",
        )}
      >
        {tiles.map((tile, i) => {
          const selected = i === activeIndex;
          const label = labelFor(tile, badge);
          return (
            <Tooltip key={dockTileId(tile, idPrefix)}>
              <TooltipTrigger asChild>
                <button
                  ref={(el) => {
                    refs.current[i] = el;
                  }}
                  type="button"
                  role="tab"
                  id={dockTileId(tile, idPrefix)}
                  aria-label={label}
                  aria-selected={selected}
                  aria-controls={
                    selected && panelMounted ? panelIdFor(tile) : undefined
                  }
                  tabIndex={selected ? 0 : -1}
                  onClick={() => onSelect(tile)}
                  className={cn(
                    // Only band-anchored concerns live here: the stretch, the
                    // positioning context for the active bar, and suppressing
                    // the NATIVE focus outline (a property of whichever
                    // element is actually focused, so it stays here even
                    // though the drawn ring below moves). Deliberately NO
                    // border/hover/ring chrome — this box is up to 56px tall
                    // in horizontal orientation, and painting a border around
                    // it would ring a 32px icon with an up-to-56px-tall halo.
                    // See the fixed-size face box below for where that chrome
                    // actually lives now.
                    "group/tile relative flex shrink-0 items-center justify-center focus-visible:outline-none",
                    // Horizontal: WIDTH only — no fixed height, so the button
                    // stretches to the row's height (see the tablist's
                    // `items-stretch` above) instead of staying pinned to the
                    // 32/44px tile size. That is what keeps the active bar
                    // (anchored to THIS box, `after:bottom-0` below) flush
                    // with the band for a 32px fine-pointer tile, a 44px
                    // coarse-pointer one, or a band with a reserved
                    // scrollbar — all three shrink this box by construction,
                    // rather than requiring the bar's fixed offset to happen
                    // to match whichever one is on screen. Vertical (the
                    // rail) is untouched: a fixed square, same as before —
                    // identically sized to the face box below, so moving the
                    // chrome there changes nothing visually on the rail.
                    vertical
                      ? "size-8 pointer-coarse:size-11"
                      : "w-8 pointer-coarse:w-11",
                    selected &&
                      "after:bg-primary after:absolute after:content-['']",
                    selected &&
                      // Both bars sit INSIDE their button's own box, on the
                      // edge they name — the rotation of one recipe.
                      //
                      // The rail's used to hang 8px OUTSIDE (`-right-2`),
                      // which cannot work for both tile sizes: the aside is
                      // `overflow-hidden` at 48px, and the `pointer-coarse`
                      // tile is 44px, so it very nearly fills the column and
                      // there is no room outside it. In the shipped 44px
                      // column (the layer used to inset itself `left-1`) the
                      // 32px tile ran x=10…42 and the bar landed x=47…50 —
                      // one pixel drawn — while the 44px tile ran x=4…48 and
                      // put its bar at x=53…56: nothing at all. Anchored
                      // inside the button's own right edge, the bar is always
                      // drawn — x=37…40 and x=43…46 in today's 48px column.
                      (vertical
                        ? "after:inset-y-2 after:right-0 after:w-[3px] after:rounded-l-full"
                        : "after:inset-x-2 after:bottom-0 after:h-[3px] after:rounded-t-full"),
                  )}
                >
                  {/* The visible face and badge — AND the
                      hairline, hover brighten and focus ring — live in this
                      FIXED 32/44px box regardless of orientation, centred
                      inside whatever the outer button's own box is (a fixed
                      square on the rail, a stretched-height rectangle on the
                      band). `relative` anchors the badge/dot to THIS box, not
                      to the taller outer button, so they never drift from the
                      face they annotate. Hover and focus are driven by the
                      OUTER button's state via the named `group/tile` — the
                      whole tall tile is the hit target and should feel like
                      one control, but the chrome it paints hugs the icon. */}
                  <span
                    className={cn(
                      "ease-keystone group-hover/tile:border-border-hover group-focus-visible/tile:ring-ring relative flex size-8 shrink-0 items-center justify-center rounded-lg border border-transparent transition-colors duration-300 group-focus-visible/tile:ring-2 pointer-coarse:size-11",
                      selected && "border-border",
                    )}
                  >
                    <TileFace tile={tile} mono={mono} />
                    {tile.kind === "intelligence" && badge > 0 ? (
                      <span
                        aria-hidden="true"
                        data-dock-badge
                        className="text-primary text-3xs absolute top-0 right-0 translate-x-1/3 -translate-y-1/3 font-semibold tabular-nums"
                      >
                        {badge}
                      </span>
                    ) : null}
                  </span>
                </button>
              </TooltipTrigger>
              <TooltipContent side={vertical ? "left" : "bottom"}>
                {label}
              </TooltipContent>
            </Tooltip>
          );
        })}
      </div>
    </TooltipProvider>
  );
}
