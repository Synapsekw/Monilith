import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import { BoardViews } from "@/components/boards/BoardViews";
import type { BoardPayload } from "@/lib/boards/queries";
import { EMPTY_BOARD_VIEW_PREFS } from "@/lib/validations/view-prefs";

// The view-prefs provider persists through a real Server Action, which cannot
// run in jsdom (it reaches for next/headers). This routing test only needs the
// provider's client state, so stub the write.
vi.mock("@/lib/boards/view-prefs-actions", () => ({
  saveBoardViewPrefs: vi.fn(async () => ({ ok: true, data: undefined })),
}));

// The visit stamp is a Server Action (next/headers) — stub it like the prefs save.
vi.mock("@/lib/boards/intelligence/visit-actions", () => ({
  touchBoardVisit: vi.fn(async () => ({ ok: true, data: undefined })),
}));

// `useBoardSnapshot` (offline persistence) calls `useQueryClient()`, so
// `BoardViews` now needs a provider above it — mirrors the wrapper pattern in
// use-board-realtime.test.tsx. A fresh QueryClient
// per render keeps each test's cache isolated (no state leaking across
// cases, no order-dependent passes).
function wrap(ui: ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

// Drive the active view purely from the URL search params (the client-side
// switch path) — no server refetch is involved.
let viewParam: string | null = null;
vi.mock("next/navigation", () => ({
  useSearchParams: () =>
    new URLSearchParams(viewParam ? `view=${viewParam}` : ""),
}));

// The non-default views are now next/dynamic imports. Resolve the loader in an
// effect and swap the component in (mirrors DashboardWidget.test.tsx): each
// BoardViews loader already maps the module to its named export, so `m` here is
// the component itself. Tests await these via findByTestId.
vi.mock("next/dynamic", () => ({
  default: (loader: () => Promise<unknown>) => {
    return function Lazy(props: Record<string, unknown>) {
      const [Comp, setComp] = useState<ComponentType<
        Record<string, unknown>
      > | null>(null);
      useEffect(() => {
        void loader().then((m) =>
          setComp(() => m as ComponentType<Record<string, unknown>>),
        );
      }, []);
      return Comp ? <Comp {...props} /> : null;
    };
  },
}));

vi.mock("@/lib/boards/use-board-cache", () => ({
  useBoardCache: vi.fn(() => ({ data: undefined })),
}));
vi.mock("@/lib/boards/use-board-realtime", () => ({
  useBoardRealtime: vi.fn(),
}));
// Offline persistence subscribes the real QueryClient to idb-keyval, which
// needs a real IndexedDB — unavailable in jsdom and out of scope for this
// routing test anyway (same reasoning as the cache/realtime stubs above).
vi.mock("@/components/offline/OfflinePersistence", () => ({
  OfflinePersistence: () => null,
}));
// Presence opens its own realtime channel + reads the Query client; out of scope
// for this routing test, so stub it to an empty roster (same spirit as the
// cache/realtime mocks above).
vi.mock("@/lib/boards/use-board-presence", () => ({
  useBoardPresence: () => ({
    roster: [],
    focusMap: new Map(),
    setFocus: vi.fn(),
    selfUserId: "u1",
    channelStatus: "SUBSCRIBED",
  }),
}));

// Stub the heavy view components so this test isolates the routing decision
// (which view renders) from cache/realtime/render concerns.
vi.mock("@/components/boards/KanbanBoard", () => ({
  KanbanBoard: ({ selectedViewId }: { selectedViewId: string }) => (
    <div data-testid="kanban">kanban:{selectedViewId}</div>
  ),
}));
vi.mock("@/components/boards/BoardTable", () => ({
  BoardTable: ({ selectedViewId }: { selectedViewId: string }) => (
    <div data-testid="table">table:{selectedViewId}</div>
  ),
}));
vi.mock("@/components/boards/CalendarBoard", () => ({
  CalendarBoard: ({ selectedViewId }: { selectedViewId: string }) => (
    <div data-testid="calendar">calendar:{selectedViewId}</div>
  ),
}));
// Records each mount so a test can tell a remount from a re-render.
const ganttMounts = vi.hoisted(() => [] as string[]);
vi.mock("@/components/boards/GanttBoard", () => ({
  GanttBoard: ({ selectedViewId }: { selectedViewId: string }) => {
    useEffect(() => {
      ganttMounts.push(selectedViewId);
    }, []); // eslint-disable-line react-hooks/exhaustive-deps -- mount only
    return <div data-testid="gantt">gantt:{selectedViewId}</div>;
  },
}));
// Stub the detail panel — its data hooks (React Query/Realtime) are out of
// scope for this routing test; here it's closed (no `?item=`) regardless.
vi.mock("@/components/boards/item-panel/ItemPanel", () => ({
  ItemPanel: ({ itemId }: { itemId: string | null }) => (
    <div data-testid="item-panel" data-open={itemId ? "true" : "false"} />
  ),
}));

const payload = {
  board: { id: "b1", name: "Board", org_id: "o1" },
  views: [
    { id: "v1", kind: "table", name: "Main Table" },
    { id: "v2", kind: "kanban", name: "Kanban" },
    { id: "v3", kind: "calendar", name: "Calendar" },
    { id: "v4", kind: "timeline", name: "Timeline" },
  ],
  groups: [],
  columns: [],
  items: [],
  cellValues: [],
  dependencies: [],
} as unknown as BoardPayload;

describe("BoardViews", () => {
  it("renders the table view when the URL selects a table view", () => {
    viewParam = "v1";
    wrap(
      <BoardViews
        payload={payload}
        members={[]}
        initialViewId="v1"
        currentUserId="u1"
        access="owner"
        grants={[]}
        viewPrefs={EMPTY_BOARD_VIEW_PREFS}
        lastSeenAt={null}
      />,
    );
    expect(screen.getByTestId("table")).toHaveTextContent("table:v1");
    expect(screen.queryByTestId("kanban")).not.toBeInTheDocument();
  });

  it("renders the kanban view when the URL selects a kanban view", async () => {
    viewParam = "v2";
    wrap(
      <BoardViews
        payload={payload}
        members={[]}
        initialViewId="v1"
        currentUserId="u1"
        access="owner"
        grants={[]}
        viewPrefs={EMPTY_BOARD_VIEW_PREFS}
        lastSeenAt={null}
      />,
    );
    expect(await screen.findByTestId("kanban")).toHaveTextContent("kanban:v2");
    expect(screen.queryByTestId("table")).not.toBeInTheDocument();
  });

  it("falls back to initialViewId when the URL has no view param", async () => {
    viewParam = null;
    wrap(
      <BoardViews
        payload={payload}
        members={[]}
        initialViewId="v2"
        currentUserId="u1"
        access="owner"
        grants={[]}
        viewPrefs={EMPTY_BOARD_VIEW_PREFS}
        lastSeenAt={null}
      />,
    );
    expect(await screen.findByTestId("kanban")).toHaveTextContent("kanban:v2");
  });

  it("renders the calendar view when the URL selects a calendar view", async () => {
    viewParam = "v3";
    wrap(
      <BoardViews
        payload={payload}
        members={[]}
        initialViewId="v1"
        currentUserId="u1"
        access="owner"
        grants={[]}
        viewPrefs={EMPTY_BOARD_VIEW_PREFS}
        lastSeenAt={null}
      />,
    );
    expect(await screen.findByTestId("calendar")).toHaveTextContent(
      "calendar:v3",
    );
    expect(screen.queryByTestId("kanban")).not.toBeInTheDocument();
    expect(screen.queryByTestId("table")).not.toBeInTheDocument();
  });

  it("renders the gantt view when the URL selects a timeline view", async () => {
    viewParam = "v4";
    wrap(
      <BoardViews
        payload={payload}
        members={[]}
        initialViewId="v1"
        currentUserId="u1"
        access="owner"
        grants={[]}
        viewPrefs={EMPTY_BOARD_VIEW_PREFS}
        lastSeenAt={null}
      />,
    );
    expect(await screen.findByTestId("gantt")).toHaveTextContent("gantt:v4");
    expect(screen.queryByTestId("kanban")).not.toBeInTheDocument();
    expect(screen.queryByTestId("table")).not.toBeInTheDocument();
    expect(screen.queryByTestId("calendar")).not.toBeInTheDocument();
  });

  it("remounts the gantt when switching between two timeline views", async () => {
    const twoTimelines = {
      ...payload,
      views: [
        { id: "v1", kind: "table", name: "Main Table" },
        { id: "v4", kind: "timeline", name: "Timeline A" },
        { id: "v5", kind: "timeline", name: "Timeline B" },
      ],
    } as unknown as BoardPayload;
    const ui = () => (
      <BoardViews
        payload={twoTimelines}
        members={[]}
        initialViewId="v1"
        currentUserId="u1"
        access="owner"
        grants={[]}
        viewPrefs={EMPTY_BOARD_VIEW_PREFS}
        lastSeenAt={null}
      />
    );
    ganttMounts.length = 0;
    viewParam = "v4";
    const qc = new QueryClient();
    const { rerender } = render(
      <QueryClientProvider client={qc}>{ui()}</QueryClientProvider>,
    );
    expect(await screen.findByText("gantt:v4")).toBeInTheDocument();
    // Text is visible before the passive effect records the mount.
    await waitFor(() => expect(ganttMounts).toEqual(["v4"]));
    viewParam = "v5";
    rerender(<QueryClientProvider client={qc}>{ui()}</QueryClientProvider>);
    expect(await screen.findByText("gantt:v5")).toBeInTheDocument();
    // Same component type at the same position: without a key per view the
    // second view would reuse (and keep the state of) the first.
    await waitFor(() => expect(ganttMounts).toEqual(["v4", "v5"]));
  });

  it("lazy-loads the non-default renderers (keeps them out of first paint)", () => {
    const src = readFileSync(
      join(process.cwd(), "src/components/boards/BoardViews.tsx"),
      "utf8",
    );
    // BoardTable is the default view → stays a static import.
    expect(src).toMatch(/^import\s+\{\s*BoardTable\s*\}\s+from/m);
    // The other three renderers must not be statically imported.
    expect(src).not.toMatch(/^import\s+\{\s*KanbanBoard\s*\}\s+from/m);
    expect(src).not.toMatch(/^import\s+\{\s*CalendarBoard\s*\}\s+from/m);
    expect(src).not.toMatch(/^import\s+\{\s*GanttBoard\s*\}\s+from/m);
    expect(src).toContain("dynamic(");
  });
});
