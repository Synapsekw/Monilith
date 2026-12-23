-- dry-run-portfolio-index.sql
--
-- Checks supabase/migrations/20261222184720_portfolio_index_and_overdue_list.sql
-- on LIVE data, with nothing kept.
--
-- HOW TO RUN: `supabase db query --linked --workdir <main checkout> -f <this
-- file>` against DEV (one implicit transaction). Do NOT apply the migration
-- first. The batch ENDS with `raise exception 'PORTFOLIO_INDEX %', <json>`,
-- which rolls everything back: the functions, the sample portfolios, every
-- setting. There is no begin / commit / rollback in this file on purpose.
--
-- What it asserts ("ok": false means one in "failed" did not hold):
--   * PARITY: portfolio_rollup returns identical rows before and after, for
--     every existing portfolio and for sample portfolios built (inside the
--     transaction) from each organisation's ten largest boards, read as the
--     member who created each board;
--   * portfolios_rollup_packed holds the same numbers as portfolio_rollup;
--   * portfolio_overdue_items' total equals the card's sum, pages do not
--     repeat an item, and an absurd limit is clamped to 100;
--   * PERMISSIONS: a caller from another organisation sees no portfolio in the
--     packed value and gets P0002 from the list; no user gets nothing; nothing
--     new is executable by anon or public, and the internal function is not
--     executable by a signed-in user either.
-- Ids and counts only: no names leave the database.
--
-- The migration body below must stay a verbatim copy of the migration file;
-- src/lib/portfolios/portfolio-index.sql.test.ts fails when they differ.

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
-- 20261222184720_portfolio_index_and_overdue_list.sql
-- Version minted by scripts/new-migration.sh (real UTC stamp) — do not hand-edit
-- the version; the filename must match the remote ledger row (gotcha-55).
--
-- What this migration does:
--   Adds what the Portfolios index and the "Overdue items" list read, and
--   moves the counting rule of portfolio_rollup into ONE internal function so
--   the number on a card and the list behind it cannot disagree. No table,
--   column, policy or row changes.
--
--   * _portfolio_item_flags (new, internal): one row per portfolio, board and
--     top-level live item, on boards the caller can read, with done and
--     overdue. The rules are portfolio_rollup's own, word for word: done = the
--     cell in the placement's done column holds one of its done options; end =
--     the latest date over all date columns; overdue = not done and that date
--     is before p_today. Sub-items do not count.
--     One difference: a date value Postgres cannot read ("2026-02-31") is now
--     ignored. Before, it raised, and the index would have failed for every
--     portfolio because of one cell.
--   * portfolio_rollup (replaced): same signature, same checks, same rows; it
--     now aggregates _portfolio_item_flags.
--   * portfolios_rollup_packed (new): every portfolio the caller can see, with
--     its placements and rollup, as ONE jsonb value. PostgREST cuts a
--     set-returning function at 1,000 rows, silently; one value is not cut.
--     Bounded: the first 200 portfolios (the order the page lists them in),
--     and add_portfolio_board allows 200 boards in each.
--   * portfolio_overdue_items (new): the items behind the overdue number, at
--     most 100 per call, with the total.
--
--   Every function is security definer with an empty search_path. The two new
--   public ones leave guests out, as the portfolios read policy does, and
--   none is executable by public or anon.

-- ── 1. The one counting rule ────────────────────────────────────────────────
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
  is_overdue   boolean
)
language sql stable security definer set search_path = '' as $$
  with pb as materialized (
    select p.portfolio_id, p.board_id, p.done_column_id,
           coalesce(p.done_option_ids, '[]'::jsonb) as done_option_ids
    from public.portfolio_boards p
    where p.portfolio_id = any (p_portfolio_ids)
      and public.can_read_board(p.board_id)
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
      d.item_end
    from pb
    join public.items i on i.board_id = pb.board_id and i.parent_id is null
      and i.archived_at is null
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
         (not it.is_done and it.item_end is not null and it.item_end < p_today)
  from it;
$$;

revoke execute on function public._portfolio_item_flags(uuid[], date)
  from public, anon, authenticated;

-- ── 2. portfolio_rollup, reading the shared rule ────────────────────────────
create or replace function public.portfolio_rollup(
  p_portfolio_id uuid,
  p_today        date
) returns table (
  board_id       uuid,
  name           text,
  total_items    bigint,
  done_items     bigint,
  timeline_start date,
  timeline_end   date,
  overdue_items  bigint
)
language plpgsql security definer set search_path = '' as $$
declare
  v_org_id uuid;
begin
  select org_id into v_org_id from public.portfolios where id = p_portfolio_id;
  if v_org_id is null then
    raise exception 'portfolio not found' using errcode = 'P0002';
  end if;
  if not public.is_org_member(v_org_id) then
    raise exception 'not a member of this organization' using errcode = '42501';
  end if;

  return query
  select
    b.id as board_id,
    b.name,
    count(f.item_id) as total_items,
    count(f.item_id) filter (where f.is_done) as done_items,
    min(f.item_start) as timeline_start,
    max(f.item_end) as timeline_end,
    count(f.item_id) filter (where f.is_overdue) as overdue_items
  from public.portfolio_boards pb
  join public.boards b on b.id = pb.board_id
  left join public._portfolio_item_flags(array[p_portfolio_id], p_today) f
    on f.board_id = pb.board_id
  where pb.portfolio_id = p_portfolio_id
    and public.can_read_board(pb.board_id)
  group by b.id, b.name;
end; $$;

revoke execute on function public.portfolio_rollup(uuid, date) from public, anon;
grant execute on function public.portfolio_rollup(uuid, date)
  to authenticated, service_role;

-- ── 3. Every portfolio for the index, as one value ──────────────────────────
-- [ { portfolio_id, can_edit, boards: [ { placement fields, name, counts } ] } ]
-- A placement on a board the caller cannot read has name null and no counts,
-- as on the portfolio's own page.
create function public.portfolios_rollup_packed(p_today date)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_ids uuid[];
  v jsonb;
begin
  select array_agg(x.id) into v_ids
  from (
    select p.id from public.portfolios p
    where p.org_id in (select public.auth_user_full_orgs())
    order by p.created_at, p.id
    limit 200
  ) x;
  if v_ids is null then
    return '[]'::jsonb;
  end if;

  with agg as materialized (
    select f.portfolio_id, f.board_id,
           count(*) as total_items,
           count(*) filter (where f.is_done) as done_items,
           min(f.item_start) as timeline_start,
           max(f.item_end) as timeline_end,
           count(*) filter (where f.is_overdue) as overdue_items
    from public._portfolio_item_flags(v_ids, p_today) f
    group by f.portfolio_id, f.board_id
  ),
  boards as (
    select pb.portfolio_id,
           jsonb_agg(
             jsonb_build_object(
               'id', pb.id,
               'board_id', pb.board_id,
               'position', pb.position,
               'owner_user_id', pb.owner_user_id,
               'priority', pb.priority,
               'budget', pb.budget,
               'health_override', pb.health_override,
               'status_note', pb.status_note,
               'done_column_id', pb.done_column_id,
               'name', b.name,
               'total_items', coalesce(a.total_items, 0),
               'done_items', coalesce(a.done_items, 0),
               'timeline_start', a.timeline_start,
               'timeline_end', a.timeline_end,
               'overdue_items', coalesce(a.overdue_items, 0))
             order by pb.position, pb.id) as rows
    from public.portfolio_boards pb
    left join public.boards b
      on b.id = pb.board_id and public.can_read_board(pb.board_id)
    left join agg a
      on a.portfolio_id = pb.portfolio_id and a.board_id = pb.board_id
    where pb.portfolio_id = any (v_ids)
    group by pb.portfolio_id
  )
  select jsonb_agg(
           jsonb_build_object(
             'portfolio_id', u.id,
             'can_edit', public.can_edit_portfolio(u.id),
             'boards', coalesce(bo.rows, '[]'::jsonb))
           order by u.ord)
    into v
  from unnest(v_ids) with ordinality as u(id, ord)
  left join boards bo on bo.portfolio_id = u.id;
  return v;
end; $$;

revoke execute on function public.portfolios_rollup_packed(date) from public, anon;
grant execute on function public.portfolios_rollup_packed(date)
  to authenticated, service_role;

-- ── 4. The items behind the overdue number ──────────────────────────────────
-- { "total": <all overdue items>, "rows": [ up to p_limit items ] }, longest
-- overdue first. p_limit is clamped to 1..100; the order ends in the item id,
-- so pages never overlap.
create function public.portfolio_overdue_items(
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
    select f.item_id, f.board_id, f.item_end
    from public._portfolio_item_flags(array[p_portfolio_id], p_today) f
    where f.is_overdue
  ),
  page as (
    select h.item_id, h.item_end, i.name as item_name,
           b.id as board_id, b.name as board_name
    from hit h
    join public.items i on i.id = h.item_id
    join public.boards b on b.id = h.board_id
    order by h.item_end, h.item_id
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
                  'due_on', p.item_end)
                order by p.item_end, p.item_id)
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
  v_sum bigint; v_items bigint; v_p1 jsonb; v_p2 jsonb; v_overlap int;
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
    if v_after is distinct from v_before then
      v_failed := v_failed || format('parity %s', p.portfolio_id);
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
      'items', v_items, 'overdue', v_sum,
      'ms', jsonb_build_object('rollup', v_ms_rollup, 'packed_all', v_ms_packed,
                               'overdue_page', v_ms_list));
  end loop;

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

  raise exception 'PORTFOLIO_INDEX %', jsonb_build_object(
    'ok', cardinality(v_failed) = 0, 'failed', to_jsonb(v_failed),
    'partial_readers', v_partial, 'guests', v_guests,
    'portfolios', v_report, 'permissions', v_perm, 'acl', v_acl)::text;
end;
$report$;
