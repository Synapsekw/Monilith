import "server-only";
import { cache } from "react";
import {
  listMyBoardsCached,
  listSharedBoardsCached,
} from "@/lib/boards/queries-cached";
import { getFolderAccessForUserCached } from "./access-cached";
import { filterFolderNav } from "./nav-filter";
import { listFoldersCached } from "./queries-cached";

/**
 * The sidebar, palette and dashboard picker share one projection per request.
 * Keep the underlying caches independently tagged: revoking a single board
 * can hide its parent without a folder or placement changing.
 */
export const getWorkspaceNav = cache(
  async (userId: string, orgId: string, workspaceId: string) => {
    const [boards, sharedBoards, data, access] = await Promise.all([
      workspaceId ? listMyBoardsCached(userId, workspaceId) : [],
      workspaceId ? listSharedBoardsCached(userId, workspaceId) : [],
      workspaceId
        ? listFoldersCached(orgId, workspaceId)
        : { folders: [], placements: [] },
      getFolderAccessForUserCached(userId, orgId),
    ]);
    // A missing or failed active membership read cannot authorize cached rows.
    if (!access.role || !userId) {
      return {
        boards: [],
        sharedBoards: [],
        folders: undefined,
        placements: undefined,
        isGuest: true,
      };
    }
    const nav =
      data &&
      filterFolderNav(data, {
        userId,
        role: access.role,
        memberFolderIds: new Set(access.folderIds),
        readableBoardIds: new Set(
          [...boards, ...sharedBoards].map((b) => b.id),
        ),
      });

    // Undefined means unknown. Preserve saved collapse state on a read failure.
    return {
      boards,
      sharedBoards,
      folders: nav?.folders,
      placements: nav?.placements,
      isGuest: access.isGuest,
    };
  },
);
