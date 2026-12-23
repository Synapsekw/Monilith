import { render, screen, fireEvent } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { NameResizeHandle } from "./NameResizeHandle";

test("the Name separator has its own touch target and a single-tap fit action", () => {
  const onAutoFit = vi.fn();
  const onResizeEnd = vi.fn();
  render(
    <NameResizeHandle
      width={200}
      onAutoFit={onAutoFit}
      onResize={vi.fn()}
      onResizeEnd={onResizeEnd}
    />,
  );
  const handle = screen.getByRole("separator");
  expect(handle).toHaveClass("pointer-coarse:w-11");
  fireEvent.pointerDown(handle, { clientX: 120 });
  fireEvent.pointerUp(window);
  expect(onResizeEnd).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Auto-fit Name column" }));
  expect(onAutoFit).toHaveBeenCalledExactlyOnceWith();
});
