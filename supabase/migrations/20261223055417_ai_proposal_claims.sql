-- 20261223055417_ai_proposal_claims.sql
-- Version minted by scripts/new-migration.sh (real UTC stamp) — do not hand-edit
-- the version; the filename must match the remote ledger row (gotcha-55).
--
-- What this migration does:
--   Lets a proposal from the AI assistant be acted on at most once. The app
--   inserts a claim immediately before it applies or dismisses a proposal; the
--   primary key refuses a second one (double press, second tab, retry). Before
--   this, the only guard was looking for the outcome message, which is written
--   AFTER the changes ran.
--
--   Purely additive: one new table, own rows only, never updated or deleted by
--   the app. `proposal_id` is the ai_messages row that carries the proposal, or
--   the id minted with a ⌘K command (which is never stored), so it is not a
--   foreign key.

create table public.ai_proposal_claims (
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  proposal_id uuid not null,
  org_id      uuid not null references public.organizations (id) on delete cascade,
  decision    text not null check (decision in ('applied', 'dismissed')),
  created_at  timestamptz not null default now(),
  primary key (user_id, proposal_id)
);

comment on table public.ai_proposal_claims is
  'One row per AI proposal a person applied or dismissed. The primary key is what stops a proposal running twice.';

create index ai_proposal_claims_org_id_idx on public.ai_proposal_claims (org_id);

alter table public.ai_proposal_claims enable row level security;

create policy "ai_proposal_claims: select own" on public.ai_proposal_claims
  for select to authenticated using (user_id = (select auth.uid()));
create policy "ai_proposal_claims: insert own" on public.ai_proposal_claims
  for insert to authenticated with check (
    user_id = (select auth.uid()) and public.is_org_member(org_id));

-- No update or delete for anyone but the service role: a claim is final.
revoke all on public.ai_proposal_claims from public, anon, authenticated;
grant select, insert on public.ai_proposal_claims to authenticated;
