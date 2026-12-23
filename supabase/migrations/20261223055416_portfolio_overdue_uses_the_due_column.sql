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
