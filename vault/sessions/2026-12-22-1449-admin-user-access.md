---
type: session
date: 2026-12-22-1449
branch: task/admin-user-access
trigger: wrapup
status: complete
tags: [session]
related: ["[[00-north-star]]", "[[2026-11-13-1538-signup-approval]]"]
---

# Admin user creation and confirmation email limits

## What changed

- e7813b9a adds Create user to platform Users. New accounts use the approval trigger. The existing password action can confirm an independently verified address, preserving approval and suspension decisions.
- Temporary logins go directly to password change. Refreshing claims after the change avoids looping back. Added an entry for temporary sign-in to `/updates`.
- 240 focused tests passed. Chromium against a local Auth stub covered both flows through onboarding, duplicate rejection and audit. Test passwords did not appear in the development terminal.

## Why

In the 24 hours ending 2026-12-22 10:42 UTC, live Supabase Auth recorded eight signup attempts. Four hit the email limit, two failed password checks and two triggered mail. A send event alone cannot establish inbox delivery. The signup screen now explains how to get help and the server logs provider error codes without addresses.

## How to test (for the user)

1. On a test deployment of `develop`, open `/admin/users` as a platform admin. Choose **Create user**, enter a verified address and temporary password, check the verification box and submit. Expect an approved account without email.
2. Try the same address again. Expect a duplicate warning. On an existing unconfirmed test user, choose **Set temporary password**, verify the address and check the box. Approve separately if pending.
3. Sign in at `/login` in a private window. Choose a new password and expect onboarding or an invited workspace. Check the admin audit for the affected address and no credentials.

## Open threads

- The live DEV project uses the default sender with a two-message hourly limit. Configure [custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp), set the project mail limit and test delivery to an outside mailbox. No settings changed or live test email sent.

## Next session entry point

Review the live Auth email settings and recent `over_email_send_rate_limit` events. Production requires the owner's manual merge.
