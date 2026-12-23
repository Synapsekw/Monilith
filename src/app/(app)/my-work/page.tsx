import { requireUser } from "@/lib/auth/session";
import { getMyWorkPageData } from "@/lib/my-work/queries";
import { parseWorkView } from "@/lib/my-work/view";
import { AllMyWork } from "@/components/my-work/AllMyWork";
import { TodayFocus } from "@/components/my-work/TodayFocus";
import { PageHeader } from "@/components/ui/page-header";

/**
 * "My Work": what to do first today, then everything open the person is on.
 * Both come from one round of parallel server reads. The list renders the view
 * in the URL, so a reload or a shared link opens on the same filters; changing
 * them afterwards reads only the list (see AllMyWork).
 */
export default async function MyWorkPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireUser();
  const params = await searchParams;
  const view = parseWorkView((key) => {
    const value = params[key];
    return typeof value === "string" ? value : null;
  });
  const { orgId, list, focus, canAsk } = await getMyWorkPageData(view);

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        className="px-6 py-3 max-sm:px-4"
        title="My Work"
        description="What to do first, then everything open that is assigned to you."
      />
      <div data-scroll-container className="min-h-0 flex-1 overflow-auto">
        <TodayFocus
          focus={focus}
          canAsk={canAsk}
          nextDue={list?.nextDue ?? null}
        />
        {orgId ? (
          <AllMyWork
            key={orgId}
            orgId={orgId}
            initial={list}
            initialView={view}
          />
        ) : null}
      </div>
    </div>
  );
}
