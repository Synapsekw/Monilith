import Link from "next/link";
import Form from "next/form";
import { listOrgsPage } from "@/lib/platform/queries";
import { Pager } from "@/components/platform/pager";
import { Kicker } from "@/components/ui/kicker";
import { PageHeader } from "@/components/ui/page-header";

export const metadata = { title: "Platform admin · organizations" };
const PAGE_SIZE = 25;

export default async function AdminOrganizations({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string }>;
}) {
  const { q = "", page: pageStr } = await searchParams;
  const page = Math.max(0, Number(pageStr ?? "0") || 0);
  const { rows, total } = await listOrgsPage(page, PAGE_SIZE, q);

  return (
    <div className="space-y-5">
      <PageHeader
        kicker="Platform"
        title="Organizations"
        description="Every organization on the platform."
      />

      <Form action="/admin/organizations" className="flex gap-2">
        <input
          name="q"
          defaultValue={q}
          placeholder="Search organizations…"
          aria-label="Search organizations"
          className="bg-surface focus-visible:ring-ring min-w-0 flex-1 rounded-md border px-3 py-2 text-sm focus-visible:ring-2 focus-visible:outline-none pointer-coarse:min-h-11"
        />
        <button
          type="submit"
          className="bg-primary/15 text-primary rounded-md border px-4 py-2 text-sm font-medium pointer-coarse:min-h-11"
        >
          Search
        </button>
      </Form>

      {rows.length === 0 ? (
        <p className="text-muted-foreground text-sm">No organizations found.</p>
      ) : (
        <div
          className="bg-surface overflow-x-auto rounded-lg border"
          role="region"
          aria-label="Organizations"
          tabIndex={0}
        >
          <div className="grid min-w-[39rem] grid-cols-[minmax(0,2fr)_minmax(0,1.4fr)_6rem_5rem_5rem] gap-3 border-b px-4 py-2.5">
            <Kicker>Name</Kicker>
            <Kicker>Slug</Kicker>
            <Kicker>Created</Kicker>
            <Kicker>Members</Kicker>
            <span />
          </div>
          {rows.map((o) => (
            <div
              key={o.id}
              className="grid min-w-[39rem] grid-cols-[minmax(0,2fr)_minmax(0,1.4fr)_6rem_5rem_5rem] items-center gap-3 border-b px-4 py-3 text-sm last:border-b-0"
            >
              <span className="text-foreground wrap-anywhere">{o.name}</span>
              <span className="text-muted-foreground wrap-anywhere">
                {o.slug}
              </span>
              <span className="text-muted-foreground">
                {new Date(o.created_at).toLocaleDateString()}
              </span>
              <span>{o.member_count}</span>
              <Link
                href={`/admin/organizations/${o.id}`}
                className="text-primary inline-flex items-center justify-end text-xs font-medium pointer-coarse:min-h-11"
              >
                Manage →
              </Link>
            </div>
          ))}
        </div>
      )}

      <Pager
        basePath="/admin/organizations"
        page={page}
        pageSize={PAGE_SIZE}
        total={total}
        query={q}
      />
    </div>
  );
}
