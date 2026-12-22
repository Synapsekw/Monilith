# iPad web app implementation plan

**Goal** — Let visitors and signed-in users install Monolith from Safari on iPad.

**Architecture** — Use one Next.js Server Component with a slot for the existing desktop releases. The public page streams the desktop slot and Settings supplies its existing resolved downloads. Use Tailwind, Lucide and the existing Keystone tokens.

## Global constraints

No new network requests, client script, dependencies, platform sniffing, or native builds. Preserve the manifest, both desktop sections and the settings URL.

## Execution DAG

One batch with one shared UI change. Its critical path runs from failing route tests through the shared component to browser checks and the repository gates. All consumers use the same instructions and require the same test cycle.

### Task 1 — Offer the iPad web app alongside the installers

**Interfaces** — Consumes `DesktopDownloads` and the existing root metadata. Produces `AppDownloads({ children })` in `src/components/settings/desktop/app-downloads.tsx` for `src/app/download/page.tsx` and `src/app/(app)/settings/desktop/page.tsx`.

- [ ] Assert the public shell shows iPad instructions while desktop releases are pending, Settings shows the guide after failed reads, and the footer and Settings label mention iPad. Run `pnpm exec vitest run --project unit src/app/download settings/desktop assembly-landing` and check the missing content failures.
- [ ] Wrap each desktop slot in `<AppDownloads>…</AppDownloads>`. Add an iPad region with an ordered list and Safari action names. Put it first on coarse pointers. Update page titles, `settings-nav-groups.ts`, `assembly-landing.tsx` and the desktop README together.
- [ ] Repeat the tests including `manifest.test.ts`, `pwa-metadata.test.ts` and `proxy.test.ts`. Check a tablet and desktop browser, including the icon and root launch URL. Commit the tested feature with a changelog entry and run `scripts/finish-task.sh`.
