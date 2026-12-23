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
