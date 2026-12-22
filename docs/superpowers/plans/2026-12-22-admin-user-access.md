# Platform account access implementation plan

**Goal** — Let platform admins help people who cannot receive email.

**Architecture** — Next.js server actions, Supabase Admin, the existing approval trigger,
Zod schemas and shared dialog primitives. Keep credentials out of responses and logs.
No new page queries, schema changes or provider writes during diagnosis.

## Execution DAG

Run 1 and 2 in parallel. Task 3 consumes 2. Task 4 verifies both tracks.
The critical path is 2 → 3 → 4.

1. [x] Inspect live Supabase Auth settings and recent logs read-only. Produce aggregate
       evidence of delivery failures, keeping user identifiers out of the report.
2. [x] In `src/lib/platform/actions.test.ts` test denied callers, duplicate protection,
       credential-free audits and opt-in email confirmation. Implement `platformCreateUser`
       and extend `platformSetUserPassword` in `actions.ts` with the validated input from
       `src/lib/validations/admin.ts`. Expose the two actions through `search-action.ts`.
       Verify with `pnpm test:unit src/lib/platform`.
3. [x] Test the Users header action and existing row menu. Share a masked temporary
       password form in `src/components/admin` with explicit email verification and error
       feedback. Exercise stale address and duplicate cases. Test the password change and
       signup fallback in `src/app/auth` and `src/components/auth` before updating them.
       Run `pnpm test:unit src/components/admin src/app/admin/users src/app/auth src/components/auth`.
4. [x] Review the diff and sanitized delivery evidence, record the manual acceptance
       steps and run `scripts/finish-task.sh` for typecheck, lint, tests, build and integration.
