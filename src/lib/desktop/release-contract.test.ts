import { describe, expect, it } from "vitest";
import {
  compareShellVersions,
  validateDesktopRelease,
} from "./release-contract";

describe("validateDesktopRelease", () => {
  const valid = {
    minSupportedShell: "1.0.0",
    latestShell: "1.2.0",
    notes: "n",
    downloads: {
      macArm64: "https://example.com/a.dmg",
      macX64: "https://example.com/x.dmg",
    },
  };

  it("accepts a well-formed contract", () => {
    expect(validateDesktopRelease(valid)).toEqual([]);
  });

  it("rejects a non-semver version", () => {
    expect(
      validateDesktopRelease({ ...valid, latestShell: "1.2" }),
    ).toContainEqual(expect.stringContaining("latestShell"));
  });

  it("rejects a missing field", () => {
    expect(
      validateDesktopRelease({ minSupportedShell: "1.0.0", notes: "n" }),
    ).toContainEqual(expect.stringContaining("latestShell"));
  });

  it("rejects minSupportedShell newer than latestShell", () => {
    // This state hard-blocks every installed shell and points it at a version
    // that does not exist.
    expect(
      validateDesktopRelease({
        ...valid,
        minSupportedShell: "2.0.0",
        latestShell: "1.9.9",
      }),
    ).toContainEqual(expect.stringContaining("must be <="));
  });

  it("rejects a missing downloads block", () => {
    const { downloads: _omitted, ...withoutDownloads } = valid;
    expect(validateDesktopRelease(withoutDownloads)).toContainEqual(
      expect.stringContaining("downloads"),
    );
  });

  it("rejects a missing architecture", () => {
    // Shipping only one arch silently breaks every user on the other one.
    expect(
      validateDesktopRelease({
        ...valid,
        downloads: { macArm64: "https://example.com/a.dmg" },
      }),
    ).toContainEqual(expect.stringContaining("macX64"));
  });

  it("rejects a plain-http installer URL", () => {
    // The user executes whatever this URL returns, so http is a code-execution
    // vector, not a style preference.
    expect(
      validateDesktopRelease({
        ...valid,
        downloads: { ...valid.downloads, macX64: "http://example.com/x.dmg" },
      }),
    ).toContainEqual(expect.stringContaining("https"));
  });

  it("rejects a non-object", () => {
    expect(validateDesktopRelease(null)).toEqual(["not an object"]);
    expect(validateDesktopRelease("1.0.0")).toEqual(["not an object"]);
  });
});

describe("compareShellVersions", () => {
  it("orders patch numbers numerically, not lexically", () => {
    // Lexical string comparison would wrongly say "1.0.10" < "1.0.9".
    expect(compareShellVersions("1.0.10", "1.0.9")).toBeGreaterThan(0);
    expect(compareShellVersions("1.0.9", "1.0.10")).toBeLessThan(0);
  });

  it("handles equal versions", () => {
    expect(compareShellVersions("1.0.0", "1.0.0")).toBe(0);
  });

  it("orders by major version first", () => {
    expect(compareShellVersions("2.0.0", "1.9.9")).toBeGreaterThan(0);
  });

  it("orders by minor version when major is equal", () => {
    expect(compareShellVersions("1.2.0", "1.1.9")).toBeGreaterThan(0);
  });
});
