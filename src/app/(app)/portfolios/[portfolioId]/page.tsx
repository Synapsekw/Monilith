import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { getPortfolioRows } from "@/lib/portfolios/queries";
import { listReadableBoardsCached } from "@/lib/portfolios/queries-cached";
import { listVisibleOrgMembers } from "@/lib/org/visible-roster";
import { labelEmail } from "@/lib/ui/member-label";
import { PortfolioView } from "@/components/portfolios/PortfolioView";

export default async function PortfolioPage({
  params,
}: {
  params: Promise<{ portfolioId: string }>;
}) {
  const { portfolioId } = await params;
  const user = await requireUser();

  // Stage 1: everything keyed on portfolioId / userId, concurrent.
  const [result, boards] = await Promise.all([
    getPortfolioRows(portfolioId),
    listReadableBoardsCached(user.id),
  ]);
  if (!result) notFound();
  const { portfolio, rows, canEdit, today } = result;

  // Stage 2: same use-cache key getPortfolioRows just resolved → warm hit,
  // not a second Supabase round-trip.
  const members = canEdit ? await listVisibleOrgMembers(portfolio.org_id) : [];
  const placed = new Set(rows.map((r) => r.boardId));

  return (
    <PortfolioView
      portfolio={{
        id: portfolio.id,
        name: portfolio.name,
        description: portfolio.description,
      }}
      rows={rows}
      members={members.map((m) => ({
        userId: m.userId,
        fullName: m.fullName,
        email: labelEmail(m),
        avatarUrl: m.avatarUrl,
      }))}
      addableBoards={
        canEdit
          ? boards
              .filter((b) => b.orgId === portfolio.org_id && !placed.has(b.id))
              .map((b) => ({ id: b.id, name: b.name }))
          : []
      }
      today={today}
      canEdit={canEdit}
    />
  );
}
