import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MeasuringStrategy } from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import type { DndContextProps, DragEndEvent } from "@dnd-kit/core";
import type { SharedBoardEntry } from "@/lib/boards/queries";
import { reorderPosition } from "@/lib/boards/group-reorder";
import { reorderBoard } from "@/lib/boards/actions";
import { BoardsNav } from "./BoardsNav";
import { BoardFolderRow } from "./BoardFolderRow";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useCoarsePointer } from "@/lib/hooks/use-coarse-pointer";
import { useTouchAwareSensors } from "@/lib/dnd/sensors";
import { useUIStore } from "@/stores/ui";
import { moveBoardToFolder } from "@/lib/folders/actions";
import { showMutationError } from "@/lib/ui/mutation-toast";

const mockUseParams = vi.fn(() => ({}) as Record<string, string>);

// Hoisted so the SAME spies are handed to every `useRouter()` call. A factory
// that minted a fresh `{ push, refresh }` per call could never observe a stray
// `router.refresh()` — which is exactly the gotcha-09 regression shape (a nav
// toggle that quietly re-runs every query in the page).
const { routerPush, routerRefresh } = vi.hoisted(() => ({
  routerPush: vi.fn(),
  routerRefresh: vi.fn(),
}));

/** Drain the awaited (mocked) Server Action and its `.then`/transition
 *  continuation, so a "did NOT refresh" assertion is made after the success
 *  path has fully run rather than before it started. */
const settleAction = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: routerPush, refresh: routerRefresh }),
  usePathname: () => "/",
  useParams: () => mockUseParams(),
  useSearchParams: () => new URLSearchParams(),
}));

// The folder mutations are the only server calls this nav makes. Mocking the
// whole module (not just `moveBoardToFolder`) keeps NewFolderDialog's
// `createFolder` import resolvable.
vi.mock("@/lib/folders/actions", () => ({
  moveBoardToFolder: vi.fn(async () => ({ ok: true, data: undefined })),
  createFolder: vi.fn(async () => ({ ok: true, data: undefined })),
}));

// The dropdown has already closed by the time a move fails, so the toast IS
// the failure surface — assert on it rather than on sonner's DOM.
vi.mock("@/lib/ui/mutation-toast", () => ({
  showMutationError: vi.fn(),
  showMutationSuccess: vi.fn(),
  showUndoToast: vi.fn(),
}));

vi.mock("@/lib/hooks/use-coarse-pointer", () => ({
  useCoarsePointer: vi.fn(() => false),
}));

// Reorder persists through the board actions module; only that one export is
// swapped so BoardItemMenu's rename/duplicate/archive imports stay real.
vi.mock("@/lib/boards/actions", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/boards/actions")>();
  return {
    ...actual,
    reorderBoard: vi.fn(async () => ({ ok: true, data: undefined })),
  };
});

// jsdom gives every node a 0x0 rect, so @dnd-kit's collision detection can
// never resolve a real pointer drag here. Wrap DndContext to capture the very
// handler the component installs — the drop OUTCOMES (file vs. reorder) are
// then exercised for real, against the real props.
const dnd = vi.hoisted(() => ({
  props: null as DndContextProps | null,
  // What every useDraggable / useDroppable in the tree was REGISTERED with.
  // jsdom gives every node a 0x0 rect, so a keyboard drag cannot be simulated
  // end to end here — arrow-key collision resolution needs real geometry. These
  // let the tests assert the WIRING that makes the real thing work (notably the
  // draggable/droppable pairing `sortableKeyboardCoordinates` requires), rather
  // than a test that pretends to exercise the behaviour.
  draggables: [] as { id: string; data?: unknown }[],
  droppables: [] as { id: string }[],
}));

vi.mock("@dnd-kit/core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@dnd-kit/core")>();
  const { createElement } = await import("react");
  return {
    ...actual,
    DndContext: (props: DndContextProps) => {
      dnd.props = props;
      return createElement(actual.DndContext, props);
    },
    useDraggable: (args: Parameters<typeof actual.useDraggable>[0]) => {
      dnd.draggables.push({ id: String(args.id), data: args.data });
      return actual.useDraggable(args);
    },
    useDroppable: (args: Parameters<typeof actual.useDroppable>[0]) => {
      dnd.droppables.push({ id: String(args.id) });
      return actual.useDroppable(args);
    },
  };
});

/**
 * The row element for a board inside the mounted drag tree. Rows are located by
 * their focus-anchor attribute because every owned row's menu shares one
 * accessible name — a positional index drifts onto a folder-nested row.
 */
function sortableRow(boardId: string): HTMLElement {
  const row = screen
    .getByTestId("boards-nav-sortable")
    .querySelector<HTMLElement>(`[data-board-row="${boardId}"]`);
  if (!row) throw new Error(`No draggable row for board ${boardId}`);
  return row;
}

/**
 * Fire the real handler the mounted DndContext installed.
 *
 * `activeData` is what the dragged row registered with `useDraggable({ data })`
 * — for a filed board that is `{ folderId }`, which is how a drop back onto its
 * OWN folder header is recognised as a no-op. The tests that rely on it also
 * assert (via `dnd.draggables`) that the row really does register that data, so
 * this argument cannot drift away from production.
 */
function drop(
  activeId: string,
  overId: string | null,
  activeData: Record<string, unknown> = {},
) {
  dnd.props?.onDragEnd?.({
    active: { id: activeId, data: { current: activeData } },
    over: overId === null ? null : { id: overId },
  } as unknown as DragEndEvent);
}

vi.mock("@/lib/dnd/sensors", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/dnd/sensors")>();
  return { useTouchAwareSensors: vi.fn(actual.useTouchAwareSensors) };
});

// File-level so every describe gets a clean slate regardless of block order —
// scoping these to one describe only worked while that block happened to run
// last.
beforeEach(() => {
  mockUseParams.mockReturnValue({});
  vi.mocked(useCoarsePointer).mockReturnValue(false);
  vi.mocked(useTouchAwareSensors).mockClear();
  routerPush.mockClear();
  routerRefresh.mockClear();
  vi.mocked(moveBoardToFolder).mockClear();
  vi.mocked(moveBoardToFolder).mockResolvedValue({ ok: true, data: undefined });
  vi.mocked(showMutationError).mockClear();
  vi.mocked(reorderBoard).mockClear();
  vi.mocked(reorderBoard).mockResolvedValue({ ok: true, data: undefined });
  dnd.props = null;
  dnd.draggables = [];
  dnd.droppables = [];
  // Folder open/closed state is the persisted `collapsedSections` map shared
  // with NavSection — reset it so one test's toggle can't leak into the next.
  useUIStore.setState({ collapsedSections: {} });
});

describe("BoardsNav", () => {
  it("shows 'No boards yet' when no boards are provided", () => {
    render(<BoardsNav boards={[]} sharedBoards={[]} />);

    expect(screen.getByText("No boards yet")).toBeInTheDocument();
  });

  it("renders a board name as a link to /boards/<id>", () => {
    render(
      <BoardsNav
        boards={[
          {
            id: "board-123",
            name: "My Board",
            workspace_id: "w1",
            position: 0,
            shared_out: false,
          },
        ]}
        sharedBoards={[]}
      />,
    );

    const link = screen.getByRole("link", { name: "My Board" });
    expect(link).toBeInTheDocument();
    expect(link).toHaveAttribute("href", "/boards/board-123");
  });

  it("marks the board matching the route param as active", () => {
    mockUseParams.mockReturnValue({ boardId: "board-123" });
    render(
      <BoardsNav
        boards={[
          {
            id: "board-123",
            name: "Active Board",
            workspace_id: "w1",
            position: 0,
            shared_out: false,
          },
          {
            id: "board-456",
            name: "Other Board",
            workspace_id: "w1",
            position: 1,
            shared_out: false,
          },
        ]}
        sharedBoards={[]}
      />,
    );

    expect(screen.getByRole("link", { name: "Active Board" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(
      screen.getByRole("link", { name: "Other Board" }),
    ).not.toHaveAttribute("aria-current");
  });

  it("paints the active row with the selected tint + brand edge bar, never the AA-failing fill", () => {
    // `bg-primary/80 text-foreground` was white-on-periwinkle (~2:1). The row
    // grammar in `sidebar-row.tsx` is the tint plus a 3px brand bar instead.
    mockUseParams.mockReturnValue({ boardId: "board-123" });
    render(
      <TooltipProvider>
        <BoardsNav
          boards={[
            {
              id: "board-123",
              name: "Active Board",
              workspace_id: "w1",
              position: 0,
              shared_out: false,
            },
          ]}
          sharedBoards={[]}
        />
      </TooltipProvider>,
    );

    const row = screen.getByRole("link", { name: "Active Board" })
      .parentElement as HTMLElement;
    expect(row.className).toContain("bg-state-selected");
    expect(row.className).toContain("before:bg-brand-gradient");
    expect(row.className).not.toContain("bg-primary/80");
    // The 24px lead slot is still the row's first child.
    expect(row.firstElementChild?.className).toContain("size-6");
  });

  const railBoards = [
    {
      id: "b1",
      name: "Marketing",
      workspace_id: "w1",
      position: 0,
      shared_out: false,
    },
  ];
  const railShared: SharedBoardEntry[] = [
    {
      id: "s1",
      name: "Roadmap",
      position: 0,
      owner_name: "Dana",
      access_level: "viewer",
      via: "direct" as const,
    },
  ];

  it("collapsed: one Boards tile linking to /boards — no per-board tiles", () => {
    render(
      <TooltipProvider>
        <BoardsNav
          collapsed
          boards={railBoards}
          sharedBoards={railShared}
          activeWorkspaceId="w1"
        />
      </TooltipProvider>,
    );

    const tile = screen.getByRole("link", { name: "Boards" });
    expect(tile).toHaveAttribute("href", "/boards");
    expect(tile).not.toHaveAttribute("aria-current");
    // Neither owned nor shared boards get a tile of their own any more.
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(
      screen.queryByRole("link", { name: "Marketing" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Roadmap" }),
    ).not.toBeInTheDocument();
  });

  it("collapsed: the Boards tile is active while a board is open", () => {
    mockUseParams.mockReturnValue({ boardId: "b1" });
    render(
      <TooltipProvider>
        <BoardsNav
          collapsed
          boards={railBoards}
          sharedBoards={[]}
          activeWorkspaceId="w1"
        />
      </TooltipProvider>,
    );
    expect(screen.getByRole("link", { name: "Boards" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("collapsed + coarse: the Boards tile gains a visible caption (gotcha-47)", () => {
    vi.mocked(useCoarsePointer).mockReturnValue(true);
    render(
      <TooltipProvider>
        <BoardsNav
          collapsed
          boards={railBoards}
          sharedBoards={[]}
          activeWorkspaceId="w1"
        />
      </TooltipProvider>,
    );
    const tile = screen.getByRole("link", { name: "Boards" });
    expect(tile).toHaveTextContent("Boards");
    expect(tile.className).toContain("pointer-coarse:min-h-11");
  });

  it("collapsed + fine: the Boards tile stays icon-only", () => {
    vi.mocked(useCoarsePointer).mockReturnValue(false);
    render(
      <TooltipProvider>
        <BoardsNav
          collapsed
          boards={railBoards}
          sharedBoards={[]}
          activeWorkspaceId="w1"
        />
      </TooltipProvider>,
    );
    expect(screen.getByRole("link", { name: "Boards" })).not.toHaveTextContent(
      "Boards",
    );
  });

  it("renders boards with a shared indicator and a Shared with me section", () => {
    render(
      <TooltipProvider>
        <BoardsNav
          boards={[
            {
              id: "b1",
              name: "Roadmap",
              workspace_id: "w",
              position: 0,
              shared_out: true,
            },
            {
              id: "b2",
              name: "Personal",
              workspace_id: "w",
              position: 1,
              shared_out: false,
            },
          ]}
          sharedBoards={[
            {
              id: "b3",
              name: "Q3 Launch",
              position: 0,
              owner_name: "Dana",
              access_level: "viewer",
              via: "direct" as const,
            },
            {
              id: "b4",
              name: "Editable Plan",
              position: 1,
              owner_name: "Mo",
              access_level: "editor",
              via: "direct" as const,
            },
          ]}
          activeWorkspaceId="w"
        />
      </TooltipProvider>,
    );
    expect(screen.getByText("Shared with me")).toBeInTheDocument();
    expect(screen.getByText("Shared with me")).toHaveClass(
      "text-kicker",
      "uppercase",
    );
    expect(screen.getByText("Q3 Launch")).toBeInTheDocument();
    expect(screen.getByLabelText("Shared with others")).toBeInTheDocument();

    // Viewer-access shared boards get a subtle read-only hint; editor ones don't.
    const viewerHints = screen.getAllByLabelText("View only");
    expect(viewerHints).toHaveLength(1);
    expect(screen.getByText("Q3 Launch").parentElement).toContainElement(
      viewerHints[0],
    );
  });

  it("right-aligns the owned shared-out icon outside the board name link", () => {
    render(
      <BoardsNav
        boards={[
          {
            id: "b1",
            name: "Roadmap",
            workspace_id: "w",
            position: 0,
            shared_out: true,
          },
        ]}
        sharedBoards={[]}
        activeWorkspaceId="w"
      />,
    );
    // The name link is exactly "Roadmap" — the share icon is no longer nested
    // inside it (which would fold its label into the link's accessible name).
    const link = screen.getByRole("link", { name: "Roadmap" });
    const sharedIcon = screen.getByLabelText("Shared with others");
    expect(link).not.toContainElement(sharedIcon);
  });

  it("shows who shared a board via a hover icon, not a 'from' text line", () => {
    render(
      <TooltipProvider>
        <BoardsNav
          boards={[]}
          sharedBoards={[
            {
              id: "s1",
              name: "Q3 Launch",
              position: 0,
              owner_name: "Dana",
              access_level: "editor",
              via: "direct" as const,
            },
          ]}
          activeWorkspaceId="w"
        />
      </TooltipProvider>,
    );
    // No redundant second line naming the owner…
    expect(screen.queryByText(/from Dana/)).not.toBeInTheDocument();
    // …instead an icon whose accessible label / tooltip names the sharer.
    expect(screen.getByLabelText("Shared by Dana")).toBeInTheDocument();
  });
});

describe("BoardsNav drag-reorder", () => {
  const owned = [
    {
      id: "b1",
      name: "Alpha",
      workspace_id: "w1",
      position: 0,
      shared_out: false,
    },
    {
      id: "b2",
      name: "Beta",
      workspace_id: "w1",
      position: 1,
      shared_out: false,
    },
  ];

  it("renders a plain, navigable board list with no synchronous DnD context", () => {
    render(<BoardsNav boards={owned} sharedBoards={[]} />);
    // Board links paint immediately on first render…
    expect(screen.getByRole("link", { name: "Alpha" })).toBeInTheDocument();
    // …but @dnd-kit is a lazy next/dynamic(ssr:false) chunk, so the sortable
    // wrapper (and its reorder handles) are absent until a pointer/focus
    // interaction mounts it — keeping the DnD stack off the shell bundle.
    expect(screen.queryByTestId("boards-nav-sortable")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Reorder Alpha" }),
    ).not.toBeInTheDocument();
  });

  it("lazily mounts the sortable variant (handles + shared sensors) on first pointer interaction", async () => {
    render(<BoardsNav boards={owned} sharedBoards={[]} />);
    // Pointer enters the board list → the drag-enabled variant is dynamically
    // imported and mounted, so the first reorder still works.
    fireEvent.pointerEnter(screen.getByTestId("boards-nav-body"));

    expect(
      await screen.findByRole("button", { name: "Reorder Alpha" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Reorder Beta" }),
    ).toBeInTheDocument();
    // Reorder uses the shared long-press-on-touch sensors, not a bespoke config.
    expect(useTouchAwareSensors).toHaveBeenCalled();
  });

  it("keeps keyboard focus on the board you tabbed to when the drag variant mounts", async () => {
    render(<BoardsNav boards={owned} sharedBoards={[]} />);

    // First Tab into the boards list lands on a board link…
    const link = screen.getByRole("link", { name: "Alpha" });
    link.focus();
    expect(document.activeElement).toBe(link);

    // …which arms the lazy drag-enabled list. Mounting it REPLACES the plain
    // rows, destroying the focused element — so it must hand focus back, or
    // the user's first Tab appears to do nothing and drops them on <body>.
    await screen.findByTestId("boards-nav-sortable");
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("link", { name: "Alpha" }),
      ),
    );
    expect(document.activeElement).not.toBe(document.body);
  });

  it("renders no reorder handles when collapsed", () => {
    render(
      <TooltipProvider>
        <BoardsNav
          collapsed
          boards={owned}
          sharedBoards={[]}
          activeWorkspaceId="w1"
        />
      </TooltipProvider>,
    );
    expect(
      screen.queryByRole("button", { name: /^Reorder / }),
    ).not.toBeInTheDocument();
  });

  it("renders no reorder handles for shared boards", () => {
    render(
      <TooltipProvider>
        <BoardsNav
          boards={[]}
          sharedBoards={[
            {
              id: "s1",
              name: "Theirs",
              position: 0,
              owner_name: "Dana",
              access_level: "editor",
              via: "direct" as const,
            },
          ]}
        />
      </TooltipProvider>,
    );
    expect(screen.getByText("Theirs")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Reorder / }),
    ).not.toBeInTheDocument();
  });

  // The drag end → new float position is computed by the shared reorderPosition
  // helper; verify the math the sidebar relies on (mirrors BoardTable's
  // "pure position math" tests).
  it("computes a midpoint when dropping a board between two others", () => {
    const order = [
      { id: "b1", position: 0 },
      { id: "b2", position: 1 },
      { id: "b3", position: 2 },
    ];
    const pos = reorderPosition(order, "b3", "b2")!;
    expect(pos).toBeGreaterThan(0);
    expect(pos).toBeLessThan(1);
  });

  it("returns null for a no-op drop (board on itself)", () => {
    const order = [
      { id: "b1", position: 0 },
      { id: "b2", position: 1 },
    ];
    expect(reorderPosition(order, "b2", "b2")).toBeNull();
  });
});

describe("BoardsNav folders", () => {
  const ownedBoard = {
    id: "b1",
    name: "Website revamp",
    workspace_id: "w1",
    position: 0,
    shared_out: false,
  };
  const sharedBoard = {
    id: "s1",
    name: "Design tasks",
    position: 0,
    owner_name: "Ada",
    access_level: "editor" as const,
    via: "direct" as const,
  };

  it("renders a folder containing both an owned and a shared board", () => {
    render(
      <TooltipProvider>
        <BoardsNav
          boards={[ownedBoard]}
          sharedBoards={[sharedBoard]}
          folders={[
            {
              id: "f1",
              name: "Acme Rebrand",
              workspaceId: "w1",
              orgId: "o1",
              position: 0,
            },
          ]}
          placements={[
            { boardId: "b1", folderId: "f1", position: 0 },
            { boardId: "s1", folderId: "f1", position: 1 },
          ]}
        />
      </TooltipProvider>,
    );

    expect(screen.getByText("Acme Rebrand")).toBeInTheDocument();
    expect(screen.getByText("Website revamp")).toBeInTheDocument();
    expect(screen.getByText("Design tasks")).toBeInTheDocument();
    // Every shared board is filed, so the section heading is gone.
    expect(screen.queryByText("Shared with me")).not.toBeInTheDocument();
  });

  it("renders an empty folder as a link to its command center", () => {
    // A shared folder is a project. It keeps its row even with nothing filed
    // in it — that row is how the user reaches the command center to fill it.
    render(
      <TooltipProvider>
        <BoardsNav
          boards={[ownedBoard]}
          sharedBoards={[]}
          folders={[
            {
              id: "f1",
              name: "Elsewhere",
              workspaceId: "w1",
              orgId: "o1",
              position: 0,
            },
          ]}
          placements={[{ boardId: "b-other", folderId: "f1", position: 0 }]}
        />
      </TooltipProvider>,
    );

    expect(screen.getByRole("link", { name: "Elsewhere" })).toHaveAttribute(
      "href",
      "/folders/f1",
    );
    expect(screen.getByText("Website revamp")).toBeInTheDocument();
  });

  it("keeps 'Shared with me' for shared boards that are not filed", () => {
    render(
      <TooltipProvider>
        <BoardsNav
          boards={[]}
          sharedBoards={[sharedBoard]}
          folders={[]}
          placements={[]}
        />
      </TooltipProvider>,
    );

    expect(screen.getByText("Shared with me")).toBeInTheDocument();
    expect(screen.getByText("Design tasks")).toBeInTheDocument();
  });

  it("collapses a folder without a server round-trip", () => {
    render(
      <TooltipProvider>
        <BoardsNav
          boards={[ownedBoard]}
          sharedBoards={[]}
          folders={[
            {
              id: "f1",
              name: "Acme Rebrand",
              workspaceId: "w1",
              orgId: "o1",
              position: 0,
            },
          ]}
          placements={[{ boardId: "b1", folderId: "f1", position: 0 }]}
        />
      </TooltipProvider>,
    );

    const toggle = screen.getByRole("button", {
      name: "Toggle Acme Rebrand",
      expanded: true,
    });
    fireEvent.click(toggle);
    expect(
      screen.getByRole("button", {
        name: "Toggle Acme Rebrand",
        expanded: false,
      }),
    ).toBeInTheDocument();
    // Collapsing changes no server data, so it must not re-run the page's
    // queries (gotcha-09): client state only, zero round-trips.
    expect(routerRefresh).not.toHaveBeenCalled();
  });

  it("leaves the collapsed rail flat — no folder chrome", () => {
    render(
      <TooltipProvider>
        <BoardsNav
          boards={[ownedBoard]}
          sharedBoards={[]}
          folders={[
            {
              id: "f1",
              name: "Acme Rebrand",
              workspaceId: "w1",
              orgId: "o1",
              position: 0,
            },
          ]}
          placements={[{ boardId: "b1", folderId: "f1", position: 0 }]}
          collapsed
        />
      </TooltipProvider>,
    );

    expect(screen.queryByText("Acme Rebrand")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Website revamp" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Boards" })).toBeInTheDocument();
  });

  it("offers a 'Move to folder' entry on an owned board row", async () => {
    render(
      <TooltipProvider>
        <BoardsNav
          boards={[ownedBoard]}
          sharedBoards={[]}
          folders={[
            {
              id: "f1",
              name: "Acme Rebrand",
              workspaceId: "w1",
              orgId: "o1",
              position: 0,
            },
          ]}
          placements={[]}
        />
      </TooltipProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Board actions" }));
    expect(await screen.findByText("Move to folder")).toBeInTheDocument();
  });

  it("offers a 'Move to folder' entry on a shared board row", async () => {
    render(
      <TooltipProvider>
        <BoardsNav
          boards={[]}
          sharedBoards={[sharedBoard]}
          folders={[
            {
              id: "f1",
              name: "Acme Rebrand",
              workspaceId: "w1",
              orgId: "o1",
              position: 0,
            },
          ]}
          placements={[]}
        />
      </TooltipProvider>,
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Board actions for Design tasks" }),
    );
    expect(await screen.findByText("Move to folder")).toBeInTheDocument();
  });

  it("keeps an unfiled owned row's menu open — a portaled focus is not a list interaction", async () => {
    render(
      <TooltipProvider>
        <BoardsNav boards={[ownedBoard]} sharedBoards={[]} folders={[]} />
      </TooltipProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Board actions" }));
    expect(await screen.findByText("Rename")).toBeInTheDocument();
    // React sends portal events up the COMPONENT tree, so the menu's own focus
    // must not be mistaken for focus entering the board list and swap in the
    // lazy sortable variant — that would unmount the row mid-interaction.
    expect(screen.queryByTestId("boards-nav-sortable")).not.toBeInTheDocument();
  });

  it("keeps the shared-board row's owner and view-only markers alongside its menu", () => {
    render(
      <TooltipProvider>
        <BoardsNav
          boards={[]}
          sharedBoards={[{ ...sharedBoard, access_level: "viewer" as const }]}
          folders={[
            {
              id: "f1",
              name: "Acme Rebrand",
              workspaceId: "w1",
              orgId: "o1",
              position: 0,
            },
          ]}
          placements={[{ boardId: "s1", folderId: "f1", position: 0 }]}
        />
      </TooltipProvider>,
    );

    // Filing a shared board must never hide WHOSE board it is.
    expect(screen.getByLabelText("Shared by Ada")).toBeInTheDocument();
    expect(screen.getByLabelText("View only")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Design tasks" })).toHaveAttribute(
      "href",
      "/boards/s1",
    );
    expect(
      screen.getByRole("button", { name: "Board actions for Design tasks" }),
    ).toBeInTheDocument();
  });
});

describe("BoardsNav folder header disclosure", () => {
  const ownedBoard = {
    id: "b1",
    name: "Website revamp",
    workspace_id: "w1",
    position: 0,
    shared_out: false,
  };

  function renderWithFolder() {
    render(
      <TooltipProvider>
        <BoardsNav
          boards={[ownedBoard]}
          sharedBoards={[]}
          folders={[
            {
              id: "f1",
              name: "Acme Rebrand",
              workspaceId: "w1",
              orgId: "o1",
              position: 0,
            },
          ]}
          placements={[{ boardId: "b1", folderId: "f1", position: 0 }]}
        />
      </TooltipProvider>,
    );
  }

  /** Everything inside the folder HEADER that a Tab will land on. */
  function headerTabStops(): HTMLElement[] {
    const header = document.querySelector<HTMLElement>("[data-folder-row]");
    if (!header) throw new Error("No folder header row");
    return Array.from(
      header.querySelectorAll<HTMLElement>(
        'button, a[href], input, [tabindex]:not([tabindex="-1"])',
      ),
    );
  }

  it("has three tab stops — the chevron, the folder link and its ⋯ menu", () => {
    renderWithFolder();
    // The chevron and the name are two genuinely DIFFERENT controls now: one
    // expands the board list in place, the other navigates to the folder's
    // command center. They were one merged disclosure while the name led
    // nowhere.
    expect(headerTabStops()).toHaveLength(3);
  });

  it("labels the chevron as a toggle and carries its state in aria-expanded", () => {
    renderWithFolder();

    // The chevron no longer wraps the folder name, so it needs a label of its
    // own — without one it announces as an unnamed button.
    const disclosure = screen.getByRole("button", {
      name: "Toggle Acme Rebrand",
      expanded: true,
    });
    expect(disclosure).toHaveAttribute("aria-controls", "board-folder-f1");
  });

  it("navigates to the command center when the folder NAME is clicked", () => {
    renderWithFolder();

    const link = screen.getByRole("link", { name: "Acme Rebrand" });
    expect(link).toHaveAttribute("href", "/folders/f1");

    // Clicking the name must NOT collapse the folder — the two controls are
    // independent.
    fireEvent.click(link);
    expect(
      screen.getByRole("button", {
        name: "Toggle Acme Rebrand",
        expanded: true,
      }),
    ).toBeInTheDocument();
    expect(routerRefresh).not.toHaveBeenCalled();
  });

  it("gives the disclosure a visible focus ring", () => {
    renderWithFolder();
    // It is the section's FIRST tab stop for anyone with a folder; neither of
    // the two buttons it replaces had a focus-visible ring at all.
    expect(
      screen.getByRole("button", { name: "Toggle Acme Rebrand" }).className,
    ).toContain("focus-visible:ring-2");
  });

  it("keeps the chevron in the 24px lead column but grows its touch target", () => {
    renderWithFolder();
    // Class arithmetic (jsdom has no layout), guarding the trade-off: the
    // chevron must stay 24px wide in LAYOUT or every board row under it shifts
    // off the folder's column. The 44px touch minimum is a real box with a
    // -10px margin each side (44 − 2×10 = 24), NOT an unclipped
    // `before:-inset-2.5` overlay — that one bled into the neighbouring rows
    // and swallowed their taps.
    const chevron = screen.getByRole("button", {
      name: "Toggle Acme Rebrand",
    });
    expect(chevron.className).toContain("size-6");
    expect(chevron.className).toContain("pointer-coarse:size-11");
    expect(chevron.className).toContain("pointer-coarse:-mx-2.5");
    expect(chevron.className).not.toMatch(/before:-inset-/);
  });

  it("makes the folder row tall enough to contain the coarse chevron", () => {
    renderWithFolder();
    // The 44px chevron must fit INSIDE its own row; without this the button
    // overflows a 28px row and overlaps the rows above and below.
    const chevron = screen.getByRole("button", {
      name: "Toggle Acme Rebrand",
    });
    const row = chevron.closest("[data-folder-row]") as HTMLElement;
    expect(row).not.toBeNull();
    expect(row.className).toContain("pointer-coarse:min-h-11");
  });
});

describe("BoardsNav folder moves", () => {
  const ownedBoard = {
    id: "b1",
    name: "Website revamp",
    workspace_id: "w1",
    position: 0,
    shared_out: false,
  };
  const sharedBoard = {
    id: "s1",
    name: "Design tasks",
    position: 0,
    owner_name: "Ada",
    access_level: "editor" as const,
    via: "direct" as const,
  };
  const folders = [
    {
      id: "f1",
      name: "Acme Rebrand",
      workspaceId: "w1",
      orgId: "o1",
      position: 0,
    },
    {
      id: "f2",
      name: "Q3 Launch",
      workspaceId: "w1",
      orgId: "o1",
      position: 1,
    },
  ];

  /** Open a row menu, then its "Move to folder" submenu, and hand back the items. */
  async function openMoveSubmenu(triggerName: string) {
    fireEvent.click(screen.getByRole("button", { name: triggerName }));
    fireEvent.click(
      await screen.findByRole("menuitem", { name: /Move to folder/ }),
    );
    // The submenu content is portaled; wait for its first entry to land.
    await screen.findByRole("menuitem", { name: "Q3 Launch" });
  }

  it("shows a board-only parent for navigation but offers no folder actions or moves", async () => {
    render(
      <TooltipProvider>
        <BoardsNav
          boards={[ownedBoard]}
          sharedBoards={[sharedBoard]}
          folders={[{ ...folders[0], contextOnly: true }, folders[1]]}
          placements={[{ boardId: "s1", folderId: "f1", position: 0 }]}
        />
      </TooltipProvider>,
    );
    expect(
      screen.getByRole("link", { name: "Acme Rebrand" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Design tasks" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Folder actions for Acme Rebrand" }),
    ).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Board actions for Design tasks" }),
    );
    expect(
      await screen.findByRole("menuitem", { name: /Leave board/ }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("menuitem", { name: /Move to folder/ }),
    ).toBeNull();
  });

  it("excludes a board-only parent from move destinations", async () => {
    render(
      <TooltipProvider>
        <BoardsNav
          boards={[ownedBoard]}
          sharedBoards={[sharedBoard]}
          folders={[{ ...folders[0], contextOnly: true }, folders[1]]}
          placements={[{ boardId: "s1", folderId: "f1", position: 0 }]}
        />
      </TooltipProvider>,
    );
    await openMoveSubmenu("Board actions");
    expect(screen.queryByRole("menuitem", { name: "Acme Rebrand" })).toBeNull();
  });

  it("files an owned board into the folder you pick, with no client refresh", async () => {
    render(
      <TooltipProvider>
        <BoardsNav
          boards={[ownedBoard]}
          sharedBoards={[]}
          folders={folders}
          placements={[]}
        />
      </TooltipProvider>,
    );

    await openMoveSubmenu("Board actions");
    fireEvent.click(screen.getByRole("menuitem", { name: "Q3 Launch" }));

    // The board the user was pointing at, into the folder they clicked — not
    // some other folder, and not `null` (which would silently UNFILE it).
    await waitFor(() =>
      expect(moveBoardToFolder).toHaveBeenCalledWith({
        boardId: "b1",
        folderId: "f2",
      }),
    );
    // Placement is server data, so the sidebar must be re-read — and it is, by
    // the ACTION: moveBoardToFolder's updateTag(foldersTag) puts the re-rendered
    // route in its own response. A client router.refresh() on top of that is a
    // second full render of the same tree, so the menu must not issue one.
    await settleAction();
    expect(routerRefresh).not.toHaveBeenCalled();
  });

  it("files a shared board from its own row menu", async () => {
    render(
      <TooltipProvider>
        <BoardsNav
          boards={[]}
          sharedBoards={[sharedBoard]}
          folders={folders}
          placements={[]}
        />
      </TooltipProvider>,
    );

    await openMoveSubmenu("Board actions for Design tasks");
    fireEvent.click(screen.getByRole("menuitem", { name: "Acme Rebrand" }));

    await waitFor(() =>
      expect(moveBoardToFolder).toHaveBeenCalledWith({
        boardId: "s1",
        folderId: "f1",
      }),
    );
    await settleAction();
    expect(routerRefresh).not.toHaveBeenCalled();
  });

  it("greys out the folder the board is already in, and only that one", async () => {
    render(
      <TooltipProvider>
        <BoardsNav
          boards={[ownedBoard]}
          sharedBoards={[]}
          folders={folders}
          placements={[{ boardId: "b1", folderId: "f1", position: 0 }]}
        />
      </TooltipProvider>,
    );

    await openMoveSubmenu("Board actions");

    expect(
      screen.getByRole("menuitem", { name: "Acme Rebrand" }),
    ).toHaveAttribute("aria-disabled", "true");
    expect(
      screen.getByRole("menuitem", { name: "Q3 Launch" }),
    ).not.toHaveAttribute("aria-disabled", "true");
  });

  it("unfiles a filed board via 'Remove from folder'", async () => {
    render(
      <TooltipProvider>
        <BoardsNav
          boards={[ownedBoard]}
          sharedBoards={[]}
          folders={folders}
          placements={[{ boardId: "b1", folderId: "f1", position: 0 }]}
        />
      </TooltipProvider>,
    );

    await openMoveSubmenu("Board actions");
    fireEvent.click(
      screen.getByRole("menuitem", { name: "Remove from folder" }),
    );

    await waitFor(() =>
      expect(moveBoardToFolder).toHaveBeenCalledWith({
        boardId: "b1",
        folderId: null,
      }),
    );
    await settleAction();
    expect(routerRefresh).not.toHaveBeenCalled();
  });

  it("offers no 'Remove from folder' on a board that isn't in one", async () => {
    render(
      <TooltipProvider>
        <BoardsNav
          boards={[ownedBoard]}
          sharedBoards={[]}
          folders={folders}
          placements={[]}
        />
      </TooltipProvider>,
    );

    await openMoveSubmenu("Board actions");

    expect(
      screen.queryByRole("menuitem", { name: "Remove from folder" }),
    ).not.toBeInTheDocument();
  });

  it("keeps the confirm open after the menu closes, and moves on confirm", async () => {
    vi.mocked(moveBoardToFolder)
      .mockResolvedValueOnce({
        ok: true,
        data: { needsConfirm: 3, truncated: true },
      })
      .mockResolvedValueOnce({ ok: true, data: undefined });
    render(
      <TooltipProvider>
        <BoardsNav
          boards={[ownedBoard]}
          sharedBoards={[]}
          folders={folders}
          placements={[]}
        />
      </TooltipProvider>,
    );

    await openMoveSubmenu("Board actions");
    fireEvent.click(screen.getByRole("menuitem", { name: "Q3 Launch" }));

    // The menu (and the submenu inside it) is gone, the question is not.
    expect(
      await screen.findByText(
        "At least 3 people in Q3 Launch will have access to this board.",
      ),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.queryByRole("menuitem", { name: /Move to folder/ }),
      ).not.toBeInTheDocument(),
    );
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Move board" }));
    await waitFor(() =>
      expect(moveBoardToFolder).toHaveBeenLastCalledWith({
        boardId: "b1",
        folderId: "f2",
        confirmShared: true,
      }),
    );
  });

  it("toasts and does not refresh when the move fails", async () => {
    vi.mocked(moveBoardToFolder).mockResolvedValue({
      ok: false,
      error: "Nope.",
    });
    render(
      <TooltipProvider>
        <BoardsNav
          boards={[ownedBoard]}
          sharedBoards={[]}
          folders={folders}
          placements={[]}
        />
      </TooltipProvider>,
    );

    await openMoveSubmenu("Board actions");
    fireEvent.click(screen.getByRole("menuitem", { name: "Acme Rebrand" }));

    await waitFor(() =>
      expect(showMutationError).toHaveBeenCalledWith(
        "Couldn't move the board.",
        expect.objectContaining({ message: "Nope." }),
      ),
    );
    // A failed move changed nothing on the server — re-reading would just
    // repaint the same nav and hide the failure.
    expect(routerRefresh).not.toHaveBeenCalled();
  });
});

describe("BoardFolderRow as a drop target", () => {
  const folder = { id: "f1", name: "Acme Rebrand" };

  it("stays an inert row — no drop testid — when no drop ref is supplied", () => {
    render(
      <BoardFolderRow folder={folder} count={1}>
        <span>Website revamp</span>
      </BoardFolderRow>,
    );
    expect(screen.queryByTestId("folder-drop-f1")).not.toBeInTheDocument();
  });

  it("opens a collapsed folder while a board is dragged over it", () => {
    useUIStore.setState({ collapsedSections: { "folder:f1": true } });
    const noop = () => {};
    const { rerender } = render(
      <BoardFolderRow folder={folder} count={1} dropRef={noop} isOver={false}>
        <span>Website revamp</span>
      </BoardFolderRow>,
    );
    expect(
      screen.getByRole("button", {
        name: "Toggle Acme Rebrand",
        expanded: false,
      }),
    ).toBeInTheDocument();

    rerender(
      <BoardFolderRow folder={folder} count={1} dropRef={noop} isOver>
        <span>Website revamp</span>
      </BoardFolderRow>,
    );

    // Dropping into a closed folder would hide the board the user just filed,
    // so hovering opens it first.
    expect(
      screen.getByRole("button", {
        name: "Toggle Acme Rebrand",
        expanded: true,
      }),
    ).toBeInTheDocument();
    // Opening is client state only — never a re-read of the page's queries.
    expect(routerRefresh).not.toHaveBeenCalled();
  });

  it("expands a collapsed folder on hover WITHOUT writing collapse state", () => {
    useUIStore.setState({ collapsedSections: { "folder:f1": true } });
    const noop = () => {};
    render(
      <BoardFolderRow folder={folder} count={1} dropRef={noop} isOver>
        <span>Website revamp</span>
      </BoardFolderRow>,
    );

    // Visually open…
    expect(
      screen.getByRole("button", {
        name: "Toggle Acme Rebrand",
        expanded: true,
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Website revamp")).toBeVisible();
    // …but the PERSISTED map is untouched. Hover is not a decision the user
    // made; writing it meant a drag that merely passed over a folder left it
    // permanently expanded, and fought a concurrent click.
    expect(useUIStore.getState().collapsedSections["folder:f1"]).toBe(true);
  });

  it("leaves the folder collapsed when the drag is cancelled", () => {
    useUIStore.setState({ collapsedSections: { "folder:f1": true } });
    const noop = () => {};
    const { rerender } = render(
      <BoardFolderRow folder={folder} count={1} dropRef={noop} isOver>
        <span>Website revamp</span>
      </BoardFolderRow>,
    );

    // Escape / drop-outside: isOver goes false with no drop having happened.
    rerender(
      <BoardFolderRow folder={folder} count={1} dropRef={noop} isOver={false}>
        <span>Website revamp</span>
      </BoardFolderRow>,
    );

    // Nothing to undo, so no onDragCancel handler is needed — which is the
    // whole point of making hover purely visual.
    expect(
      screen.getByRole("button", {
        name: "Toggle Acme Rebrand",
        expanded: false,
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Website revamp")).not.toBeVisible();
    expect(useUIStore.getState().collapsedSections["folder:f1"]).toBe(true);
  });

  it("marks the header while a board hovers over it", () => {
    const noop = () => {};
    const { rerender } = render(
      <BoardFolderRow folder={folder} count={1} dropRef={noop} isOver={false}>
        <span>Website revamp</span>
      </BoardFolderRow>,
    );
    expect(screen.getByTestId("folder-drop-f1").className).not.toContain(
      "ring-1",
    );

    rerender(
      <BoardFolderRow folder={folder} count={1} dropRef={noop} isOver>
        <span>Website revamp</span>
      </BoardFolderRow>,
    );
    expect(screen.getByTestId("folder-drop-f1").className).toContain("ring-1");
  });
});

describe("BoardsNav drag a board onto a folder", () => {
  const unfiled = {
    id: "b1",
    name: "Website revamp",
    workspace_id: "w1",
    position: 0,
    shared_out: false,
  };
  const alsoUnfiled = {
    id: "b2",
    name: "Brand kit",
    workspace_id: "w1",
    position: 1,
    shared_out: false,
  };
  const filed = {
    id: "b3",
    name: "Moodboard",
    workspace_id: "w1",
    position: 2,
    shared_out: false,
  };

  function renderNav() {
    render(
      <TooltipProvider>
        <BoardsNav
          boards={[unfiled, alsoUnfiled, filed]}
          sharedBoards={[]}
          folders={[
            {
              id: "f1",
              name: "Acme Rebrand",
              workspaceId: "w1",
              orgId: "o1",
              position: 0,
            },
          ]}
          placements={[{ boardId: "b3", folderId: "f1", position: 0 }]}
        />
      </TooltipProvider>,
    );
  }

  /** Arm the lazy drag layer and wait for the folder drop target to land. */
  async function armDragLayer() {
    fireEvent.pointerEnter(screen.getByTestId("boards-nav-body"));
    await screen.findByTestId("folder-drop-f1");
  }

  it("makes folder rows drop targets once the drag layer mounts", async () => {
    renderNav();
    // First paint is the plain tree: the folder renders, but @dnd-kit (and so
    // the drop target) is still off the shell bundle.
    expect(screen.getByText("Acme Rebrand")).toBeInTheDocument();
    expect(screen.queryByTestId("folder-drop-f1")).not.toBeInTheDocument();

    fireEvent.pointerEnter(screen.getByTestId("boards-nav-body"));

    expect(await screen.findByTestId("folder-drop-f1")).toBeInTheDocument();
    // One context spans folders AND the unfiled list, or a board could never
    // be dragged from the list onto a folder.
    expect(screen.getByTestId("boards-nav-sortable")).toContainElement(
      screen.getByTestId("folder-drop-f1"),
    );
  });

  it("files a board dropped on a folder header, with no client refresh", async () => {
    renderNav();
    await armDragLayer();

    drop("b1", "folder:f1");

    await waitFor(() =>
      expect(moveBoardToFolder).toHaveBeenCalledWith({
        boardId: "b1",
        folderId: "f1",
      }),
    );
    // Placement is server data — which subtree the row lives in changes — but
    // the re-read rides the action response (updateTag), not a client refresh.
    await settleAction();
    expect(routerRefresh).not.toHaveBeenCalled();
    expect(reorderBoard).not.toHaveBeenCalled();
  });

  it("persists a collapsed folder open after a successful drop into it", async () => {
    useUIStore.setState({ collapsedSections: { "folder:f1": true } });
    renderNav();
    await armDragLayer();

    drop("b1", "folder:f1");

    // Hover is visual only, so without this the board the user just filed would
    // vanish behind a chevron the moment the pointer left. One write, on the
    // success path — strictly fewer than the old one-per-hover.
    await waitFor(() =>
      expect("folder:f1" in useUIStore.getState().collapsedSections).toBe(
        false,
      ),
    );
  });

  it("leaves an already-open folder open after a drop into it", async () => {
    // setSection, not toggleSection: toggling here would CLOSE the folder the
    // user just dropped into, which is the same bug wearing a different hat.
    renderNav();
    await armDragLayer();

    drop("b1", "folder:f1");

    await waitFor(() => expect(moveBoardToFolder).toHaveBeenCalled());
    await settleAction();
    expect("folder:f1" in useUIStore.getState().collapsedSections).toBe(false);
  });

  it("does not persist the folder open when the drop FAILS", async () => {
    vi.mocked(moveBoardToFolder).mockResolvedValue({
      ok: false,
      error: "Nope.",
    });
    useUIStore.setState({ collapsedSections: { "folder:f1": true } });
    renderNav();
    await armDragLayer();

    drop("b1", "folder:f1");

    await waitFor(() => expect(showMutationError).toHaveBeenCalled());
    // Nothing was filed, so nothing needs revealing.
    expect(useUIStore.getState().collapsedSections["folder:f1"]).toBe(true);
  });

  it("reorders — and does NOT refresh — when the drop lands on another board (gotcha-44)", async () => {
    renderNav();
    await armDragLayer();

    drop("b2", "b1");

    await waitFor(() => expect(reorderBoard).toHaveBeenCalled());
    expect(vi.mocked(reorderBoard).mock.calls[0][0].boardId).toBe("b2");
    expect(moveBoardToFolder).not.toHaveBeenCalled();
    // Revalidating a reorder reloads the whole sidebar; the optimistic order
    // is authoritative instead.
    expect(routerRefresh).not.toHaveBeenCalled();
  });

  it("toasts and does not refresh when a dropped move fails", async () => {
    vi.mocked(moveBoardToFolder).mockResolvedValue({
      ok: false,
      error: "Nope.",
    });
    renderNav();
    await armDragLayer();

    drop("b1", "folder:f1");

    await waitFor(() =>
      expect(showMutationError).toHaveBeenCalledWith(
        "Couldn't move the board.",
        expect.objectContaining({ message: "Nope." }),
      ),
    );
    expect(routerRefresh).not.toHaveBeenCalled();
  });

  it("ignores a drop that lands nowhere", async () => {
    renderNav();
    await armDragLayer();

    drop("b1", null);

    expect(moveBoardToFolder).not.toHaveBeenCalled();
    expect(reorderBoard).not.toHaveBeenCalled();
  });

  it("keeps the ⋯ 'Move to folder' path working alongside drag", async () => {
    renderNav();
    await armDragLayer();

    // Drag is an enhancement; the accessible path must survive the restructure.
    // Scope to the DRAGGABLE row: every owned row shares the "Board actions"
    // label, so an index would silently land on the folder-nested row instead.
    fireEvent.click(
      within(sortableRow("b1")).getByRole("button", { name: "Board actions" }),
    );
    fireEvent.click(
      await screen.findByRole("menuitem", { name: /Move to folder/ }),
    );
    expect(
      await screen.findByRole("menuitem", { name: "Acme Rebrand" }),
    ).toBeInTheDocument();
  });
});

describe("BoardsNav focus handoff into the drag layer", () => {
  const owned = [
    {
      id: "b1",
      name: "Alpha",
      workspace_id: "w1",
      position: 0,
      shared_out: false,
    },
  ];

  it("hands focus back to the row's ⋯ button when the list is entered by Shift+Tab", async () => {
    render(
      <TooltipProvider>
        <BoardsNav boards={owned} sharedBoards={[]} />
      </TooltipProvider>,
    );

    // Shift+Tab enters the list from below and lands on the row's menu button,
    // not on its link.
    const menuButton = screen.getByRole("button", { name: "Board actions" });
    menuButton.focus();
    expect(document.activeElement).toBe(menuButton);

    await screen.findByTestId("boards-nav-sortable");
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("button", { name: "Board actions" }),
      ),
    );
    expect(document.activeElement).not.toBe(document.body);
  });

  it("does not drag focus backwards if the user tabbed on while the chunk loaded", async () => {
    render(
      <TooltipProvider>
        <>
          <BoardsNav boards={owned} sharedBoards={[]} />
          <button type="button">Somewhere else</button>
        </>
      </TooltipProvider>,
    );

    screen.getByRole("link", { name: "Alpha" }).focus();
    // …and the user keeps tabbing before the lazy chunk resolves.
    const onward = screen.getByRole("button", { name: "Somewhere else" });
    onward.focus();

    await screen.findByTestId("boards-nav-sortable");
    // Restoring here would yank the user back to a row they already left.
    await waitFor(() =>
      expect(screen.getByRole("link", { name: "Alpha" })).toBeInTheDocument(),
    );
    expect(document.activeElement).toBe(onward);
  });
});

describe("BoardsNav folder-row focus handoff", () => {
  const ownedBoard = {
    id: "b1",
    name: "Website revamp",
    workspace_id: "w1",
    position: 0,
    shared_out: false,
  };

  function renderWithFolder() {
    render(
      <TooltipProvider>
        <BoardsNav
          boards={[ownedBoard]}
          sharedBoards={[]}
          folders={[
            {
              id: "f1",
              name: "Acme Rebrand",
              workspaceId: "w1",
              orgId: "o1",
              position: 0,
            },
          ]}
          placements={[{ boardId: "b1", folderId: "f1", position: 0 }]}
        />
      </TooltipProvider>,
    );
  }

  it("keeps focus on the folder chevron — the section's first Tab stop", async () => {
    renderWithFolder();

    // Folder rows render FIRST, so for anyone with a folder this chevron is
    // the first focusable thing in Boards. Arming on it must not drop focus,
    // or the very first Tab into the section lands on <body>.
    screen
      .getByRole("button", { name: "Toggle Acme Rebrand", expanded: true })
      .focus();

    await screen.findByTestId("boards-nav-sortable");
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("button", {
          name: "Toggle Acme Rebrand",
          expanded: true,
        }),
      ),
    );
    expect(document.activeElement).not.toBe(document.body);
  });

  it("keeps focus on the folder's ⋯ button when entered by Shift+Tab", async () => {
    renderWithFolder();

    screen
      .getByRole("button", { name: "Folder actions for Acme Rebrand" })
      .focus();

    await screen.findByTestId("boards-nav-sortable");
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("button", { name: "Folder actions for Acme Rebrand" }),
      ),
    );
  });
});

describe("BoardsNav dragging a shared board", () => {
  const ownedBoard = {
    id: "b1",
    name: "Website revamp",
    workspace_id: "w1",
    position: 0,
    shared_out: false,
  };
  const sharedBoard = {
    id: "s1",
    name: "Design tasks",
    position: 0,
    owner_name: "Ada",
    access_level: "editor" as const,
    via: "direct" as const,
  };
  const folders = [
    {
      id: "f1",
      name: "Acme Rebrand",
      workspaceId: "w1",
      orgId: "o1",
      position: 0,
    },
  ];
  const handleName = "Move Design tasks into a folder";

  /** Nav with one owned board filed in f1 and one unfiled shared board. */
  function renderNav() {
    render(
      <TooltipProvider>
        <BoardsNav
          boards={[ownedBoard]}
          sharedBoards={[sharedBoard]}
          folders={folders}
          placements={[{ boardId: "b1", folderId: "f1", position: 0 }]}
        />
      </TooltipProvider>,
    );
  }

  it("registers the unfiled SHARED row as a droppable too", async () => {
    // This lived in the "already in a folder" block, whose fixture files s1 into
    // f1 — so `groupBoardsByFolder` routed s1 to DraggableFiledRow and
    // DraggableSharedRow, the component the title names, never mounted. The
    // `toContain("s1")` was satisfied by the filed row, leaving the unfiled
    // row's pairing with zero coverage (gotcha-89). Here s1 really is unfiled.
    //
    // Same pairing requirement as the filed rows: `sortableKeyboardCoordinates`
    // returns undefined when `droppableContainers.get(active.id)` misses, so a
    // draggable without a droppable on the SAME id lifts on Space and then
    // refuses to move on every arrow press.
    renderNav();
    fireEvent.pointerEnter(screen.getByTestId("boards-nav-body"));
    await screen.findByRole("button", { name: handleName });

    expect(dnd.draggables.map((d) => d.id)).toContain("s1");
    expect(dnd.droppables.map((d) => d.id)).toContain("s1");
  });

  it("gives an unfiled shared board a drag handle once the drag layer mounts", async () => {
    renderNav();
    expect(screen.getByText("Shared with me")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: handleName })).toBeNull();

    fireEvent.pointerEnter(screen.getByTestId("boards-nav-body"));

    // Shared boards are drag SOURCES only — the handle files them, it does not
    // reorder them, and its label says so.
    const handle = await screen.findByRole("button", { name: handleName });
    // `aria-roledescription` is applied by useDraggable's own attributes, so
    // this fails if the row merely LOOKS draggable without being registered.
    expect(handle).toHaveAttribute("aria-roledescription", "draggable");
    expect(
      screen.queryByRole("button", { name: /^Reorder Design tasks/ }),
    ).toBeNull();
  });

  it("files a shared board dropped on a folder header", async () => {
    renderNav();
    fireEvent.pointerEnter(screen.getByTestId("boards-nav-body"));
    await screen.findByTestId("folder-drop-f1");

    drop("s1", "folder:f1");

    await waitFor(() =>
      expect(moveBoardToFolder).toHaveBeenCalledWith({
        boardId: "s1",
        folderId: "f1",
      }),
    );
    await settleAction();
    expect(routerRefresh).not.toHaveBeenCalled();
    expect(reorderBoard).not.toHaveBeenCalled();
  });

  it("keeps a shared board's ⋯ 'Move to folder' path once drag is armed", async () => {
    renderNav();
    fireEvent.pointerEnter(screen.getByTestId("boards-nav-body"));
    await screen.findByRole("button", { name: handleName });

    fireEvent.click(
      within(sortableRow("s1")).getByRole("button", {
        name: "Board actions for Design tasks",
      }),
    );
    fireEvent.click(
      await screen.findByRole("menuitem", { name: /Move to folder/ }),
    );
    // The folder list itself has to survive the restructure, not just the
    // submenu trigger.
    expect(
      await screen.findByRole("menuitem", { name: "Acme Rebrand" }),
    ).toBeInTheDocument();
  });

  it("gives a filed shared board the 'to another folder' handle, not the unfiled one", async () => {
    render(
      <TooltipProvider>
        <BoardsNav
          boards={[ownedBoard]}
          sharedBoards={[sharedBoard]}
          folders={folders}
          placements={[
            { boardId: "b1", folderId: "f1", position: 0 },
            { boardId: "s1", folderId: "f1", position: 1 },
          ]}
        />
      </TooltipProvider>,
    );
    fireEvent.pointerEnter(screen.getByTestId("boards-nav-body"));
    await screen.findByTestId("folder-drop-f1");

    // A filed row IS a drag source now, but it cannot be filed "into a folder"
    // — it is already in one. The two labels are distinct on purpose: the
    // unfiled handle files, the filed handle moves.
    expect(screen.queryByRole("button", { name: handleName })).toBeNull();
    expect(
      screen.getByRole("button", {
        name: "Move Design tasks to another folder",
      }),
    ).toBeInTheDocument();
  });
});

describe("BoardsNav dragging a board that is already in a folder", () => {
  // The one user-visible change in this slice. Filed rows were drag TARGETS'
  // neighbours but never drag SOURCES, so the only way to move a board between
  // folders was the ⋯ menu.
  const filedOwned = {
    id: "b1",
    name: "Website revamp",
    workspace_id: "w1",
    position: 0,
    shared_out: false,
  };
  const unfiledOwned = {
    id: "b2",
    name: "Brand kit",
    workspace_id: "w1",
    position: 1,
    shared_out: false,
  };
  const filedShared = {
    id: "s1",
    name: "Design tasks",
    position: 0,
    owner_name: "Ada",
    access_level: "editor" as const,
    via: "direct" as const,
  };
  const folders = [
    {
      id: "f1",
      name: "Acme Rebrand",
      workspaceId: "w1",
      orgId: "o1",
      position: 0,
    },
    { id: "f2", name: "Archive", workspaceId: "w1", orgId: "o1", position: 1 },
  ];
  const placements = [
    { boardId: "b1", folderId: "f1", position: 0 },
    { boardId: "s1", folderId: "f1", position: 1 },
    // f2 needs a visible board or `groupBoardsByFolder` drops it entirely.
    { boardId: "b3", folderId: "f2", position: 0 },
  ];
  const alsoFiled = {
    id: "b3",
    name: "Moodboard",
    workspace_id: "w1",
    position: 2,
    shared_out: false,
  };

  const ownedHandle = "Move Website revamp to another folder";
  const sharedHandle = "Move Design tasks to another folder";

  function renderNav() {
    render(
      <TooltipProvider>
        <BoardsNav
          boards={[filedOwned, unfiledOwned, alsoFiled]}
          sharedBoards={[filedShared]}
          folders={folders}
          placements={placements}
        />
      </TooltipProvider>,
    );
  }

  async function armDragLayer() {
    fireEvent.pointerEnter(screen.getByTestId("boards-nav-body"));
    await screen.findByTestId("folder-drop-f1");
  }

  it("gives a filed OWNED board a drag handle once the drag layer mounts", async () => {
    renderNav();
    expect(screen.queryByRole("button", { name: ownedHandle })).toBeNull();

    await armDragLayer();

    const handle = await screen.findByRole("button", { name: ownedHandle });
    // Applied by useDraggable's own attributes — fails if the row merely LOOKS
    // draggable without being registered.
    expect(handle).toHaveAttribute("aria-roledescription", "draggable");
    // "Move …", not "Reorder …": a filed row has no within-folder reorder to
    // persist, so reusing the unfiled row's label would be a fresh lie.
    expect(
      screen.queryByRole("button", { name: /^Reorder Website/ }),
    ).toBeNull();
  });

  it("gives a filed SHARED board a drag handle too", async () => {
    renderNav();
    await armDragLayer();

    expect(
      await screen.findByRole("button", { name: sharedHandle }),
    ).toHaveAttribute("aria-roledescription", "draggable");
  });

  it("registers each filed row as a droppable on the SAME node and id", async () => {
    renderNav();
    await armDragLayer();

    // `sortableKeyboardCoordinates` returns undefined when
    // `droppableContainers.get(active.id)` misses (verified in
    // @dnd-kit/sortable@10.0.0, sortable.cjs.development.js:738-745). Without
    // the pairing a keyboard lift on one of these rows picks up and then
    // refuses to move on every arrow press — a worse lie than the current one.
    for (const id of ["b1", "s1", "b3"]) {
      expect(dnd.draggables.map((d) => d.id)).toContain(id);
      expect(dnd.droppables.map((d) => d.id)).toContain(id);
    }
  });

  it("carries the current folder in the drag data", async () => {
    renderNav();
    await armDragLayer();

    // This is what makes the same-folder no-op guard below real, rather than an
    // artefact of what the test helper happens to pass in.
    expect(dnd.draggables).toContainEqual({
      id: "b1",
      data: { folderId: "f1" },
    });
    expect(dnd.draggables).toContainEqual({
      id: "s1",
      data: { folderId: "f1" },
    });
  });

  it("drags a filed board into another folder, with no client refresh", async () => {
    renderNav();
    await armDragLayer();

    drop("b1", "folder:f2", { folderId: "f1" });

    await waitFor(() =>
      expect(moveBoardToFolder).toHaveBeenCalledWith({
        boardId: "b1",
        folderId: "f2",
      }),
    );
    await settleAction();
    expect(routerRefresh).not.toHaveBeenCalled();
    expect(reorderBoard).not.toHaveBeenCalled();
  });

  it("ignores a drop onto the folder the board is already in", async () => {
    renderNav();
    await armDragLayer();

    drop("b1", "folder:f1", { folderId: "f1" });

    // `active.id === over.id` never catches this — the ids are namespaced
    // differently — and without the guard it is a pointless server write plus a
    // full router.refresh().
    expect(moveBoardToFolder).not.toHaveBeenCalled();
    expect(routerRefresh).not.toHaveBeenCalled();
  });

  it("asks before filing into a shared folder and leaves everything as it was on cancel", async () => {
    vi.mocked(moveBoardToFolder).mockResolvedValueOnce({
      ok: true,
      data: { needsConfirm: 2, truncated: false },
    });
    useUIStore.setState({ collapsedSections: { "folder:f2": true } });
    renderNav();
    await armDragLayer();
    const before = screen.getByTestId("boards-nav-sortable").innerHTML;

    drop("b1", "folder:f2", { folderId: "f1" });
    await settleAction();

    expect(
      await screen.findByText(
        "2 people in Archive will have access to this board.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(),
    );
    await settleAction();

    // The drop never moved anything and left no optimistic state behind: one
    // call (the question), the row where it was, the folder still collapsed.
    expect(moveBoardToFolder).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("boards-nav-sortable").innerHTML).toBe(before);
    expect(useUIStore.getState().collapsedSections["folder:f2"]).toBe(true);
    expect(reorderBoard).not.toHaveBeenCalled();
    expect(routerRefresh).not.toHaveBeenCalled();
  });

  it("shows the error and no optimistic state when the confirmed drop fails", async () => {
    vi.mocked(moveBoardToFolder)
      .mockResolvedValueOnce({
        ok: true,
        data: { needsConfirm: 1, truncated: false },
      })
      .mockResolvedValueOnce({ ok: false, error: "Nope." });
    useUIStore.setState({ collapsedSections: { "folder:f2": true } });
    renderNav();
    await armDragLayer();

    drop("b1", "folder:f2", { folderId: "f1" });
    await screen.findByText(
      "1 person in Archive will have access to this board.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Move board" }));

    await waitFor(() =>
      expect(showMutationError).toHaveBeenCalledWith(
        "Couldn't move the board.",
        expect.objectContaining({ message: "Nope." }),
      ),
    );
    expect(moveBoardToFolder).toHaveBeenLastCalledWith({
      boardId: "b1",
      folderId: "f2",
      confirmShared: true,
    });
    // Nothing moved, so nothing is revealed.
    expect(useUIStore.getState().collapsedSections["folder:f2"]).toBe(true);
    expect(routerRefresh).not.toHaveBeenCalled();
  });

  it("is a no-op when a filed board is dropped on an unfiled board", async () => {
    renderNav();
    await armDragLayer();

    // Filed → unfiled by DRAG is deliberately not in scope (the ⋯ menu's
    // "Remove from folder" is the path). The drop simply snaps back: no write,
    // no toast.
    drop("b1", "b2", { folderId: "f1" });

    expect(moveBoardToFolder).not.toHaveBeenCalled();
    expect(reorderBoard).not.toHaveBeenCalled();
    expect(showMutationError).not.toHaveBeenCalled();
    expect(routerRefresh).not.toHaveBeenCalled();
  });

  it("opts the sidebar into keyboard drag with the sortable coordinate getter", async () => {
    renderNav();
    await armDragLayer();

    // jsdom gives every node a 0x0 rect, so arrow-key collision resolution
    // cannot be simulated here — this asserts the WIRING. The behaviour is
    // verified in the manual walkthrough.
    expect(useTouchAwareSensors).toHaveBeenCalledWith({
      keyboardCoordinateGetter: sortableKeyboardCoordinates,
    });
  });
});

describe("BoardsNav droppable measuring", () => {
  it("re-measures droppables continuously, because auto-expand resizes siblings", async () => {
    render(
      <TooltipProvider>
        <BoardsNav
          boards={[
            {
              id: "b1",
              name: "Website revamp",
              workspace_id: "w1",
              position: 0,
              shared_out: false,
            },
          ]}
          sharedBoards={[]}
          folders={[
            {
              id: "f1",
              name: "Acme Rebrand",
              workspaceId: "w1",
              orgId: "o1",
              position: 0,
            },
          ]}
          placements={[{ boardId: "b1", folderId: "f1", position: 0 }]}
        />
      </TooltipProvider>,
    );
    fireEvent.pointerEnter(screen.getByTestId("boards-nav-body"));
    await screen.findByTestId("folder-drop-f1");

    // The default (WhileDragging) caches rects at drag start and only
    // invalidates when a droppable resizes ITSELF. Expanding a folder resizes
    // its body — a sibling — so every rect below would go stale mid-drag.
    expect(dnd.props?.measuring?.droppable?.strategy).toBe(
      MeasuringStrategy.Always,
    );
  });
});

describe("BoardsNav optimistic reorder survives a client re-render", () => {
  // Reorder deliberately does NOT revalidate (gotcha-44), so the optimistic
  // client order in BoardsNavSortable IS the display. That state is re-synced
  // during render whenever the `boards` prop's IDENTITY changes — which means
  // anything that hands it a freshly-allocated array on a client-only
  // re-render silently undoes the user's drag. `groupBoardsByFolder` allocates,
  // so the fold must be memoised AND its optional-prop defaults must be
  // module-level constants (an inline `= []` re-allocates and misses the memo).
  const alpha = {
    id: "b1",
    name: "Alpha",
    workspace_id: "w1",
    position: 0,
    shared_out: false,
  };
  const beta = {
    id: "b2",
    name: "Beta",
    workspace_id: "w1",
    position: 1,
    shared_out: false,
  };
  const filedBoard = {
    id: "b3",
    name: "Moodboard",
    workspace_id: "w1",
    position: 2,
    shared_out: false,
  };
  // Hoisted, not an inline `[]`: re-rendering must hand BoardsNav the SAME
  // prop objects the server payload does, which is exactly the scenario a
  // route change produces.
  const noShared: SharedBoardEntry[] = [];

  /** Board ids in the order the mounted drag tree actually renders them. */
  function renderedRowIds(): string[] {
    return Array.from(
      screen
        .getByTestId("boards-nav-sortable")
        .querySelectorAll<HTMLElement>("[data-board-row]"),
    ).map((row) => row.dataset.boardRow ?? "");
  }

  it("keeps the dragged order when the route param changes and no folder props are passed", async () => {
    const boards = [alpha, beta];
    const { rerender } = render(
      <TooltipProvider>
        <BoardsNav boards={boards} sharedBoards={noShared} />
      </TooltipProvider>,
    );
    fireEvent.pointerEnter(screen.getByTestId("boards-nav-body"));
    await screen.findByTestId("boards-nav-sortable");
    expect(renderedRowIds()).toEqual(["b1", "b2"]);

    drop("b2", "b1");
    await waitFor(() => expect(reorderBoard).toHaveBeenCalled());
    expect(renderedRowIds()).toEqual(["b2", "b1"]);

    // Clicking any other board changes useParams(), re-rendering BoardsNav with
    // byte-identical server props. Nothing about the server data changed, so
    // the optimistic order must stand.
    mockUseParams.mockReturnValue({ boardId: "b1" });
    rerender(
      <TooltipProvider>
        <BoardsNav boards={boards} sharedBoards={noShared} />
      </TooltipProvider>,
    );

    expect(renderedRowIds()).toEqual(["b2", "b1"]);
    // And it was never re-persisted or revalidated behind the user's back.
    expect(reorderBoard).toHaveBeenCalledTimes(1);
    expect(routerRefresh).not.toHaveBeenCalled();
  });

  it("keeps the dragged order across a re-render when a folder is present", async () => {
    // Same invariant with the folder props actually supplied: the fold still
    // has to be memoised, or `unfiledOwned` is a new array every render.
    const boards = [alpha, beta, filedBoard];
    const folders = [
      {
        id: "f1",
        name: "Acme Rebrand",
        workspaceId: "w1",
        orgId: "o1",
        position: 0,
      },
    ];
    const placements = [{ boardId: "b3", folderId: "f1", position: 0 }];
    const { rerender } = render(
      <TooltipProvider>
        <BoardsNav
          boards={boards}
          sharedBoards={noShared}
          folders={folders}
          placements={placements}
        />
      </TooltipProvider>,
    );
    fireEvent.pointerEnter(screen.getByTestId("boards-nav-body"));
    await screen.findByTestId("folder-drop-f1");
    // Folder body first (b3), then the unfiled list.
    expect(renderedRowIds()).toEqual(["b3", "b1", "b2"]);

    drop("b2", "b1");
    await waitFor(() => expect(reorderBoard).toHaveBeenCalled());
    expect(renderedRowIds()).toEqual(["b3", "b2", "b1"]);

    mockUseParams.mockReturnValue({ boardId: "b1" });
    rerender(
      <TooltipProvider>
        <BoardsNav
          boards={boards}
          sharedBoards={noShared}
          folders={folders}
          placements={placements}
        />
      </TooltipProvider>,
    );

    expect(renderedRowIds()).toEqual(["b3", "b2", "b1"]);
  });
});

describe("BoardsNav optimistic reorder survives a re-allocated prop", () => {
  // The block above proves the memo holds when the caller passes the SAME
  // arrays. This one removes that assumption: the guard must survive a caller
  // that hands down a freshly-allocated, content-identical list — which is what
  // a single `boards.filter(...)` upstream produces, and what an
  // identity-based sync silently reads as "the server sent a new list".
  const alpha = {
    id: "b1",
    name: "Alpha",
    workspace_id: "w1",
    position: 0,
    shared_out: false,
  };
  const beta = {
    id: "b2",
    name: "Beta",
    workspace_id: "w1",
    position: 1,
    shared_out: false,
  };
  const noShared: SharedBoardEntry[] = [];

  function renderedRowIds(): string[] {
    return Array.from(
      screen
        .getByTestId("boards-nav-sortable")
        .querySelectorAll<HTMLElement>("[data-board-row]"),
    ).map((row) => row.dataset.boardRow ?? "");
  }

  /** Render, arm the drag layer, and perform the b2-over-b1 drag. */
  async function renderAndDrag() {
    const boards = [alpha, beta];
    const view = render(
      <TooltipProvider>
        <BoardsNav boards={boards} sharedBoards={noShared} />
      </TooltipProvider>,
    );
    fireEvent.pointerEnter(screen.getByTestId("boards-nav-body"));
    await screen.findByTestId("boards-nav-sortable");
    expect(renderedRowIds()).toEqual(["b1", "b2"]);

    drop("b2", "b1");
    await waitFor(() => expect(reorderBoard).toHaveBeenCalled());
    expect(renderedRowIds()).toEqual(["b2", "b1"]);
    return view;
  }

  it("keeps the dragged order when the prop is re-allocated with identical content", async () => {
    const { rerender } = await renderAndDrag();

    // A FRESHLY ALLOCATED array with byte-identical contents. Note that only
    // `boards` is re-allocated — `sharedBoards` keeps its reference, so there is
    // no ambiguity about which prop caused a resync.
    rerender(
      <TooltipProvider>
        <BoardsNav boards={[alpha, beta]} sharedBoards={noShared} />
      </TooltipProvider>,
    );

    expect(renderedRowIds()).toEqual(["b2", "b1"]);
    expect(reorderBoard).toHaveBeenCalledTimes(1);
    expect(routerRefresh).not.toHaveBeenCalled();
  });

  it("still resyncs when the server list genuinely changed (a rename)", async () => {
    const { rerender } = await renderAndDrag();

    // Without this companion, `navSyncKey` could return a constant and the test
    // above would still pass — the exact shape gotcha-89 catalogues. A rename
    // also proves the key covers `name`, not just ids and positions.
    rerender(
      <TooltipProvider>
        <BoardsNav
          boards={[{ ...alpha, name: "Alpha renamed" }, beta]}
          sharedBoards={noShared}
        />
      </TooltipProvider>,
    );

    expect(renderedRowIds()).toEqual(["b1", "b2"]);
    expect(screen.getByRole("link", { name: "Alpha renamed" })).toBeVisible();
  });

  it("still resyncs when only a position changed", async () => {
    const { rerender } = await renderAndDrag();

    rerender(
      <TooltipProvider>
        <BoardsNav
          boards={[{ ...alpha, position: 7 }, beta]}
          sharedBoards={noShared}
        />
      </TooltipProvider>,
    );

    expect(renderedRowIds()).toEqual(["b1", "b2"]);
  });
});

describe("BoardsNav prunes stale folder collapse state", () => {
  const ownedBoard = {
    id: "b1",
    name: "Website revamp",
    workspace_id: "w1",
    position: 0,
    shared_out: false,
  };

  it("drops the key of a folder that no longer exists", () => {
    useUIStore.setState({
      collapsedSections: { "folder:gone": true, "folder:f1": true },
    });
    render(
      <TooltipProvider>
        <BoardsNav
          boards={[ownedBoard]}
          sharedBoards={[]}
          folders={[
            {
              id: "f1",
              name: "Acme Rebrand",
              workspaceId: "w1",
              orgId: "o1",
              position: 0,
            },
          ]}
          placements={[{ boardId: "b1", folderId: "f1", position: 0 }]}
        />
      </TooltipProvider>,
    );

    const map = useUIStore.getState().collapsedSections;
    expect("folder:gone" in map).toBe(false);
    expect(map["folder:f1"]).toBe(true);
  });

  it("keeps the key of a folder that currently holds no visible board", () => {
    // The prune must key off "does this folder EXIST", never "did it render a
    // board". A folder whose only board is filtered out of this workspace is
    // still a folder — it renders empty now, and either way erasing its
    // collapsed state on a workspace switch would be a bug.
    useUIStore.setState({ collapsedSections: { "folder:empty": true } });
    render(
      <TooltipProvider>
        <BoardsNav
          boards={[ownedBoard]}
          sharedBoards={[]}
          folders={[
            {
              id: "empty",
              name: "Elsewhere",
              workspaceId: "w1",
              orgId: "o1",
              position: 0,
            },
          ]}
          // The folder's only board lives in another workspace, so it is not in
          // `boards` and the folder renders with no children.
          placements={[{ boardId: "b-other", folderId: "empty", position: 0 }]}
        />
      </TooltipProvider>,
    );

    expect(screen.getByRole("link", { name: "Elsewhere" })).toBeInTheDocument();
    expect(useUIStore.getState().collapsedSections["folder:empty"]).toBe(true);
  });

  it("does not prune at all when no folder data was supplied", () => {
    // No `folders` prop means UNKNOWN, not "none". A caller that renders the
    // nav without folder data (the collapsed rail, a test, a future surface)
    // must not wipe every folder key in localStorage.
    useUIStore.setState({ collapsedSections: { "folder:f1": true } });
    render(
      <TooltipProvider>
        <BoardsNav boards={[ownedBoard]} sharedBoards={[]} />
      </TooltipProvider>,
    );

    expect(useUIStore.getState().collapsedSections["folder:f1"]).toBe(true);
  });

  it("leaves non-folder section keys alone", () => {
    useUIStore.setState({
      collapsedSections: { boards: true, "folder:gone": true },
    });
    render(
      <TooltipProvider>
        <BoardsNav
          boards={[ownedBoard]}
          sharedBoards={[]}
          folders={[
            {
              id: "f1",
              name: "Acme Rebrand",
              workspaceId: "w1",
              orgId: "o1",
              position: 0,
            },
          ]}
          placements={[{ boardId: "b1", folderId: "f1", position: 0 }]}
        />
      </TooltipProvider>,
    );

    // `boards` belongs to NavSection, not to any folder.
    expect(useUIStore.getState().collapsedSections["boards"]).toBe(true);
    expect("folder:gone" in useUIStore.getState().collapsedSections).toBe(
      false,
    );
  });
});

describe("BoardsNav folder row alignment", () => {
  // jsdom has no layout, so this is class arithmetic — which is exactly where
  // the bug lived. The folder body indents with `pl-3` (12px). An owned row
  // reserves a 24px grip slot as its first child, putting its link at 36px. A
  // shared row that fell back to its own `pl-3` and skipped that slot put its
  // link at 24px — 12px out, in the one view this whole feature exists for (a
  // folder holding one of your boards and one shared with you).
  function filedRow(boardId: string): HTMLElement {
    const row = screen
      .getByTestId("boards-nav-body")
      .querySelector<HTMLElement>(`[data-board-row="${boardId}"]`);
    if (!row) throw new Error(`No filed row for ${boardId}`);
    return row;
  }

  function renderFoldered() {
    render(
      <TooltipProvider>
        <BoardsNav
          boards={[
            {
              id: "own",
              name: "My board",
              workspace_id: "w1",
              position: 0,
              shared_out: false,
            },
          ]}
          sharedBoards={[
            {
              id: "shared",
              name: "Their board",
              position: 0,
              access_level: "viewer",
              via: "direct" as const,
              owner_name: "Dana",
            },
          ]}
          folders={[
            {
              id: "f1",
              name: "Acme Rebrand",
              workspaceId: "w1",
              orgId: "o1",
              position: 0,
            },
          ]}
          placements={[
            { boardId: "own", folderId: "f1", position: 0 },
            { boardId: "shared", folderId: "f1", position: 1 },
          ]}
        />
      </TooltipProvider>,
    );
  }

  beforeEach(() => {
    renderFoldered();
  });

  it("gives a filed shared row the same 24px leading slot as a filed owned row", () => {
    for (const id of ["own", "shared"]) {
      expect(filedRow(id).firstElementChild?.className).toContain("size-6");
    }
  });

  it("never double-indents a filed row with its own padding", () => {
    // The folder body already supplies the indent; a `pl-3` on the row itself
    // is the shared row's old fallback and would stack on top of it.
    for (const id of ["own", "shared"]) {
      expect(filedRow(id).className).not.toMatch(/(^|\s)pl-\d/);
    }
  });

  it("keeps both filed rows' links on the same column (no row-level gap)", () => {
    // A row-level `gap` sits BETWEEN the 24px slot and the link, pushing the
    // link off the owned row's column by the gap width — the same
    // misalignment, just smaller.
    for (const id of ["own", "shared"]) {
      expect(filedRow(id).className).not.toMatch(/(^|\s)gap-/);
    }
  });

  it("keeps the edge bar on the sidebar edge for an active filed row", () => {
    // Folder bodies indent with `pl-3` (12px) on top of the sidebar's own
    // `px-2` (8px), so a filed row's active bar has to reach 20px left —
    // `before:-left-5`, not the top-level row's `before:-left-2`.
    cleanup();
    mockUseParams.mockReturnValue({ boardId: "own" });
    renderFoldered();

    const row = filedRow("own");
    expect(row.className).toContain("bg-state-selected");
    expect(row.className).toContain("before:bg-brand-gradient");
    expect(row.className).toContain("before:-left-5");
    expect(row.className).not.toContain("bg-primary/80");
  });
});

describe("BoardsNav for a guest", () => {
  const folder = {
    id: "f1",
    name: "Acme Rebrand",
    workspaceId: "w1",
    orgId: "o1",
    position: 0,
  };
  const ownedBoard = {
    id: "b1",
    name: "Website revamp",
    workspace_id: "w1",
    position: 0,
    shared_out: false,
  };
  const sharedBoard = {
    id: "s1",
    name: "Design tasks",
    position: 0,
    owner_name: "Ada",
    access_level: "editor" as const,
    via: "folder" as const,
  };

  function renderAs(isGuest: boolean) {
    render(
      <TooltipProvider>
        <BoardsNav
          boards={[ownedBoard]}
          sharedBoards={[sharedBoard]}
          folders={[folder]}
          placements={[{ boardId: "s1", folderId: "f1", position: 0 }]}
          isGuest={isGuest}
        />
      </TooltipProvider>,
    );
  }

  it("offers no New folder or New board button to a guest", () => {
    renderAs(true);
    expect(
      screen.queryByRole("button", { name: "New folder" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "New board" }),
    ).not.toBeInTheDocument();
  });

  it("offers New folder and New board to a member", () => {
    renderAs(false);
    expect(
      screen.getByRole("button", { name: "New folder" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "New board" }),
    ).toBeInTheDocument();
  });

  it("keeps Share folder but drops Rename and Delete for a guest", async () => {
    renderAs(true);
    fireEvent.click(
      screen.getByRole("button", { name: "Folder actions for Acme Rebrand" }),
    );
    expect(
      await screen.findByRole("menuitem", { name: "Share folder…" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("menuitem", { name: "Rename" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("menuitem", { name: "Delete" }),
    ).not.toBeInTheDocument();
  });

  it("offers Rename and Delete on a folder to a member", async () => {
    renderAs(false);
    fireEvent.click(
      screen.getByRole("button", { name: "Folder actions for Acme Rebrand" }),
    );
    expect(
      await screen.findByRole("menuitem", { name: "Rename" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: "Delete" }),
    ).toBeInTheDocument();
  });

  it("offers no Move to folder on a guest's shared board row", async () => {
    renderAs(true);
    fireEvent.click(
      screen.getByRole("button", { name: "Board actions for Design tasks" }),
    );
    expect(
      await screen.findByRole("menuitem", { name: /Leave board/ }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Move to folder")).not.toBeInTheDocument();
  });

  it("offers no Move to folder on a guest's owned board row", async () => {
    renderAs(true);
    fireEvent.click(screen.getByRole("button", { name: "Board actions" }));
    expect(
      await screen.findByRole("menuitem", { name: "Rename" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Move to folder")).not.toBeInTheDocument();
  });

  it("offers Move to folder on a member's board rows", async () => {
    renderAs(false);
    fireEvent.click(
      screen.getByRole("button", { name: "Board actions for Design tasks" }),
    );
    expect(await screen.findByText("Move to folder")).toBeInTheDocument();
  });

  it("never arms the drag layer for a guest", async () => {
    renderAs(true);
    fireEvent.pointerEnter(screen.getByTestId("boards-nav-body"));
    await settleAction();
    expect(screen.queryByTestId("boards-nav-sortable")).not.toBeInTheDocument();
  });
});
