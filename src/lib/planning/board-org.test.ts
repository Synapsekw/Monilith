import { describe, expect, it } from "vitest";
import { boardsRefusal } from "./board-org";

type Answer = {
  data: { id: string; org_id: string }[] | null;
  error: { message: string } | null;
};
const client = (answer: Answer) =>
  ({
    from: () => ({ select: () => ({ in: async () => answer }) }),
  }) as never;

describe("boardsRefusal", () => {
  const own = { id: "a", org_id: "acme" };

  it("accepts readable boards of the same organization, and no boards", async () => {
    const db = client({ data: [own], error: null });
    expect(await boardsRefusal(db, "acme", ["a", "a"])).toBeNull();
    expect(await boardsRefusal(db, "acme", [])).toBeNull();
  });

  it("refuses a board of another organization", async () => {
    const db = client({
      data: [own, { id: "g", org_id: "globex" }],
      error: null,
    });
    expect(await boardsRefusal(db, "acme", ["a", "g"])).toMatch(
      /another organization/,
    );
  });

  it("refuses a board the person cannot open, and a failed read", async () => {
    expect(
      await boardsRefusal(client({ data: [own], error: null }), "acme", [
        "a",
        "hidden",
      ]),
    ).toMatch(/cannot open/);
    expect(
      await boardsRefusal(
        client({ data: null, error: { message: "down" } }),
        "acme",
        ["a"],
      ),
    ).toBe("down");
  });
});
