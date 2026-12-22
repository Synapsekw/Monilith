import { getUserOrgs, requireUser } from "@/lib/auth/session";
import { getActiveOrgId } from "@/lib/org/active";
import { isActiveOrgGuest } from "@/lib/org/guest";
import { GuestUnavailable } from "@/components/shell/guest-unavailable";
import {
  getAdminOrgIds,
  getGoalLinks,
  getGoalOwners,
  getGoalsTree,
  goalsToday,
  listReadableBoardsCached,
} from "@/lib/goals/queries";
import { GoalsView } from "@/components/goals/GoalsView";

export default async function GoalsIndex() {
  // Identity read OUTSIDE the cache scope (9.3 rule) — the user id keys the
  // cached readable-boards entry.
  const user = await requireUser();
  // Org-wide planning is not offered to guests (the sidebar hides the link);
  // reached by URL, say so instead of rendering an empty page whose create
  // buttons the database refuses. Same cached role read as the shell.
  if (await isActiveOrgGuest(user.id))
    return <GuestUnavailable title="Goals" />;
  const [tree, ownerMap, boards, linkMap, orgs, activeOrgId, adminOrgIds] =
    await Promise.all([
      getGoalsTree(),
      getGoalOwners(),
      listReadableBoardsCached(user.id),
      getGoalLinks(),
      // Both already read by the shell in this request (React cache).
      getUserOrgs(),
      getActiveOrgId(),
      getAdminOrgIds(user.id),
    ]);

  return (
    <GoalsView
      tree={tree}
      members={[...ownerMap.values()]}
      boards={boards.map((b) => ({ id: b.id, name: b.name, orgId: b.orgId }))}
      links={Object.fromEntries(linkMap)}
      today={goalsToday()}
      currentUserId={user.id}
      activeOrgId={activeOrgId}
      adminOrgIds={adminOrgIds}
      orgNames={Object.fromEntries(orgs.map((o) => [o.id, o.name]))}
    />
  );
}
