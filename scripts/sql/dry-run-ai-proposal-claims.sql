-- AI proposal claims dry run. Run AFTER the text of the migration
-- supabase/migrations/20261223055417_ai_proposal_claims.sql, in the same
-- execute_sql call. There is deliberately no BEGIN/COMMIT/ROLLBACK: the whole
-- call is one implicit transaction and this script ENDS BY RAISING AN
-- EXCEPTION, so everything rolls back. Results travel in the message:
--   PROPOSAL_CLAIMS {"01_...": true, ..., "ALL_PASSED": true}
-- Prints check names and booleans only, never ids, names or emails.
do $dry$
declare
  r jsonb := '{}'::jsonb;
  v_a uuid; v_b uuid; v_org uuid; v_other uuid;
  v_p uuid := gen_random_uuid();
  v_n int; v_code text; v_all boolean;
begin
  select m.user_id, m.org_id into v_a, v_org from public.org_members m
   where m.deactivated_at is null and m.role <> 'agent'
     and exists (select 1 from public.organizations o where not exists (
       select 1 from public.org_members x where x.org_id = o.id and x.user_id = m.user_id))
     and exists (select 1 from public.org_members y where y.org_id = m.org_id
       and y.user_id <> m.user_id and y.deactivated_at is null)
   limit 1;
  select user_id into v_b from public.org_members
   where org_id = v_org and user_id <> v_a and deactivated_at is null limit 1;
  select id into v_other from public.organizations o where not exists (
    select 1 from public.org_members x where x.org_id = o.id and x.user_id = v_a) limit 1;
  if v_a is null or v_b is null or v_other is null then
    raise exception 'PROPOSAL_CLAIMS {"fixture": "NO_FIXTURE"}';
  end if;

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a, 'role', 'authenticated')::text, true);
  set local role authenticated;

  insert into public.ai_proposal_claims (proposal_id, org_id, decision) values (v_p, v_org, 'applied');
  select count(*) into v_n from public.ai_proposal_claims where proposal_id = v_p and user_id = v_a;
  r := r || jsonb_build_object('01_first_claim_lands_as_caller', v_n = 1);

  v_code := null;
  begin insert into public.ai_proposal_claims (proposal_id, org_id, decision) values (v_p, v_org, 'applied');
  exception when others then v_code := sqlstate; end;
  r := r || jsonb_build_object('02_second_claim_refused_23505', v_code is not distinct from '23505');

  v_code := null;
  begin insert into public.ai_proposal_claims (proposal_id, org_id, decision) values (v_p, v_org, 'dismissed');
  exception when others then v_code := sqlstate; end;
  r := r || jsonb_build_object('03_dismiss_after_apply_refused', v_code is not distinct from '23505');

  v_code := null;
  begin insert into public.ai_proposal_claims (user_id, proposal_id, org_id, decision) values (v_b, gen_random_uuid(), v_org, 'applied');
  exception when others then v_code := sqlstate; end;
  r := r || jsonb_build_object('04_cannot_claim_as_someone_else', v_code is not distinct from '42501');

  v_code := null;
  begin insert into public.ai_proposal_claims (proposal_id, org_id, decision) values (gen_random_uuid(), v_other, 'applied');
  exception when others then v_code := sqlstate; end;
  r := r || jsonb_build_object('05_cannot_claim_in_other_org', v_code is not distinct from '42501');

  v_code := null;
  begin delete from public.ai_proposal_claims where proposal_id = v_p;
  exception when others then v_code := sqlstate; end;
  r := r || jsonb_build_object('06_cannot_delete', v_code is not distinct from '42501');
  v_code := null;
  begin update public.ai_proposal_claims set decision = 'dismissed' where proposal_id = v_p;
  exception when others then v_code := sqlstate; end;
  r := r || jsonb_build_object('07_cannot_update', v_code is not distinct from '42501');

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_b, 'role', 'authenticated')::text, true);
  select count(*) into v_n from public.ai_proposal_claims;
  r := r || jsonb_build_object('08_others_cannot_see_it', v_n = 0);

  reset role;
  set local role anon;
  v_code := null;
  begin perform 1 from public.ai_proposal_claims;
  exception when others then v_code := sqlstate; end;
  r := r || jsonb_build_object('09_signed_out_refused', v_code is not distinct from '42501');
  reset role;

  select bool_and(value = 'true'::jsonb) into v_all from jsonb_each(r);
  raise exception 'PROPOSAL_CLAIMS %', r || jsonb_build_object('ALL_PASSED', v_all);
end $dry$;
