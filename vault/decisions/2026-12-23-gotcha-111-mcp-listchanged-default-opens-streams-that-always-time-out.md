---
type: adr
status: accepted
date: 2026-12-23
tags: [project/monolith, adr, gotcha, mcp, vercel]
related:
  - "[[2026-07-27-gotcha-63-mcp-tool-surface-without-enumeration-forces-n-plus-1]]"
---

# Gotcha 111: The MCP SDK advertises `listChanged` by default, and on Vercel that means endless timeouts

## Context

The live logs showed `POST /api/mcp` hitting `Task timed out after 60 seconds` 129 times in a day.
It looked like slow tool calls. It was not.

- Every timed-out request had already answered `200`, with first bytes in under about a second.
- Each one sent only 351 to 359 bytes, whatever the time of day. Tool results vary in size.
- They came back to back, one about every 62 seconds, for minutes at a time.

## Cause

`McpServer.registerTool` sets `capabilities.tools.listChanged` to `true` unless told otherwise. In the
2026-07-28 protocol, a client that sees that flag may send `subscriptions/listen`, and the SDK
answers with a stream that stays open to announce tool-list changes. `mcp-handler` v2 brought that in
(commit `190e9ecb`).

Our tool list only changes with a deploy, and each request builds its own server, so nothing is ever
announced. The stream sits silent until Vercel kills it at `maxDuration`, and the client opens another.
Reproduced against the real route: one acknowledgement, then a keepalive every 15 seconds, no end.

The user loses nothing, because tool calls are separate requests. The cost is a function held open for
no purpose, and an error log noisy enough to hide a real timeout.

## Decision

In `src/app/api/mcp/route.ts`:

- `capabilities: { tools: { listChanged: false } }`, so clients have no reason to open the stream.
- `maxSubscriptions: 0`, so a client that asks anyway gets an immediate error instead of a stream.

Raising `maxDuration` would only make each pointless stream longer.

## Consequences

- If the tool list ever becomes dynamic, both settings must be revisited, along with an event bus
  shared across instances. The SDK's default bus lives in one process.
- A `200` with a timeout in the logs means a stream was cut, not that a call failed. Check the bytes
  sent and the time to first byte before treating it as slow work.
