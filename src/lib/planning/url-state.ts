/**
 * Write in-page view state (tab, filter, sort, open panel) to the URL with the
 * History API. Next.js syncs it into `useSearchParams()` without re-running the
 * server component, so a toggle costs no request (AGENTS.md working agreement 5).
 * A null value removes the parameter.
 */
export function setUrlParams(
  patch: Record<string, string | null>,
  mode: "push" | "replace" = "replace",
): void {
  const url = new URL(window.location.href);
  for (const [key, value] of Object.entries(patch)) {
    if (value === null || value === "") url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  }
  if (mode === "push") window.history.pushState(null, "", url);
  else window.history.replaceState(null, "", url);
}
