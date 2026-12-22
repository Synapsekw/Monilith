"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import {
  FolderKanban,
  LayoutGrid,
  Monitor,
  Moon,
  Plus,
  Rows3,
  Settings,
  Sun,
  Wand2,
} from "lucide-react";
import {
  FOOTER,
  PLANNING,
  TOP,
  type NavLink,
} from "@/components/shell/nav-links";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { Kicker } from "@/components/ui/kicker";
import { useUIStore } from "@/stores/ui";
import { readRecentPages, recordRecentPage } from "@/lib/recent-pages";
import { searchItems, type ItemSearchResult } from "@/lib/search/item-search";

// Lazy: the SDK/action code for NL quick-actions loads only on first use.
const QuickAction = dynamic(
  () =>
    import("@/components/ai/actions/QuickAction").then((m) => m.QuickAction),
  { ssr: false },
);

const MIN_QUERY = 2;
const DEBOUNCE_MS = 200;
const MAX_RECENT = 5;
const SETTINGS: NavLink = {
  label: "Settings",
  href: "/settings",
  icon: Settings,
};

export function CommandPalette({
  boards,
  folders,
  workspaces,
  isGuest = false,
}: {
  /** A guest of the active org: creating boards and dashboards is refused by
   *  the database and org-wide Reports is empty for them, so neither is
   *  offered. Optional so every existing call site stays valid. */
  isGuest?: boolean;
  boards: { id: string; name: string }[];
  folders: { id: string; name: string }[];
  workspaces: { id: string; name: string }[];
}) {
  const open = useUIStore((s) => s.commandOpen);
  const setOpen = useUIStore((s) => s.setCommandOpen);
  const toggle = useUIStore((s) => s.toggleCommand);
  const setNewBoardOpen = useUIStore((s) => s.setNewBoardOpen);
  const setNewDashboardOpen = useUIStore((s) => s.setNewDashboardOpen);
  const router = useRouter();
  const pathname = usePathname();
  const { setTheme } = useTheme();
  const canCreate = Boolean(workspaces[0]?.id);

  const [query, setQuery] = useState("");
  const [items, setItems] = useState<ItemSearchResult[]>([]);
  // The term the current `items` correspond to. `searching` is derived from the
  // gap between the live query and this — no setState-in-effect for a spinner.
  const [resolvedTerm, setResolvedTerm] = useState("");
  // When true, the palette body swaps the command list for the NL action composer.
  const [actionMode, setActionMode] = useState(false);
  // Ignore out-of-order responses: only the latest issued request may commit.
  const requestId = useRef(0);

  const resetSearch = useCallback(() => {
    requestId.current += 1;
    setQuery("");
    setItems([]);
    setResolvedTerm("");
    setActionMode(false);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        // Closing via ⌘K clears the query so the palette reopens fresh.
        if (useUIStore.getState().commandOpen) resetSearch();
        toggle();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [toggle, resetSearch]);

  useEffect(() => {
    if (pathname) recordRecentPage(pathname);
  }, [pathname]);

  // Debounced server-backed item search. Sub-threshold queries never round-trip
  // (the group is hidden anyway); otherwise we wait DEBOUNCE_MS after the last
  // keystroke. setState happens only in the async callback, and the requestId
  // guard drops stale responses — no synchronous setState-in-effect.
  useEffect(() => {
    const term = query.trim();
    if (term.length < MIN_QUERY) return;
    const id = ++requestId.current;
    const handle = setTimeout(async () => {
      const results = await searchItems(term);
      if (requestId.current !== id) return;
      setItems(results);
      setResolvedTerm(term);
    }, DEBOUNCE_MS);
    return () => clearTimeout(handle);
  }, [query]);

  const handleOpenChange = (next: boolean) => {
    if (!next) resetSearch();
    setOpen(next);
  };

  const run = (fn: () => void) => {
    resetSearch();
    setOpen(false);
    fn();
  };

  const pages = [
    ...TOP,
    { label: "All boards", href: "/boards", icon: LayoutGrid },
    ...(isGuest ? PLANNING.filter((p) => p.guestVisible) : PLANNING),
    ...FOOTER,
    SETTINGS,
  ];
  const boardLinks: NavLink[] = boards.map((b) => ({
    label: b.name,
    href: `/boards/${b.id}`,
    icon: LayoutGrid,
  }));
  const folderLinks: NavLink[] = folders.map((f) => ({
    label: `${f.name} — command center`,
    href: `/folders/${f.id}`,
    icon: FolderKanban,
  }));
  // Recents are matched against what is offered right now, so nothing the
  // person has lost access to can appear. Read only while open.
  const byHref = new Map(
    [...pages, ...boardLinks, ...folderLinks].map((l) => [l.href, l]),
  );
  const recent = open
    ? readRecentPages()
        .filter((href) => href !== pathname)
        .flatMap((href) => byHref.get(href) ?? [])
        .slice(0, MAX_RECENT)
    : [];

  const go = (link: NavLink, prefix = "") => (
    <CommandItem
      key={link.href}
      value={`${prefix}${link.label} ${link.href}`}
      onSelect={() => run(() => router.push(link.href))}
    >
      <link.icon className="size-4" />
      <span className="truncate">{link.label}</span>
    </CommandItem>
  );

  const term = query.trim();
  const showItemsGroup = term.length >= MIN_QUERY;
  const searching = showItemsGroup && term !== resolvedTerm;

  return (
    <CommandDialog
      open={open}
      onOpenChange={handleOpenChange}
      title="Command palette"
      description="Search and run actions"
      // Multi-turn "Run a command": wider, anchored higher, and height-bounded
      // so a long conversation scrolls inside the panel instead of growing the
      // dialog off-screen. QuickAction itself owns the internal scroll region.
      className={actionMode ? "top-[8vh] max-h-[84vh] sm:max-w-2xl" : undefined}
    >
      {actionMode ? (
        <QuickAction
          onClose={() => {
            setActionMode(false);
            handleOpenChange(false);
          }}
        />
      ) : (
        <>
          <CommandInput
            placeholder="Search items or type a command…"
            value={query}
            onValueChange={setQuery}
          />
          <CommandList>
            <CommandEmpty>No results found.</CommandEmpty>
            {showItemsGroup && (
              <CommandGroup heading={<Kicker>Items</Kicker>} forceMount>
                {searching ? (
                  // value={query} keeps this status row visible under cmdk's filter.
                  <CommandItem value={query} disabled aria-live="polite">
                    <Rows3 className="size-4" /> Searching…
                  </CommandItem>
                ) : items.length === 0 ? (
                  <CommandItem value={query} disabled aria-live="polite">
                    <Rows3 className="size-4" /> No items match
                  </CommandItem>
                ) : (
                  items.map((it) => (
                    <CommandItem
                      key={it.id}
                      value={`item-${it.id} ${it.name} ${it.boardName}`}
                      onSelect={() =>
                        run(() =>
                          router.push(`/boards/${it.boardId}?item=${it.id}`),
                        )
                      }
                    >
                      <Rows3 className="size-4" />
                      <span className="truncate">{it.name}</span>
                      <span className="text-muted-foreground ml-auto truncate pl-2 text-xs">
                        {it.boardName}
                      </span>
                    </CommandItem>
                  ))
                )}
              </CommandGroup>
            )}
            {/* Hidden while searching: every recent page is also listed below. */}
            {!term && recent.length > 0 && (
              <CommandGroup heading={<Kicker>Recent</Kicker>}>
                {recent.map((link) => go(link, "recent "))}
              </CommandGroup>
            )}
            <CommandGroup heading={<Kicker>Actions</Kicker>}>
              <CommandItem
                value="run a command action"
                onSelect={() => {
                  requestId.current += 1;
                  setQuery("");
                  setItems([]);
                  setResolvedTerm("");
                  setActionMode(true);
                }}
              >
                <Wand2 className="size-4" /> Run a command…
              </CommandItem>
            </CommandGroup>
            <CommandGroup heading={<Kicker>Go to</Kicker>}>
              {pages.map((link) => go(link))}
            </CommandGroup>
            {boardLinks.length > 0 && (
              <CommandGroup heading={<Kicker>Boards</Kicker>}>
                {boardLinks.map((link) => go(link, "board "))}
              </CommandGroup>
            )}
            {folderLinks.length > 0 && (
              <CommandGroup heading={<Kicker>Folders</Kicker>}>
                {folderLinks.map((link) => go(link, "folder "))}
              </CommandGroup>
            )}
            {isGuest ? null : (
              <CommandGroup heading={<Kicker>Create</Kicker>}>
                <CommandItem
                  disabled={!canCreate}
                  onSelect={() => run(() => setNewBoardOpen(true))}
                >
                  <Plus className="size-4" /> New board
                </CommandItem>
                <CommandItem
                  disabled={!canCreate}
                  onSelect={() =>
                    run(() => {
                      router.push("/dashboards");
                      setNewDashboardOpen(true);
                    })
                  }
                >
                  <Plus className="size-4" /> New dashboard
                </CommandItem>
              </CommandGroup>
            )}
            <CommandSeparator />
            <CommandGroup heading={<Kicker>Theme</Kicker>}>
              <CommandItem onSelect={() => run(() => setTheme("light"))}>
                <Sun className="size-4" /> Light
              </CommandItem>
              <CommandItem onSelect={() => run(() => setTheme("dark"))}>
                <Moon className="size-4" /> Dark
              </CommandItem>
              <CommandItem onSelect={() => run(() => setTheme("system"))}>
                <Monitor className="size-4" /> System
              </CommandItem>
            </CommandGroup>
          </CommandList>
        </>
      )}
    </CommandDialog>
  );
}
