/**
 * The page wrapper: one gutter and one reading width for every page that is a
 * column of content (lists, card grids, index pages). A page that IS a canvas
 * (a board, the time card, the workload grid, a folder's command center) runs
 * edge to edge instead and uses only `PAGE_GUTTER` where it needs a margin.
 *
 * A route's `loading.tsx` uses the same constant, so nothing shifts when the
 * page arrives.
 */
export const PAGE_GUTTER = "p-4 md:p-6";
export const PAGE_CLASS = `mx-auto flex w-full max-w-6xl flex-col gap-6 ${PAGE_GUTTER}`;
