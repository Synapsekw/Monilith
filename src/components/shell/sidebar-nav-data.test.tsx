import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/boards",
  useParams: () => ({}),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/workspaces/actions", () => ({
  createWorkspace: vi.fn(),
  renameWorkspace: vi.fn(),
  deleteWorkspace: vi.fn(),
}));
// Identity reads (cookie-bound, uncached) are mocked to a user + two orgs.
vi.mock("@/lib/auth/session", () => ({
  getUser: vi.fn(async () => ({ id: "u1" })),
  getUserOrgs: vi.fn(async () => [
    { id: "org1", name: "Acme" },
    { id: "org2", name: "Globex" },
  ]),
}));
// Active-org resolution reads a cookie (uncached, request-scoped); mocked here
// since the RSC render happens outside a request context. Resolves to org2.
vi.mock("@/lib/org/active", () => ({
  resolveActiveOrg: vi.fn(async () => ({ id: "org2", name: "Globex" })),
}));
// Cached shell reads (Phase 9.3) — the component now consumes these.
vi.mock("@/lib/boards/queries-cached", () => ({
  listMyBoardsCached: vi.fn(async () => [
    {
      id: "b1",
      name: "Sprint backlog",
      workspace_id: "w1",
      position: 0,
      shared_out: false,
    },
  ]),
  listSharedBoardsCached: vi.fn(async () => []),
}));
// Shared workspace folders — the same cached-read shape as the boards reads
// above, so the folder layer is exercised through the real shell loader.
vi.mock("@/lib/folders/queries-cached", () => ({
  listFoldersCached: vi.fn(async () => ({
    folders: [
      {
        id: "f1",
        name: "Client work",
        createdBy: "other",
        workspaceId: "w1",
        orgId: "org2",
        position: 0,
      },
    ],
    placements: [{ boardId: "b1", folderId: "f1", position: 0 }],
  })),
}));
vi.mock("@/lib/folders/access-cached", () => ({
  getFolderAccessForUserCached: vi.fn(async () => ({
    role: "member",
    isGuest: false,
    folderIds: [],
  })),
}));
vi.mock("@/lib/org/visible-roster", () => ({
  listVisibleWorkspaces: vi.fn(async () => [{ id: "w1", name: "Eng" }]),
}));
// Active-workspace resolution reads a cookie (uncached, request-scoped); mocked
// here since the RSC render in this test happens outside a request context.
vi.mock("@/lib/workspaces/active", () => ({
  getActiveWorkspaceId: vi.fn(async () => "w1"),
}));

import {
  listMyBoardsCached,
  listSharedBoardsCached,
} from "@/lib/boards/queries-cached";
import { getActiveWorkspaceId } from "@/lib/workspaces/active";
import { listFoldersCached } from "@/lib/folders/queries-cached";
import { getFolderAccessForUserCached } from "@/lib/folders/access-cached";
import { useUIStore } from "@/stores/ui";

beforeEach(() => {
  Element.prototype.scrollIntoView ??= () => {};
  vi.mocked(listFoldersCached).mockClear();
  useUIStore.setState({ collapsedSections: {} });
});

describe("SidebarNavData", () => {
  // Rendering the full async RSC tree takes ~2-5s and breaches the default
  // 5s cap when the suite runs fully parallel; the generous cap only guards
  // against a hang, not slowness.
  it(
    "renders boards, folders and workspaces from the cached reads",
    { timeout: 20_000 },
    async () => {
      const { SidebarNavData } = await import("./sidebar-nav-data");
      render(await SidebarNavData());
      expect(screen.getByText("Sprint backlog")).toBeInTheDocument();
      // Folders are threaded through the loader into the Boards nav, and the
      // folder read is keyed by (org, active workspace) — not by user.
      expect(screen.getByText("Client work")).toBeInTheDocument();
      expect(listFoldersCached).toHaveBeenCalledWith("org2", "w1");
      expect(screen.getByText("Eng")).toBeInTheDocument();
    },
  );

  it("returns the org list and the resolved active org id", async () => {
    const { getSidebarNavData } = await import("./sidebar-nav-data");
    const data = await getSidebarNavData();
    expect(data.orgs).toEqual([
      { id: "org1", name: "Acme" },
      { id: "org2", name: "Globex" },
    ]);
    expect(data.activeOrgId).toBe("org2");
  });

  it("does not import other workspaces' boards when the org has no visible workspace", async () => {
    vi.mocked(getActiveWorkspaceId).mockResolvedValueOnce("");
    const { getSidebarNavData } = await import("./sidebar-nav-data");
    const data = await getSidebarNavData();
    expect(data.boards).toEqual([]);
    expect(data.sharedBoards).toEqual([]);
    expect(data.folders).toEqual([]);
  });

  it("gives a new member no folders until something is shared", async () => {
    vi.mocked(listMyBoardsCached).mockResolvedValueOnce([]);
    const { getSidebarNavData } = await import("./sidebar-nav-data");
    const data = await getSidebarNavData();
    expect(data.isGuest).toBe(false);
    expect(data.folders).toEqual([]);
    expect(data.placements).toEqual([]);
  });

  it("shows the parent of a guest's directly shared board", async () => {
    vi.mocked(listMyBoardsCached).mockResolvedValueOnce([]);
    vi.mocked(listSharedBoardsCached).mockResolvedValueOnce([
      {
        id: "b1",
        name: "Plan",
        via: "direct",
        access_level: "viewer",
        owner_name: null,
        position: 0,
      },
    ]);
    vi.mocked(getFolderAccessForUserCached).mockResolvedValueOnce({
      role: "guest",
      isGuest: true,
      folderIds: [],
    });
    const { getSidebarNavData } = await import("./sidebar-nav-data");
    const data = await getSidebarNavData();
    expect(data.isGuest).toBe(true);
    expect(data.folders?.map((f) => f.id)).toEqual(["f1"]);
    expect(data.placements?.map((p) => p.boardId)).toEqual(["b1"]);
    expect(listSharedBoardsCached).toHaveBeenCalledWith("u1", "w1");
  });

  it("keeps a member's folders and exposes isGuest false", async () => {
    const { getSidebarNavData } = await import("./sidebar-nav-data");
    const data = await getSidebarNavData();
    expect(data.isGuest).toBe(false);
    expect(data.folders?.map((f) => f.id)).toEqual(["f1"]);
    expect(data.placements?.map((p) => p.boardId)).toEqual(["b1"]);
    expect(getFolderAccessForUserCached).toHaveBeenCalledWith("u1", "org2");
  });

  it("drops the placement of a board the caller cannot read", async () => {
    vi.mocked(listFoldersCached).mockResolvedValueOnce({
      folders: [
        {
          id: "f1",
          name: "Client work",
          createdBy: "other",
          workspaceId: "w1",
          orgId: "org2",
          position: 0,
        },
      ],
      placements: [
        { boardId: "b1", folderId: "f1", position: 0 },
        { boardId: "not-mine", folderId: "f1", position: 1 },
      ],
    });
    const { getSidebarNavData } = await import("./sidebar-nav-data");
    const data = await getSidebarNavData();
    expect(data.placements?.map((p) => p.boardId)).toEqual(["b1"]);
  });

  it("omits the folder props entirely when the folders read fails", async () => {
    // `undefined`, not `[]`. The prop is how the client learns whether folder
    // data is KNOWN; an empty array would say "this workspace has none".
    vi.mocked(listFoldersCached).mockResolvedValueOnce(null);

    const { getSidebarNavData } = await import("./sidebar-nav-data");
    const data = await getSidebarNavData();

    expect(data.folders).toBeUndefined();
    expect(data.placements).toBeUndefined();
  });

  it(
    "leaves persisted folder-collapse keys intact when the folders read fails",
    { timeout: 20_000 },
    async () => {
      // The end-to-end shape of the bug: one Supabase blip on the nav read used
      // to reach `BoardsNav`'s prune effect as an empty keep-set, which deleted
      // every `folder:*` key and persisted the deletion. The sidebar degrading
      // to a flat list for one render is by design; losing the user's collapse
      // state permanently is not.
      useUIStore.setState({
        collapsedSections: { "folder:f1": true, planning: true },
      });
      vi.mocked(listFoldersCached).mockResolvedValueOnce(null);

      const { SidebarNavData } = await import("./sidebar-nav-data");
      render(await SidebarNavData());

      expect(useUIStore.getState().collapsedSections).toEqual({
        "folder:f1": true,
        planning: true,
      });
    },
  );
});
