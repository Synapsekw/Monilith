"use client";

import { useState } from "react";
import { SearchField } from "@/components/planning/fields";
import { ADD_BOARDS_MAX } from "@/lib/validations/portfolios";

/** Above this many boards the list gets a search field. */
const SEARCH_FROM = 9;

/** Boards as a checklist. The caller owns which ids are chosen. */
export function BoardPicker({
  boards,
  chosen,
  onChange,
  describedBy,
}: {
  boards: { id: string; name: string }[];
  chosen: string[];
  onChange: (ids: string[]) => void;
  describedBy?: string;
}) {
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const shown = boards.filter((b) => b.name.toLowerCase().includes(needle));
  const full = chosen.length >= ADD_BOARDS_MAX;
  return (
    <fieldset
      className="flex min-w-0 flex-col gap-1.5"
      aria-describedby={describedBy}
    >
      <legend className="mb-1.5 text-sm font-medium">Boards</legend>
      {boards.length >= SEARCH_FROM ? (
        <SearchField
          label="Search boards"
          value={q}
          onChange={setQ}
          className="sm:w-full"
        />
      ) : null}
      <ul className="max-h-56 overflow-y-auto rounded-lg border p-1">
        {shown.map((b) => {
          const checked = chosen.includes(b.id);
          return (
            <li key={b.id}>
              <label className="hover:bg-state-hover has-focus-visible:ring-ring flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-sm has-focus-visible:ring-2 pointer-coarse:min-h-11">
                <input
                  type="checkbox"
                  className="accent-primary size-4 shrink-0 outline-none"
                  checked={checked}
                  disabled={!checked && full}
                  onChange={() =>
                    onChange(
                      checked
                        ? chosen.filter((id) => id !== b.id)
                        : [...chosen, b.id],
                    )
                  }
                />
                <span className="min-w-0 flex-1 truncate">{b.name}</span>
              </label>
            </li>
          );
        })}
        {shown.length === 0 ? (
          <li className="text-muted-foreground px-2 py-1.5 text-sm">
            No boards match.
          </li>
        ) : null}
      </ul>
      <p className="text-muted-foreground text-xs" aria-live="polite">
        {full
          ? `${ADD_BOARDS_MAX} chosen, the most one step can add.`
          : `${chosen.length} chosen. Progress starts from each board's own done statuses.`}
      </p>
    </fieldset>
  );
}

/** "Billing, Docs and 3 more" for a message about boards that were not added. */
export function boardNames(
  ids: string[],
  boards: { id: string; name: string }[],
): string {
  const names = ids.map(
    (id) => boards.find((b) => b.id === id)?.name ?? "a board",
  );
  if (names.length <= 3) return names.join(", ");
  return `${names.slice(0, 3).join(", ")} and ${names.length - 3} more`;
}
