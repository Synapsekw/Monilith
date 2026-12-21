import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import DesktopSettingsPage from "./page";
import { getDesktopRelease } from "@/lib/desktop/read-release";

afterEach(() => vi.unstubAllGlobals());
const feed = (body: string) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(body)),
  );

describe("Desktop settings page", () => {
  it("only links to verified releases for both Macs", async () => {
    feed("version: 1.1.12\nmonolithNotarized: true\n");
    render(await DesktopSettingsPage());
    for (const [label, arch] of [
      ["Apple Silicon", "arm64"],
      ["Intel", "x64"],
    ]) {
      expect(
        screen.getByRole("link", { name: new RegExp(label) }),
      ).toHaveAttribute(
        "href",
        "https://releases.monolith.works/desktop/Monolith-1.1.12-" +
          arch +
          ".dmg",
      );
    }
    expect(screen.getByText(/Latest version 1.1.12/)).toBeInTheDocument();
    expect(screen.getByText(/automatically/i)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/xattr|Terminal/);
  });
  it.each([
    "version: 1.0.1\n",
    "version: 1.1.0\n",
    "version: 1.0.1\nmonolithNotarized: true\n",
    "version: ../../evil\nmonolithNotarized: true\n",
  ])("hides unverified installers for %s", async (body) => {
    feed(body);
    render(await DesktopSettingsPage());
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(document.body.textContent).not.toMatch(/xattr|Terminal/);
  });
  it("returns no release when offline", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    expect(await getDesktopRelease()).toBeNull();
  });
});
