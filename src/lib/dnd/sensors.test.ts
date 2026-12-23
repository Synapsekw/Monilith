import { renderHook } from "@testing-library/react";
import { KeyboardSensor, type PointerSensor } from "@dnd-kit/core";
import type { KeyboardCoordinateGetter } from "@dnd-kit/core";
import { expect, test } from "vitest";
import { useTouchAwareSensors } from "./sensors";

test("exposes a mouse PointerSensor and a long-press TouchSensor", () => {
  const { result } = renderHook(() => useTouchAwareSensors());
  const sensors = result.current;

  // dnd-kit's generic `SensorOptions` doesn't surface `activationConstraint`
  // (it lives on the per-sensor options type), so read it through a structural
  // view rather than the erased generic.
  type WithConstraint = {
    activationConstraint?: Record<string, number>;
  };
  const pointer = sensors.find((s) =>
    s.sensor.activators.some((a) => a.eventName === "onPointerDown"),
  );
  const touch = sensors.find((s) =>
    s.sensor.activators.some((a) => a.eventName === "onTouchStart"),
  );

  expect(pointer).toBeDefined();
  expect((pointer?.options as WithConstraint).activationConstraint).toEqual({
    distance: 6,
  });

  expect(touch).toBeDefined();
  // 200ms hold "lifts" the item; an 8px move within that window scrolls instead.
  expect((touch?.options as WithConstraint).activationConstraint).toEqual({
    delay: 200,
    tolerance: 8,
  });
});

test("stays pointer+touch only when no keyboard strategy is supplied", () => {
  const { result } = renderHook(() => useTouchAwareSensors());

  // THIS is the guard that the other eight drag surfaces are unchanged. They
  // all call the hook with no argument, so if this ever returns three sensors
  // the keyboard lift silently went live on Kanban, Gantt, Calendar, BoardTable
  // and ColumnOptionsDialog — geometries `sortableKeyboardCoordinates` does not
  // describe. It passes today and must keep passing; that is the point.
  expect(result.current).toHaveLength(2);
  expect(result.current.some((s) => s.sensor === KeyboardSensor)).toBe(false);
});

test("adds a KeyboardSensor carrying the supplied coordinate getter", () => {
  // A sentinel, not the real getter: the assertion is that the caller's
  // function reaches the sensor untouched, not what that function computes.
  const coordinateGetter = (() => ({
    x: 0,
    y: 0,
  })) as unknown as KeyboardCoordinateGetter;

  const { result } = renderHook(() =>
    useTouchAwareSensors({ keyboardCoordinateGetter: coordinateGetter }),
  );

  expect(result.current).toHaveLength(3);
  const keyboard = result.current.find((s) => s.sensor === KeyboardSensor);
  expect(keyboard).toBeDefined();
  expect(
    (keyboard?.options as { coordinateGetter?: KeyboardCoordinateGetter })
      .coordinateGetter,
  ).toBe(coordinateGetter);
});

/**
 * Referential stability of the sensor descriptors.
 *
 * dnd-kit puts them in `DndContext`'s INTERNAL context memo (via `activators`),
 * and every `useDraggable`/`useSortable` consumes that context. A fresh options
 * object per render therefore publishes a new internal context on every parent
 * render and re-renders EVERY draggable on the surface — every board row, every
 * Kanban card — straight through `React.memo`, which compares props, not
 * context. That is why the options objects are hoisted/memoized, not inline.
 */
test("returns the same sensor descriptors across re-renders", () => {
  const { result, rerender } = renderHook(() => useTouchAwareSensors());
  const first = result.current;

  rerender();

  expect(result.current).toBe(first);
});

test("stays stable when the same coordinate getter is passed again", () => {
  const coordinateGetter = (() => ({
    x: 0,
    y: 0,
  })) as unknown as KeyboardCoordinateGetter;
  const { result, rerender } = renderHook(
    ({ getter }) => useTouchAwareSensors({ keyboardCoordinateGetter: getter }),
    { initialProps: { getter: coordinateGetter } },
  );
  const first = result.current;

  rerender({ getter: coordinateGetter });

  expect(result.current).toBe(first);
});

test("the distance sensor cannot claim a primary finger before the hold sensor", () => {
  const { result } = renderHook(() => useTouchAwareSensors());
  const activators = result.current.flatMap((s) => s.sensor.activators);
  const pointer = activators.find(
    (a) => a.eventName === "onPointerDown",
  ) as (typeof PointerSensor.activators)[number];
  const activate = (pointerType: string, button = 0) =>
    pointer.handler(
      {
        nativeEvent: { pointerType, button, isPrimary: true },
      } as React.PointerEvent,
      {},
    );
  expect(activate("touch")).toBe(false);
  expect(activate("mouse")).toBe(true);
  expect(activate("pen")).toBe(true);
  expect(activate("mouse", 2)).toBe(false);
});
