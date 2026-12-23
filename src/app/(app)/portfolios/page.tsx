import { getUserOrgs, requireUser } from "@/lib/auth/session";
import { getActiveOrgId } from "@/lib/org/active";
import { isActiveOrgGuest } from "@/lib/org/guest";
import { GuestUnavailable } from "@/components/shell/guest-unavailable";
import { goalsToday } from "@/lib/goals/queries";
import { getPortfolioIndex } from "@/lib/portfolios/queries";
import { listReadableBoardsCached } from "@/lib/portfolios/queries-cached";
import { PortfoliosView } from "@/components/portfolios/PortfoliosView";

export default async function PortfoliosIndex() {
  const user = await requireUser();
  // Org-wide planning is not offered to guests (the sidebar hides the link);
  // reached by URL, say so instead of rendering an empty page whose create
  // buttons the database refuses. Same cached role read as the shell.
  if (await isActiveOrgGuest(user.id))
    return <GuestUnavailable title="Portfolios" />;
  const today = goalsToday();
  const [portfolios, boards, orgs, activeOrgId] = await Promise.all([
    getPortfolioIndex(today),
    listReadableBoardsCached(user.id),
    // Both already read by the shell in this request (React cache).
    getUserOrgs(),
    getActiveOrgId(),
  ]);
  return (
    <PortfoliosView
      portfolios={portfolios}
      // A portfolio holds boards of its own organization only, and a new one
      // is created in the active organization.
      boards={boards
        .filter((b) => b.orgId === activeOrgId)
        .map((b) => ({ id: b.id, name: b.name }))}
      today={today}
      activeOrgId={activeOrgId}
      orgNames={Object.fromEntries(orgs.map((o) => [o.id, o.name]))}
    />
  );
}
