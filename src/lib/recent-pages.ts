/**
 * Pages this browser visited last, newest first. Only paths are stored: names
 * are resolved against what the person can open now, so a deleted, renamed or
 * no longer shared page never shows from here.
 */
const KEY = "monolith:recent-pages";
const MAX = 20;

export function readRecentPages(): string[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(raw)
      ? raw.filter((v): v is string => typeof v === "string")
      : [];
  } catch {
    // Storage blocked or malformed: recents are a convenience, not a feature
    // to fail over.
    return [];
  }
}

export function recordRecentPage(path: string): void {
  try {
    const next = [path, ...readRecentPages().filter((p) => p !== path)];
    localStorage.setItem(KEY, JSON.stringify(next.slice(0, MAX)));
  } catch {
    // Same: nothing to do when storage is unavailable.
  }
}
