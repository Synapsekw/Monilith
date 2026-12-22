# Windows preview implementation plan

**Goal** — Add an unsigned Windows x64 preview alongside both signed Mac downloads.

**Architecture** — Share the production Electron renderer, isolate native update policy by platform and publish a verified Windows installer through the existing public desktop bucket.

**Stack** — Electron, electron-builder NSIS, Windows Actions, Next.js server components and Vitest.

## Global constraints

The owner chose manual Windows updates. Never send Windows to a Mac installer. Keep the preload sandboxed and leave Mac versions and signing intact. Never send publication credentials to the runner.

## Execution DAG

Run A, B and C in parallel in isolated worktrees. A + B → D. C + D → E. Windows packaging and the web verification gates are the critical path. Initial web reads are two parallel bounded feed requests cached for 60 seconds. Opening help requires zero server reads.

### A. Windows runtime

Consumes Electron platform and argv. Produces a single window with win32 bridge and a manual Help menu.

- [ ] In desktop tests/windows-runtime.test.ts assert that launching on win32 never loads the updater and opening a board link restores the window. Run pnpm test before implementing.
- [ ] Branch in src/main/index.ts and menu.ts, handle protocol launch arguments and Windows file actions. Run pnpm typecheck, pnpm test and pnpm build. Commit the runtime.

### B. Test the shipped installer

Consumes package.json version. Produces Monolith-<version>-windows-x64.exe and windows-preview.json with version and sha256.

- [ ] In desktop tests/windows-preview.test.ts assert the NSIS target, manual channel and filename before adding the target in electron-builder.yml and protocol registration in build/installer.nsh.
- [ ] In .github/workflows/windows.yml run the pinned toolchain, pnpm package:windows and scripts/test-windows-install.ps1. Use Playwright tests/packaged.spec.ts against the installed executable. Retain the two files only after uninstall succeeds.

### C. Shared web page

Consumes two independent releases. Produces the same platform-specific download controls at /download and /settings/desktop.

- [ ] Test manual update copy, trusted URLs, platform-specific version display and independent outages. Add the bounded JSON reader under src/lib/desktop and shared controls under src/components/settings/desktop. Update both pages and landing CTA.
- [ ] Run the desktop tests, inspect desktop and mobile layouts and record the user-facing change.

### D. Publish the tested Windows build

Consumes the Windows Actions artifact. Produces a public, verified installer and manifest.

- [ ] Verify the digest before uploading. Refuse conflicting versioned objects and downgrades. Test publisher failures before using the production bucket.
- [ ] Read back the public installer bytes and compare the digest. Update only the Windows manifest and read it back.

### E. Release review

Consumes the public URLs and tested web code. Produces the desktop and website PRs.

- [ ] Check live links in the local production UI, then run scripts/finish-task.sh. Verify CI and provide the owner with the website promotion PR and a manual install check.
