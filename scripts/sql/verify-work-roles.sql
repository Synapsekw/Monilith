-- verify-work-roles.sql: run via supabase-dev execute_sql as ONE batch, after
-- 20261222180153_owner_support_planning_columns and
-- 20261223140300_today_reminds_owners_only are applied. Fixtures live
-- inside begin; ... rollback; nothing is committed.
-- The acceptance case: a coordinator creates an item, a lead owns it and an
-- engineer supports it. Reordering columns changes no role.
begin;
set local statement_timeout = '15s';
set local lock_timeout = '3s';

do $verify$
declare
  v_org uuid;
  v_ws uuid;
  v_coord uuid;
  v_lead uuid;
  v_eng uuid;
  v_board uuid := gen_random_uuid();
  v_group uuid := gen_random_uuid();
  v_sup uuid := gen_random_uuid();
  v_rev uuid := gen_random_uuid();
  v_own uuid := gen_random_uuid();
  v_orig uuid := gen_random_uuid();
  v_start uuid := gen_random_uuid();
  v_due uuid := gen_random_uuid();
  v_item uuid := gen_random_uuid();
  v_late uuid := gen_random_uuid();   -- start after due
  v_nodue uuid := gen_random_uuid();  -- start only
  v_help uuid := gen_random_uuid();   -- support only
  w record;
  r record;
  n int;
  pass int;
begin
  select ws.org_id, ws.id into strict v_org, v_ws
    from public.workspaces ws
   where (select count(*) from public.org_members m where m.org_id = ws.org_id) >= 3
   order by ws.created_at limit 1;
  select a[1], a[2], a[3] into strict v_coord, v_lead, v_eng
    from (select array_agg(m.user_id order by m.user_id) a
            from public.org_members m where m.org_id = v_org) x;

  insert into public.boards (id, org_id, workspace_id, name, created_by, position)
    values (v_board, v_org, v_ws, 'verify work roles', v_coord, 0);
  insert into public.board_members (org_id, board_id, user_id, access_level, granted_by) values
    (v_org, v_board, v_lead, 'editor', v_coord),
    (v_org, v_board, v_eng, 'editor', v_coord)
    on conflict do nothing;
  insert into public.groups (id, org_id, board_id, name, position)
    values (v_group, v_org, v_board, 'G', 0);
  -- Support, Reviewer and Start all sit BEFORE the columns that must win.
  insert into public.columns (id, org_id, board_id, name, kind, position, settings) values
    (v_sup, v_org, v_board, 'Support', 'people', 1, '{}'),
    (v_rev, v_org, v_board, 'Reviewer', 'people', 2, '{}'),
    (v_own, v_org, v_board, 'Owner', 'people', 3, '{}'),
    (v_orig, v_org, v_board, 'Original due', 'date', 4, '{}'),
    (v_start, v_org, v_board, 'Start', 'date', 5, '{}'),
    (v_due, v_org, v_board, 'Due', 'date', 6, '{}');
  insert into public.items (id, org_id, board_id, group_id, name, position, created_by) values
    (v_item, v_org, v_board, v_group, 'item', 1, v_coord),
    (v_late, v_org, v_board, v_group, 'start after due', 2, v_coord),
    (v_nodue, v_org, v_board, v_group, 'no due', 3, v_coord),
    (v_help, v_org, v_board, v_group, 'support only', 4, v_coord);
  insert into public.cell_values (org_id, board_id, item_id, column_id, value) values
    (v_org, v_board, v_item, v_own, jsonb_build_object('userIds', jsonb_build_array(v_lead::text))),
    (v_org, v_board, v_item, v_sup, jsonb_build_object('userIds', jsonb_build_array(v_eng::text))),
    (v_org, v_board, v_item, v_start, '{"date":"2031-03-03"}'),
    (v_org, v_board, v_item, v_due, '{"date":"2031-03-07"}'),
    (v_org, v_board, v_late, v_own, jsonb_build_object('userIds', jsonb_build_array(v_lead::text))),
    (v_org, v_board, v_late, v_start, '{"date":"2031-03-20"}'),
    (v_org, v_board, v_late, v_due, '{"date":"2031-03-10"}'),
    (v_org, v_board, v_nodue, v_own, jsonb_build_object('userIds', jsonb_build_array(v_lead::text))),
    (v_org, v_board, v_nodue, v_start, '{"date":"2031-03-12"}'),
    (v_org, v_board, v_help, v_sup, jsonb_build_object('userIds', jsonb_build_array(v_eng::text))),
    (v_org, v_board, v_help, v_due, '{"date":"2031-03-05"}');

  for pass in 1..2 loop
    -- Pass 2: the same checks with every column's position reversed.
    if pass = 2 then
      update public.columns set position = 100 - position where board_id = v_board;
    end if;

    select * into strict w from public.board_work_columns where board_id = v_board;
    if w.owner_column_id is distinct from v_own
       or w.support_column_id is distinct from v_sup
       or w.start_column_id is distinct from v_start then
      raise exception 'pass %: wrong roles %', pass, row_to_json(w); end if;
    select * into strict r from public.item_facts where item_id = v_item;
    if r.due_column_id is distinct from v_due then
      raise exception 'pass %: wrong due column', pass; end if;

    -- Folder and board health: support is not an owner.
    select count(*) filter (where f.has_owner) into n
      from public._work_item_flags(array[v_board], date '2031-03-08') f;
    if n is distinct from 3 then raise exception 'pass %: % owned, expected 3', pass, n; end if;

    -- The lead is accountable.
    perform set_config('request.jwt.claims',
      json_build_object('sub', v_lead, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.get_my_open_work_v2(v_org, 500) g
      where g.board_id = v_board and g.role = 'owner';
    if n is distinct from 3 then raise exception 'pass %: lead owns %, expected 3', pass, n; end if;
    select count(*) into n from public.get_focus_today_v2(v_org, date '2031-03-08', null, 5, 50) t
      where t.item_id = v_item and t.tier = 1;
    if n is distinct from 1 then raise exception 'pass %: lead gets no overdue reason', pass; end if;

    -- The engineer supports: visible in My Work under that role, no due reason
    -- in Today.
    perform set_config('request.jwt.claims',
      json_build_object('sub', v_eng, 'role', 'authenticated')::text, true);
    select count(*) into n from public.get_my_open_work_v2(v_org, 500) g
      where g.item_id in (v_item, v_help) and g.role = 'supporting';
    if n is distinct from 2 then raise exception 'pass %: engineer supports %, expected 2', pass, n; end if;
    select count(*) into n from public.get_focus_today_v2(v_org, date '2031-03-08', null, 5, 50) t
      where t.board_id = v_board;
    if n is distinct from 0 then raise exception 'pass %: engineer gets % reasons', pass, n; end if;
    -- Workload: the lead carries the hours from start to due.
    select count(*) into n from public.workload_rollup(date '2031-03-01', date '2031-03-31') l
      where l.board_id = v_board and l.user_id = v_eng;
    if n is distinct from 0 then raise exception 'pass %: engineer has planned hours', pass; end if;
    select * into strict r from public.workload_rollup(date '2031-03-01', date '2031-03-31') l where l.item_id = v_item;
    if r.user_id is distinct from v_lead or r.start_date is distinct from date '2031-03-03'
       or r.end_date is distinct from date '2031-03-07' then
      raise exception 'pass %: workload item %', pass, row_to_json(r); end if;
    select * into strict r from public.workload_rollup(date '2031-03-01', date '2031-03-31') l where l.item_id = v_late;
    if r.start_date is distinct from date '2031-03-10' or r.end_date is distinct from date '2031-03-10' then
      raise exception 'pass %: a start after due must be ignored %', pass, row_to_json(r); end if;
    select * into strict r from public.workload_rollup(date '2031-03-01', date '2031-03-31') l where l.item_id = v_nodue;
    if r.start_date is distinct from date '2031-03-12' or r.end_date is distinct from date '2031-03-12' then
      raise exception 'pass %: start without due %', pass, row_to_json(r); end if;
    select * into strict r from public.workload_rollup(date '2031-03-01', date '2031-03-31') l where l.item_id = v_help;
    if r.user_id is not null then
      raise exception 'pass %: support-only item must be unassigned %', pass, row_to_json(r); end if;
    reset role;
  end loop;

  -- An unread mention still brings a supported item into Today, as tier 4.
  insert into public.notifications (org_id, recipient_id, actor_id, kind, item_id, board_id)
    values (v_org, v_eng, v_lead, 'mention', v_item, v_board);
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_eng, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.get_focus_today_v2(v_org, date '2031-03-08', null, 5, 50) t
    where t.item_id = v_item and t.tier = 4;
  if n is distinct from 1 then raise exception 'supporter lost an unread mention in Today'; end if;
  reset role;

  -- Explicit settings win; the freed column is not reused in a second role.
  update public.boards set work_owner_column_id = v_sup where id = v_board;
  select * into strict w from public.board_work_columns where board_id = v_board;
  if w.owner_column_id is distinct from v_sup or w.support_column_id is not null then
    raise exception 'explicit owner ignored: %', row_to_json(w); end if;
  -- Deleting the configured column returns the board to the guess.
  delete from public.columns where id = v_sup;
  select * into strict w from public.board_work_columns where board_id = v_board;
  if w.owner_column_id is distinct from v_own then
    raise exception 'deleted setting must fall back to the guess: %', row_to_json(w); end if;

  -- Two start-like columns and no due-like one: both guesses land on the older
  -- column, so there is no start. The twin (work-guess.ts) agrees.
  delete from public.columns where id in (v_orig, v_due);
  insert into public.columns (org_id, board_id, name, kind, position, settings)
    values (v_org, v_board, 'Kickoff', 'date', 0, '{}');
  update public.columns set created_at = created_at - interval '1 day' where id = v_start;
  select * into strict w from public.board_work_columns where board_id = v_board;
  if w.start_column_id is distinct from v_start then
    raise exception 'two start-like columns: %', row_to_json(w); end if;
end
$verify$;

rollback;

select 'verify-work-roles: all checks passed' as result;
