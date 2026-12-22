# Platform accounts without confirmation mail

A platform administrator who has independently verified an address can create a user on
`/admin/users` with an email and temporary password. A header action opens a dialog that
explains approval, personal handoff and first sign-in. Supabase Admin creates the account
with a confirmed email and server-controlled `pre_approved` and `must_change_password`.
The existing insert trigger records the approval atomically. The audit records the operator
and account, never credentials. The normal invitation and onboarding flow supplies the
organization after password change. No new role or membership is assigned by this action.

A duplicate address must leave the original credentials intact. Direct the operator to the
existing row's temporary password dialog. For an unconfirmed signup, require the operator
to opt into confirmation of that specific address and replace its password in the same
Auth call. Preserve approval decisions and bans. Refresh the signed-in user's claims once
the temporary password has been replaced so the password gate sees the change immediately.

Keep signup responses indistinguishable across new and existing users. Provide a fallback
when mail is missing and log operational errors without addresses, tokens or passwords.
Check live Auth settings and delivery evidence separately, read-only, without sending mail.

## Performance and independent work

Live diagnostics are independent of the admin flow. Keep the paginated user queries
unchanged. Opening, editing, revealing and cancelling a password require zero requests.
Submit once through a server action, using the existing ID lookup only for existing users.
Revalidate the users page after a successful mutation. Test denied callers, duplicates,
password handling, approval metadata, audit, form errors and the forced password change.
