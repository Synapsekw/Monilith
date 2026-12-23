import { describe, expect, it } from "vitest";
import { createGoalSchema, updateGoalSchema } from "./goals";

const base = { name: "Goal", progressMode: "manual_number" as const };
const goalId = "11111111-1111-4111-8111-111111111111";
const issues = (r: ReturnType<typeof createGoalSchema.safeParse>) =>
  r.success ? [] : r.error.issues.map((i) => i.path.join("."));

describe("goal pairs", () => {
  it("refuses a due date before the start date, on create and update", () => {
    const dates = { startDate: "2026-02-02", dueDate: "2026-02-01" };
    expect(issues(createGoalSchema.safeParse({ ...base, ...dates }))).toEqual([
      "dueDate",
    ]);
    expect(updateGoalSchema.safeParse({ goalId, ...dates }).success).toBe(
      false,
    );
  });
  it("allows the same day, and one date alone", () => {
    for (const dates of [
      { startDate: "2026-02-02", dueDate: "2026-02-02" },
      { startDate: null, dueDate: "2026-02-01" },
      { dueDate: "2026-02-01" },
    ])
      expect(updateGoalSchema.safeParse({ goalId, ...dates }).success).toBe(
        true,
      );
  });
  it("refuses a target equal to the start, and allows a lower one", () => {
    const t = (startValue: number, targetValue: number) =>
      issues(createGoalSchema.safeParse({ ...base, startValue, targetValue }));
    expect(t(5, 5)).toEqual(["targetValue"]);
    expect(t(9, 4)).toEqual([]);
  });
  it("leaves a goal without numbers alone", () => {
    expect(
      issues(
        createGoalSchema.safeParse({
          name: "Goal",
          progressMode: "manual_percent",
          startValue: null,
          targetValue: null,
        }),
      ),
    ).toEqual([]);
  });
});
