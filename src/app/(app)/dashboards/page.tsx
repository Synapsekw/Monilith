import { PageHeader } from "@/components/ui/page-header";
import { FolderGallery } from "@/components/folders/FolderGallery";
import { UnfiledDashboards } from "@/components/folders/UnfiledDashboards";
import { requireUser } from "@/lib/auth/session";
import { getActiveOrgId } from "@/lib/org/active";
import { listVisibleWorkspaces } from "@/lib/org/visible-roster";
import { getActiveWorkspaceId } from "@/lib/workspaces/active";
import { createClient } from "@/lib/supabase/server";
import { resolveFolderGallery } from "@/lib/folders/resolve";
import { listUnfiledDashboards } from "@/lib/folders/queries";
import { getWorkspaceNav } from "@/lib/folders/workspace-nav";
import { EmptyState } from "@/components/ui/empty-state";
import { PAGE_CLASS } from "@/components/ui/page-shell";

/** The folder gallery (spec §4): one folder_gallery RPC + one bounded unfiled read + the warm cached folder list. */
export default async function DashboardsIndex() {
  const user = await requireUser();
  const orgId = await getActiveOrgId();
  const workspaceId = await getActiveWorkspaceId(
    await listVisibleWorkspaces(orgId),
  );
  if (!workspaceId)
    return (
      <EmptyState className="m-6">
        Create a workspace to see folders.
      </EmptyState>
    );
  const supabase = await createClient();
  const [gallery, unfiled, nav] = await Promise.all([
    resolveFolderGallery(supabase, workspaceId),
    listUnfiledDashboards(supabase, workspaceId),
    getWorkspaceNav(user.id, orgId, workspaceId),
  ]);
  return (
    <div className={PAGE_CLASS}>
      <PageHeader
        kicker="Workspace"
        title="Folders"
        description="Every folder is a project with its own command center."
      />
      {gallery.ok ? (
        <FolderGallery
          rows={gallery.rows}
          workspaceId={workspaceId}
          capped={gallery.capped === true}
        />
      ) : (
        <EmptyState>Couldn&apos;t load folders. {gallery.error}</EmptyState>
      )}
      <UnfiledDashboards
        workspaceId={workspaceId}
        dashboards={unfiled}
        folders={(nav.folders ?? [])
          .filter((f) => !f.contextOnly)
          .map(({ id, name }) => ({ id, name }))}
      />
    </div>
  );
}
