import { getUser } from "@/lib/auth/session";
import { getActiveOrgId } from "@/lib/org/active";
import { getWorkspaceNav } from "@/lib/folders/workspace-nav";
import { listVisibleWorkspaces } from "@/lib/org/visible-roster";
import { getActiveWorkspaceId } from "@/lib/workspaces/active";
import { CommandPalette } from "@/components/command-palette";

/**
 * Streamed data for the ⌘K command palette (board/folder/workspace
 * navigation + create targets). Behind its own <Suspense fallback={null}> — the
 * palette is hidden until invoked, so a null fallback is correct. Identity is
 * read OUTSIDE any cache, then passed into the `use cache` reads (Phase 9.3).
 */
export async function CommandPaletteData() {
  const [user, orgId] = await Promise.all([getUser(), getActiveOrgId()]);
  const userId = user?.id ?? "";
  // Narrowed for a guest: only workspaces holding something shared with them.
  const workspaces = await listVisibleWorkspaces(orgId);
  const workspaceId = await getActiveWorkspaceId(workspaces);
  const nav = await getWorkspaceNav(userId, orgId, workspaceId);

  return (
    <CommandPalette
      boards={[...nav.boards, ...nav.sharedBoards].map(({ id, name }) => ({
        id,
        name,
      }))}
      folders={(nav.folders ?? []).map(({ id, name }) => ({ id, name }))}
      workspaces={workspaces}
      isGuest={nav.isGuest}
    />
  );
}
