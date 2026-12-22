import type { Enums } from "@/types/database.types";
import type { FolderNavData, FolderSummary } from "./types";

/** Server-only fields in the workspace cache, removed before sending the nav. */
export type WorkspaceFolders = {
  folders: (FolderSummary & { createdBy: string | null })[];
  placements: FolderNavData["placements"];
};

/**
 * Mirror can_see_folder for the service-client cache. A readable board makes
 * its parent visible, never its siblings. An explicit share or management
 * right keeps even an empty folder visible.
 */
export function filterFolderNav(
  data: WorkspaceFolders,
  opts: {
    userId: string;
    role: Enums<"org_role"> | null;
    memberFolderIds: ReadonlySet<string>;
    readableBoardIds: ReadonlySet<string>;
  },
): FolderNavData {
  const { userId, role, memberFolderIds, readableBoardIds } = opts;
  if (!role || !userId) return { folders: [], placements: [] };

  const parents = new Set<string>();
  for (const p of data.placements) {
    if (readableBoardIds.has(p.boardId)) parents.add(p.folderId);
  }

  const folders: FolderSummary[] = [];
  for (const { createdBy, ...folder } of data.folders) {
    if (
      role === "owner" ||
      role === "admin" ||
      (role !== "guest" && createdBy === userId) ||
      memberFolderIds.has(folder.id)
    ) {
      folders.push(folder);
    } else if (parents.has(folder.id)) {
      folders.push({ ...folder, contextOnly: true });
    }
  }
  const visible = new Set(folders.map((f) => f.id));
  return {
    folders,
    placements: data.placements.filter(
      (p) => visible.has(p.folderId) && readableBoardIds.has(p.boardId),
    ),
  };
}
