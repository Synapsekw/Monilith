import * as z from "zod";

const uuid = z.string().uuid();
const name = z
  .string()
  .trim()
  .min(1, "Give the portfolio a name.")
  .max(100, "Use 100 characters or fewer for the name.");
const description = z
  .string()
  .trim()
  .max(500, "Use 500 characters or fewer for the description.")
  .nullable();

export const prioritySchema = z.enum(["low", "medium", "high", "critical"]);
export const healthSchema = z.enum(["on_track", "at_risk", "off_track"]);
export const doneOptionIdsSchema = z.array(z.string().min(1)).max(50);

/** Boards one add may name: each costs a write. */
export const ADD_BOARDS_MAX = 50;
/** Overdue items one request may ask for; the database allows no more. */
export const OVERDUE_PAGE_MAX = 100;

export const createPortfolioSchema = z.object({ name });

export const updatePortfolioSchema = z.object({
  portfolioId: uuid,
  name,
  description,
});

export const deletePortfolioSchema = z.object({ portfolioId: uuid });

export const boardIdsSchema = z
  .array(uuid)
  .max(ADD_BOARDS_MAX, `Add up to ${ADD_BOARDS_MAX} boards at a time.`);
export const addBoardsSchema = z.object({
  portfolioId: uuid,
  boardIds: boardIdsSchema.min(1, "Choose at least one board."),
});

export const overdueItemsSchema = z.object({
  portfolioId: uuid,
  limit: z.number().int().min(1).max(OVERDUE_PAGE_MAX).default(50),
  offset: z.number().int().min(0).default(0),
});

export const addBoardSchema = z.object({
  portfolioId: uuid,
  boardId: uuid,
  doneColumnId: uuid.nullable(),
  doneOptionIds: doneOptionIdsSchema,
});

export const removePlacementSchema = z.object({
  placementId: uuid,
  portfolioId: uuid,
});

export const updatePlacementSchema = z.object({
  placementId: uuid,
  portfolioId: uuid,
  ownerUserId: uuid.nullable().optional(),
  priority: prioritySchema.nullable().optional(),
  budget: z.number().finite().nonnegative().nullable().optional(),
  healthOverride: healthSchema.nullable().optional(),
  statusNote: z.string().trim().max(280).nullable().optional(),
  doneColumnId: uuid.nullable().optional(),
  doneOptionIds: doneOptionIdsSchema.optional(),
});

/** A removed placement, as the screen last showed it, to put back. */
export const restorePlacementSchema = z.object({
  portfolioId: uuid,
  boardId: uuid,
  position: z.number().finite(),
  ownerUserId: uuid.nullable(),
  priority: prioritySchema.nullable(),
  budget: z.number().finite().nonnegative().nullable(),
  healthOverride: healthSchema.nullable(),
  statusNote: z.string().max(280).nullable(),
  doneColumnId: uuid.nullable(),
  doneOptionIds: doneOptionIdsSchema,
});
