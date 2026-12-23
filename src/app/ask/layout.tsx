import { desktopBuildId } from "@/lib/env.server";
import { DesktopDeploymentNotice } from "@/components/settings/desktop/deployment-notice";
import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AskRailDrawer } from "@/components/ai/ask/AskRailDrawer";
import { AskRailData } from "@/components/ai/ask/AskRailData";
import { PrismLight } from "@/components/shell/prism-light";
import { Brand } from "@/components/brand/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import { ThemePresetSync } from "@/components/theme-preset-sync";
import { Toaster } from "@/components/ui/sonner";
import { getUser } from "@/lib/auth/session";
import {
  getUserThemePresetCached,
  getUserThemeReachCached,
} from "@/lib/profile/queries-cached";
import {
  DEFAULT_THEME_PRESET,
  DEFAULT_THEME_REACH,
  type ThemePresetId,
  type ThemeReachId,
} from "@/lib/theme/presets";

/**
 * Layout B for the full-page Agents surface. `/ask` lives OUTSIDE the `(app)`
 * route group on purpose: `(app)/layout.tsx` wraps every child in the
 * AuthenticatedShell (Monolith sidebar + header), but layout B needs the
 * conversation rail *in place of* that nav. So this layout owns the whole frame
 * — matching the repo precedent that `admin`/`home` also stay outside `(app)`.
 *
 * It owns the frame, but not a bespoke surface model: it mirrors `AppShell`
 * exactly — the wash paints on the root, the rail is transparent atmosphere
 * with no divider, and `<main>` is the single inset opaque card on the same
 * `mr-2 mb-2 ml-1` gutter. That gutter has no `mt-*` because, as in the shell,
 * the transparent `h-14` header above it supplies the top inset: that band IS
 * where the wash reads across the top of the page. Without it the card starts
 * at y=0 and everything right of the rail is opaque from the very top edge.
 * The band carries the theme toggle and, on narrow screens, the conversation
 * drawer trigger. `<main>` stays `overflow-hidden`, not `auto`:
 * `/ask` delegates scrolling to `MessageList`, and a card-level scroller would
 * stack a second scrollbar on the same axis. Because it IS a scroll container
 * though, globals.css's `main { scrollbar-gutter: stable }` would reserve 10px
 * inside the card's right border that can never hold a scrollbar — on top of
 * the 10px `MessageList` legitimately reserves. `[scrollbar-gutter:auto]` opts
 * this one out; the real scroller keeps the stable gutter.
 *
 * The rail's *geometry* mirrors `src/components/sidebar.tsx` for the same
 * reason: the owner navigates between `/ask` and the rest of the app, so any
 * difference in width or gutter reads as the wordmark jumping sideways. Hence
 * `w-60` and the shell's `min-h-14 gap-1 px-3 py-2` brand row, with the rail's
 * own rows on the same `px-3` column. The brand row copies the shell's `min-h`
 * floor rather than a fixed `h-14`: with only the ~24px wordmark inside, the
 * floor is what makes it resolve to the same 56px as the `h-14` header beside
 * it, so wordmark and theme toggle sit on one baseline. `/ask` copies the
 * *expanded* state on wide screens and moves the same rail into a drawer below
 * the shell's md breakpoint.
 *
 * The frame is static (prerendered into the Cache Components shell); the rail's
 * per-user data and the page's thread both stream behind Suspense. Auth is
 * guarded by `requireUser()` inside the rail data component.
 */
/** `/ask` owns its own frame, so it also mounts the preset sync the app shell
 *  provides everywhere else. Unawaited and behind its own null fallback — see
 *  AuthenticatedShell. */
function resolveUserThemePreset(): Promise<ThemePresetId> {
  return getUser().then((user) =>
    user ? getUserThemePresetCached(user.id) : DEFAULT_THEME_PRESET,
  );
}

/** The reach twin of the preset promise above; same unawaited shape. */
function resolveUserThemeReach(): Promise<ThemeReachId> {
  return getUser().then((user) =>
    user ? getUserThemeReachCached(user.id) : DEFAULT_THEME_REACH,
  );
}

export default function AskLayout({ children }: { children: React.ReactNode }) {
  const rail = (
    <>
      <div className="flex min-h-14 shrink-0 items-center gap-1 px-3 py-2">
        <Brand />
      </div>
      <Link
        href="/my-work"
        className="text-muted-foreground hover:text-foreground flex items-center gap-2 px-3 py-3 text-sm transition-colors"
      >
        <ArrowLeft className="size-4" /> Back to Monolith
      </Link>
      <Suspense
        fallback={
          <div className="text-muted-foreground px-3 py-3 text-xs">
            Loading conversations…
          </div>
        }
      >
        <AskRailData />
      </Suspense>
    </>
  );

  return (
    <div className="app-wash flex h-svh w-full overflow-hidden">
      <PrismLight />
      <Suspense fallback={null}>
        <ThemePresetSync
          preset={resolveUserThemePreset()}
          reach={resolveUserThemeReach()}
        />
      </Suspense>
      {/* `chrome-scope` on the rail and the header band, as in AppShell: both
          are painted on the wash, which in light mode is the bold frame. */}
      <aside className="chrome-scope hidden w-60 shrink-0 flex-col md:flex">
        {rail}
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="chrome-scope flex h-14 shrink-0 items-center justify-end gap-2 px-4">
          <AskRailDrawer>{rail}</AskRailDrawer>
          <ThemeToggle />
        </header>
        <main className="content-glow bg-content-surface border-content-edge shadow-content-lift mr-2 mb-2 ml-1 flex min-h-0 min-w-0 flex-1 [scrollbar-gutter:auto] flex-col overflow-hidden rounded-xl border">
          <Suspense fallback={null}>{children}</Suspense>
        </main>
      </div>
      {/* `/ask` sits outside the `(app)` group, so it inherits nothing from
          that group's layout — including the app-wide toaster. Without this
          mount, the header ThemeToggle's `toast.error` for a reverted preset
          renders into a toaster that is not on the page. Mirrors admin/layout.tsx. */}
      <Toaster />
      <DesktopDeploymentNotice build={desktopBuildId()} />
    </div>
  );
}
