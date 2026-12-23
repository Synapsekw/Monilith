"use client";

import { useRef, type KeyboardEvent } from "react";
import { cn } from "@/lib/utils";

export type PlanningTab<T extends string> = {
  id: T;
  label: string;
  count?: number;
};

/**
 * Page tabs with the full keyboard contract: one tab stop, arrows, Home and End.
 * The caller owns the value and renders one panel with `planningPanelProps`.
 */
export function PlanningTabs<T extends string>({
  label,
  tabs,
  value,
  onChange,
  panelId,
}: {
  label: string;
  tabs: readonly PlanningTab<T>[];
  value: T;
  onChange: (id: T) => void;
  panelId: string;
}) {
  const refs = useRef(new Map<T, HTMLButtonElement>());

  function onKeyDown(e: KeyboardEvent) {
    const at = tabs.findIndex((t) => t.id === value);
    const last = tabs.length - 1;
    const to =
      e.key === "ArrowRight"
        ? at === last
          ? 0
          : at + 1
        : e.key === "ArrowLeft"
          ? at === 0
            ? last
            : at - 1
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? last
              : null;
    const next = to === null ? undefined : tabs[to];
    if (!next) return;
    e.preventDefault();
    onChange(next.id);
    refs.current.get(next.id)?.focus();
  }

  return (
    <div
      role="tablist"
      aria-label={label}
      onKeyDown={onKeyDown}
      className="flex shrink-0 gap-1 border-b px-6 max-sm:px-4"
    >
      {tabs.map((t) => {
        const active = t.id === value;
        return (
          <button
            key={t.id}
            ref={(el) => {
              if (el) refs.current.set(t.id, el);
              else refs.current.delete(t.id);
            }}
            type="button"
            role="tab"
            id={`${panelId}-${t.id}`}
            aria-selected={active}
            aria-controls={panelId}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(t.id)}
            className={cn(
              "focus-visible:ring-ring -mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none pointer-coarse:min-h-11",
              active
                ? "border-primary text-foreground"
                : "text-muted-foreground hover:text-foreground border-transparent",
            )}
          >
            {t.label}
            {t.count === undefined ? null : (
              <span className="text-muted-foreground font-mono text-xs tabular-nums">
                {t.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function planningPanelProps(panelId: string, value: string) {
  return {
    role: "tabpanel" as const,
    id: panelId,
    "aria-labelledby": `${panelId}-${value}`,
  };
}
