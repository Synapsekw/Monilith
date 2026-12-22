import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import {
  CellRenderer,
  CheckboxCell,
  CurrencyCell,
  DateCell,
  DropdownCell,
  EmailCell,
  LinkCell,
  NumberCell,
  PeopleCell,
  PercentCell,
  PhoneCell,
  RatingCell,
  StatusCell,
  TextCell,
} from "./index";
import { CurrencyEditor } from "./editors";

vi.mock("next/image", () => ({
  default: (props: Record<string, unknown>) => {
    const { src, alt } = props as { src: string; alt: string };
    // eslint-disable-next-line @next/next/no-img-element -- jsdom passthrough stub for next/image
    return <img src={src} alt={alt} />;
  },
}));

const STACK_NAMES = [
  "Person One",
  "Person Two",
  "Person Three",
  "Person Four",
  "Person Five",
  "Person Six",
];

/** n members with ids u1…un and distinct full names, for People stack tests. */
function stackMembers(n: number) {
  return STACK_NAMES.slice(0, n).map((fullName, i) => ({
    userId: `u${i + 1}`,
    fullName,
    email: null,
    avatarUrl: null,
  }));
}

const upsertCellMock = vi.fn();
const renameItemMock = vi.fn();
vi.mock("@/lib/boards/actions", () => ({
  upsertCell: (...a: unknown[]) => upsertCellMock(...a),
  clearCell: vi.fn().mockResolvedValue({ ok: true, data: undefined }),
  renameItem: (...a: unknown[]) => renameItemMock(...a),
  createItem: vi.fn().mockResolvedValue({
    ok: true,
    data: {
      item: {
        id: "x",
        board_id: "b1",
        group_id: "g1",
        org_id: "o1",
        name: "New Item",
        position: 1,
        parent_id: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    },
  }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

// jsdom has no layout, so the real virtualizer measures a 0px scroll element
// and renders no rows. Stub it to render every row at a stable offset.
vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getVirtualItems: () =>
      Array.from({ length: count }, (_, index) => ({
        index,
        key: index,
        start: index * 40,
        size: 40,
      })),
    getTotalSize: () => count * 40,
  }),
}));

import { BoardTable } from "@/components/boards/BoardTable";
import type { BoardPayload } from "@/lib/boards/queries";

const statusSettings = {
  options: [{ id: "o1", label: "Done", color: "#00c875" }],
};

describe("cell renderers (read-only, 2a)", () => {
  it("TextCell shows the text value", () => {
    render(<TextCell value={{ text: "Hello" }} settings={{}} />);
    expect(screen.getByText("Hello")).toBeInTheDocument();
  });

  it("TextCell renders an empty cell when value is null", () => {
    const { container } = render(<TextCell value={null} settings={{}} />);
    expect(container.textContent).toBe("");
  });

  it("TextCell strips markdown syntax from the collapsed view", () => {
    render(<TextCell value={{ text: "**Q3 goals**" }} settings={{}} />);
    expect(screen.getByText("Q3 goals")).toBeInTheDocument();
    expect(screen.queryByText(/\*\*/)).not.toBeInTheDocument();
  });

  it("TextCell flattens a multi-line value to one line", () => {
    const { container } = render(
      <TextCell
        value={{ text: "**Q3 goals**\n- ship billing" }}
        settings={{}}
      />,
    );
    expect(container.textContent).toBe("Q3 goals ship billing");
  });

  it("TextCell exposes the full stripped text as a title for hover", () => {
    const { container } = render(
      <TextCell value={{ text: "- a\n- b" }} settings={{}} />,
    );
    expect(container.querySelector("span")).toHaveAttribute("title", "a b");
  });

  it("TextCell has no title attribute when value is null", () => {
    const { container } = render(<TextCell value={null} settings={{}} />);
    expect(container.querySelector("span")).not.toHaveAttribute("title");
  });

  it("StatusCell shows the matching option label", () => {
    render(<StatusCell value={{ optionId: "o1" }} settings={statusSettings} />);
    expect(screen.getByText("Done")).toBeInTheDocument();
  });

  it("StatusCell renders a soft pill with contrast-aware per-theme text vars", () => {
    // Use a very dark option color so the light/dark text colors must diverge.
    render(
      <StatusCell
        value={{ optionId: "o1" }}
        settings={{
          options: [{ id: "o1", label: "Blocked", color: "#1e3a8a" }],
        }}
      />,
    );
    const pill = screen.getByText("Blocked");
    // Translucent fill (soft look), and distinct light/dark text derived for AA.
    expect(pill.className).toContain("bg-[color-mix(in_oklab,var(--pill)_15%");
    const light = pill.style.getPropertyValue("--pill-fg-light");
    const dark = pill.style.getPropertyValue("--pill-fg-dark");
    expect(light).not.toBe("");
    expect(dark).not.toBe("");
    expect(light).not.toBe(dark);
  });

  it("StatusCell shows nothing for a null optionId", () => {
    const { container } = render(
      <StatusCell value={{ optionId: null }} settings={statusSettings} />,
    );
    expect(container.textContent).toBe("");
  });

  it("DropdownCell shows all selected option labels", () => {
    render(
      <DropdownCell value={{ optionIds: ["o1"] }} settings={statusSettings} />,
    );
    expect(screen.getByText("Done")).toBeInTheDocument();
  });

  it("PeopleCell pins the avatar to the start and keeps the full name on hover when truncated", () => {
    const name = "Alexandria Williamson-Bartholomew Montgomery";
    render(
      <PeopleCell
        value={{ userIds: ["u1"] }}
        settings={{}}
        members={[
          {
            userId: "u1",
            fullName: name,
            email: null,
            avatarUrl: null,
          },
        ]}
      />,
    );
    expect(screen.getByText(name)).toHaveClass("truncate");
    expect(screen.getByTitle(name)).toHaveClass("me-auto");
  });

  it("PeopleCell prints a neutral Member for an assignee outside the roster", () => {
    // A guest's roster holds only the people they share access with, and an
    // item can be assigned to anyone: no name, no email, no avatar image.
    const { container } = render(
      <PeopleCell
        value={{ userIds: ["hidden"] }}
        settings={{}}
        members={[
          {
            userId: "u1",
            fullName: "Ada Lovelace",
            email: "ada@x.com",
            avatarUrl: "https://x.test/ada.png",
          },
        ]}
      />,
    );
    expect(screen.getByText("Member")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/Ada|ada@x\.com|Unknown/);
    expect(container.querySelector("img")).toBeNull();
  });

  it("PeopleCell stacks avatars without names for two assignees", () => {
    const { container } = render(
      <PeopleCell
        value={{ userIds: ["u1", "u2"] }}
        settings={{}}
        members={[
          {
            userId: "u1",
            fullName: "Ada Lovelace",
            email: null,
            avatarUrl: null,
          },
          {
            userId: "u2",
            fullName: null,
            email: "grace@hopper.dev",
            avatarUrl: null,
          },
        ]}
      />,
    );
    expect(container.textContent).not.toContain("Ada Lovelace");
    expect(container.textContent).not.toContain("grace@hopper.dev");
    expect(
      container.querySelectorAll('[data-slot="member-avatar"]'),
    ).toHaveLength(2);
    const stack = screen.getByLabelText(
      "2 assigned: Ada Lovelace, grace@hopper.dev",
    );
    expect(stack).toHaveClass("me-auto");
    expect(stack).toHaveAttribute("title", "Ada Lovelace, grace@hopper.dev");
  });

  it("PeopleCell shows all four avatars and no overflow disc for four assignees", () => {
    const { container } = render(
      <PeopleCell
        value={{ userIds: ["u1", "u2", "u3", "u4"] }}
        settings={{}}
        members={stackMembers(4)}
      />,
    );
    expect(
      container.querySelectorAll('[data-slot="member-avatar"]'),
    ).toHaveLength(4);
    expect(container.textContent).not.toContain("+");
  });

  it("PeopleCell caps the stack at three avatars plus a +N disc", () => {
    const { container } = render(
      <PeopleCell
        value={{ userIds: ["u1", "u2", "u3", "u4", "u5", "u6"] }}
        settings={{}}
        members={stackMembers(6)}
      />,
    );
    expect(
      container.querySelectorAll('[data-slot="member-avatar"]'),
    ).toHaveLength(3);
    expect(screen.getByText("+3")).toBeInTheDocument();
    const stack = screen.getByLabelText(/^6 assigned: /);
    expect(stack.getAttribute("aria-label")).toContain("Person Six");
    expect(stack.getAttribute("title")).toContain("Person Six");
  });

  it("PeopleCell keeps the order of userIds in the stack label", () => {
    render(
      <PeopleCell
        value={{ userIds: ["u3", "u1", "u2"] }}
        settings={{}}
        members={stackMembers(3)}
      />,
    );
    expect(
      screen.getByLabelText("3 assigned: Person Three, Person One, Person Two"),
    ).toBeInTheDocument();
  });

  it("PeopleCell falls back to the count when no members are provided", () => {
    render(<PeopleCell value={{ userIds: ["u1", "u2"] }} settings={{}} />);
    expect(screen.getByText(/2 people/)).toBeInTheDocument();
  });

  it("PeopleCell renders a member's avatar image when they have one", () => {
    const { container } = render(
      <PeopleCell
        value={{ userIds: ["u1"] }}
        settings={{}}
        members={[
          {
            userId: "u1",
            fullName: "Ada Lovelace",
            email: null,
            avatarUrl: "https://cdn/ada.webp",
          },
        ]}
      />,
    );
    const img = container.querySelector("img");
    expect(img).toHaveAttribute("src", "https://cdn/ada.webp");
    expect(screen.getByText(/Ada Lovelace/)).toBeInTheDocument();
  });

  it("PeopleCell shows initials (no image) when a member has no avatar", () => {
    const { container } = render(
      <PeopleCell
        value={{ userIds: ["u1"] }}
        settings={{}}
        members={[
          {
            userId: "u1",
            fullName: "Ada Lovelace",
            email: null,
            avatarUrl: null,
          },
        ]}
      />,
    );
    expect(container.querySelector("img")).not.toBeInTheDocument();
    expect(screen.getByText(/Ada Lovelace/)).toBeInTheDocument();
    expect(screen.getByText("AL")).toBeInTheDocument();
  });

  it("DateCell shows the formatted date", () => {
    render(<DateCell value={{ date: "2020-06-15" }} settings={{}} />);
    expect(screen.getByText("Jun 15, 2020")).toBeInTheDocument();
  });

  it("DateCell leaves out the year when it is the current one", () => {
    const year = new Date().getUTCFullYear();
    render(<DateCell value={{ date: `${year}-06-15` }} settings={{}} />);
    expect(screen.getByText("Jun 15")).toBeInTheDocument();
  });

  it("DateCell tints an overdue date and labels it for AT", () => {
    render(<DateCell value={{ date: "2020-06-15" }} settings={{}} overdue />);
    // The date itself must be part of what is read out, not replaced by it.
    const el = screen.getByTitle("Overdue");
    expect(el).toHaveTextContent("Jun 15, 2020, overdue");
    expect(el).not.toHaveAttribute("aria-label");
    expect(el.className).toContain("text-status-red");
    expect(el.className).toContain("bg-status-red/15");
  });

  it("DateCell renders untinted without the overdue prop", () => {
    render(<DateCell value={{ date: "2020-06-15" }} settings={{}} />);
    expect(screen.queryByTitle("Overdue")).not.toBeInTheDocument();
    expect(screen.getByText(/2020/).className).not.toContain("text-status-red");
  });

  it("NumberCell shows the number with its unit", () => {
    render(<NumberCell value={{ n: 42 }} settings={{ unit: "$" }} />);
    expect(screen.getByText(/42/)).toBeInTheDocument();
  });

  it("renderers do not expose editing affordances in 2a", () => {
    render(<TextCell value={{ text: "x" }} settings={{}} />);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("CheckboxCell shows a checked state", () => {
    render(<CheckboxCell value={{ checked: true }} settings={{}} />);
    expect(screen.getByLabelText(/checked/)).toBeInTheDocument();
  });

  it("RatingCell shows the rating out of five", () => {
    render(<RatingCell value={{ rating: 3 }} settings={{}} />);
    expect(screen.getByLabelText("3 of 5")).toBeInTheDocument();
  });

  it("LinkCell renders an anchor with href and target=_blank", () => {
    render(
      <LinkCell
        value={{ url: "https://example.com", text: "Site" }}
        settings={{}}
      />,
    );
    const link = screen.getByRole("link", { name: "Site" });
    expect(link).toHaveAttribute("href", "https://example.com");
    expect(link).toHaveAttribute("target", "_blank");
  });

  it("EmailCell renders a mailto link", () => {
    render(<EmailCell value={{ email: "a@x.io" }} settings={{}} />);
    expect(screen.getByRole("link", { name: "a@x.io" })).toHaveAttribute(
      "href",
      "mailto:a@x.io",
    );
  });

  it("PercentCell renders a progressbar at the given percent and a label", () => {
    render(<PercentCell value={{ percent: 75 }} settings={{}} />);
    const bar = screen.getByRole("progressbar");
    expect(bar).toHaveAttribute("aria-valuenow", "75");
    expect(screen.getByText("75%")).toBeInTheDocument();
  });

  it("PercentCell renders an empty cell when value is null", () => {
    const { container } = render(<PercentCell value={null} settings={{}} />);
    expect(container.textContent).toBe("");
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("PhoneCell renders a tel link", () => {
    render(<PhoneCell value={{ phone: "+15551234" }} settings={{}} />);
    expect(screen.getByRole("link", { name: "+15551234" })).toHaveAttribute(
      "href",
      "tel:+15551234",
    );
  });
});

function tableWrapper(qc: QueryClient) {
  function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  }
  return Wrapper;
}

function statusPayload(): BoardPayload {
  return {
    board: { id: "b1", org_id: "o1", name: "B" } as never,
    groups: [
      { id: "g1", board_id: "b1", name: "Group 1", color: "#0073ea" } as never,
    ],
    columns: [
      {
        id: "c1",
        board_id: "b1",
        org_id: "o1",
        kind: "status",
        name: "Status",
        settings: {
          options: [
            { id: "o1", label: "Done", color: "#00c875" },
            { id: "o2", label: "Stuck", color: "#e2445c" },
          ],
        },
      } as never,
    ],
    items: [{ id: "i1", board_id: "b1", group_id: "g1", name: "One" } as never],
    // Seed an existing "Stuck" value so a successful optimistic write would
    // change the label to "Done" — making the rollback assertion meaningful.
    cellValues: [
      {
        item_id: "i1",
        column_id: "c1",
        org_id: "o1",
        board_id: "b1",
        value: { optionId: "o2" },
      } as never,
    ],
    views: [
      { id: "v1", board_id: "b1", kind: "table", name: "Main Table" } as never,
    ],
    dependencies: [],
    attachments: [],
    timeEntries: [],
    relationLinks: [],
    mirrorTargetCells: [],
    mirrorTargetColumns: [],
  };
}

describe("BoardTable inline edit (optimistic + rollback)", () => {
  beforeEach(() => upsertCellMock.mockReset());

  it("optimistically applies then rolls back a status edit when the action fails", async () => {
    // Defer the failure so the optimistic "Done" pill is observable before the
    // rollback fires — proving both the optimistic write and the rollback.
    let rejectAction: (res: { ok: false; error: string }) => void = () => {};
    upsertCellMock.mockReturnValue(
      new Promise((resolve) => {
        rejectAction = resolve;
      }),
    );
    const qc = new QueryClient();
    render(
      <BoardTable payload={statusPayload()} members={[]} selectedViewId="v1" />,
      {
        wrapper: tableWrapper(qc),
      },
    );

    // Resting state shows the seeded "Stuck" pill.
    expect(screen.getByText("Stuck")).toBeInTheDocument();

    // Open the Status cell editor, targeted by its stable accessible name
    // `${item.name} ${column.name}`.
    await userEvent.click(screen.getByRole("button", { name: "One Status" }));
    // Pick "Done" → optimistic write swaps the pill to "Done"…
    await userEvent.click(await screen.findByRole("option", { name: /done/i }));
    expect(await screen.findByText("Done")).toBeInTheDocument();

    // …then the action fails and the cache rolls back to the original "Stuck".
    rejectAction({ ok: false, error: "boom" });
    await waitFor(() => {
      expect(screen.queryByText("Done")).not.toBeInTheDocument();
      expect(screen.getByText("Stuck")).toBeInTheDocument();
    });
    // Explicit budget: renders a whole BoardTable behind React Query and drives
    // two real user interactions, so it costs seconds even passing. See the note
    // in settings/timezone-form.test.tsx — same wall-clock flake under load.
  }, 30_000);
});

describe("CurrencyCell", () => {
  const usd = new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: "USD",
  });
  it("renders the formatted amount", () => {
    render(
      <CurrencyCell
        value={{ amount: 1234.5 }}
        settings={{ currency: "USD" }}
      />,
    );
    expect(screen.getByText(usd.format(1234.5))).toBeInTheDocument();
  });
  it("renders blank when empty or malformed", () => {
    const { container } = render(
      <CurrencyCell value={null} settings={{ currency: "USD" }} />,
    );
    expect(container.textContent).toBe("");
  });
  it("falls back to USD when settings are malformed", () => {
    render(<CurrencyCell value={{ amount: 2 }} settings={{}} />);
    expect(screen.getByText(usd.format(2))).toBeInTheDocument();
  });
});

describe("CurrencyEditor", () => {
  it("commits the rounded amount on Enter", async () => {
    const onCommit = vi.fn();
    render(
      <CurrencyEditor
        value={null}
        settings={{ currency: "USD" }}
        onCommit={onCommit}
        onCancel={vi.fn()}
      />,
    );
    await userEvent.type(screen.getByLabelText("Amount"), "10.126{Enter}");
    expect(onCommit).toHaveBeenCalledWith({ amount: 10.13 });
  });
  it("clears on empty commit", async () => {
    const onClear = vi.fn();
    const { unmount } = render(
      <CurrencyEditor
        value={{ amount: 5 }}
        settings={{ currency: "USD" }}
        onCommit={vi.fn()}
        onCancel={vi.fn()}
        onClear={onClear}
      />,
    );
    await userEvent.clear(screen.getByLabelText("Amount"));
    await userEvent.keyboard("{Enter}");
    expect(onClear).toHaveBeenCalled();
    unmount();
  });
  it("shows the currency code prefix", () => {
    render(
      <CurrencyEditor
        value={null}
        settings={{ currency: "KWD" }}
        onCommit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.getByText("KWD")).toBeInTheDocument();
  });
});

describe("BoardTable Name column rename", () => {
  beforeEach(() => renameItemMock.mockReset());

  it("renames an item via the renameItem action on Enter", async () => {
    renameItemMock.mockResolvedValue({ ok: true, data: undefined });
    const qc = new QueryClient();
    render(
      <BoardTable payload={statusPayload()} members={[]} selectedViewId="v1" />,
      {
        wrapper: tableWrapper(qc),
      },
    );

    // The Name cell is click/Enter-to-edit, labelled `${item.name} name`.
    await userEvent.click(screen.getByRole("button", { name: "One name" }));
    const input = screen.getByRole("textbox", { name: /rename one/i });
    await userEvent.clear(input);
    await userEvent.type(input, "Renamed{Enter}");

    expect(renameItemMock).toHaveBeenCalledWith({
      itemId: "i1",
      name: "Renamed",
    });
  });
});

describe("PriorityCell", () => {
  it("renders a red Critical pill for a manual critical value", () => {
    render(
      <CellRenderer
        kind="priority"
        value={{ level: "critical" }}
        settings={{}}
        dependents={0}
      />,
    );
    const pill = screen.getByText("Critical");
    // Soft, so a board with many critical rows does not shout.
    expect(pill.closest("span")).toHaveClass("bg-status-red/15");
    expect(screen.queryByLabelText(/auto/i)).not.toBeInTheDocument();
  });
  it("renders the auto variant with count explanation at 2+ dependents", () => {
    render(
      <CellRenderer
        kind="priority"
        value={null}
        settings={{}}
        dependents={3}
      />,
    );
    const pill = screen.getByLabelText(
      "Critical (auto) — 3 items depend on this",
    );
    expect(pill).toHaveTextContent("Critical");
  });
  it("auto overrides an explicit normal", () => {
    render(
      <CellRenderer
        kind="priority"
        value={{ level: "normal" }}
        settings={{}}
        dependents={2}
      />,
    );
    expect(screen.getByText("Critical")).toBeInTheDocument();
  });
  it("renders explicit normal as quiet text", () => {
    render(
      <CellRenderer
        kind="priority"
        value={{ level: "normal" }}
        settings={{}}
        dependents={1}
      />,
    );
    const el = screen.getByText("Normal");
    expect(el).toHaveClass("text-muted-foreground");
  });
  it("renders blank when unset and below threshold", () => {
    const { container } = render(
      <CellRenderer
        kind="priority"
        value={null}
        settings={{}}
        dependents={1}
      />,
    );
    expect(container).not.toHaveTextContent("Critical");
    expect(container).not.toHaveTextContent("Normal");
  });
});

describe("cell renderers — Quiet Grid scale", () => {
  it("renders text values at the 13px table scale, not text-sm", () => {
    render(
      <CellRenderer
        kind="text"
        value={{ text: "Hello" }}
        settings={{}}
        members={[]}
      />,
    );
    const span = screen.getByText("Hello");
    expect(span.className).toContain("text-cell");
    expect(span.className).not.toMatch(/\btext-sm\b/);
  });
});
