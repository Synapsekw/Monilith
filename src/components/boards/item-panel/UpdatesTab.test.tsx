import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { UpdatesTab } from "./UpdatesTab";
import { useCoarsePointer } from "@/lib/hooks/use-coarse-pointer";
import { TimeZoneProvider } from "@/lib/datetime/timezone-context";
import type { UpdatesCache } from "@/lib/collaboration/cache";

vi.mock("@/lib/hooks/use-coarse-pointer", () => ({
  useCoarsePointer: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(useCoarsePointer).mockReset();
});

const cache: UpdatesCache = {
  updates: [
    {
      id: "u1",
      org_id: "o1",
      board_id: "b1",
      item_id: "i1",
      author_id: "user-1",
      body: { text: "Shipped it", mentions: [] },
      body_text: "Shipped it",
      edited_at: null,
      created_at: "2026-06-21T15:45:00Z",
      updated_at: "2026-06-21T15:45:00Z",
    },
  ],
};

const members = [{ userId: "user-1", fullName: "Ada Lovelace" }];

const cacheWithMention: UpdatesCache = {
  updates: [
    {
      id: "u2",
      org_id: "o1",
      board_id: "b1",
      item_id: "i1",
      author_id: "user-1",
      body: { text: "Hey @Ada Lovelace ship it", mentions: [] },
      body_text: "Hey @Ada Lovelace ship it",
      edited_at: null,
      created_at: "2026-06-21T15:45:00Z",
      updated_at: "2026-06-21T15:45:00Z",
    },
  ],
};

describe("UpdatesTab", () => {
  it("submits tagged mention targets for a chosen person", () => {
    const onAdd = vi.fn();
    render(
      <TimeZoneProvider timeZone="UTC">
        <UpdatesTab
          itemId="item-1"
          cache={cache}
          members={members}
          onAdd={onAdd}
          onDelete={vi.fn()}
        />
      </TimeZoneProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: /write an update/i }));
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "hi @Ad", selectionStart: 6 },
    });
    fireEvent.click(screen.getByText("@Ada Lovelace"));
    fireEvent.click(screen.getByRole("button", { name: "Update" }));
    expect(onAdd).toHaveBeenCalledWith("hi @Ada Lovelace", [
      { kind: "user", userId: "user-1", label: "@Ada Lovelace" },
    ]);
  });

  it("drops a target whose label was edited back out of the body", () => {
    const onAdd = vi.fn();
    render(
      <TimeZoneProvider timeZone="UTC">
        <UpdatesTab
          itemId="item-1"
          cache={cache}
          members={members}
          onAdd={onAdd}
          onDelete={vi.fn()}
        />
      </TimeZoneProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: /write an update/i }));
    const ta = screen.getByRole("textbox");
    fireEvent.change(ta, { target: { value: "hi @Ad", selectionStart: 6 } });
    fireEvent.click(screen.getByText("@Ada Lovelace"));
    fireEvent.change(ta, {
      target: { value: "never mind", selectionStart: 10 },
    });
    fireEvent.click(screen.getByRole("button", { name: "Update" }));
    expect(onAdd).toHaveBeenCalledWith("never mind", []);
  });

  it("accents a known member's @mention in the update body without touching surrounding text", () => {
    render(
      <TimeZoneProvider timeZone="UTC">
        <UpdatesTab
          itemId="item-1"
          cache={cacheWithMention}
          members={members}
          onAdd={vi.fn()}
          onDelete={vi.fn()}
        />
      </TimeZoneProvider>,
    );
    const mention = screen.getByText("@Ada Lovelace");
    expect(mention.className).toContain("text-primary");

    const paragraph = mention.closest("p");
    expect(paragraph).not.toBeNull();
    // Exact original text is preserved — only the mention span is wrapped.
    expect(paragraph?.textContent).toBe("Hey @Ada Lovelace ship it");
    // "Hey" and "ship it" render as plain (unaccented) text.
    expect(paragraph?.querySelectorAll(".text-primary")).toHaveLength(1);
  });

  it("renders the author name and a formatted timestamp", () => {
    render(
      <TimeZoneProvider timeZone="UTC">
        <UpdatesTab
          itemId="item-1"
          cache={cache}
          members={members}
          onAdd={vi.fn()}
          onDelete={vi.fn()}
        />
      </TimeZoneProvider>,
    );
    expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();
    expect(screen.getByText(/2026/)).toBeInTheDocument();
    expect(screen.getByText(/Shipped it/)).toBeInTheDocument();
  });

  it("write-an-update cta is a real button primitive", () => {
    render(
      <TimeZoneProvider timeZone="UTC">
        <UpdatesTab
          itemId="item-1"
          cache={cache}
          members={members}
          onAdd={vi.fn()}
          onDelete={vi.fn()}
        />
      </TimeZoneProvider>,
    );
    const cta = screen.getByRole("button", { name: /write an update/i });
    expect(cta.getAttribute("data-slot")).toBe("button");
    expect(cta.className).toContain("focus-visible:ring");
  });

  it("empty state uses the standardized inline padding", () => {
    render(
      <TimeZoneProvider timeZone="UTC">
        <UpdatesTab
          itemId="item-1"
          cache={{ updates: [] }}
          members={members}
          onAdd={vi.fn()}
          onDelete={vi.fn()}
        />
      </TimeZoneProvider>,
    );
    expect(screen.getByText(/no updates yet/i).className).toContain("py-8");
  });

  it("shows an error state instead of the empty state when the fetch failed", () => {
    render(
      <TimeZoneProvider timeZone="UTC">
        <UpdatesTab
          itemId="item-1"
          cache={undefined}
          isError
          members={members}
          onAdd={vi.fn()}
          onDelete={vi.fn()}
        />
      </TimeZoneProvider>,
    );
    expect(screen.getByText(/couldn't load updates/i)).toBeInTheDocument();
    expect(screen.queryByText(/no updates yet/i)).not.toBeInTheDocument();
  });

  it("reveals the per-update delete always-on for a coarse pointer and fires onDelete", () => {
    vi.mocked(useCoarsePointer).mockReturnValue(true);
    const onDelete = vi.fn();
    render(
      <TimeZoneProvider timeZone="UTC">
        <UpdatesTab
          itemId="item-1"
          cache={cache}
          members={members}
          onAdd={vi.fn()}
          onDelete={onDelete}
        />
      </TimeZoneProvider>,
    );
    const del = screen.getByRole("button", { name: "Delete update" });
    const reveal = del.closest('[data-slot="reveal-on-hover"]') as HTMLElement;
    expect(reveal.className).toContain("opacity-100");
    expect(reveal.className).not.toContain("group-hover");
    expect(reveal.className).not.toContain("opacity-60");
    fireEvent.click(del);
    expect(onDelete).toHaveBeenCalledWith("u1");
  });

  it("hover-gates the per-update delete for a fine pointer", () => {
    vi.mocked(useCoarsePointer).mockReturnValue(false);
    render(
      <TimeZoneProvider timeZone="UTC">
        <UpdatesTab
          itemId="item-1"
          cache={cache}
          members={members}
          onAdd={vi.fn()}
          onDelete={vi.fn()}
        />
      </TimeZoneProvider>,
    );
    const reveal = screen
      .getByRole("button", { name: "Delete update" })
      .closest('[data-slot="reveal-on-hover"]') as HTMLElement;
    expect(reveal.className).toContain("opacity-0");
    expect(reveal.className).toContain("group-hover:opacity-100");
  });
  it("renders an update by a Mono with its face, Agent chip and owner", () => {
    const monoCache: UpdatesCache = {
      updates: [{ ...cache.updates[0]!, author_id: "m1" }],
    };
    render(
      <TimeZoneProvider timeZone="UTC">
        <UpdatesTab
          itemId="item-1"
          cache={monoCache}
          members={[
            ...members,
            {
              userId: "m1",
              fullName: "Nova",
              mono: {
                color: "#7395ff",
                ownerId: "u1",
                ownerName: "Ada Owner",
                directable: true,
              },
            },
          ]}
          onAdd={vi.fn()}
          onDelete={vi.fn()}
        />
      </TimeZoneProvider>,
    );
    expect(screen.getByText("Agent")).toBeInTheDocument();
    expect(screen.getByText("Ada's Mono")).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "Nova, Ada's Mono" }),
    ).toBeInTheDocument();
  });
});

describe("UpdatesTab view-only access", () => {
  // RLS: posting an update needs can_edit_board; deleting needs the author or
  // an editor. A viewer therefore reads the thread, and may still delete an
  // update they wrote back when they could edit.
  function renderTab(canEdit: boolean, currentUserId: string) {
    return render(
      <TimeZoneProvider timeZone="UTC">
        <UpdatesTab
          itemId="item-1"
          cache={cache}
          members={members}
          canEdit={canEdit}
          currentUserId={currentUserId}
          onAdd={vi.fn()}
          onDelete={vi.fn()}
        />
      </TimeZoneProvider>,
    );
  }

  it("gives a viewer the thread but no composer", () => {
    renderTab(false, "someone-else");
    expect(screen.getByText("Shipped it")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Write an update" }),
    ).toBeNull();
    expect(screen.queryByLabelText("Delete update")).toBeNull();
  });

  it("lets a viewer delete an update they authored", () => {
    renderTab(false, "user-1");
    expect(screen.getByLabelText("Delete update")).toBeInTheDocument();
  });

  it("keeps the composer and delete for an editor", () => {
    renderTab(true, "someone-else");
    expect(
      screen.getByRole("button", { name: "Write an update" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Delete update")).toBeInTheDocument();
  });
});

describe("UpdatesTab mentions", () => {
  const sams = [
    { userId: "one", fullName: "Sam Roy", email: "one@example.org" },
    { userId: "two", fullName: "Sam Roy", email: "two@example.org" },
  ];
  function compose() {
    const onAdd = vi.fn();
    render(
      <TimeZoneProvider timeZone="UTC">
        <UpdatesTab
          itemId="item-1"
          members={[
            ...sams,
            { userId: "old", fullName: "Former Member", mentionable: false },
          ]}
          cache={cache}
          onAdd={onAdd}
          onDelete={vi.fn()}
        />
      </TimeZoneProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Write an update" }));
    return { onAdd, field: screen.getByRole<HTMLTextAreaElement>("textbox") };
  }

  it("preserves the selected identity when one of two identical names is deleted", () => {
    const { field, onAdd } = compose();
    fireEvent.change(field, { target: { value: "@" } });
    expect(screen.getAllByRole("option")).toHaveLength(2);
    fireEvent.click(screen.getByRole("option", { name: /one@example.org/ }));
    fireEvent.change(field, { target: { value: "@Sam Roy @two@example.org" } });
    fireEvent.click(screen.getByRole("option", { name: /two@example.org/ }));
    expect(field).toHaveValue("@Sam Roy @Sam Roy ");
    fireEvent.change(field, {
      target: { value: "@Sam Roy ", selectionStart: 0, selectionEnd: 0 },
    });
    fireEvent.click(screen.getByRole("button", { name: "Update" }));
    expect(onAdd).toHaveBeenCalledWith("@Sam Roy", [
      { kind: "user", userId: "two", label: "@Sam Roy" },
    ]);
  });

  it("unlinks an edited name, even if a matching label remains in plain text", () => {
    const { field, onAdd } = compose();
    fireEvent.change(field, { target: { value: "@" } });
    fireEvent.click(screen.getByRole("option", { name: /one@example.org/ }));
    fireEvent.change(field, { target: { value: "@Sam Royal and @Sam Roy" } });
    fireEvent.click(screen.getByRole("button", { name: "Update" }));
    expect(onAdd).toHaveBeenCalledWith("@Sam Royal and @Sam Roy", []);
  });

  it("deduplicates repeated selections after shifting a mention in the draft", () => {
    const { field, onAdd } = compose();
    fireEvent.change(field, { target: { value: "@" } });
    fireEvent.click(screen.getByRole("option", { name: /one@example.org/ }));
    fireEvent.change(field, {
      target: { value: "Hi @Sam Roy ", selectionStart: 3, selectionEnd: 3 },
    });
    expect(screen.getByText("@Sam Roy")).toHaveClass("bg-primary/15");
    fireEvent.change(field, { target: { value: "Hi @Sam Roy @" } });
    fireEvent.click(screen.getByRole("option", { name: /one@example.org/ }));
    fireEvent.click(screen.getByRole("button", { name: "Update" }));
    expect(onAdd).toHaveBeenCalledWith("Hi @Sam Roy @Sam Roy", [
      { kind: "user", userId: "one", label: "@Sam Roy" },
    ]);
  });

  it("resolves a tagged profile's original shortcut or saved label without changing plain text", () => {
    const member = {
      userId: "noah",
      fullName: "Noah Kim",
      email: "noah.kim@example.org",
      mentionable: false,
    };
    const tag = { kind: "user", userId: "noah" };
    const text = "Thanks @noah.kim! mail@noah.kim @noah.kimball";
    const old = "From @Previous Name";
    const updates = [
      {
        ...cache.updates[0]!,
        id: "u1",
        body_text: text,
        body: { text, mentions: [tag] },
      },
      {
        ...cache.updates[0]!,
        id: "u2",
        body_text: old,
        body: { text: old, mentions: [{ ...tag, label: "@Previous Name" }] },
      },
      {
        ...cache.updates[0]!,
        id: "u3",
        body_text: "Hello @noah.kim",
        body: { text: "Hello @noah.kim", mentions: [] },
      },
    ];
    render(
      <TimeZoneProvider timeZone="UTC">
        <UpdatesTab
          itemId="item-1"
          members={[...members, member]}
          cache={{ updates }}
          onAdd={vi.fn()}
          onDelete={vi.fn()}
        />
      </TimeZoneProvider>,
    );
    expect(screen.getAllByText("@Noah Kim")).toHaveLength(2);
    const posts = screen.getAllByRole("listitem");
    expect(posts[0]).toHaveTextContent(
      "Thanks @Noah Kim! mail@noah.kim @noah.kimball",
    );
    expect(posts[1]).toHaveTextContent("From @Noah Kim");
    expect(posts[2]).toHaveTextContent("Hello @noah.kim");
    expect(updates[0].body_text).toBe(text);
  });

  it("never guesses which profile an ambiguous old label referred to", () => {
    const text = "@Sam Roy and @Sam Roy";
    const mentions = sams.map((m) => ({
      kind: "user",
      userId: m.userId,
      label: "@Sam Roy",
    }));
    const updates = [
      { ...cache.updates[0]!, body_text: text, body: { text, mentions } },
    ];
    render(
      <TimeZoneProvider timeZone="UTC">
        <UpdatesTab
          itemId="item-1"
          members={[
            { ...sams[0], fullName: "Sam Lewis" },
            { ...sams[1], fullName: "Sam Young" },
          ]}
          cache={{ updates }}
          onAdd={vi.fn()}
          onDelete={vi.fn()}
        />
      </TimeZoneProvider>,
    );
    expect(screen.getByRole("listitem")).toHaveTextContent(text);
  });

  it("scrolls to the requested update once it arrives, leaving neighboring posts untouched", () => {
    const scroll = vi.mocked(Element.prototype.scrollIntoView);
    scroll.mockClear();
    const row = cache.updates[0]!;
    const tab = (data: UpdatesCache) => (
      <TimeZoneProvider timeZone="UTC">
        <UpdatesTab
          itemId="item-1"
          targetUpdateId="u2"
          members={members}
          cache={data}
          onAdd={vi.fn()}
          onDelete={vi.fn()}
        />
      </TimeZoneProvider>
    );
    const { rerender } = render(tab(cache));
    expect(scroll).not.toHaveBeenCalled();
    const data = {
      updates: [row, { ...row, id: "u2", body_text: "Here it is" }],
    };
    rerender(tab(data));
    const target = screen.getByRole("listitem", { name: /linked update/i });
    expect(target).toHaveTextContent("Here it is");
    expect(target).toHaveClass("ring-primary");
    expect(scroll.mock.contexts).toEqual([target]);
    rerender(tab({ ...data }));
    expect(scroll).toHaveBeenCalledTimes(1);
  });
});
