import Link from "next/link";
import { LayoutGrid } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { STATUS_BG, StatusPill } from "@/components/ui/status-pill";
import type { BoardCardPerson, BoardCardStats } from "@/lib/boards/board-cards";
import { memberInitials } from "@/lib/ui/initials";
import { cn } from "@/lib/utils";

export type BoardGalleryEntry = {
  id: string;
  name: string;
  /** Set on a board someone else owns. */
  sharedBy?: string;
};

export const BOARD_GRID_CLASS =
  "grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3";

const MAX_FACES = 2;

/**
 * One card per board on `/boards`. Server-renderable. Without `stats` the cards
 * are already links with their names, so the page can paint them first and
 * stream the numbers in; the card keeps its height either way.
 */
export function BoardGallery({
  boards,
  stats,
}: {
  boards: BoardGalleryEntry[];
  stats?: Record<string, BoardCardStats>;
}) {
  return (
    <ul className={BOARD_GRID_CLASS}>
      {boards.map((b) => (
        <li
          key={b.id}
          data-testid={`board-card-${b.id}`}
          className="bg-surface hover:border-border-hover card-lift relative flex min-h-32 flex-col gap-3 rounded-lg border p-4"
        >
          <div className="flex min-w-0 items-start gap-2">
            <LayoutGrid
              aria-hidden
              className="text-primary mt-0.5 size-4 shrink-0"
            />
            <div className="min-w-0 flex-1">
              {/* The link covers the card, so its name is just the board's. */}
              <Link
                href={`/boards/${b.id}`}
                className="focus-visible:after:ring-ring block truncate text-sm font-semibold outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2"
              >
                {b.name}
              </Link>
              {b.sharedBy ? (
                <p className="text-muted-foreground truncate text-xs">
                  Shared by {b.sharedBy}
                </p>
              ) : null}
            </div>
          </div>
          {stats?.[b.id] ? <Stats name={b.name} stats={stats[b.id]} /> : null}
        </li>
      ))}
    </ul>
  );
}

function Stats({ name, stats }: { name: string; stats: BoardCardStats }) {
  const { total, done, overdue, people } = stats;
  const pct = total > 0 ? Math.round((done / total) * 100) : null;
  return (
    <div className="mt-auto flex flex-col gap-2.5">
      {pct === null ? null : (
        <div
          role="progressbar"
          aria-label={`${name}: ${pct}% done`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          className="bg-surface-muted h-1.5 overflow-hidden rounded-full"
        >
          <div
            className={cn(STATUS_BG.green, "h-full rounded-full")}
            style={{ width: `${pct}%` }}
          />
        </div>
      )}
      <div className="flex min-h-6 items-center gap-2 text-xs">
        <span className="text-muted-foreground whitespace-nowrap tabular-nums">
          {pct === null ? "No items yet" : `${done} of ${total} done`}
        </span>
        {overdue > 0 ? (
          <StatusPill color="red" variant="soft">
            {overdue} overdue
          </StatusPill>
        ) : null}
        <Faces people={people} />
      </div>
    </div>
  );
}

function Faces({ people }: { people: BoardCardPerson[] }) {
  if (people.length === 0) return null;
  const rest = people.length - MAX_FACES;
  return (
    <div
      role="img"
      aria-label={`On this board: ${people.map((p) => p.name).join(", ")}`}
      className="ml-auto flex shrink-0 gap-1"
    >
      {people.slice(0, MAX_FACES).map((p) => (
        <Avatar key={p.id} className="size-6">
          {p.avatarUrl ? <AvatarImage src={p.avatarUrl} alt="" /> : null}
          <AvatarFallback className="bg-surface-muted text-muted-foreground text-xs">
            {memberInitials(p.name)}
          </AvatarFallback>
        </Avatar>
      ))}
      {rest > 0 ? (
        <span className="bg-surface-muted text-muted-foreground flex size-6 items-center justify-center rounded-full text-xs tabular-nums">
          +{rest}
        </span>
      ) : null}
    </div>
  );
}
