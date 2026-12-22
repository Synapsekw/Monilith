# Deliver automatic updates

## Interfaces and checks

1. Web bell and settings
   - Consumes the live deployment ID, desktop bridge and the existing per-platform download listings.
   - Produces a compact build snapshot, a workspace refresh and native download links. Test browsers, legacy Macs, Windows and read markers. Budget one fetch after mount and per five minutes, zero extra database operations, two parallel cached native reads at most and no new requests to open the bell.
2. Windows app and publisher
   - Consumes the 1.2.0 Windows version, the public key and a matching CI installer.
   - Produces an authenticated provider, installer, signed feed and compatible public listing. Test strict validation, sign and verify with Keychain, verify public bytes, handle partial publication and disallow downgrades.
3. Windows runner
   - Consumes the agreed provider interface and installer filename.
   - Produces a loopback fixture with a disposable key, changed manifest, corrupt download, successful install on quit and packaged smoke checks.
4. Release verification
   - Consumes the app and fixture commits plus the web worktree.
   - Produces a tested, verified Windows release and a gated web promotion for the owner. Exercise the release redirect path, both download sections and the bell at narrow and desktop widths.

## Execution DAG

Batch one runs tasks 1, 2 and 3 concurrently in isolated trees. Batch two runs web integration after 1 and Windows CI after 2 and 3. Task 4 verifies their outputs. The critical path is the longer of web checks and promotion or Windows packaging, installation and public readback.
