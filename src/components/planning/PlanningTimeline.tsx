import { EmptyState } from "@/components/ui/empty-state";
import { Kicker } from "@/components/ui/kicker";
import { statusToneClasses } from "@/components/ui/status-pill";
import { daysBetween, formatDay, wholePercent } from "@/lib/planning/pace";
import { cn } from "@/lib/utils";
import { HealthLegend } from "./HealthMixBar";
import { PLAN_HEALTH, type PlanHealth } from "./health";

export type TimelineRow = {
  id: string;
  name: string;
  /** One quiet line under the name, e.g. owner and end date. */
  sub: string;
  start: string | null;
  end: string | null;
  progress: number | null;
  health: PlanHealth | null;
  depth?: number;
};

type DatedRow = TimelineRow & { start: string; end: string };

const isDated = (r: TimelineRow): r is DatedRow =>
  r.start !== null && r.end !== null && r.start <= r.end;

/** First days of every month from `from`'s month up to and including `to`'s. */
function monthStarts(from: string, to: string): string[] {
  const out: string[] = [];
  const d = new Date(`${from.slice(0, 7)}-01T00:00:00Z`);
  while (d.toISOString().slice(0, 10) <= to) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCMonth(d.getUTCMonth() + 1);
  }
  return out;
}

/** January shows its year, so a long axis stays readable without extra rows. */
function monthLabel(iso: string): string {
  if (iso.slice(5, 7) === "01") return iso.slice(0, 4);
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    timeZone: "UTC",
  });
}

/**
 * Bars on a month grid, plain CSS (no chart library). Rows that cannot be drawn
 * are named underneath instead of vanishing.
 */
export function PlanningTimeline({
  heading,
  rows,
  today,
  onOpen,
}: {
  heading: string;
  rows: TimelineRow[];
  today: string;
  onOpen: (id: string) => void;
}) {
  const dated = rows.filter(isDated);
  const undated = rows.filter((r) => !isDated(r));

  if (dated.length === 0) {
    return (
      <EmptyState title="No dates to draw">
        Add a start and due date to see a bar here.
      </EmptyState>
    );
  }

  const first = dated.reduce((m, r) => (r.start < m ? r.start : m), today);
  const last = dated.reduce((m, r) => (r.end > m ? r.end : m), today);
  const months = monthStarts(first, last);
  const origin = months[0]!;
  const close = new Date(`${months[months.length - 1]!}T00:00:00Z`);
  close.setUTCMonth(close.getUTCMonth() + 1);
  const span = daysBetween(origin, close.toISOString().slice(0, 10));
  const x = (iso: string) => (daysBetween(origin, iso) / span) * 100;
  // Label about nine months on a wide screen and five on a phone.
  const wide = Math.ceil(months.length / 9);
  const narrow = Math.ceil(months.length / 5);
  const columns = "grid grid-cols-1 sm:grid-cols-[15rem_minmax(0,1fr)]";

  return (
    <div>
      <div className="bg-surface overflow-hidden rounded-lg border">
        <div
          className={cn(columns, "bg-surface-sunken items-end border-b")}
          aria-hidden
        >
          <span className="px-4 py-2 max-sm:hidden">
            <Kicker size="xs">{heading}</Kicker>
          </span>
          <div className="relative mx-4 h-9">
            {months.map((m, i) => (
              <span
                key={m}
                className={cn(
                  "text-muted-foreground text-3xs absolute bottom-1.5 font-mono",
                  i % wide !== 0 && "sm:hidden",
                  i % narrow !== 0 && "max-sm:hidden",
                )}
                style={{ left: `calc(${x(m)}% + 4px)` }}
              >
                {monthLabel(m)}
              </span>
            ))}
            <span
              className="text-primary text-3xs absolute top-1 -translate-x-1/2 font-semibold"
              style={{ left: `${x(today)}%` }}
            >
              Today
            </span>
          </div>
        </div>
        <ul className="divide-y">
          {dated.map((r) => {
            const pct = r.progress === null ? 0 : wholePercent(r.progress);
            const health = r.health ? PLAN_HEALTH[r.health] : null;
            const color = health?.color ?? "gray";
            const words = `${formatDay(r.start, today)} to ${formatDay(r.end, today)}, ${
              r.progress === null ? "no progress recorded" : `${pct}% done`
            }${health ? `, ${health.label.toLowerCase()}` : ""}`;
            return (
              <li
                key={r.id}
                className={cn(
                  columns,
                  "hover:bg-state-hover relative items-center transition-colors",
                )}
              >
                <div
                  className="min-w-0 py-2 pr-4 max-sm:pb-0"
                  style={{ paddingLeft: 16 + (r.depth ?? 0) * 18 }}
                >
                  <button
                    type="button"
                    onClick={() => onOpen(r.id)}
                    className={cn(
                      "focus-visible:ring-ring block max-w-full truncate rounded-sm text-left text-sm outline-none after:absolute after:inset-0 focus-visible:ring-2",
                      !r.depth && "font-medium",
                    )}
                  >
                    {r.name}
                  </button>
                  <p className="text-muted-foreground truncate text-xs">
                    {r.sub}
                  </p>
                </div>
                <div className="relative mx-4 h-12 max-sm:h-9">
                  {months.slice(1).map((m) => (
                    <div
                      key={m}
                      aria-hidden
                      className="bg-border absolute inset-y-0 w-px"
                      style={{ left: `${x(m)}%` }}
                    />
                  ))}
                  <div
                    aria-hidden
                    className="bg-primary/70 absolute inset-y-0 w-px"
                    style={{ left: `${x(today)}%` }}
                  />
                  <div
                    role="img"
                    aria-label={words}
                    title={words}
                    className={cn(
                      "absolute top-1/2 h-5 min-w-1 -translate-y-1/2 overflow-hidden rounded-sm",
                      statusToneClasses(color, "soft"),
                    )}
                    style={{
                      left: `${x(r.start)}%`,
                      width: `${x(r.end) - x(r.start)}%`,
                    }}
                  >
                    <div
                      className={cn(
                        "h-full opacity-55",
                        health?.bg ?? "bg-status-gray",
                      )}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
        {undated.length > 0 ? (
          <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 border-t px-4 py-2.5 text-xs">
            <span>Not drawn because a date is missing or reversed:</span>
            {undated.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => onOpen(r.id)}
                className="text-foreground focus-visible:ring-ring rounded-sm font-medium underline-offset-2 outline-none hover:underline focus-visible:ring-2 pointer-coarse:min-h-11"
              >
                {r.name}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
        <HealthLegend />
        <span className="text-muted-foreground text-xs">
          The stronger part of a bar is the work already done.
        </span>
      </div>
    </div>
  );
}
