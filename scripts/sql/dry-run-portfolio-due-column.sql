-- dry-run-portfolio-due-column.sql
--
-- Checks supabase/migrations/20261223055416_portfolio_overdue_uses_the_due_column.sql
-- on LIVE data, with nothing kept.
--
-- HOW TO RUN: `supabase db query --linked --workdir <main checkout> -f <this
-- file>` against DEV (one implicit transaction), BEFORE applying the
-- migration. The batch ENDS with `raise exception 'PORTFOLIO_DUE %', <json>`,
-- which rolls everything back: the functions, the sample portfolios, every
-- setting. There is no begin / commit / rollback in this file on purpose.
--
-- What it asserts ("ok": false means one in "failed" did not hold):
--   * only the overdue numbers change: totals, done and timeline dates are
--     identical before and after, for every portfolio and for sample ones;
--   * every due date equals the folder rule's (_work_item_flags), and so does
--     every overdue flag where both call the item done or both call it open;
--   * the index, the card and the list agree, pages do not repeat an item;
--   * outsiders, guests and signed-out callers still get nothing, and grants
--     are unchanged.
-- Ids and counts only: no names leave the database.
--
-- The migration body below must stay a verbatim copy of the migration file;
-- src/lib/portfolios/portfolio-due-column.sql.test.ts fails when they differ.

select set_config('statement_timeout', '120s', true);
select set_config('lock_timeout', '3s', true);

create temp table _dry_pf on commit drop as
  select p.id as portfolio_id, p.org_id, p.created_by as uid, false as sample
  from public.portfolios p;

-- Sample portfolios: one per (organisation, board creator), up to ten boards
-- by live item count, done mapping = the first status column's options.
do $sample$
declare
  o record;
  v_id uuid;
begin
  for o in
    select b.org_id, b.created_by as uid, count(*) as n
    from public.boards b
    join public.org_members m on m.org_id = b.org_id and m.user_id = b.created_by
      and m.deactivated_at is null and m.role <> 'guest'
    group by 1, 2 order by n desc limit 6
  loop
    insert into public.portfolios (org_id, name, created_by)
      values (o.org_id, 'dry run', o.uid) returning id into v_id;
    insert into public.portfolio_boards
      (org_id, portfolio_id, board_id, position, done_column_id, done_option_ids)
    select o.org_id, v_id, x.id, row_number() over (), c.id,
           coalesce((select jsonb_agg(opt ->> 'id')
                       from jsonb_array_elements(c.settings -> 'options') opt
                      where opt ->> 'label' ~* '(done|complete)'), '[]'::jsonb)
    from (
      select b.id, (select count(*) from public.items i
                     where i.board_id = b.id and i.parent_id is null
                       and i.archived_at is null) as items
      from public.boards b
      where b.org_id = o.org_id and b.created_by = o.uid
      order by items desc, b.id limit 10
    ) x
    left join lateral (
      select c.id, c.settings from public.columns c
      where c.board_id = x.id and c.kind = 'status'
      order by c.position, c.id limit 1
    ) c on true;
    insert into _dry_pf values (v_id, o.org_id, o.uid, true);
  end loop;
end;
$sample$;

create temp table _dry_before (portfolio_id uuid, rows jsonb) on commit drop;
do $before$
declare p record;
begin
  for p in select * from _dry_pf loop
    perform set_config('request.jwt.claims',
      json_build_object('sub', p.uid::text, 'role', 'authenticated')::text, true);
    insert into _dry_before
      select p.portfolio_id, coalesce(jsonb_agg(to_jsonb(r) order by r.board_id), '[]')
      from public.portfolio_rollup(p.portfolio_id, current_date) r;
  end loop;
end;
$before$;

-- >>> MIGRATION BODY BEGIN
-- 20261223055416_portfolio_overdue_uses_the_due_column.sql
-- Version minted by scripts/new-migration.sh (real UTC stamp) — do not hand-edit
-- the version; the filename must match the remote ledger row (gotcha-55).
--
-- What this migration does:
--   Gives portfolios the due date that folders, reports, Today and My Work
--   use, so the same boards show the same overdue total (decision-46). Until
--   now a portfolio took the LATEST date over all of an item's date columns;
--   an item past its due date was not overdue there when any other date, such
--   as a review date, was still ahead. No table, column, policy or row changes.
--
--   Needs 20261222184720_portfolio_index_and_overdue_list, which put the
--   portfolio counting rule into one function.
--
--   * _portfolio_item_flags (replaced, one column added at the end): due_date
--     comes from public.item_facts, the one place the due rule is written.
--     overdue = open and due_date before p_today. Still top-level items only.
--     item_start and item_end still span every date column: they draw the
--     timeline. "Done" is still the mapping chosen for the board in this
--     portfolio. A return-type change, hence drop + create; its callers name
--     their columns, so portfolio_rollup and portfolios_rollup_packed follow
--     without a change.
--     item_facts leaves out archived boards and groups, so their items are
--     never overdue here, as in folders; they still count in the totals.
--   * portfolio_overdue_items (replaced, same signature and shape): due_on and
--     the order are the due date.

-- ── 1. The one counting rule ────────────────────────────────────────────────
drop function public._portfolio_item_flags(uuid[], date);

create function public._portfolio_item_flags(
  p_portfolio_ids uuid[],
  p_today date
)
returns table (
  portfolio_id uuid,
  board_id     uuid,
  item_id      uuid,
  is_done      boolean,
  item_start   date,
  item_end     date,
  is_overdue   boolean,
  due_date     date
)
language sql stable security definer set search_path = '' as $$
  with pb as materialized (
    select p.portfolio_id, p.board_id, p.done_column_id,
           coalesce(p.done_option_ids, '[]'::jsonb) as done_option_ids
    from public.portfolio_boards p
    where p.portfolio_id = any (p_portfolio_ids)
      and public.can_read_board(p.board_id)
  ),
  facts as materialized (
    select f.item_id, f.due_date
    from public.item_facts f
    where f.board_id = any (array(select distinct pb.board_id from pb))
  ),
  it as (
    select pb.portfolio_id, pb.board_id, i.id as item_id,
      exists (
        select 1 from public.cell_values cv
        where cv.item_id = i.id
          and cv.column_id = pb.done_column_id
          and pb.done_option_ids ? (cv.value ->> 'optionId')
      ) as is_done,
      d.item_start,
      d.item_end,
      facts.due_date
    from pb
    join public.items i on i.board_id = pb.board_id and i.parent_id is null
      and i.archived_at is null
    left join facts on facts.item_id = i.id
    left join lateral (
      select
        min(case when pg_catalog.pg_input_is_valid(cv.value ->> 'date', 'date')
                 then (cv.value ->> 'date')::date end) as item_start,
        max(case when pg_catalog.pg_input_is_valid(
                        coalesce(cv.value ->> 'end', cv.value ->> 'date'), 'date')
                 then coalesce(cv.value ->> 'end', cv.value ->> 'date')::date
            end) as item_end
      from public.cell_values cv
      join public.columns c on c.id = cv.column_id and c.kind = 'date'
      where cv.item_id = i.id
        and (cv.value ->> 'date') ~ '^\d{4}-\d{2}-\d{2}$'
    ) d on true
  )
  select it.portfolio_id, it.board_id, it.item_id, it.is_done,
         it.item_start, it.item_end,
         (not it.is_done and it.due_date is not null and it.due_date < p_today),
         it.due_date
  from it;
$$;

revoke execute on function public._portfolio_item_flags(uuid[], date)
  from public, anon, authenticated;

-- ── 2. The items behind the overdue number ──────────────────────────────────
create or replace function public.portfolio_overdue_items(
  p_portfolio_id uuid,
  p_today date,
  p_limit integer default 50,
  p_offset integer default 0
)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v jsonb;
begin
  -- One error for "no such portfolio" and "not yours".
  if not exists (
    select 1 from public.portfolios p
    where p.id = p_portfolio_id
      and p.org_id in (select public.auth_user_full_orgs())
  ) then
    raise exception 'portfolio not found' using errcode = 'P0002';
  end if;

  with hit as materialized (
    select f.item_id, f.board_id, f.due_date
    from public._portfolio_item_flags(array[p_portfolio_id], p_today) f
    where f.is_overdue
  ),
  page as (
    select h.item_id, h.due_date, i.name as item_name,
           b.id as board_id, b.name as board_name
    from hit h
    join public.items i on i.id = h.item_id
    join public.boards b on b.id = h.board_id
    order by h.due_date, h.item_id
    limit v_limit offset v_offset
  )
  select jsonb_build_object(
    'total', (select count(*) from hit),
    'rows', coalesce(
      (select jsonb_agg(
                jsonb_build_object(
                  'item_id', p.item_id,
                  'item_name', p.item_name,
                  'board_id', p.board_id,
                  'board_name', p.board_name,
                  'due_on', p.due_date)
                order by p.due_date, p.item_id)
         from page p),
      '[]'::jsonb))
  into v;
  return v;
end; $$;

revoke execute on function public.portfolio_overdue_items(uuid, date, integer, integer)
  from public, anon;
grant execute on function public.portfolio_overdue_items(uuid, date, integer, integer)
  to authenticated, service_role;
-- <<< MIGRATION BODY END

do $report$
declare
  p record;
  v_failed text[] := '{}';
  v_report jsonb := '[]';
  v_after jsonb; v_before jsonb; v_packed jsonb; v_boards jsonb;
  v_sum bigint; v_items bigint; v_old bigint; v_dates bigint; v_rule bigint;
  v_done_differs bigint; v_folder bigint; v_compared bigint; v_all bigint := 0; v_dated bigint; v_dated_all bigint := 0;
  v_archived bigint; v_p1 jsonb; v_p2 jsonb; v_overlap int;
  v_t0 timestamptz; v_ms_rollup numeric; v_ms_packed numeric; v_ms_list numeric;
  v_outsider uuid; v_who record; v_partial int := 0; v_guests int := 0; v_state text; v_perm jsonb := '{}'; v_acl jsonb; f record;
begin
  for p in select * from _dry_pf loop
    perform set_config('request.jwt.claims',
      json_build_object('sub', p.uid::text, 'role', 'authenticated')::text, true);

    v_t0 := clock_timestamp();
    select coalesce(jsonb_agg(to_jsonb(r) order by r.board_id), '[]'),
           coalesce(sum(r.overdue_items), 0), coalesce(sum(r.total_items), 0)
      into v_after, v_sum, v_items
      from public.portfolio_rollup(p.portfolio_id, current_date) r;
    v_ms_rollup := extract(milliseconds from clock_timestamp() - v_t0);
    select b.rows into v_before from _dry_before b where b.portfolio_id = p.portfolio_id;
    select coalesce(sum((x ->> 'overdue_items')::bigint), 0) into v_old
      from jsonb_array_elements(v_before) x;
    if (select jsonb_agg(x - 'overdue_items' order by x ->> 'board_id') from jsonb_array_elements(v_after) x)
       is distinct from
       (select jsonb_agg(x - 'overdue_items' order by x ->> 'board_id') from jsonb_array_elements(v_before) x) then
      v_failed := v_failed || format('something besides overdue changed %s', p.portfolio_id);
    end if;

    -- The folder rule on the same boards. The due dates must agree item by
    -- item; the totals agree wherever the portfolio's done mapping agrees
    -- with the board's Work tracking.
    select count(*) filter (where pf.due_date is distinct from wf.due_date),
           count(*) filter (where pf.is_done = wf.is_done and pf.is_overdue <> wf.is_overdue),
           count(*) filter (where pf.is_done <> wf.is_done),
           count(*) filter (where wf.is_overdue),
           count(*), count(wf.due_date)
      into v_dates, v_rule, v_done_differs, v_folder, v_compared, v_dated
      from public._portfolio_item_flags(array[p.portfolio_id], current_date) pf
      join public._work_item_flags(
             array(select pb.board_id from public.portfolio_boards pb
                    where pb.portfolio_id = p.portfolio_id), current_date) wf
        on wf.item_id = pf.item_id;
    v_all := v_all + v_compared;
    v_dated_all := v_dated_all + v_dated;
    -- Items with no folder counterpart sit on an archived board or group.
    select count(*) into v_archived
      from public._portfolio_item_flags(array[p.portfolio_id], current_date) pf
      where not exists (select 1 from public.item_facts x where x.item_id = pf.item_id);
    if v_dates > 0 or v_rule > 0 then
      v_failed := v_failed || format('differs from the folder rule %s: %s dates, %s flags',
        p.portfolio_id, v_dates, v_rule);
    end if;

    v_t0 := clock_timestamp();
    v_packed := public.portfolios_rollup_packed(current_date);
    v_ms_packed := extract(milliseconds from clock_timestamp() - v_t0);
    select e -> 'boards' into v_boards from jsonb_array_elements(v_packed) e
      where e ->> 'portfolio_id' = p.portfolio_id::text;
    if v_boards is null then
      v_failed := v_failed || format('packed is missing %s', p.portfolio_id);
    elsif (
      select coalesce(jsonb_agg(jsonb_build_object(
               'board_id', b -> 'board_id', 'name', b -> 'name',
               'total_items', b -> 'total_items', 'done_items', b -> 'done_items',
               'timeline_start', b -> 'timeline_start',
               'timeline_end', b -> 'timeline_end',
               'overdue_items', b -> 'overdue_items')
               order by (b ->> 'board_id')::uuid), '[]')
      from jsonb_array_elements(v_boards) b where b ->> 'name' is not null
    ) is distinct from v_after then
      v_failed := v_failed || format('packed differs %s', p.portfolio_id);
    end if;

    v_t0 := clock_timestamp();
    v_p1 := public.portfolio_overdue_items(p.portfolio_id, current_date, 5, 0);
    v_ms_list := extract(milliseconds from clock_timestamp() - v_t0);
    v_p2 := public.portfolio_overdue_items(p.portfolio_id, current_date, 5, 5);
    if (v_p1 ->> 'total')::bigint <> v_sum then
      v_failed := v_failed || format('overdue total %s: %s, card %s',
        p.portfolio_id, v_p1 ->> 'total', v_sum);
    end if;
    select count(*) into v_overlap
      from jsonb_array_elements(v_p1 -> 'rows') a
      join jsonb_array_elements(v_p2 -> 'rows') b on a ->> 'item_id' = b ->> 'item_id';
    if v_overlap > 0 then
      v_failed := v_failed || format('pages overlap %s', p.portfolio_id);
    end if;
    if jsonb_array_length(public.portfolio_overdue_items(
         p.portfolio_id, current_date, 100000, 0) -> 'rows') <> least(v_sum, 100) then
      v_failed := v_failed || format('limit not clamped %s', p.portfolio_id);
    end if;

    -- Someone from another organisation.
    select m.user_id into v_outsider from public.org_members m
      where m.deactivated_at is null and not exists (
        select 1 from public.org_members x
        where x.user_id = m.user_id and x.org_id = p.org_id)
      limit 1;
    if v_outsider is not null then
      perform set_config('request.jwt.claims',
        json_build_object('sub', v_outsider::text, 'role', 'authenticated')::text, true);
      if exists (
        select 1 from jsonb_array_elements(public.portfolios_rollup_packed(current_date)) e
        where e ->> 'portfolio_id' = p.portfolio_id::text) then
        v_failed := v_failed || format('packed leaks %s', p.portfolio_id);
      end if;
      v_state := 'returned rows';
      begin
        perform public.portfolio_overdue_items(p.portfolio_id, current_date);
      exception when others then v_state := sqlstate; end;
      v_perm := v_perm || jsonb_build_object('list as outsider', v_state);
      if v_state <> 'P0002' then
        v_failed := v_failed || format('list as outsider: %s', v_state);
      end if;
    end if;

    -- Colleagues who cannot open one of its boards: no name, no numbers, and
    -- the list agrees with what their own card counts.
    for v_who in
      select o.user_id from public.org_members o
      where o.org_id = p.org_id and o.deactivated_at is null
        and o.role::text <> 'guest' limit 6
    loop
      perform set_config('request.jwt.claims',
        json_build_object('sub', v_who.user_id::text, 'role', 'authenticated')::text, true);
      select e -> 'boards' into v_boards
        from jsonb_array_elements(public.portfolios_rollup_packed(current_date)) e
        where e ->> 'portfolio_id' = p.portfolio_id::text;
      if exists (select 1 from jsonb_array_elements(v_boards) b
                 where not public.can_read_board((b ->> 'board_id')::uuid)) then
        v_partial := v_partial + 1;
      end if;
      if exists (select 1 from jsonb_array_elements(v_boards) b
                 where not public.can_read_board((b ->> 'board_id')::uuid)
                   and (b ->> 'name' is not null
                        or coalesce((b ->> 'total_items')::bigint, 0) > 0
                        or coalesce((b ->> 'overdue_items')::bigint, 0) > 0)) then
        v_failed := v_failed || format('hidden board shown %s', p.portfolio_id);
      end if;
      if (public.portfolio_overdue_items(p.portfolio_id, current_date) ->> 'total')::bigint
         <> (select coalesce(sum(r.overdue_items), 0)
             from public.portfolio_rollup(p.portfolio_id, current_date) r)
         or exists (select 1 from jsonb_array_elements(public.portfolio_overdue_items(
                      p.portfolio_id, current_date, 100, 0) -> 'rows') i
                    where not public.can_read_board((i ->> 'board_id')::uuid)) then
        v_failed := v_failed || format('list as colleague %s', p.portfolio_id);
      end if;
    end loop;

    -- Guests get no planning screens.
    for v_who in
      select o.user_id from public.org_members o
      where o.org_id = p.org_id and o.deactivated_at is null
        and o.role::text = 'guest' limit 3
    loop
      v_guests := v_guests + 1;
      perform set_config('request.jwt.claims',
        json_build_object('sub', v_who.user_id::text, 'role', 'authenticated')::text, true);
      if exists (
        select 1 from jsonb_array_elements(public.portfolios_rollup_packed(current_date)) e
        where e ->> 'portfolio_id' = p.portfolio_id::text) then
        v_failed := v_failed || format('packed as guest %s', p.portfolio_id);
      end if;
      v_state := 'returned rows';
      begin
        perform public.portfolio_overdue_items(p.portfolio_id, current_date);
      exception when others then v_state := sqlstate; end;
      if v_state <> 'P0002' then
        v_failed := v_failed || format('list as guest: %s', v_state);
      end if;
    end loop;

    v_report := v_report || jsonb_build_object(
      'sample', p.sample, 'boards', jsonb_array_length(v_after),
      'items', v_items, 'overdue_before', v_old, 'overdue', v_sum,
      'folder_overdue', v_folder, 'done_differs', v_done_differs, 'compared', v_compared, 'archived', v_archived,
      'ms', jsonb_build_object('rollup', v_ms_rollup, 'packed_all', v_ms_packed,
                               'overdue_page', v_ms_list));
  end loop;

  if v_all = 0 or v_dated_all = 0 then
    v_failed := v_failed || 'nothing was compared'::text;
  end if;

  perform set_config('request.jwt.claims', '', true);
  v_perm := v_perm || jsonb_build_object('packed with no user',
    public.portfolios_rollup_packed(current_date));
  if public.portfolios_rollup_packed(current_date) <> '[]'::jsonb then
    v_failed := v_failed || 'packed with no user returned rows'::text;
  end if;

  v_acl := '{}';
  for f in
    select pr.oid, pr.proname from pg_proc pr
    where pr.pronamespace = 'public'::regnamespace and pr.proname in (
      '_portfolio_item_flags', 'portfolio_rollup', 'portfolios_rollup_packed',
      'portfolio_overdue_items')
  loop
    v_acl := v_acl || jsonb_build_object(f.proname, jsonb_build_object(
      'anon', has_function_privilege('anon', f.oid, 'execute'),
      'authenticated', has_function_privilege('authenticated', f.oid, 'execute')));
    if has_function_privilege('anon', f.oid, 'execute')
       or has_function_privilege('authenticated', f.oid, 'execute')
          <> (f.proname <> '_portfolio_item_flags') then
      v_failed := v_failed || format('grants on %s', f.proname);
    end if;
  end loop;

  raise exception 'PORTFOLIO_DUE %', jsonb_build_object(
    'ok', cardinality(v_failed) = 0, 'failed', to_jsonb(v_failed),
    'partial_readers', v_partial, 'guests', v_guests,
    'portfolios', v_report, 'permissions', v_perm, 'acl', v_acl)::text;
end;
$report$;
