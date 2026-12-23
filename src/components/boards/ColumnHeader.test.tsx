import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import {
  ColumnHeader,
  type ColumnReorder,
} from "@/components/boards/ColumnHeader";
import type { CacheColumn } from "@/lib/boards/cache";

function col(over: Partial<CacheColumn> = {}): CacheColumn {
  return {
    id: "c1",
    org_id: "o",
    board_id: "b",
    kind: "text",
    name: "Notes",
    settings: {},
    position: 0,
    width: null,
    created_at: "2026-06-17T00:00:00Z",
    updated_at: "2026-06-17T00:00:00Z",
    ...over,
  } as CacheColumn;
}

describe("ColumnHeader", () => {
  it("renames via the menu → inline input → Enter", () => {
    const onRename = vi.fn();
    render(
      <ColumnHeader
        column={col()}
        width={180}
        onRename={onRename}
        onDelete={vi.fn()}
        onResize={vi.fn()}
        onResizeEnd={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByLabelText("Notes column menu"));
    fireEvent.click(screen.getByText("Rename"));
    const input = screen.getByLabelText("Column name");
    fireEvent.change(input, { target: { value: "Priority" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onRename).toHaveBeenCalledWith("Priority");
  });

  it("shows 'Edit labels' for an option-bearing column and fires onEditOptions", () => {
    const onEditOptions = vi.fn();
    render(
      <ColumnHeader
        column={col({ kind: "status", name: "Status" })}
        width={180}
        onRename={vi.fn()}
        onDelete={vi.fn()}
        onResize={vi.fn()}
        onResizeEnd={vi.fn()}
        onEditOptions={onEditOptions}
      />,
    );
    fireEvent.click(screen.getByLabelText("Status column menu"));
    fireEvent.click(screen.getByText("Edit labels"));
    expect(onEditOptions).toHaveBeenCalledTimes(1);
  });

  it("hides 'Edit labels' for a column kind without options", () => {
    render(
      <ColumnHeader
        column={col({ kind: "text", name: "Notes" })}
        width={180}
        onRename={vi.fn()}
        onDelete={vi.fn()}
        onResize={vi.fn()}
        onResizeEnd={vi.fn()}
        onEditOptions={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByLabelText("Notes column menu"));
    expect(screen.queryByText("Edit labels")).not.toBeInTheDocument();
  });

  it("offers 'Change currency' for currency columns only and fires onEditCurrency", () => {
    const onEditCurrency = vi.fn();
    render(
      <ColumnHeader
        column={col({ kind: "currency" as never, name: "Budget" })}
        width={180}
        onRename={vi.fn()}
        onDelete={vi.fn()}
        onResize={vi.fn()}
        onResizeEnd={vi.fn()}
        onEditCurrency={onEditCurrency}
      />,
    );
    fireEvent.click(screen.getByLabelText("Budget column menu"));
    fireEvent.click(screen.getByText("Change currency"));
    expect(onEditCurrency).toHaveBeenCalledTimes(1);
  });

  it("hides 'Change currency' for non-currency columns", () => {
    render(
      <ColumnHeader
        column={col({ kind: "text", name: "Notes" })}
        width={180}
        onRename={vi.fn()}
        onDelete={vi.fn()}
        onResize={vi.fn()}
        onResizeEnd={vi.fn()}
        onEditCurrency={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByLabelText("Notes column menu"));
    expect(screen.queryByText("Change currency")).not.toBeInTheDocument();
  });

  it("confirms before delete", () => {
    const onDelete = vi.fn();
    render(
      <ColumnHeader
        column={col()}
        width={180}
        onRename={vi.fn()}
        onDelete={onDelete}
        onResize={vi.fn()}
        onResizeEnd={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByLabelText("Notes column menu"));
    fireEvent.click(screen.getByText("Delete"));
    expect(onDelete).not.toHaveBeenCalled(); // dialog open, not yet confirmed
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(onDelete).toHaveBeenCalled();
  });

  // ── TOUCH Batch-2 (iPad) ────────────────────────────────────────────────
  it("gives the resize separator a ≥44px coarse hit area + touch-none, keeping a 4px visible line", () => {
    render(
      <ColumnHeader
        column={col()}
        width={180}
        onRename={vi.fn()}
        onDelete={vi.fn()}
        onResize={vi.fn()}
        onResizeEnd={vi.fn()}
      />,
    );
    const handle = screen.getByRole("separator", { name: "Resize Notes" });
    // Desktop: still a 4px (w-1) line.
    expect(handle.className).toContain("w-1");
    // Coarse: 44px-wide hit band centred on the edge, no scroll-hijack.
    expect(handle.className).toContain("pointer-coarse:w-11");
    expect(handle.className).toContain("pointer-coarse:-right-5");
    expect(handle.className).toContain("touch-none");
    // The visible feedback moved to a 4px `before:` pseudo so the line stays 4px.
    expect(handle.className).toContain("before:w-1");
  });

  it("makes the column menu trigger always-visible + 44px on coarse pointers", () => {
    render(
      <ColumnHeader
        column={col()}
        width={180}
        onRename={vi.fn()}
        onDelete={vi.fn()}
        onResize={vi.fn()}
        onResizeEnd={vi.fn()}
      />,
    );
    const menu = screen.getByLabelText("Notes column menu");
    expect(menu.className).toContain("pointer-coarse:opacity-100");
    expect(menu.className).toContain("pointer-coarse:size-11");
    // Mouse hover-reveal preserved.
    expect(menu.className).toContain("group-hover/col:opacity-100");
  });

  it("still runs the resize pointer-event logic (regression): drag persists the clamped width", () => {
    const onResize = vi.fn();
    const onResizeEnd = vi.fn();
    render(
      <ColumnHeader
        column={col()}
        width={180}
        onRename={vi.fn()}
        onDelete={vi.fn()}
        onResize={onResize}
        onResizeEnd={onResizeEnd}
      />,
    );
    const handle = screen.getByRole("separator", { name: "Resize Notes" });
    fireEvent.pointerDown(handle, { clientX: 200 });
    // window-level move/up listeners drive the live + commit callbacks.
    fireEvent(
      window,
      new (class extends Event {
        clientX = 260;
        constructor() {
          super("pointermove");
        }
      })(),
    );
    // Live updates are frame-throttled, so nothing is sent synchronously on
    // the move; the release flushes the final width before persisting it.
    expect(onResize).not.toHaveBeenCalled();
    fireEvent(window, new Event("pointerup"));
    expect(onResize).toHaveBeenCalledWith(240); // 180 + (260-200)
    expect(onResizeEnd).toHaveBeenCalledWith(240);
  });
});

function reorder(over: Partial<ColumnReorder> = {}): ColumnReorder {
  return {
    setNodeRef: () => {},
    style: {},
    isDragging: false,
    handleAttributes: {} as ColumnReorder["handleAttributes"],
    handleListeners: undefined,
    onMoveLeft: vi.fn(),
    onMoveRight: vi.fn(),
    ...over,
  };
}

describe("ColumnHeader reorder affordances", () => {
  const base = {
    width: 180,
    onRename: vi.fn(),
    onDelete: vi.fn(),
    onResize: vi.fn(),
    onResizeEnd: vi.fn(),
  };

  it("renders a reorder grip when reorder props are provided", () => {
    render(<ColumnHeader column={col()} {...base} reorder={reorder()} />);
    expect(
      screen.getByRole("button", { name: "Reorder Notes column" }),
    ).toBeInTheDocument();
  });

  it("renders no grip and no move items without reorder props", () => {
    render(<ColumnHeader column={col()} {...base} />);
    expect(
      screen.queryByRole("button", { name: "Reorder Notes column" }),
    ).toBeNull();
    fireEvent.click(screen.getByLabelText("Notes column menu"));
    expect(screen.queryByText("Move left")).toBeNull();
  });

  it("fires onMoveRight from the menu", () => {
    const onMoveRight = vi.fn();
    render(
      <ColumnHeader
        column={col()}
        {...base}
        reorder={reorder({ onMoveRight })}
      />,
    );
    fireEvent.click(screen.getByLabelText("Notes column menu"));
    fireEvent.click(screen.getByText("Move right"));
    expect(onMoveRight).toHaveBeenCalledTimes(1);
  });

  it("disables Move left at the left edge", () => {
    render(
      <ColumnHeader
        column={col()}
        {...base}
        reorder={reorder({ onMoveLeft: null })}
      />,
    );
    fireEvent.click(screen.getByLabelText("Notes column menu"));
    expect(
      screen.getByText("Move left").closest("[role=menuitem]"),
    ).toHaveAttribute("aria-disabled", "true");
  });
});

describe("ColumnHeader — Quiet Grid", () => {
  it("paints no vertical rule and reserves 24px each side for the pinned grip and menu", () => {
    const { container } = render(
      <ColumnHeader
        column={col()}
        width={200}
        onRename={vi.fn()}
        onDelete={vi.fn()}
        onResize={vi.fn()}
        onResizeEnd={vi.fn()}
      />,
    );
    const header = container.firstElementChild as HTMLElement;
    const classes = header.className.split(/\s+/);
    expect(header.className).not.toMatch(/\bborder-l\b/);
    // The controls only show on hover or focus, so only then do they take room.
    expect(classes).toContain("px-1.5");
    expect(classes).toContain("group-hover/col:px-6");
    expect(classes).toContain("focus-within:px-6");
    expect(classes).toContain("justify-center");
    expect(classes).toContain("h-full");
    expect(classes).not.toContain("pt-3.5");
    // Coarse pointers keep the in-flow, left-to-right layout.
    expect(classes).toContain("pointer-coarse:justify-start");
    expect(classes).toContain("pointer-coarse:px-6");
  });

  it("centers the label on the column: the grip and the menu are taken out of the flow", () => {
    render(
      <ColumnHeader
        column={col({ name: "Budget" })}
        width={200}
        onRename={vi.fn()}
        onDelete={vi.fn()}
        onResize={vi.fn()}
        onResizeEnd={vi.fn()}
        reorder={reorder()}
      />,
    );
    const label = screen.getByText("Budget").className.split(/\s+/);
    expect(label).toContain("text-center");
    expect(label).toContain("truncate");

    const menu = screen
      .getByLabelText("Budget column menu")
      .className.split(/\s+/);
    expect(menu).toContain("absolute");
    expect(menu).toContain("right-1");
    expect(menu).toContain("pointer-coarse:static");
    expect(menu).toContain("pointer-coarse:size-11");
    expect(menu).toContain("pointer-coarse:opacity-100");

    const grip = screen
      .getByRole("button", { name: "Reorder Budget column" })
      .className.split(/\s+/);
    expect(grip).toContain("absolute");
    expect(grip).toContain("left-0.5");
    expect(grip).toContain("pointer-coarse:static");
    expect(grip).toContain("pointer-coarse:size-11");
  });

  it("dims the column kicker", () => {
    render(
      <ColumnHeader
        column={col({ name: "Budget" })}
        width={200}
        onRename={vi.fn()}
        onDelete={vi.fn()}
        onResize={vi.fn()}
        onResizeEnd={vi.fn()}
      />,
    );
    expect(screen.getByText("Budget").className).toContain("opacity-[0.74]");
  });
});

describe("ColumnHeader — resize is frame-throttled", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function setup() {
    const onResize = vi.fn();
    const onResizeEnd = vi.fn();
    render(
      <ColumnHeader
        column={col()}
        width={180}
        onRename={vi.fn()}
        onDelete={vi.fn()}
        onResize={onResize}
        onResizeEnd={onResizeEnd}
      />,
    );
    const handle = screen.getByLabelText("Resize Notes");
    return { onResize, onResizeEnd, handle };
  }
  function move(clientX: number) {
    act(() => {
      window.dispatchEvent(new MouseEvent("pointermove", { clientX }));
    });
  }
  function release() {
    act(() => {
      window.dispatchEvent(new MouseEvent("pointerup"));
    });
  }

  it("coalesces the moves within one frame into a single live update", () => {
    const { onResize, handle } = setup();
    fireEvent.pointerDown(handle, { clientX: 100 });
    move(110);
    move(120);
    move(130);
    expect(onResize).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersToNextFrame());
    expect(onResize).toHaveBeenCalledTimes(1);
    expect(onResize).toHaveBeenCalledWith(210);
  });

  it("applies and persists the final width on release, with no stale trailing frame", () => {
    const { onResize, onResizeEnd, handle } = setup();
    fireEvent.pointerDown(handle, { clientX: 100 });
    move(110);
    act(() => void vi.advanceTimersToNextFrame());
    move(140); // still waiting on its frame when the pointer lifts
    release();
    expect(onResize).toHaveBeenLastCalledWith(220);
    expect(onResizeEnd).toHaveBeenCalledTimes(1);
    expect(onResizeEnd).toHaveBeenCalledWith(220);
    const calls = onResize.mock.calls.length;
    act(() => void vi.advanceTimersToNextFrame());
    expect(onResize).toHaveBeenCalledTimes(calls);
  });

  it("a 1px jitter before release is not a drag: nothing live, nothing persisted", () => {
    const { onResize, onResizeEnd, handle } = setup();
    fireEvent.pointerDown(handle, { clientX: 100 });
    move(101);
    release();
    act(() => void vi.advanceTimersToNextFrame());
    expect(onResize).not.toHaveBeenCalled();
    expect(onResizeEnd).not.toHaveBeenCalled();
  });

  it("a drag from a 72px (auto-fit floor) column persists at least 80", () => {
    const onResizeEnd = vi.fn();
    render(
      <ColumnHeader
        column={col()}
        width={72}
        onRename={vi.fn()}
        onDelete={vi.fn()}
        onResize={vi.fn()}
        onResizeEnd={onResizeEnd}
      />,
    );
    fireEvent.pointerDown(screen.getByLabelText("Resize Notes"), {
      clientX: 100,
    });
    move(95);
    release();
    expect(onResizeEnd).toHaveBeenCalledTimes(1);
    expect(onResizeEnd.mock.calls[0][0]).toBeGreaterThanOrEqual(80);
  });

  it("a press on the handle without a move is not a resize: nothing live, nothing persisted", () => {
    const { onResize, onResizeEnd, handle } = setup();
    fireEvent.pointerDown(handle, { clientX: 100 });
    release();
    act(() => void vi.advanceTimersToNextFrame());
    expect(onResize).not.toHaveBeenCalled();
    expect(onResizeEnd).not.toHaveBeenCalled();
  });
});

describe("ColumnHeader — double-click to fit", () => {
  it("asks to clear the saved width, and the two presses of the double-click persist nothing", () => {
    const onAutoFit = vi.fn();
    const onResizeEnd = vi.fn();
    render(
      <ColumnHeader
        column={col({ width: 300 })}
        width={300}
        onRename={vi.fn()}
        onDelete={vi.fn()}
        onResize={vi.fn()}
        onResizeEnd={onResizeEnd}
        onAutoFit={onAutoFit}
      />,
    );
    const handle = screen.getByRole("separator", { name: "Resize Notes" });
    // A real double-click is two press/release pairs, then `dblclick`.
    for (let i = 0; i < 2; i++) {
      fireEvent.pointerDown(handle, { clientX: 100 });
      act(() => {
        window.dispatchEvent(new MouseEvent("pointerup"));
      });
    }
    fireEvent.doubleClick(handle);
    expect(onAutoFit).toHaveBeenCalledTimes(1);
    expect(onResizeEnd).not.toHaveBeenCalled();
  });
});

describe("resize gesture ownership", () => {
  function setup() {
    const onResize = vi.fn();
    const onResizeEnd = vi.fn();
    const onResizeCancel = vi.fn();
    const onAutoFit = vi.fn();
    const { unmount } = render(
      <ColumnHeader
        column={col()}
        width={200}
        onRename={vi.fn()}
        onDelete={vi.fn()}
        onResize={onResize}
        onResizeEnd={onResizeEnd}
        onResizeCancel={onResizeCancel}
        onAutoFit={onAutoFit}
      />,
    );
    const handle = screen.getByLabelText("Resize Notes");
    function send(type: string, pointerId: number, clientX = 100) {
      fireEvent(
        handle,
        Object.assign(new MouseEvent(type, { bubbles: true, clientX }), {
          pointerId,
          pointerType: "touch",
          isPrimary: pointerId === 1,
        }),
      );
    }
    return { send, onResize, onResizeEnd, onResizeCancel, onAutoFit, unmount };
  }
  it.each(["pointercancel", "lostpointercapture"])(
    "discards live width and subsequent events on %s",
    (event) => {
      const { send, onResizeEnd, onResizeCancel } = setup();
      send("pointerdown", 1);
      send("pointermove", 1, 160);
      send(event, 1);
      send("pointermove", 2, 330);
      send("pointerup", 2);
      send("pointerup", 1);
      expect(onResizeEnd).not.toHaveBeenCalled();
      expect(onResizeCancel).toHaveBeenCalledTimes(1);
    },
  );
  it("ignores movement, release and cancellation by a second finger", () => {
    const { send, onResizeEnd, onResizeCancel } = setup();
    send("pointerdown", 1);
    send("pointermove", 1, 130);
    send("pointerdown", 2);
    send("pointermove", 2, 350);
    send("pointercancel", 2);
    send("pointerup", 2);
    expect(onResizeEnd).not.toHaveBeenCalled();
    send("pointerup", 1);
    expect(onResizeEnd).toHaveBeenCalledExactlyOnceWith(230);
    expect(onResizeCancel).not.toHaveBeenCalled();
  });
  it("removes window listeners on unmount", () => {
    const { send, unmount, onResizeEnd } = setup();
    send("pointerdown", 1);
    send("pointermove", 1, 170);
    unmount();
    fireEvent.pointerUp(window, { pointerId: 1 });
    expect(onResizeEnd).not.toHaveBeenCalled();
  });
  it("offers auto-fit as a single menu selection", () => {
    const { onAutoFit } = setup();
    fireEvent.click(screen.getByLabelText("Notes column menu"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Auto-fit column" }));
    expect(onAutoFit).toHaveBeenCalledTimes(1);
  });
});
