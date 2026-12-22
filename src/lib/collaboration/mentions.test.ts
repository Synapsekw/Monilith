import { describe, it, expect } from "vitest";
import { postedMentions } from "@/lib/collaboration/mention-ranges";
import {
  activeMentionQuery,
  applyMention,
  keepOwnMonoMentions,
  mentionLabel,
  type MentionTarget,
} from "@/lib/collaboration/mentions";

describe("mentions", () => {
  it("does not reassign legacy @Someone text when the tagged person's own name is present or another identity is missing", () => {
    const target = { kind: "user" as const, userId: "ada", fullName: "Ada" };
    const tag = { kind: "user", userId: "ada" };
    const assertDisplay = (text: string, mentions: (typeof tag)[]) => {
      const spans = postedMentions(text, { mentions }, [target]);
      return spans.filter(
        (span) => span.label === "@Someone" && span.display === "@Ada",
      );
    };
    expect(assertDisplay("Ping @Someone", [tag])).toHaveLength(1);
    expect(assertDisplay("Ping @Someone and @Ada", [tag])).toHaveLength(0);
    expect(
      assertDisplay("Ping @Someone", [
        tag,
        { kind: "user", userId: "removed" },
      ]),
    ).toHaveLength(0);
  });
  it("detects an @query at the caret", () => {
    expect(activeMentionQuery("hello @ad", 9)).toEqual({
      query: "ad",
      start: 6,
    });
    expect(activeMentionQuery("hello world", 11)).toBeNull();
    expect(activeMentionQuery("a@b @c", 6)).toEqual({ query: "c", start: 4 });
  });
  it("keeps full names and email searches open but ignores ordinary addresses and newlines", () => {
    expect(activeMentionQuery("hi @Ada de La", 13)).toEqual({
      query: "Ada de La",
      start: 3,
    });
    expect(activeMentionQuery("hi @Ada ", 8)).toEqual({
      query: "Ada ",
      start: 3,
    });
    expect(activeMentionQuery("@ada@example.org", 16)).toEqual({
      query: "ada@example.org",
      start: 0,
    });
    expect(activeMentionQuery("ada@example.org", 15)).toBeNull();
    expect(activeMentionQuery("hi @ad\nlo", 9)).toBeNull();
    expect(activeMentionQuery("hi @ ad", 7)).toBeNull();
  });
  it("keeps the text after the caret and avoids doubling the separator", () => {
    const ada: MentionTarget = { kind: "user", userId: "u", fullName: "Ada" };
    expect(applyMention("Hi @Ad again", 6, ada)).toEqual({
      text: "Hi @Ada again",
      caret: 7,
    });
    expect(applyMention("Hi @ad@example.org!", 18, ada)).toEqual({
      text: "Hi @Ada!",
      caret: 7,
    });
  });
  it("uses the temporary email shortcut only until a profile name is set", () => {
    const target = {
      kind: "user" as const,
      userId: "u",
      fullName: "  ",
      email: " noah.kim@example.org ",
    };
    expect(mentionLabel(target)).toBe("@noah.kim");
    expect(mentionLabel({ ...target, fullName: " Noah Kim " })).toBe(
      "@Noah Kim",
    );
  });
  it("inserts a display name for a user target", () => {
    const r = applyMention("hi @ad", 6, {
      kind: "user",
      userId: "u1",
      fullName: "Ada Lovelace",
    });
    expect(r.text).toBe("hi @Ada Lovelace ");
    expect(r.caret).toBe(r.text.length);
  });

  it("distinguishes accounts even if both the profile name and email are missing", () => {
    const t: MentionTarget = {
      kind: "user",
      userId: "u1",
      fullName: "Mira Kovač",
    };
    expect(mentionLabel(t)).toBe("@Mira Kovač");
    expect(mentionLabel({ kind: "user", userId: "u2", fullName: null })).toBe(
      "@member-u2",
    );
  });

  it("labels a Mono mention with the Mono's name", () => {
    expect(
      mentionLabel({
        kind: "mono",
        userId: "m1",
        name: "Nova",
        ownerName: "Ada",
        color: "#7395ff",
      }),
    ).toBe("@Nova");
  });

  it("keeps only Mono mentions of the author's own Mono", () => {
    expect(
      keepOwnMonoMentions(
        [
          { kind: "user", userId: "u2" },
          { kind: "mono", userId: "m1" },
          { kind: "mono", userId: "m2" },
        ],
        ["m1"],
      ),
    ).toEqual([
      { kind: "user", userId: "u2" },
      { kind: "mono", userId: "m1" },
    ]);
  });
});
