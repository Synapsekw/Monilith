import { render, act } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DesktopDeploymentNotice } from "./deployment-notice";
const toast = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast }));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  toast.mockClear();
});
it("never polls in an ordinary browser", async () => {
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  vi.useFakeTimers();
  render(<DesktopDeploymentNotice build="old" />);
  await act(() => vi.advanceTimersByTimeAsync(600000));
  expect(request).not.toHaveBeenCalled();
});
it("offers a single safe refresh when production changes while working", async () => {
  vi.stubGlobal("monolith", { isDesktop: true });
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(Response.json({ build: "old" }))
      .mockImplementation(async () => Response.json({ build: "new" })),
  );
  vi.useFakeTimers();
  render(<DesktopDeploymentNotice build="old" />);
  await act(() => vi.advanceTimersByTimeAsync(300000));
  expect(toast).not.toHaveBeenCalled();
  await act(() => vi.advanceTimersByTimeAsync(600000));
  expect(toast).toHaveBeenCalledTimes(1);
  expect(toast).toHaveBeenCalledWith(
    expect.any(String),
    expect.objectContaining({
      action: expect.objectContaining({ label: "Refresh" }),
    }),
  );
});
