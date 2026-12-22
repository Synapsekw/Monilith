import { getUser, getUserOrgs } from "@/lib/auth/session";
import { getWorkspaceNav } from "@/lib/folders/workspace-nav";
import { listVisibleWorkspaces } from "@/lib/org/visible-roster";
import { getActiveWorkspaceId } from "@/lib/workspaces/active";
import { resolveActiveOrg } from "@/lib/org/active";
import { SidebarNav } from "@/components/shell/sidebar-nav";
import type { ComponentProps } from "react";

type SidebarNavProps = ComponentProps<typeof SidebarNav>;

export async function getSidebarNavData(): Promise<
  Omit<SidebarNavProps, "forceExpanded">
> {
  const [user, orgs] = await Promise.all([getUser(), getUserOrgs()]);
  const userId = user?.id ?? "";
  const activeOrg = await resolveActiveOrg(); // cache-deduped with getUserOrgs above
  const orgId = activeOrg?.id ?? "";

  // Workspaces first: the active-workspace cookie is validated against this list
  // (and self-heals if it points at a workspace in a different org).
  const workspaces = await listVisibleWorkspaces(orgId);
  const activeWorkspaceId = await getActiveWorkspaceId(workspaces);

  const nav = await getWorkspaceNav(userId, orgId, activeWorkspaceId);
  return { orgs, activeOrgId: orgId, workspaces, activeWorkspaceId, ...nav };
}

/**
 * Streamed per-user sidebar nav data (desktop rail). Rendered behind a
 * <Suspense> boundary in the authenticated layout, so its awaits stream into
 * the static shell rather than blocking first paint.
 */
export async function SidebarNavData() {
  const data = await getSidebarNavData();
  return <SidebarNav {...data} />;
}
