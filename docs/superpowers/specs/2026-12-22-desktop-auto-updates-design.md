# Desktop and cloud updates

## Goals

Every production deployment supplies the workspace for Mac, Windows and the browser, including changes without changelog entries. A launch or refresh loads production. While an older workspace is open, show one actionable notice for the current deployment. If several releases land before a check, loading the newest one includes all of their changes. A deliberate navigation to another page in the sidebar can pick up the new build when no edit, dialog or save is active. Never reload on a timer.

Native releases remain independent. Windows 1.1.1 needs one installer upgrade. From 1.2.0 Windows checks on startup and hourly, verifies the publisher's signed metadata, downloads a full installer and applies it on quit. Keep Mac signing, the Mac minimum version and Apple Silicon and Intel downloads unchanged.

## Independent units

- The web bell compares the loaded deployment and installed version with the release snapshot. Read status belongs to this user and device. Show a refresh action or a link to the matching section of Desktop app settings. Ask retains its standalone toast.
- The desktop provider verifies a P-256 signature with an embedded public key. The matching non-exportable private key lives in the release Mac's Keychain. The Windows download still needs its unsigned installer warning. Public download metadata stays separate from automatic update metadata.
- The Windows CI fixture signs a loopback release with a temporary key and tests the actual NSIS installer, including rejected tampering, normal exit and uninstallation.

## Performance and verification

No new database reads or writes. One post-mount check per visible online workspace and one every five minutes. Browsers skip installer metadata. Desktop feed requests run in parallel with 2.5-second limits and 60-second caching. Opening the bell and reading an update are local. Follow installer links only on request. Verify unread counts, duplicate suppression, platform filtering, safe navigation and canceled refresh, plus signed and altered downloads.
