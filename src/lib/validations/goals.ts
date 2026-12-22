import * as z from "zod";

export const goalProgressMode = z.enum([
  "manual_number",
  "manual_percent",
  "auto_subgoals",
  "auto_boards",
]);
export const goalStatus = z.enum(["on_track", "at_risk", "off_track", "done"]);

const name = z.string().trim().min(1, "Name is required").max(200);
const percent = z.number().min(0).max(100);
const uuid = z.string().uuid();

type Pairs = {
  startDate?: string | null;
  dueDate?: string | null;
  startValue?: number | null;
  targetValue?: number | null;
};

/**
 * Rules over two fields. An update may carry one half of a pair, which cannot
 * be judged here, so the goal panel always sends both.
 */
function checkPairs(v: Pairs, ctx: z.RefinementCtx) {
  if (v.startDate && v.dueDate && v.dueDate < v.startDate)
    ctx.addIssue({
      code: "custom",
      path: ["dueDate"],
      message: "The due date is before the start date.",
    });
  if (v.startValue != null && v.startValue === v.targetValue)
    ctx.addIssue({
      code: "custom",
      path: ["targetValue"],
      message: "Enter a target that differs from the starting number.",
    });
}

export const createGoalSchema = z
  .object({
    name,
    progressMode: goalProgressMode,
    ownerId: uuid.optional(),
    parentGoalId: uuid.nullable().optional(),
    workspaceId: uuid.nullable().optional(),
    status: goalStatus.optional(),
    startValue: z.number().nullable().optional(),
    currentValue: z.number().nullable().optional(),
    targetValue: z.number().nullable().optional(),
    unit: z.string().max(40).nullable().optional(),
    percent: percent.nullable().optional(),
    startDate: z.string().nullable().optional(),
    dueDate: z.string().nullable().optional(),
  })
  .superRefine(checkPairs);

export const updateGoalSchema = z
  .object({
    goalId: uuid,
    name: name.optional(),
    description: z.string().max(2000).nullable().optional(),
    ownerId: uuid.optional(),
    parentGoalId: uuid.nullable().optional(),
    workspaceId: uuid.nullable().optional(),
    progressMode: goalProgressMode.optional(),
    status: goalStatus.optional(),
    startValue: z.number().nullable().optional(),
    currentValue: z.number().nullable().optional(),
    targetValue: z.number().nullable().optional(),
    unit: z.string().max(40).nullable().optional(),
    percent: percent.nullable().optional(),
    startDate: z.string().nullable().optional(),
    dueDate: z.string().nullable().optional(),
  })
  .superRefine(checkPairs);

export const deleteGoalSchema = z.object({ goalId: uuid });

export const setGoalLinksSchema = z.object({
  goalId: uuid,
  links: z
    .array(
      z.object({
        boardId: uuid,
        doneColumnId: uuid.nullable(),
        doneOptionIds: z.array(uuid),
      }),
    )
    .max(200),
});
