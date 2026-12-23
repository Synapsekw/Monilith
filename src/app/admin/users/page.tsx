import Form from "next/form";
import { ChevronRight } from "lucide-react";
import {
  countPendingAccounts,
  listPendingAccounts,
  searchUsers,
} from "@/lib/platform/queries";
import { Pager } from "@/components/platform/pager";
import { USER_ROW_GRID, UserRow } from "@/components/admin/user-row";
import { PendingAccounts } from "@/components/admin/pending-accounts";
import { CreateUserDialog } from "@/components/admin/temporary-password-dialog";
import { Kicker } from "@/components/ui/kicker";
import { PageHeader } from "@/components/ui/page-header";

export const metadata = { title: "Platform admin · users" };
const PAGE_SIZE = 25;
/** The collapsed system/test section is a single bounded list, not a pager. */
const SYSTEM_LIMIT = 50;
/** Accounts waiting for a decision: one extra bounded query, page 0 only. */
const PENDING_LIMIT = 50;

export default async function AdminUsers({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string }>;
}) {
  const { q = "", page: pageStr } = await searchParams;
  const page = Math.max(0, Number(pageStr ?? "0") || 0);
  // People are paginated on their own: the RPC drops system/test addresses
  // before LIMIT/OFFSET, so a burst of seeded fixtures can never fill a page
  // and hide the real users (2026-09-12). No exact count on the user search;
  // fetch one extra row to detect a next page. System actors and
  // reserved-domain test accounts are real rows an admin may still need to act
  // on — list them collapsed on the first page, never drop them.
  // The pending list ignores the people/system split on purpose: a pending
  // fixture-looking address still needs a decision.
  const [rows, systemAndTest, pendingAccounts, pendingTotal] =
    await Promise.all([
      searchUsers(q, PAGE_SIZE + 1, page * PAGE_SIZE, "people"),
      page === 0
        ? searchUsers(q, SYSTEM_LIMIT, 0, "system")
        : Promise.resolve([]),
      page === 0 ? listPendingAccounts(PENDING_LIMIT) : Promise.resolve([]),
      page === 0 ? countPendingAccounts() : Promise.resolve(0),
    ]);
  const hasNext = rows.length > PAGE_SIZE;
  const people = rows.slice(0, PAGE_SIZE);

  return (
    <div className="space-y-5">
      <PageHeader
        kicker="Platform"
        title="Users"
        description="Every user across all organizations."
        actions={<CreateUserDialog />}
      />

      <Form action="/admin/users" className="flex gap-2">
        <input
          name="q"
          defaultValue={q}
          placeholder="Search by email…"
          aria-label="Search users by email"
          className="bg-surface focus-visible:ring-ring min-w-0 flex-1 rounded-md border px-3 py-2 text-sm focus-visible:ring-2 focus-visible:outline-none pointer-coarse:min-h-11"
        />
        <button
          type="submit"
          className="bg-primary/15 text-primary rounded-md border px-4 py-2 text-sm font-medium pointer-coarse:min-h-11"
        >
          Search
        </button>
      </Form>

      <PendingAccounts accounts={pendingAccounts} total={pendingTotal} />

      {people.length === 0 && systemAndTest.length === 0 && (
        <p className="text-muted-foreground text-sm">
          {q ? "No users match that search." : "No users yet."}
        </p>
      )}

      {people.length > 0 && (
        <div
          className="bg-surface overflow-x-auto rounded-lg border"
          role="region"
          aria-label="Users"
          tabIndex={0}
        >
          <div className={`${USER_ROW_GRID} border-b px-4 py-2.5`}>
            <Kicker>Email</Kicker>
            <Kicker>Organizations</Kicker>
            <Kicker>Status</Kicker>
            <span />
          </div>
          {people.map((u) => (
            <UserRow key={u.id} user={u} />
          ))}
        </div>
      )}

      {systemAndTest.length > 0 && (
        <details className="bg-surface hover:border-border-hover group overflow-hidden rounded-lg border transition-colors">
          <summary className="focus-visible:ring-ring flex cursor-pointer list-none items-center gap-2 px-4 py-3 marker:content-none focus-visible:ring-2 focus-visible:outline-none [&::-webkit-details-marker]:hidden">
            <ChevronRight
              aria-hidden
              className="text-muted-foreground ease-keystone size-4 shrink-0 transition-transform duration-200 group-open:rotate-90"
            />
            <span className="text-foreground text-sm font-medium">
              System &amp; test accounts
            </span>
            <span className="text-muted-foreground text-sm tabular-nums">
              {systemAndTest.length}
            </span>
            <span className="text-kicker ml-auto hidden text-xs sm:inline">
              Not real customers — the platform agent and seeded test fixtures
            </span>
          </summary>
          <div
            className="overflow-x-auto border-t"
            role="region"
            aria-label="System and test accounts"
            tabIndex={0}
          >
            {systemAndTest.map((u) => (
              <UserRow key={u.id} user={u} />
            ))}
          </div>
        </details>
      )}

      <Pager
        basePath="/admin/users"
        page={page}
        pageSize={PAGE_SIZE}
        hasNext={hasNext}
        query={q}
      />
    </div>
  );
}
