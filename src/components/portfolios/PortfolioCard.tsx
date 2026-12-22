import Link from "next/link";
import { BarChart3 } from "lucide-react";
import { HealthMixBar } from "@/components/planning/HealthMixBar";
import { PaceBar } from "@/components/planning/PaceBar";
import { PersonAvatar } from "@/components/planning/PersonAvatar";
import { paceText, plural } from "@/lib/planning/pace";
import {
  summarize,
  worstBoard,
  type PortfolioListEntry,
} from "@/lib/portfolios/view";
import type { RowOwner } from "@/lib/portfolios/types";
import { PortfolioMenu } from "./PortfolioMenu";
import { boardName, boardTrouble, endWords, percent } from "./words";

const MAX_FACES = 4;

export function PortfolioCard({
  portfolio,
  today,
  orgName,
}: {
  portfolio: PortfolioListEntry;
  today: string;
  /** Set only when the page shows several organizations. */
  orgName: string | null;
}) {
  const { rows } = portfolio;
  const t = summarize(rows);
  const worst = worstBoard(rows);
  const owners = [
    ...new Map(
      rows.flatMap((r) => (r.owner ? [[r.owner.userId, r.owner]] : [])) as [
        string,
        RowOwner,
      ][],
    ).values(),
  ];
  return (
    <section
      data-testid="portfolio-card"
      className="prism-folder bg-surface hover:border-border-hover card-lift relative flex min-w-0 flex-col gap-3 rounded-lg border p-4"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="flex min-w-0 items-center gap-2">
            <BarChart3 aria-hidden className="text-primary size-4 shrink-0" />
            <Link
              href={`/portfolios/${portfolio.id}`}
              className="focus-visible:ring-ring truncate rounded-sm text-[0.9375rem] font-semibold outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:ring-2"
            >
              {portfolio.name}
            </Link>
          </h2>
          {orgName ? (
            <p className="text-muted-foreground mt-0.5 text-xs">{orgName}</p>
          ) : null}
          {portfolio.description ? (
            <p className="text-muted-foreground mt-1 line-clamp-2 text-xs">
              {portfolio.description}
            </p>
          ) : null}
        </div>
        {portfolio.canEdit ? (
          <span className="relative z-10 -mt-1 -mr-1">
            <PortfolioMenu portfolio={portfolio} boardCount={rows.length} />
          </span>
        ) : null}
      </div>
      {rows.length === 0 ? (
        <p className="text-muted-foreground text-xs">
          No boards yet.
          {portfolio.canEdit ? " Open it to add some." : ""}
        </p>
      ) : (
        <>
          <div className="flex items-baseline justify-between gap-3">
            <span className="font-heading text-2xl font-semibold tracking-tight tabular-nums">
              {t.progress === null ? "No progress" : percent(t.progress)}
            </span>
            <span className="text-muted-foreground text-xs">
              {plural(rows.length, "board")}, {plural(t.totalItems, "item")}
            </span>
          </div>
          <div>
            <PaceBar
              progress={t.progress}
              start={t.start}
              end={t.end}
              today={today}
            />
            <p className="text-muted-foreground mt-0.5 text-xs">
              {paceText({
                progress: t.progress,
                start: t.start,
                end: t.end,
                today,
              })}
            </p>
          </div>
          <HealthMixBar mix={t.mix} legend />
          <div className="mt-auto flex min-h-10 items-center gap-3 border-t pt-3">
            <p className="text-muted-foreground min-w-0 flex-1 text-xs">
              {worst ? (
                <>
                  <span className="text-foreground font-medium">
                    {boardName(worst)}
                  </span>{" "}
                  {boardTrouble(worst, today)}
                </>
              ) : (
                capitalize(endWords(t.end, today)) || "No dates on its boards"
              )}
            </p>
            <span className="flex -space-x-1.5">
              {owners.slice(0, MAX_FACES).map((o) => (
                <PersonAvatar key={o.userId} person={o} />
              ))}
              {owners.length > MAX_FACES ? (
                <span className="text-muted-foreground pl-2.5 text-xs">
                  +{owners.length - MAX_FACES}
                </span>
              ) : null}
            </span>
          </div>
        </>
      )}
    </section>
  );
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
