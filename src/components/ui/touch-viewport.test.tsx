import { renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useTouchViewport } from "./touch-viewport";

it("tracks keyboard space and panning without locking pinch zoom or leaving global styles behind", () => {
  const viewport = Object.assign(new EventTarget(), {height: 510, offsetTop: 75, scale:1});
  vi.stubGlobal("visualViewport", viewport);
  vi.stubGlobal("matchMedia", () => ({matches:true}));
  try {
    const {unmount} = renderHook(useTouchViewport);
    const style = document.documentElement.style;
    expect(style.getPropertyValue("--visible-height")).toBe("510px");
    viewport.offsetTop = 120;
    viewport.dispatchEvent(new Event("scroll"));
    expect(style.getPropertyValue("--visible-top")).toBe("120px");
    viewport.scale=2;
    viewport.height=220;
    viewport.dispatchEvent(new Event("resize"));
    expect(style.getPropertyValue("--visible-height")).not.toBe("220px");
    unmount();
    expect(style.getPropertyValue("--visible-height")).toBe("");
    expect(style.getPropertyValue("--visible-top")).toBe("");
  } finally {
    vi.unstubAllGlobals();
  }
});