import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";

import { usePhoneWidth } from "./use-media-query";

afterEach(() => vi.unstubAllGlobals());

describe("usePhoneWidth", () => {
  it("follows the 640px breakpoint and its changes", () => {
    let matches = true;
    let notify = () => {};
    const matchMedia = vi.fn(() => ({
      get matches() {
        return matches;
      },
      addEventListener: (_: string, cb: () => void) => {
        notify = cb;
      },
      removeEventListener: () => {},
    }));
    vi.stubGlobal("matchMedia", matchMedia);
    const { result } = renderHook(() => usePhoneWidth());
    expect(matchMedia).toHaveBeenCalledWith("(max-width: 639px)");
    expect(result.current).toBe(true);
    act(() => {
      matches = false;
      notify();
    });
    expect(result.current).toBe(false);
  });
});
