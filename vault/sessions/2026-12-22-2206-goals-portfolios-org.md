---
type: session
date: 2026-12-22-2206
branch: task/goals-portfolios-org
trigger: wrapup
status: complete
tags: [session]
related: []
---

# Goals and portfolios land in the organization you are working in

## What changed

- `create_goal` and `create_portfolio` picked an arbitrary membership (`limit 1`, no order, deactivated ones included). Migration `20261222175834_goals_portfolios_take_an_org` gives both a `p_org_id`, checked with `is_org_member`. `create_goal` also refuses an owner from outside the organization.
- `p_org_id` defaults to null, so the deployed app keeps working until the next promotion. Without it, the oldest active non-guest membership is used.
- The Goals and Portfolios pages send the active organization. `manage_goal` and `manage_portfolio` send the one asked for, so `orgId` is now the destination and not only a membership check.
- The assistant may create goals and portfolios again (`src/lib/assistant/unsupported.ts`). Creates are still staged for confirmation and pinned to the active organization. The card says when an owner, parent goal or workspace is set. On a Mono thread they stay refused, because the Mono would own the row and an ordinary member could not edit it.
- The migration is applied to DEV, which serves the live site. A self-test ran there first in a transaction that was rolled back. Announced on `/updates` as a fix.

## Why

Nine people belong to more than one organization. Their new goals and portfolios could land in the wrong one, and the assistant was blocked from creating either because of it. This is step 1 of the feature-complete batch.

## How to test (for the user)

Before release, pull `develop` and run it locally. It uses the live data, so delete the test goal afterwards. Use an account that belongs to two organizations.

1. Switch to your second organization, open Goals and create a goal called "Org test". It should appear in the list.
2. Ask the assistant "Which organization is the goal Org test in?". It should name the second organization.
3. Ask the assistant to create a goal called "Assistant test". It should show a card to confirm. Apply it and check that it appears on Goals.
4. Repeat steps 1 and 3 with a portfolio if you like. The app has no delete button for portfolios yet, so a test portfolio stays.

## Open threads

- The Goals and Portfolios pages still list entries from every organization you belong to, without saying which. Decide this in the redesign of those screens.
- Changing a goal's owner later is not checked against the organization; only creating is.
- Supabase MCP writes ask for a confirmation that a remotely driven session cannot show, so they are cancelled. The owner approved using the CLI instead: `supabase db push --db-url` with the DEV connection string, after a `--dry-run` that lists only the new file.
- "Add sub-goal" under a goal from another organization is refused, because a sub-goal must share its parent's organization. Switching organization first works.
- Until promotion, the live app sends no organization. Someone in several organizations who picks an owner missing from their oldest one gets an error.
- The database rules have integration tests, but those need a test database and were skipped. The rolled-back self-test on DEV covered the main ones.
- The assistant path is covered by tests, not by a live run.

## Next session entry point

Step 2 of the batch: make owner, support and planning dates unambiguous.
