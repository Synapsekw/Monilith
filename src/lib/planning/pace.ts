/**
 * Wording and geometry for "pace": progress against the share of time used.
 * The health RULE stays in `lib/goals/progress.ts` and `lib/portfolios/rollup.ts`;
 * this module only says the same facts in words. Pure: `today` is always passed
 * in (ISO `YYYY-MM-DD`), so server and client render the same text.
 */

const DAY = 86_400_000;

export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b) - Date.parse(a)) / DAY);
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
}

/** Share of the window used (0..1), or null when the dates cannot say. */
export function elapsedFraction(
  start: string | null,
  end: string | null,
  today: string,
): number | null {
  if (!start || !end) return null;
  const span = daysBetween(start, end);
  if (span <= 0) return null;
  return Math.min(Math.max(daysBetween(start, today) / span, 0), 1);
}

export function paceText({
  progress,
  start,
  end,
  today,
}: {
  progress: number | null;
  start: string | null;
  end: string | null;
  today: string;
}): string {
  if (progress !== null && progress >= 1) return "Complete";
  if (end && today > end)
    return `${plural(daysBetween(end, today), "day")} past the due date`;
  if (progress === null)
    return end ? "No progress recorded" : "No dates or progress yet";
  const elapsed = elapsedFraction(start, end, today);
  if (elapsed === null) return "No dates, so no pace";
  // Decide ahead/behind on the raw values, as the health rule does, so the
  // words never say "On pace" beside an "At risk" status.
  const gap = progress - elapsed;
  if (Math.abs(gap) < 1e-9) return "On pace";
  const points = Math.max(1, Math.round(Math.abs(gap) * 100));
  return `${plural(points, "point")} ${gap > 0 ? "ahead of" : "behind"} pace`;
}

/** "3 days late", "today", "in 12 days", "in 4 months". Empty without a date. */
export function dueText(iso: string | null, today: string): string {
  if (!iso) return "";
  const d = daysBetween(today, iso);
  if (d < 0) return `${plural(-d, "day")} late`;
  if (d === 0) return "today";
  if (d === 1) return "tomorrow";
  if (d <= 60) return `in ${d} days`;
  return `in ${Math.round(d / 30.4)} months`;
}

/** `Dec 22`, with the year when it is not the current one. */
export function formatDay(iso: string, today: string): string {
  const t = Date.parse(`${iso}T00:00:00Z`);
  if (Number.isNaN(t)) return iso;
  return new Date(t).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
    ...(iso.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }),
  });
}

/** A share as a whole percent. 199 of 200 is 99, not 100: only what is finished
 *  reads as finished. */
export const wholePercent = (p: number) =>
  p < 1 ? Math.min(99, Math.round(p * 100)) : 100;

export const percent = (p: number | null) =>
  p === null ? "" : `${wholePercent(p)}%`;
