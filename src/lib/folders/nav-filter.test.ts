import { describe, expect, it } from "vitest";
import { filterFolderNav } from "./nav-filter";

const data = {
  folders: ["a", "b", "empty", "mine"].map((id, position) => ({
    id,
    name: id,
    workspaceId: "w",
    orgId: "o",
    position,
    createdBy: id === "mine" ? "me" : "other",
  })),
  placements: [
    { boardId: "b1", folderId: "a", position: 0 },
    { boardId: "b2", folderId: "a", position: 1 },
    { boardId: "b3", folderId: "b", position: 0 },
    { boardId: "stale", folderId: "missing", position: 0 },
  ],
};

const member = {
  userId: "new",
  role: "member" as const,
  memberFolderIds: new Set<string>(),
  readableBoardIds: new Set<string>(),
};

describe("filterFolderNav", () => {
  it.each(["member", "guest"] as const)(
    "shows no folders on joining as a %s",
    (role) => {
      expect(filterFolderNav(data, { ...member, role })).toEqual({
        folders: [],
        placements: [],
      });
    },
  );

  it.each(["member", "guest"] as const)(
    "keeps only a directly shared board and its parent for a %s",
    (role) => {
      const nav = filterFolderNav(data, {
        ...member,
        role,
        readableBoardIds: new Set(["b1", "stale"]),
      });
      expect(nav.folders.map((f) => f.id)).toEqual(["a"]);
      expect(nav.folders[0]).toMatchObject({ contextOnly: true });
      expect(nav.folders[0]).not.toHaveProperty("createdBy");
      expect(nav.placements).toEqual([data.placements[0]]);
    },
  );

  it("keeps explicit shares even when empty and deduplicates overlapping grants", () => {
    const nav = filterFolderNav(data, {
      ...member,
      memberFolderIds: new Set(["a", "empty"]),
      readableBoardIds: new Set(["b1", "b2", "b3"]),
    });
    expect(nav.folders.map((f) => f.id)).toEqual(["a", "b", "empty"]);
    expect(nav.folders[0].contextOnly).toBeFalsy();
    expect(nav.placements.map((p) => p.boardId)).toEqual(["b1", "b2", "b3"]);
  });

  it("keeps a creator's empty folder and drops a parent when its last readable board goes away", () => {
    const opts = { ...member, userId: "me" };
    expect(
      filterFolderNav(data, {
        ...opts,
        readableBoardIds: new Set(["b2"]),
      }).folders.map((f) => f.id),
    ).toEqual(["a", "mine"]);
    expect(filterFolderNav(data, opts).folders.map((f) => f.id)).toEqual([
      "mine",
    ]);
  });

  it.each(["owner", "admin"] as const)(
    "keeps folder management for an %s without exposing board ids",
    (role) => {
      const nav = filterFolderNav(data, { ...member, role });
      expect(nav.folders).toHaveLength(4);
      expect(nav.placements).toEqual([]);
    },
  );

  it("fails closed for a missing membership even with stale grants", () => {
    expect(
      filterFolderNav(data, {
        ...member,
        userId: "me",
        role: null,
        memberFolderIds: new Set(["b"]),
        readableBoardIds: new Set(["b1"]),
      }),
    ).toEqual({ folders: [], placements: [] });
  });
});
