-- 20261222175834_goals_portfolios_take_an_org.sql
-- Version minted by scripts/new-migration.sh (real UTC stamp) — do not hand-edit
-- the version; the filename must match the remote ledger row (gotcha-55).
--
-- What this migration does:
--   create_goal and create_portfolio chose the new row's organisation with
--   `select org_id from org_members where user_id = … limit 1`: no order, no
--   deactivated_at filter, and no way for the caller to say which one. For a
--   person in more than one organisation the row could land in the wrong one.
--
--   Both now take `p_org_id`, checked with is_org_member (active memberships
--   only). A guest is still refused by the *_block_guest_insert triggers, and
--   a goal's workspace and parent are still held to the same organisation by
--   tg_goals_validate_hierarchy.
--
--   `p_org_id` is last and defaults to null so the deployed app, which does not
--   send it yet, keeps working until this release is promoted. Without it the
--   choice is at least stable: the oldest active non-guest membership.
--
--   create_goal also refuses an owner who is not an active member of the
--   organisation: can_edit_goal gives a goal's owner edit rights, so an owner
--   from elsewhere would be a way across the organisation boundary.
--
--   Adding a parameter makes a new overload rather than replacing the function,
--   which would leave old calls ambiguous, so each is dropped and recreated.

-- ── create_goal ─────────────────────────────────────────────────────────────
drop function public.create_goal(
  text, public.goal_progress_mode, uuid, uuid, uuid, public.goal_status,
  double precision, double precision, double precision, text,
  double precision, date, date
);

create function public.create_goal(
  p_name           text,
  p_progress_mode  public.goal_progress_mode,
  p_owner_id       uuid,
  p_parent_goal_id uuid,
  p_workspace_id   uuid,
  p_status         public.goal_status,
  p_start_value    double precision,
  p_current_value  double precision,
  p_target_value   double precision,
  p_unit           text,
  p_percent        double precision,
  p_start_date     date,
  p_due_date       date,
  p_org_id         uuid default null
) returns public.goals
language plpgsql security definer set search_path = '' as $$
declare
  v_uid    uuid := (select auth.uid());
  v_org_id uuid := p_org_id;
  v_row    public.goals;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if v_org_id is null then
    select m.org_id into v_org_id from public.org_members m
    where m.user_id = v_uid and m.deactivated_at is null and m.role <> 'guest'
    order by m.created_at, m.org_id
    limit 1;
    if v_org_id is null then
      raise exception 'no organization' using errcode = 'P0002';
    end if;
  elsif not public.is_org_member(v_org_id) then
    raise exception 'not a member of this organization' using errcode = '42501';
  end if;

  if p_owner_id is not null and p_owner_id <> v_uid and not exists (
    select 1 from public.org_members m
    where m.org_id = v_org_id and m.user_id = p_owner_id
      and m.deactivated_at is null
  ) then
    raise exception 'goal owner must be a member of this organization'
      using errcode = '23514';
  end if;

  insert into public.goals (
    org_id, name, progress_mode, owner_id, parent_goal_id, workspace_id,
    status, start_value, current_value, target_value, unit, percent,
    start_date, due_date, created_by
  ) values (
    v_org_id, p_name, p_progress_mode, coalesce(p_owner_id, v_uid), p_parent_goal_id,
    p_workspace_id, coalesce(p_status, 'on_track'), p_start_value, p_current_value,
    p_target_value, p_unit, p_percent, p_start_date, p_due_date, v_uid
  ) returning * into v_row;
  return v_row;
end; $$;

revoke all on function public.create_goal(
  text, public.goal_progress_mode, uuid, uuid, uuid, public.goal_status,
  double precision, double precision, double precision, text,
  double precision, date, date, uuid
) from public, anon;
grant execute on function public.create_goal(
  text, public.goal_progress_mode, uuid, uuid, uuid, public.goal_status,
  double precision, double precision, double precision, text,
  double precision, date, date, uuid
) to authenticated, service_role;

-- ── create_portfolio ────────────────────────────────────────────────────────
drop function public.create_portfolio(text);

create function public.create_portfolio(
  p_name   text,
  p_org_id uuid default null
) returns public.portfolios
language plpgsql security definer set search_path = '' as $$
declare
  v_uid    uuid := (select auth.uid());
  v_org_id uuid := p_org_id;
  v_row    public.portfolios;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if v_org_id is null then
    select m.org_id into v_org_id from public.org_members m
    where m.user_id = v_uid and m.deactivated_at is null and m.role <> 'guest'
    order by m.created_at, m.org_id
    limit 1;
    if v_org_id is null then
      raise exception 'no organization' using errcode = 'P0002';
    end if;
  elsif not public.is_org_member(v_org_id) then
    raise exception 'not a member of this organization' using errcode = '42501';
  end if;

  insert into public.portfolios (org_id, name, created_by)
  values (v_org_id, p_name, v_uid)
  returning * into v_row;
  return v_row;
end; $$;

revoke all on function public.create_portfolio(text, uuid) from public, anon;
grant execute on function public.create_portfolio(text, uuid)
  to authenticated, service_role;
