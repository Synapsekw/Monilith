import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import DesktopSettingsPage from "./page";
import { getDesktopRelease } from "@/lib/desktop/read-release";

afterEach(() => vi.unstubAllGlobals());

const signedMac = "version: 1.1.12\nmonolithNotarized: true\n";
const preview = { version: "1.1.1", sha256: "0a".repeat(32) };

function releases(windows: Response, mac = new Response(signedMac)) {
  vi.stubGlobal("fetch", async (url: string) => {
    if (url === "https://releases.monolith.works/desktop/latest-mac.yml")
      return mac;
    if (url === "https://releases.monolith.works/desktop/windows-preview.json")
      return windows;
    throw new Error("Unexpected release feed");
  });
}

describe("Desktop settings page", () => {
  it("keeps iPad setup available when both desktop feeds fail", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    render(await DesktopSettingsPage());
    expect(screen.getAllByRole("status")).toHaveLength(2);
    const ipad = screen.getByRole("region", { name: /iPad/ });
    expect(ipad).toHaveTextContent(/Safari.*Share.*Add to Home Screen/);
    expect(ipad).toHaveTextContent(/Open as Web App/);
    expect(
      screen.getByRole("heading", { name: "Desktop & iPad" }),
    ).toBeVisible();
  });

  it("separates the unsigned Windows preview from signed Mac downloads", async () => {
    releases(Response.json(preview));
    render(await DesktopSettingsPage());
    const windows = screen.getByRole("region", { name: /windows/i });
    const link = within(windows).getByRole("link", { name: /windows x64/i });
    expect(link).toHaveAttribute(
      "href",
      "https://releases.monolith.works/desktop/Monolith-1.1.1-windows-x64.exe",
    );
    expect(link).toHaveAccessibleDescription(/unsigned preview.*SmartScreen/i);
    expect(windows).toHaveTextContent(/run the .exe/i);
    expect(windows).toHaveTextContent(/manual updates/i);
    expect(windows).toHaveTextContent(/Help → Download Updates/i);
    expect(windows).toHaveTextContent(/Ctrl\+Shift\+M/);
    expect(windows).toHaveTextContent(preview.sha256);
    expect(windows).not.toHaveTextContent(/automatic|notarized/i);
    const mac = screen.getByRole("region", { name: /macOS/i });
    expect(within(mac).getAllByRole("link")).toHaveLength(2);
    expect(mac).toHaveTextContent(/signed and notarized/i);
    expect(mac).toHaveTextContent(/automatically/i);
    expect(mac).toHaveTextContent(/⌘⇧M/);
  });

  it("explains the one-time Windows upgrade while preserving the installer warning", async () => {
    releases(Response.json({ ...preview, version: "1.2.0" }));
    render(await DesktopSettingsPage());
    const windows = screen.getByRole("region", { name: /windows/i });
    const link = within(windows).getByRole("link", { name: /windows x64/i });
    expect(link).toHaveAccessibleDescription(/unsigned.*SmartScreen/i);
    expect(windows).toHaveTextContent(/1.1.1.*once/i);
    expect(windows).toHaveTextContent(/download.*automatically.*quit/i);
    expect(windows).toHaveTextContent(/Help → Check for Updates/i);
    expect(windows).not.toHaveTextContent(/Help → Download Updates/i);
    expect(windows).toHaveTextContent(preview.sha256);
    expect(screen.getAllByRole("link")).toHaveLength(3);
  });

  it("keeps the preview available when the Mac feed is down", async () => {
    releases(Response.json(preview), new Response(null, { status: 503 }));
    render(await DesktopSettingsPage());
    expect(screen.getByRole("link", { name: /windows x64/i })).toBeVisible();
    expect(screen.queryByRole("link", { name: /Apple Silicon/ })).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent(/Mac downloads/i);
  });

  it.each([
    { ...preview, version: "../evil" },
    { ...preview, version: "1.2.3-beta" },
    { ...preview, version: "1.0" },
    { ...preview, version: "01.2.3" },
    { ...preview, sha256: "a".repeat(63) },
    { ...preview, sha256: "A".repeat(64) },
    { ...preview, sha256: "z".repeat(64) },
    { version: "1.1.1" },
    { ...preview, url: "https://example.org/installer.exe" },
  ])(
    "keeps both Mac links and rejects invalid Windows feed %j",
    async (data) => {
      releases(Response.json(data));
      render(await DesktopSettingsPage());
      expect(screen.getAllByRole("link")).toHaveLength(2);
      expect(screen.getByRole("status")).toHaveTextContent(
        /Windows downloads/i,
      );
    },
  );

  it.each(["win32", "darwin", undefined])(
    "compares a %s shell only to its own latest release",
    async (platform) => {
      vi.stubGlobal("monolith", { version: "1.1.1", platform });
      releases(Response.json(preview));
      render(await DesktopSettingsPage());
      const target = screen.getByRole("region", {
        name: platform === "win32" ? /windows/i : /macOS/i,
      });
      expect(target).toHaveTextContent(
        platform === "win32" ? /up to date/ : /update available/,
      );
      expect(screen.getAllByText(/You’re running/)).toHaveLength(1);
    },
  );

  it("only links to verified releases for both Macs", async () => {
    releases(Response.json(preview, { status: 503 }));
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
    expect(screen.queryByRole("link", { name: /windows/i })).toBeNull();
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
    releases(new Response(null, { status: 503 }), new Response(body));
    render(await DesktopSettingsPage());
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(document.body.textContent).not.toMatch(/xattr|Terminal/);
  });
  it("returns no release when offline", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    expect(await getDesktopRelease()).toBeNull();
  });
});
