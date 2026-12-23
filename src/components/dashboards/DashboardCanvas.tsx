"use client";

import { useCallback, useMemo, useRef, useState, useTransition } from "react";
import {
  ResponsiveGridLayout,
  useContainerWidth,
  type EventCallback,
  type LayoutItem,
  type ResponsiveLayouts,
} from "react-grid-layout";

import { WidgetConfigSheet } from "@/components/dashboards/WidgetConfigSheet";
import type { BoardOption } from "@/components/dashboards/WidgetConfigForm";
import { DashboardWidget } from "@/components/dashboards/DashboardWidget";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import {
  PAGE_TITLE_CLASS,
  PAGE_TITLE_INPUT_CLASS,
} from "@/components/ui/page-header";
import { cn } from "@/lib/utils";
import type { DashboardCache, GridRect } from "@/lib/dashboards/cache";
import { useDashboardCache } from "@/lib/dashboards/use-dashboard-cache";
import { useDashboardMutations } from "@/lib/dashboards/use-dashboard-mutations";
import { WidgetDataProvider } from "@/lib/dashboards/use-widget-data";
import { useDebouncedCallback } from "@/lib/hooks/use-debounced-callback";

const DEFAULT_RECT: GridRect = { x: 0, y: 0, w: 3, h: 2 };

const BREAKPOINTS = { lg: 1200, md: 996, sm: 768, xs: 480, xxs: 0 } as const;
const COLS = { lg: 12, md: 12, sm: 6, xs: 4, xxs: 2 } as const;

export function DashboardCanvas({
  initialData,
  boards,
}: {
  initialData: DashboardCache;
  boards: BoardOption[];
}) {
  const dashboardId = initialData.dashboard.id;
  const { data: cache } = useDashboardCache(dashboardId, initialData);
  const { persistLayout, renameDashboard } = useDashboardMutations(dashboardId);
  const [editing, setEditing] = useState(false);
  const [addOpen, setAddOpen] = useState(false);

  const dashboardName = cache.dashboard.name;
  const [renaming, setRenaming] = useState(false);
  const [nameDraft, setNameDraft] = useState(dashboardName);
  const [isRenamePending, startRename] = useTransition();

  function openRename() {
    setNameDraft(dashboardName);
    setRenaming(true);
  }

  function commitRename() {
    const trimmed = nameDraft.trim();
    setRenaming(false);
    if (!trimmed || trimmed === dashboardName) return;
    startRename(() => renameDashboard(trimmed));
  }

  // react-grid-layout v2 has no WidthProvider HOC — measure the container width
  // ourselves and feed it to ResponsiveGridLayout.
  const { width, containerRef, mounted } = useContainerWidth();

  const widgets = cache.widgets;

  const layout: LayoutItem[] = widgets.map((w) => {
    const r = (w.layout ?? {}) as Partial<GridRect>;
    return {
      i: w.id,
      x: r.x ?? DEFAULT_RECT.x,
      y: r.y ?? DEFAULT_RECT.y,
      w: r.w ?? DEFAULT_RECT.w,
      h: r.h ?? DEFAULT_RECT.h,
    };
  });

  const layouts: ResponsiveLayouts = useMemo(
    () => ({ lg: layout, md: layout, sm: layout, xs: layout, xxs: layout }),
    // layout is derived from cache.widgets each render; key the memo on the data.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [widgets],
  );

  // Persist 600ms after the last drag/resize. onMutate patches the cache
  // immediately, so no data refetch happens here.
  const persistRects = useDebouncedCallback(
    (rects: ({ id: string } & GridRect)[]) => persistLayout.mutate(rects),
    600,
  );
  // ResponsiveGridLayout also emits layout changes on mount and rotation.
  // Only a completed edit at the original width may change the shared layout.
  const gestureWidth = useRef<number | null>(null);
  const beginEdit = useCallback(() => {
    gestureWidth.current = width;
  }, [width]);
  const endEdit = useCallback<EventCallback>(
    (next, before, _item, _placeholder, event) => {
      const startWidth = gestureWidth.current;
      gestureWidth.current = null;
      if (
        !editing ||
        startWidth !== width ||
        !before ||
        event.type.endsWith("cancel")
      )
        return;
      const after = next.find((item) => item.i === before.i);
      if (
        !after ||
        (before.x === after.x &&
          before.y === after.y &&
          before.w === after.w &&
          before.h === after.h)
      )
        return;
      persistRects(next.map(({ i, x, y, w, h }) => ({ id: i, x, y, w, h })));
    },
    [editing, persistRects, width],
  );

  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {renaming ? (
          <Input
            autoFocus
            value={nameDraft}
            disabled={isRenamePending}
            onChange={(e) => setNameDraft(e.target.value)}
            onBlur={commitRename}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commitRename();
              } else if (e.key === "Escape") {
                e.preventDefault();
                setRenaming(false);
              }
            }}
            aria-label="Dashboard name"
            className={cn(PAGE_TITLE_INPUT_CLASS, "h-8 max-w-md")}
          />
        ) : (
          // A rename-in-place control, not a static page title — PageHeader's
          // static ReactNode title can't host the input/h1 swap above, so this
          // adopts the shared type ramp's classes directly (same treatment as
          // BoardHeader's dense toolbar row).
          <h1 className={PAGE_TITLE_CLASS}>
            <button
              type="button"
              onClick={openRename}
              className="hover:text-muted-foreground focus-visible:ring-ring rounded-sm text-left wrap-anywhere transition-colors focus-visible:ring-2 focus-visible:outline-none pointer-coarse:min-h-11"
            >
              {dashboardName}
            </button>
          </h1>
        )}
        <div className="flex items-center gap-2">
          {editing ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setAddOpen(true)}
            >
              Add widget
            </Button>
          ) : null}
          <Button
            size="sm"
            variant={editing ? "default" : "outline"}
            onClick={() => setEditing((v) => !v)}
          >
            {editing ? "Done" : "Edit"}
          </Button>
        </div>
      </div>

      {widgets.length === 0 ? (
        <EmptyState>
          No widgets yet. Click <strong>Edit</strong> →{" "}
          <strong>Add widget</strong>.
        </EmptyState>
      ) : (
        <div ref={containerRef}>
          {mounted ? (
            // One batched fetch for all aggregate widgets (distributed via
            // context), instead of one server round-trip per widget.
            <WidgetDataProvider dashboardId={dashboardId} widgets={widgets}>
              <ResponsiveGridLayout
                className="layout"
                width={width}
                layouts={layouts}
                breakpoints={BREAKPOINTS}
                cols={COLS}
                rowHeight={80}
                margin={[12, 12]}
                dragConfig={{
                  enabled: editing,
                  cancel: "button, input, select, textarea, a, [role=button]",
                }}
                resizeConfig={{ enabled: editing }}
                onDragStart={beginEdit}
                onDragStop={endEdit}
                onResizeStart={beginEdit}
                onResizeStop={endEdit}
              >
                {widgets.map((w) => (
                  <div key={w.id}>
                    <DashboardWidget
                      widget={w}
                      dashboardId={dashboardId}
                      editing={editing}
                      boards={boards}
                    />
                  </div>
                ))}
              </ResponsiveGridLayout>
            </WidgetDataProvider>
          ) : null}
        </div>
      )}
      <WidgetConfigSheet
        dashboardId={dashboardId}
        boards={boards}
        open={addOpen}
        onOpenChange={setAddOpen}
      />
    </div>
  );
}
