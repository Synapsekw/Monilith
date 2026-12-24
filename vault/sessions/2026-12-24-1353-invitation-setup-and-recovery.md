---
type: session
date: 2026-12-24-1353
branch: task/invite-retry
trigger: wrapup
status: complete
tags: [session]
related: ["[[2026-12-24-1308-isolated-test-targets]]"]
---

# Invitation setup and password recovery

## What changed

- Verified the #164 deployment, public pages, signed-out redirects and a signed-in My Work view. Main CI caught a race in the Today rollback test. Reproduced the exact missing row, controlled when the network error arrives and waited for React to finish restoring the row. Public form tests now use the main landmark during streaming.
- Updated the hosted invitation HTML and allowed the exact production confirmation URL with owner approval. Verified the Monolith sender, subject, logo, both links and fallback text. No mail sent.
- Kept a failed or ambiguous invitation result separate from zero. Account setup now waits for a retry when it cannot establish membership. A second existing-user response code follows the normal invitation notice path.
- Added server verification for recovery hashes. Legacy reset links still work without running organization setup. Kept signup confirmation unchanged. The recovery template needs separate activation after deployment.
- Ran 410 focused checks and repeated the lost-connection test 12 times. Tested the production build in Chrome with a simulated Auth service. Exercised the migration functions in a scratch PostgreSQL schema with synthetic identities, including approval rollback, folder grants, repeat redemption and idempotent signup.

## Why

A failed lookup used to look like an empty list and could create the wrong organization. An administrator can request a reset on a different device from the recipient. The recipient needs a link that works without the sender's browser state.

## How to test (for the user)

Use a disposable project and controlled mailboxes.

1. Invite a fresh address to a folder. Open the message on a second device, choose a password, confirm the waiting screen, approve, then check the intended organization and board. Repeat the approval check and verify no duplicate.
2. Interrupt invitation redemption once. Verify the retry message, restore connectivity and select **Try again**. Check that no extra organization exists.
3. Invite an existing account and accept from notifications. Confirm the intended access. Sign up separately with no invitation and check for one workspace after approval.
4. Request self-service and admin resets, then open them in a separate browser. Confirm the reset form, reuse each link and check for a helpful error. Verify unrelated pending invitations remain untouched.

## Open threads

- Keep the hosted recovery template unchanged until the owner merges this phase and the new handler is verified on production. Then switch only the recovery HTML with owner authorization and check the result.
- Full delivery, resend, hosted authorization policies and signed-in write workflows still need a disposable Supabase target. The scratch schema and simulated Auth checks cover a narrower scope.
- Confirm a normal authenticated connector call and review runtime timeouts with dashboard access.

## Next session entry point

Check release status, complete the mailbox walkthrough and proceed to board freshness, Trash restore and account switching. Keep [[2026-12-24-1308-isolated-test-targets]] in force.
