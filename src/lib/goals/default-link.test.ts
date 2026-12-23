import { expect, it } from "vitest";
import { defaultGoalLink } from "./default-link";

const col = (id: string, ...labels: string[]) => ({
  id,
  name: id,
  options: labels.map((label) => ({
    id: `${id}-${label}`,
    label,
    color: "#000",
  })),
});

it("prefers the column that has a done status", () => {
  expect(
    defaultGoalLink("b", [col("prio", "High"), col("status", "Open", "Done")]),
  ).toEqual({
    boardId: "b",
    doneColumnId: "status",
    doneOptionIds: ["status-Done"],
  });
});

it("never counts every status as done when none looks done", () => {
  expect(defaultGoalLink("b", [col("s", "Open", "Waiting")])).toEqual({
    boardId: "b",
    doneColumnId: "s",
    doneOptionIds: [],
  });
  expect(defaultGoalLink("b", []).doneColumnId).toBeNull();
});
