-- Disposable project only. scripts/seed-test-fixtures.ts supplies credentials
-- and applies the existing fixture data in the same transaction.
\getenv fixture_password PULSE_FIXTURE_PASSWORD

-- The four token columns MUST be '' and not NULL. GoTrue scans them into
-- non-nullable Go strings, so a NULL turns every sign-in into the famously
-- opaque "Database error querying schema" — which looks like a broken project,
-- not a broken row. (Reproduced here before it was fixed.)
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  (
    '00000000-0000-0000-0000-000000000000',
    'aaaa0000-0000-4000-8000-0000000000a1',
    'authenticated', 'authenticated',
    'pulse-tier2-fixture-a@example.com',
    extensions.crypt(:'fixture_password', extensions.gen_salt('bf')),
    now(),
    '', '', '', '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Tier-2 Fixture A"}'::jsonb,
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    'bbbb0000-0000-4000-8000-0000000000b1',
    'authenticated', 'authenticated',
    'pulse-tier2-fixture-b@example.com',
    extensions.crypt(:'fixture_password', extensions.gen_salt('bf')),
    now(),
    '', '', '', '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Tier-2 Fixture B"}'::jsonb,
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    'aaaa0000-0000-4000-8000-0000000000c1',
    'authenticated', 'authenticated',
    'pulse-tier2-fixture-c@example.com',
    extensions.crypt(:'fixture_password', extensions.gen_salt('bf')),
    now(),
    '', '', '', '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Tier-2 Fixture C"}'::jsonb,
    now(), now()
  )
on conflict (id) do nothing;

-- Repair path for accounts created before the '' columns were understood.
update auth.users
   set confirmation_token = coalesce(confirmation_token, ''),
       recovery_token = coalesce(recovery_token, ''),
       email_change_token_new = coalesce(email_change_token_new, ''),
       email_change = coalesce(email_change, '')
 where email in (
   'pulse-tier2-fixture-a@example.com',
   'pulse-tier2-fixture-b@example.com',
   'pulse-tier2-fixture-c@example.com'
 );

-- GoTrue expects a matching `email` identity row alongside the user.
insert into auth.identities (
  id, provider_id, user_id, identity_data, provider, last_sign_in_at,
  created_at, updated_at
)
select
  gen_random_uuid(),
  u.id::text,
  u.id,
  jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
  'email',
  now(), now(), now()
from auth.users u
where u.email in (
  'pulse-tier2-fixture-a@example.com',
  'pulse-tier2-fixture-b@example.com',
  'pulse-tier2-fixture-c@example.com'
)
  and not exists (
    select 1 from auth.identities i
    where i.user_id = u.id and i.provider = 'email'
  );

-- New accounts start `pending` and a pending account cannot hold an org
-- membership (the org_members trigger refuses it). These identities are
-- seeded with raw SQL, so the signup trigger may or may not have run for them;
-- either way, make sure each one is approved.
insert into public.account_approvals (user_id, status, decided_at)
values
  ('aaaa0000-0000-4000-8000-0000000000a1', 'approved', now()),
  ('bbbb0000-0000-4000-8000-0000000000b1', 'approved', now()),
  ('aaaa0000-0000-4000-8000-0000000000c1', 'approved', now())
on conflict (user_id) do update set status = 'approved', decided_at = now();
