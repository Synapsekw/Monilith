import { describe, expect, it } from "vitest";
import {
  dueText,
  elapsedFraction,
  formatDay,
  paceText,
  percent,
} from "@/lib/planning/pace";

const S = "2026-01-01";
const E = "2026-01-11"; // ten days

describe("elapsedFraction", () => {
  it("runs from 0 on the start day to 1 on the due day and stays inside", () => {
    expect(elapsedFraction(S, E, "2025-12-20")).toBe(0);
    expect(elapsedFraction(S, E, S)).toBe(0);
    expect(elapsedFraction(S, E, "2026-01-06")).toBe(0.5);
    expect(elapsedFraction(S, E, E)).toBe(1);
    expect(elapsedFraction(S, E, "2026-02-01")).toBe(1);
  });
  it("is null without a usable window", () => {
    expect(elapsedFraction(null, E, S)).toBeNull();
    expect(elapsedFraction(S, null, S)).toBeNull();
    expect(elapsedFraction(S, S, S)).toBeNull();
    expect(elapsedFraction(E, S, S)).toBeNull();
  });
});

describe("percent", () => {
  it("reads 100% only when finished", () => {
    expect([null, 0, 199 / 200, 1].map(percent)).toEqual([
      "",
      "0%",
      "99%",
      "100%",
    ]);
  });
});

describe("paceText", () => {
  const at = (progress: number | null, today: string) =>
    paceText({ progress, start: S, end: E, today });
  it("compares progress with time used", () => {
    expect(at(0.5, "2026-01-06")).toBe("On pace");
    expect(at(0.38, "2026-01-06")).toBe("12 points behind pace");
    expect(at(0.51, "2026-01-06")).toBe("1 point ahead of pace");
  });
  it("never rounds a real shortfall to On pace, since health says at risk", () => {
    expect(at(0.499, "2026-01-06")).toBe("1 point behind pace");
  });
  it("is late only after the due day, and not when complete", () => {
    expect(at(0.9, E)).toBe("10 points behind pace");
    expect(at(0.9, "2026-01-12")).toBe("1 day past the due date");
    expect(at(1, "2026-02-01")).toBe("Complete");
  });
  it("says what is missing", () => {
    expect(at(null, "2026-01-06")).toBe("No progress recorded");
    expect(paceText({ progress: 0.2, start: null, end: null, today: S })).toBe(
      "No dates, so no pace",
    );
    expect(paceText({ progress: null, start: null, end: null, today: S })).toBe(
      "No dates or progress yet",
    );
  });
});

describe("dueText and formatDay", () => {
  it("words the distance to a date", () => {
    expect(dueText(null, S)).toBe("");
    expect(dueText("2025-12-31", S)).toBe("1 day late");
    expect(dueText(S, S)).toBe("today");
    expect(dueText("2026-01-02", S)).toBe("tomorrow");
    expect(dueText("2026-03-02", S)).toBe("in 60 days");
    expect(dueText("2026-05-01", S)).toBe("in 4 months");
  });
  it("adds the year only when it differs", () => {
    expect(formatDay("2026-01-11", S)).toBe("Jan 11");
    expect(formatDay("2027-01-11", S)).toBe("Jan 11, 2027");
  });
});
