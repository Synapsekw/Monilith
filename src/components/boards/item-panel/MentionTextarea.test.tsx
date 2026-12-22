import { useState } from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  MentionTextarea,
  type DraftMention,
} from "@/components/boards/item-panel/MentionTextarea";
import type { MentionTarget } from "@/lib/collaboration/mentions";

const targets: MentionTarget[] = [
  { kind: "user", userId: "u1", fullName: "Ada Lovelace" },
  { kind: "user", userId: "u2", fullName: "Alan Turing" },
];

describe("MentionTextarea", () => {
  it("suggests members on @query and records the chosen target", () => {
    const onChange = vi.fn();
    render(
      <MentionTextarea
        value=""
        mentions={[]}
        targets={targets}
        onChange={onChange}
      />,
    );
    const ta = screen.getByRole("textbox");
    fireEvent.change(ta, { target: { value: "hi @Al", selectionStart: 6 } });
    const option = screen.getByText("@Alan Turing");
    expect(screen.queryByText("@Ada Lovelace")).not.toBeInTheDocument();
    fireEvent.click(option);
    const [text, mentions] = onChange.mock.calls.at(-1)!;
    expect(text).toContain("@Alan Turing");
    expect(mentions).toMatchObject([
      { kind: "user", userId: "u2", label: "@Alan Turing" },
    ]);
  });

  it("completes a person mid-token on mount and emits a tagged target", async () => {
    const onChange = vi.fn();
    render(
      <MentionTextarea
        value="ping @Al"
        mentions={[]}
        targets={targets}
        onChange={onChange}
      />,
    );
    await userEvent.click(
      await screen.findByRole("option", { name: /alan turing/i }),
    );
    expect(onChange).toHaveBeenCalledWith("ping @Alan Turing ", [
      { kind: "user", userId: "u2", label: "@Alan Turing", start: 5 },
    ]);
  });

  it("keeps an already-recorded target and does not duplicate it", () => {
    const onChange = vi.fn();
    render(
      <MentionTextarea
        value="hi @Ada Lovelace and @Al"
        mentions={[
          { kind: "user", userId: "u1", start: 3, label: "@Ada Lovelace" },
        ]}
        targets={targets}
        onChange={onChange}
      />,
    );
    fireEvent.click(screen.getByText("@Alan Turing"));
    const [, mentions] = onChange.mock.calls.at(-1)!;
    expect(mentions).toMatchObject([
      { kind: "user", userId: "u1" },
      { kind: "user", userId: "u2" },
    ]);
  });
  it("suggests the author's own Mono as a Mono and records a mono target", () => {
    const onChange = vi.fn();
    render(
      <MentionTextarea
        value=""
        mentions={[]}
        targets={[
          ...targets,
          {
            kind: "mono",
            userId: "m1",
            name: "Nova",
            ownerName: "Ada Lovelace",
            color: "#7395ff",
          },
        ]}
        onChange={onChange}
      />,
    );
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "hi @No", selectionStart: 6 },
    });
    expect(screen.getByText("Agent")).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "Nova, Ada's Mono" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByText("Nova"));
    const [text, mentions] = onChange.mock.calls.at(-1)!;
    expect(text).toContain("@Nova ");
    expect(mentions).toMatchObject([
      { kind: "mono", userId: "m1", label: "@Nova" },
    ]);
  });
});

function Draft({
  people = targets,
  initial = "",
}: {
  people?: MentionTarget[];
  initial?: string;
}) {
  const [value, setValue] = useState(initial);
  const [mentions, setMentions] = useState<DraftMention[]>([]);
  return (
    <MentionTextarea
      value={value}
      mentions={mentions}
      targets={people}
      onChange={(v, m) => {
        setValue(v);
        setMentions(m);
      }}
    />
  );
}

describe("mention picker", () => {
  it("does not treat the rest of a sentence as a name after dismissing the picker", async () => {
    const user = userEvent.setup();
    render(<Draft />);
    const field = screen.getByRole("textbox");
    await user.type(field, "Email @nobody");
    await user.keyboard("{Escape} tomorrow");
    expect(screen.queryByRole("listbox")).toBeNull();
    await user.click(
      screen.getByRole("button", { name: /mention a board member/i }),
    );
    expect(field).toHaveValue("Email @nobody tomorrow @");
    expect(screen.getAllByRole("option")).toHaveLength(2);
  });

  it("offers the entire roster and wraps keyboard selection to the last member", async () => {
    const user = userEvent.setup();
    render(
      <Draft
        people={Array.from({ length: 12 }, (_, i) => ({
          kind: "user",
          userId: String(i),
          fullName: "Member " + i,
        }))}
      />,
    );
    const field = screen.getByRole("textbox", { name: /write an update/i });
    await user.type(field, "Hi @");
    const list = screen.getByRole("listbox", { name: /board members/i });
    expect(list).toHaveClass("overflow-y-auto");
    expect(screen.getAllByRole("option")).toHaveLength(12);
    expect(list.querySelectorAll('[data-slot="member-avatar"]')).toHaveLength(
      12,
    );
    await user.keyboard("{ArrowUp}");
    const last = screen.getByRole("option", { selected: true });
    expect(last).toHaveTextContent("Member 11");
    expect(field).toHaveAttribute("aria-activedescendant", last.id);
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("option", { selected: true })).toHaveTextContent(
      "Member 0",
    );
    await user.keyboard("{ArrowUp}{Enter}");
    expect(field).toHaveValue("Hi @Member 11 ");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(screen.getByText("@Member 11")).toHaveClass("bg-primary/15");
    await user.keyboard("thanks");
    expect(field).toHaveValue("Hi @Member 11 thanks");
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("filters multi-word names and full email addresses, and dismisses empty results with Escape", async () => {
    const user = userEvent.setup();
    render(
      <Draft
        people={[
          ...targets,
          {
            kind: "user",
            userId: "u3",
            fullName: null,
            email: "noah.kim@example.org",
          },
        ]}
      />,
    );
    const field = screen.getByRole("textbox");
    await user.type(field, "@ada lo");
    expect(screen.getByRole("option")).toHaveTextContent("Ada Lovelace");
    await user.clear(field);
    await user.type(field, "@nobody");
    expect(screen.getByRole("status")).toHaveTextContent(
      /no matching board members/i,
    );
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(field).toHaveValue("@nobody");
    await user.clear(field);
    await user.type(field, "@noah.kim@EXAMPLE.ORG");
    const row = screen.getByRole("option");
    expect(row).toHaveTextContent("@noah.kim");
    expect(row).toHaveTextContent("noah.kim@example.org");
    await user.pointer([
      { keys: "[TouchA>]", target: row },
      { keys: "[/TouchA]" },
    ]);
    expect(field).toHaveValue("@noah.kim ");
    expect(field).toHaveFocus();
  });

  it("inserts at the current selection, keeps the suffix and restores the caret after a click", async () => {
    const user = userEvent.setup();
    render(<Draft initial="Hello anyone, please check" />);
    const field = screen.getByRole<HTMLTextAreaElement>("textbox");
    field.setSelectionRange(6, 12);
    await user.click(
      screen.getByRole("button", { name: /mention a board member/i }),
    );
    expect(field).toHaveValue("Hello @, please check");
    await user.click(screen.getByRole("option", { name: /Alan Turing/ }));
    expect(field).toHaveValue("Hello @Alan Turing, please check");
    expect(field.selectionStart).toBe(18);
    expect(field).toHaveFocus();
    expect(screen.queryByRole("listbox")).toBeNull();
  });
});
