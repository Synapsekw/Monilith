import { beforeAll, describe, expect, it, vi } from "vitest";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  CellEditor,
  CheckboxEditor,
  commitKeepsEditorOpen,
  DateEditor,
  DropdownEditor,
  LinkEditor,
  NumbersEditor,
  PeopleEditor,
  PercentEditor,
  RatingEditor,
  StatusEditor,
} from "./index";
import { TooltipProvider } from "@/components/ui/tooltip";

// The calendar is a code-split chunk. Its first import (react-day-picker +
// date-fns) can take longer than a test's 5s budget on a loaded CI runner, so
// pay for it once here; LazyCalendar's own import() then resolves from the
// module cache and each test only waits a tick for the fallback to swap out.
beforeAll(async () => {
  await import("@/components/ui/calendar");
}, 60_000);

const statusSettings = {
  options: [
    { id: "o1", label: "Done", color: "#00c875" },
    { id: "o2", label: "Stuck", color: "#e2445c" },
  ],
};

describe("CellEditor routes text cells to the long-text panel", () => {
  it("renders the panel with tabs and a toolbar, not a single-line input", () => {
    render(
      <TooltipProvider>
        <CellEditor
          kind="text"
          value={{ text: "old" }}
          settings={{}}
          onCommit={vi.fn()}
          onCancel={vi.fn()}
          columnName="Notes"
        />
      </TooltipProvider>,
    );
    expect(screen.getByRole("tab", { name: /write/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^bold$/i })).toBeInTheDocument();
    expect(screen.getByRole("textbox").tagName).toBe("TEXTAREA");
  });

  it("commits the edited text through onCommit", async () => {
    const onCommit = vi.fn();
    render(
      <TooltipProvider>
        <CellEditor
          kind="text"
          value={{ text: "old" }}
          settings={{}}
          onCommit={onCommit}
          onCancel={vi.fn()}
          columnName="Notes"
        />
      </TooltipProvider>,
    );
    const ta = screen.getByRole("textbox");
    await userEvent.click(ta);
    await userEvent.type(ta, "er{Escape}");
    expect(onCommit).toHaveBeenCalledWith({ text: "older" });
  });
});

describe("NumbersEditor", () => {
  it("commits a parsed number on Enter", async () => {
    const onCommit = vi.fn();
    render(
      <NumbersEditor
        value={null}
        settings={{}}
        onCommit={onCommit}
        onCancel={vi.fn()}
      />,
    );
    await userEvent.type(screen.getByRole("spinbutton"), "42{Enter}");
    expect(onCommit).toHaveBeenCalledWith({ n: 42 });
  });
});

describe("PercentEditor", () => {
  it("closes a blank percent without a write when no value was entered", () => {
    const onCommit = vi.fn();
    const onCancel = vi.fn();
    const onClear = vi.fn();
    render(
      <PercentEditor
        value={null}
        settings={{}}
        onCommit={onCommit}
        onCancel={onCancel}
        onClear={onClear}
      />,
    );
    fireEvent.blur(screen.getByRole("spinbutton"));
    expect(onCancel).toHaveBeenCalledOnce();
    expect(onClear).not.toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("commits a parsed percent on Enter", async () => {
    const onCommit = vi.fn();
    render(
      <PercentEditor
        value={null}
        settings={{}}
        onCommit={onCommit}
        onCancel={vi.fn()}
      />,
    );
    await userEvent.type(screen.getByRole("spinbutton"), "75{Enter}");
    expect(onCommit).toHaveBeenCalledWith({ percent: 75 });
  });

  it("clamps values above 100 and below 0", () => {
    // Drive the number input with fireEvent.change so the whole string is set
    // at once — jsdom sanitizes negatives away when typed key-by-key.
    const onCommit = vi.fn();
    render(
      <PercentEditor
        value={null}
        settings={{}}
        onCommit={onCommit}
        onCancel={vi.fn()}
      />,
    );
    const input = screen.getByRole("spinbutton");

    fireEvent.change(input, { target: { value: "150" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onCommit).toHaveBeenLastCalledWith({ percent: 100 });

    fireEvent.change(input, { target: { value: "-5" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onCommit).toHaveBeenLastCalledWith({ percent: 0 });
  });

  it("clears the cell when emptied", async () => {
    const onClear = vi.fn();
    render(
      <PercentEditor
        value={{ percent: 40 }}
        settings={{}}
        onCommit={vi.fn()}
        onCancel={vi.fn()}
        onClear={onClear}
      />,
    );
    const input = screen.getByRole("spinbutton");
    await userEvent.clear(input);
    await userEvent.type(input, "{Enter}");
    expect(onClear).toHaveBeenCalled();
  });
});

describe("StatusEditor", () => {
  it("commits the chosen option id", async () => {
    const onCommit = vi.fn();
    render(
      <StatusEditor
        value={{ optionId: null }}
        settings={statusSettings}
        onCommit={onCommit}
        onCancel={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("option", { name: /done/i }));
    expect(onCommit).toHaveBeenCalledWith({ optionId: "o1" });
  });

  it("renders options in a portal so they escape clipped scroll containers", () => {
    render(
      <div data-testid="clip" style={{ overflow: "hidden" }}>
        <StatusEditor
          value={{ optionId: null }}
          settings={statusSettings}
          onCommit={vi.fn()}
          onCancel={vi.fn()}
        />
      </div>,
    );
    const listbox = screen.getByRole("listbox", { name: /select status/i });
    // The floating surface must NOT be trapped inside the clipping container;
    // it lives in a body-level portal so all options stay visible (Monday-style).
    expect(screen.getByTestId("clip")).not.toContainElement(listbox);
    expect(document.body).toContainElement(listbox);
  });

  it("cancels when the popover is dismissed with Escape", async () => {
    const onCancel = vi.fn();
    render(
      <StatusEditor
        value={{ optionId: null }}
        settings={statusSettings}
        onCommit={vi.fn()}
        onCancel={onCancel}
      />,
    );
    await userEvent.keyboard("{Escape}");
    expect(onCancel).toHaveBeenCalled();
  });

  it("routes Clear through onClear (deletes the row), not a null upsert", async () => {
    const onCommit = vi.fn();
    const onClear = vi.fn();
    render(
      <StatusEditor
        value={{ optionId: "o1" }}
        settings={statusSettings}
        onCommit={onCommit}
        onCancel={vi.fn()}
        onClear={onClear}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: /clear/i }));
    expect(onClear).toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
  });
});

describe("DropdownEditor", () => {
  it("toggles an option and commits the id list", async () => {
    const onCommit = vi.fn();
    render(
      <DropdownEditor
        value={{ optionIds: [] }}
        settings={statusSettings}
        onCommit={onCommit}
        onCancel={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("option", { name: /done/i }));
    expect(onCommit).toHaveBeenCalledWith({ optionIds: ["o1"] });
  });

  it("clears via onClear when the last option is deselected", async () => {
    const onCommit = vi.fn();
    const onClear = vi.fn();
    render(
      <DropdownEditor
        value={{ optionIds: ["o1"] }}
        settings={statusSettings}
        onCommit={onCommit}
        onCancel={vi.fn()}
        onClear={onClear}
      />,
    );
    await userEvent.click(screen.getByRole("option", { name: /done/i }));
    expect(onClear).toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("routes the trailing Clear button through onClear", async () => {
    const onCommit = vi.fn();
    const onClear = vi.fn();
    render(
      <DropdownEditor
        value={{ optionIds: ["o1"] }}
        settings={statusSettings}
        onCommit={onCommit}
        onCancel={vi.fn()}
        onClear={onClear}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: /clear/i }));
    expect(onClear).toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
  });

  // Single-select dropdowns (allow_multiple: false) behave like Status: a pick
  // REPLACES the selection, and the caller closes the editor on commit.
  it("replaces the selection when the column is single-select", async () => {
    const onCommit = vi.fn();
    render(
      <DropdownEditor
        value={{ optionIds: ["o1"] }}
        settings={{ ...statusSettings, allow_multiple: false }}
        onCommit={onCommit}
        onCancel={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("option", { name: /stuck/i }));
    expect(onCommit).toHaveBeenCalledWith({ optionIds: ["o2"] });
  });

  it("re-picking the selected option keeps it (single-select never clears)", async () => {
    const onCommit = vi.fn();
    const onClear = vi.fn();
    render(
      <DropdownEditor
        value={{ optionIds: ["o1"] }}
        settings={{ ...statusSettings, allow_multiple: false }}
        onCommit={onCommit}
        onCancel={vi.fn()}
        onClear={onClear}
      />,
    );
    await userEvent.click(screen.getByRole("option", { name: /done/i }));
    expect(onCommit).toHaveBeenCalledWith({ optionIds: ["o1"] });
    expect(onClear).not.toHaveBeenCalled();
  });
});

describe("PeopleEditor", () => {
  it("toggles a member and commits the user id list", async () => {
    const onCommit = vi.fn();
    render(
      <PeopleEditor
        value={{ userIds: [] }}
        settings={{}}
        members={[
          { userId: "u1", fullName: "Ada", email: "a@x.io", avatarUrl: null },
        ]}
        onCommit={onCommit}
        onCancel={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByText("Ada"));
    expect(onCommit).toHaveBeenCalledWith({ userIds: ["u1"] });
  });

  it("grows the committed list as further members are picked", async () => {
    const onCommit = vi.fn();
    render(
      <PeopleEditor
        value={{ userIds: [] }}
        settings={{}}
        members={[
          { userId: "u1", fullName: "Ada", email: "a@x.io", avatarUrl: null },
          { userId: "u2", fullName: "Grace", email: "g@x.io", avatarUrl: null },
        ]}
        onCommit={onCommit}
        onCancel={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByText("Ada"));
    await userEvent.click(screen.getByText("Grace"));
    expect(onCommit).toHaveBeenNthCalledWith(1, { userIds: ["u1"] });
    expect(onCommit).toHaveBeenNthCalledWith(2, { userIds: ["u1", "u2"] });
  });

  it("commits the remainder when one of several members is toggled off", async () => {
    const onCommit = vi.fn();
    const onClear = vi.fn();
    render(
      <PeopleEditor
        value={{ userIds: ["u1", "u2"] }}
        settings={{}}
        members={[
          { userId: "u1", fullName: "Ada", email: "a@x.io", avatarUrl: null },
          { userId: "u2", fullName: "Grace", email: "g@x.io", avatarUrl: null },
        ]}
        onCommit={onCommit}
        onCancel={vi.fn()}
        onClear={onClear}
      />,
    );
    await userEvent.click(screen.getByText("Ada"));
    expect(onCommit).toHaveBeenCalledWith({ userIds: ["u2"] });
    expect(onClear).not.toHaveBeenCalled();
  });

  it("clears via onClear when the last member is toggled off", async () => {
    const onCommit = vi.fn();
    const onClear = vi.fn();
    render(
      <PeopleEditor
        value={{ userIds: ["u1"] }}
        settings={{}}
        members={[
          { userId: "u1", fullName: "Ada", email: "a@x.io", avatarUrl: null },
        ]}
        onCommit={onCommit}
        onCancel={vi.fn()}
        onClear={onClear}
      />,
    );
    await userEvent.click(screen.getByText("Ada"));
    expect(onClear).toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("routes the trailing Clear button through onClear", async () => {
    const onCommit = vi.fn();
    const onClear = vi.fn();
    render(
      <PeopleEditor
        value={{ userIds: ["u1"] }}
        settings={{}}
        members={[
          { userId: "u1", fullName: "Ada", email: "a@x.io", avatarUrl: null },
        ]}
        onCommit={onCommit}
        onCancel={vi.fn()}
        onClear={onClear}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: /clear/i }));
    expect(onClear).toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("splits the popover into who is assigned and everyone else", () => {
    render(
      <PeopleEditor
        value={{ userIds: ["u2"] }}
        settings={{}}
        members={[
          { userId: "u1", fullName: "Ada", email: "a@x.io", avatarUrl: null },
          { userId: "u2", fullName: "Grace", email: "g@x.io", avatarUrl: null },
        ]}
        onCommit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    const assigned = screen.getByRole("group", { name: /assigned/i });
    expect(
      within(assigned).getByRole("option", { name: /grace/i }),
    ).toHaveAttribute("aria-selected", "true");
    expect(within(assigned).queryByText("Ada")).not.toBeInTheDocument();
    const rest = screen.getByRole("group", { name: /everyone else/i });
    expect(within(rest).getByRole("option", { name: /ada/i })).toHaveAttribute(
      "aria-selected",
      "false",
    );
  });

  it("shows an avatar for every member in the popover", () => {
    render(
      <PeopleEditor
        value={{ userIds: ["u2"] }}
        settings={{}}
        members={[
          { userId: "u1", fullName: "Ada", email: "a@x.io", avatarUrl: null },
          { userId: "u2", fullName: "Grace", email: "g@x.io", avatarUrl: null },
        ]}
        onCommit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    // The popover portals to the body, so query the document, not the container.
    expect(
      document.querySelectorAll('[data-slot="member-avatar"]'),
    ).toHaveLength(2);
  });

  it("unassigns from the assigned chip's remove control", async () => {
    const onCommit = vi.fn();
    render(
      <PeopleEditor
        value={{ userIds: ["u1", "u2"] }}
        settings={{}}
        members={[
          { userId: "u1", fullName: "Ada", email: "a@x.io", avatarUrl: null },
          { userId: "u2", fullName: "Grace", email: "g@x.io", avatarUrl: null },
        ]}
        onCommit={onCommit}
        onCancel={vi.fn()}
      />,
    );
    await userEvent.click(
      screen.getByRole("option", { name: /unassign ada/i }),
    );
    expect(onCommit).toHaveBeenCalledWith({ userIds: ["u2"] });
  });

  it("says so when nobody is assigned yet", () => {
    render(
      <PeopleEditor
        value={{ userIds: [] }}
        settings={{}}
        members={[
          { userId: "u1", fullName: "Ada", email: "a@x.io", avatarUrl: null },
        ]}
        onCommit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.getByText(/nobody assigned yet/i)).toBeInTheDocument();
  });
});

describe("DateEditor", () => {
  // The calendar (react-day-picker + date-fns) is a code-split chunk: the
  // popover opens at once, the grid follows when the chunk resolves.
  it("opens the calendar immediately on edit", async () => {
    render(
      <DateEditor
        value={{ date: "2026-06-10" }}
        settings={{}}
        onCommit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.getByRole("dialog", { name: "Pick a date" })).toBeVisible();
    expect(await screen.findByRole("grid")).toBeInTheDocument();
  });

  it("moves keyboard focus into the day grid once the calendar has loaded", async () => {
    render(
      <DateEditor
        value={{ date: "2026-06-10" }}
        settings={{}}
        onCommit={vi.fn()}
        onCancel={vi.fn()}
        onClear={vi.fn()}
      />,
    );
    const grid = await screen.findByRole("grid");
    // `Calendar autoFocus` focuses the selected day — not the popover shell,
    // and never the Clear button that sits beside the calendar.
    await waitFor(() =>
      expect(grid).toContainElement(document.activeElement as HTMLElement),
    );
    expect(document.activeElement).toHaveTextContent("10");
  });

  it("commits the picked day as a local ISO date (no off-by-one)", async () => {
    const onCommit = vi.fn();
    render(
      <DateEditor
        value={{ date: "2026-06-10" }}
        settings={{}}
        onCommit={onCommit}
        onCancel={vi.fn()}
      />,
    );
    await userEvent.click(await screen.findByText("15"));
    // Exact equality also proves no `end` is synthesised for a single day.
    expect(onCommit).toHaveBeenCalledWith({ date: "2026-06-15" });
  });

  it("preserves an existing range end by shifting it the same span", async () => {
    const onCommit = vi.fn();
    render(
      <DateEditor
        value={{ date: "2026-06-10", end: "2026-06-13" }}
        settings={{}}
        onCommit={onCommit}
        onCancel={vi.fn()}
      />,
    );
    await userEvent.click(await screen.findByText("15"));
    // 3-day span (10→13) shifts forward with the new start (15→18).
    expect(onCommit).toHaveBeenCalledWith({
      date: "2026-06-15",
      end: "2026-06-18",
    });
  });

  it("clears the cell via the Clear affordance", async () => {
    const onCommit = vi.fn();
    const onClear = vi.fn();
    render(
      <DateEditor
        value={{ date: "2026-06-10" }}
        settings={{}}
        onCommit={onCommit}
        onCancel={vi.fn()}
        onClear={onClear}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: /clear/i }));
    expect(onClear).toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("cancels on Escape without committing", async () => {
    const onCommit = vi.fn();
    const onCancel = vi.fn();
    render(
      <DateEditor
        value={{ date: "2026-06-10" }}
        settings={{}}
        onCommit={onCommit}
        onCancel={onCancel}
      />,
    );
    await userEvent.keyboard("{Escape}");
    expect(onCancel).toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
  });
});

describe("CheckboxEditor", () => {
  it("commits the toggled checked state", async () => {
    const onCommit = vi.fn();
    render(
      <CheckboxEditor
        value={{ checked: false }}
        settings={{}}
        onCommit={onCommit}
        onCancel={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("checkbox", { name: /toggle/i }));
    expect(onCommit).toHaveBeenCalledWith({ checked: true });
  });
});

describe("RatingEditor", () => {
  it("commits the chosen star count", async () => {
    const onCommit = vi.fn();
    render(
      <RatingEditor
        value={{ rating: 0 }}
        settings={{}}
        onCommit={onCommit}
        onCancel={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: /4 stars/i }));
    expect(onCommit).toHaveBeenCalledWith({ rating: 4 });
  });

  it("clears via onClear when the current rating is reclicked", async () => {
    const onCommit = vi.fn();
    const onClear = vi.fn();
    render(
      <RatingEditor
        value={{ rating: 3 }}
        settings={{}}
        onCommit={onCommit}
        onCancel={vi.fn()}
        onClear={onClear}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: /3 stars/i }));
    expect(onClear).toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
  });
});

describe("LinkEditor", () => {
  it("rejects an invalid URL and shows an error without committing", async () => {
    const onCommit = vi.fn();
    render(
      <LinkEditor
        value={null}
        settings={{}}
        onCommit={onCommit}
        onCancel={vi.fn()}
      />,
    );
    await userEvent.type(screen.getByLabelText(/url/i), "nope");
    await userEvent.click(screen.getByRole("button", { name: /save/i }));
    expect(onCommit).not.toHaveBeenCalled();
    expect(screen.getByText(/http or https/i)).toBeInTheDocument();
  });

  it("rejects a javascript: scheme (XSS guard) without committing", async () => {
    const onCommit = vi.fn();
    render(
      <LinkEditor
        value={null}
        settings={{}}
        onCommit={onCommit}
        onCancel={vi.fn()}
      />,
    );
    await userEvent.type(screen.getByLabelText(/url/i), "javascript:alert(1)");
    await userEvent.click(screen.getByRole("button", { name: /save/i }));
    expect(onCommit).not.toHaveBeenCalled();
    expect(screen.getByText(/http or https/i)).toBeInTheDocument();
  });
});

// ── TOUCH Batch-2 (iPad) ──────────────────────────────────────────────────
// Class-presence assertions: the `(pointer: coarse)` media query only resolves
// in a real browser, so we assert the coarse-pointer sizing variant is present.
describe("inline cell editors — coarse-pointer tap targets", () => {
  it("StatusEditor option pills get a ≥44px min-height on coarse", () => {
    render(
      <StatusEditor
        value={{ optionId: null }}
        settings={statusSettings}
        onCommit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.getByRole("option", { name: /done/i }).className).toContain(
      "pointer-coarse:min-h-11",
    );
  });

  it("StatusEditor Clear button gets a ≥44px height on coarse", () => {
    render(
      <StatusEditor
        value={{ optionId: "o1" }}
        settings={statusSettings}
        onCommit={vi.fn()}
        onCancel={vi.fn()}
        onClear={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: /clear/i }).className).toContain(
      "pointer-coarse:h-11",
    );
  });

  it("CheckboxEditor wraps the native input in a ≥44px coarse tap target", () => {
    render(
      <CheckboxEditor
        value={{ checked: false }}
        settings={{}}
        onCommit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    const input = screen.getByRole("checkbox", { name: /toggle/i });
    expect(input.className).toContain("size-4"); // input stays visually small
    expect(input.closest("label")?.className).toContain(
      "pointer-coarse:size-11",
    );
  });

  it("RatingEditor stars get a ≥44px coarse tap target with comfortable spacing", () => {
    render(
      <RatingEditor
        value={{ rating: 0 }}
        settings={{}}
        onCommit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    const star = screen.getByRole("button", { name: /4 stars/i });
    expect(star.className).toContain("pointer-coarse:size-11");
    expect(star.parentElement?.className).toContain("pointer-coarse:gap-2");
  });
});

describe("PriorityEditor", () => {
  it("commits critical", async () => {
    const onCommit = vi.fn();
    render(
      <CellEditor
        kind="priority"
        value={null}
        settings={{}}
        onCommit={onCommit}
        onCancel={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("option", { name: /critical/i }));
    expect(onCommit).toHaveBeenCalledWith({ level: "critical" });
  });
  it("commits normal", async () => {
    const onCommit = vi.fn();
    render(
      <CellEditor
        kind="priority"
        value={{ level: "critical" }}
        settings={{}}
        onCommit={onCommit}
        onCancel={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("option", { name: /normal/i }));
    expect(onCommit).toHaveBeenCalledWith({ level: "normal" });
  });
  it("clears via the clear affordance", async () => {
    const onClear = vi.fn();
    render(
      <CellEditor
        kind="priority"
        value={{ level: "normal" }}
        settings={{}}
        onCommit={vi.fn()}
        onCancel={vi.fn()}
        onClear={onClear}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: /clear/i }));
    expect(onClear).toHaveBeenCalled();
  });
  it("marks the stored level as selected", () => {
    render(
      <CellEditor
        kind="priority"
        value={{ level: "critical" }}
        settings={{}}
        onCommit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.getByRole("option", { name: /critical/i })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByRole("option", { name: /normal/i })).toHaveAttribute(
      "aria-selected",
      "false",
    );
  });
  it("explains the auto state when 2+ items depend on the item", () => {
    render(
      <CellEditor
        kind="priority"
        value={{ level: "normal" }}
        settings={{}}
        dependents={4}
        onCommit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(
      screen.getByText(/auto-critical: 4 items depend on this item/i),
    ).toBeInTheDocument();
  });
  it("shows no auto explanation below the threshold", () => {
    render(
      <CellEditor
        kind="priority"
        value={{ level: "normal" }}
        settings={{}}
        dependents={1}
        onCommit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.queryByText(/auto-critical/i)).not.toBeInTheDocument();
  });
});

describe("commitKeepsEditorOpen", () => {
  it("keeps the editor open only for the set-valued kinds", () => {
    expect(commitKeepsEditorOpen("people")).toBe(true);
    expect(commitKeepsEditorOpen("dropdown")).toBe(true);
    for (const kind of ["status", "priority", "date", "text", "numbers"]) {
      expect(commitKeepsEditorOpen(kind)).toBe(false);
    }
  });

  it("closes a single-select dropdown on commit", () => {
    expect(commitKeepsEditorOpen("dropdown", { allow_multiple: false })).toBe(
      false,
    );
    expect(commitKeepsEditorOpen("dropdown", { allow_multiple: true })).toBe(
      true,
    );
    // Absent means multi — every dropdown predating the setting stays open.
    expect(commitKeepsEditorOpen("dropdown", {})).toBe(true);
    // People has no per-column toggle: always multi.
    expect(commitKeepsEditorOpen("people", { allow_multiple: false })).toBe(
      true,
    );
  });
});

describe("inline cell editors — dense rows", () => {
  it("NumbersEditor is 24px so it fits a 28px row, and 44px on coarse", () => {
    render(
      <NumbersEditor
        value={{ n: 3 }}
        settings={{}}
        onCommit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    const input = screen.getByRole("spinbutton");
    const classes = input.className.split(/\s+/);
    expect(classes).toContain("h-6");
    expect(classes).not.toContain("h-8");
    expect(classes).toContain("pointer-coarse:h-11");
    // Centered, so the number does not jump sideways when the cell opens.
    expect(classes).toContain("text-center");
  });
});

describe("Email / Phone inline editor", () => {
  const renderEmail = (
    onCommit = vi.fn(),
    onCancel = vi.fn(),
    kind: "email" | "phone" = "email",
  ) =>
    render(
      <CellEditor
        kind={kind}
        value={null}
        settings={{}}
        onCommit={onCommit}
        onCancel={onCancel}
      />,
    );

  it("is a single 24px line: one input, no Save button, no column stack", () => {
    const { container } = renderEmail();
    const input = screen.getByLabelText("Email");
    expect(input.className.split(/\s+/)).toContain("h-6");
    expect(screen.queryByRole("button", { name: /save/i })).toBeNull();
    expect(container.querySelector(".flex-col")).toBeNull();
    expect(container.firstElementChild).toBe(input);
  });

  it("an invalid email shows the linked message and does not commit", async () => {
    const onCommit = vi.fn();
    renderEmail(onCommit);
    const input = screen.getByLabelText("Email");
    await userEvent.type(input, "nope{Enter}");
    expect(onCommit).not.toHaveBeenCalled();
    const msg = await screen.findByText("Enter a valid email");
    expect(msg.className).toContain("text-destructive");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input.getAttribute("aria-describedby")).toBe(msg.id);
    // The hint does not live inside the row's flow.
    expect(msg.closest("[data-slot='popover-content']")).not.toBeNull();
    // Typing clears it.
    await userEvent.type(input, "x");
    expect(screen.queryByText("Enter a valid email")).toBeNull();
  });

  it("a valid email commits on Enter, once", async () => {
    const onCommit = vi.fn();
    renderEmail(onCommit);
    await userEvent.type(screen.getByLabelText("Email"), "a@x.io{Enter}");
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith({ email: "a@x.io" });
  });

  it("commits a valid value on blur", async () => {
    const onCommit = vi.fn();
    renderEmail(onCommit);
    await userEvent.type(screen.getByLabelText("Email"), "a@x.io");
    await userEvent.tab();
    expect(onCommit).toHaveBeenCalledWith({ email: "a@x.io" });
  });

  it("blur with an invalid value cancels instead of committing", async () => {
    const onCommit = vi.fn();
    const onCancel = vi.fn();
    renderEmail(onCommit, onCancel);
    await userEvent.type(screen.getByLabelText("Email"), "nope");
    await userEvent.tab();
    expect(onCommit).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalled();
  });

  it("phone commits trimmed on Enter and Escape cancels", async () => {
    const onCommit = vi.fn();
    const onCancel = vi.fn();
    renderEmail(onCommit, onCancel, "phone");
    await userEvent.type(screen.getByLabelText("Phone"), " 555 {Enter}");
    expect(onCommit).toHaveBeenCalledWith({ phone: "555" });
    await userEvent.type(screen.getByLabelText("Phone"), "{Escape}");
    expect(onCancel).toHaveBeenCalled();
  });
});
