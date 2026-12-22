import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, act, screen, fireEvent } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DesktopDeploymentNotice } from "./deployment-notice";
const toast = vi.hoisted(() => Object.assign(vi.fn(), { dismiss: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  toast.mockClear();
});
it("checks for cloud updates in a browser without requesting installer feeds", async () => {
  const request = vi.fn(async () => Response.json({ build: "new" }));
  vi.stubGlobal("fetch", request);
  vi.useFakeTimers();
  render(<DesktopDeploymentNotice build="old" />);
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(request).toHaveBeenCalledWith(
    "/desktop-build.json?workspace=1",
    expect.objectContaining({ credentials: "omit", cache: "no-store" }),
  );
  expect(toast).toHaveBeenCalledTimes(1);
});

it("uses the first live build as a baseline when the loaded build is missing", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(Response.json({ build: null }))
      .mockResolvedValueOnce(Response.json({ build: "first" }))
      .mockResolvedValueOnce(Response.json({ build: "second" })),
  );
  vi.useFakeTimers();
  render(<DesktopDeploymentNotice />);
  await act(() => vi.advanceTimersByTimeAsync(300000));
  expect(toast).not.toHaveBeenCalled();
  await act(() => vi.advanceTimersByTimeAsync(300000));
  expect(toast).toHaveBeenCalledTimes(1);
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
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(fetch).toHaveBeenCalledTimes(1);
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

it("skips startup and scheduled requests while offline or hidden", async () => {
  vi.stubGlobal("monolith", { isDesktop: true });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ build: "new" })),
  );
  vi.useFakeTimers();
  const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
  const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  try {
    render(<DesktopDeploymentNotice build="old" />);
    await act(() => vi.advanceTimersByTimeAsync(300000));
    hidden.mockReturnValue(false);
    online.mockReturnValue(false);
    await act(() => vi.advanceTimersByTimeAsync(300000));
    expect(fetch).not.toHaveBeenCalled();
    online.mockReturnValue(true);
    await act(() => vi.advanceTimersByTimeAsync(300000));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledTimes(1);
  } finally {
    hidden.mockRestore();
    online.mockRestore();
  }
});

it("waits for pending writes and explicit confirmation before refreshing from the toast", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ build: "new" })),
  );
  vi.useFakeTimers();
  const client = new QueryClient();
  const mutation = client.getMutationCache().build(client, {
    mutationFn: async () => undefined,
  });

  const reload = vi.fn();
  const location = Object.getOwnPropertyDescriptor(window, "location")!;
  Object.defineProperty(window, "location", {
    configurable: true,
    value: { ...window.location, reload },
  });
  try {
    render(
      <QueryClientProvider client={client}>
        <DesktopDeploymentNotice build="old" />
      </QueryClientProvider>,
    );
    await act(() => vi.advanceTimersByTimeAsync(0));
    const pending = mutation.execute(undefined);
    act(() => toast.mock.calls[0][1].action.onClick());
    expect(screen.getByRole("button", { name: "Refresh now" })).toBeDisabled();
    expect(reload).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await pending;
    act(() => toast.mock.calls[0][1].action.onClick());
    fireEvent.click(screen.getByRole("button", { name: "Refresh now" }));
    expect(reload).toHaveBeenCalledOnce();
  } finally {
    Object.defineProperty(window, "location", location);
  }
});
