-- 20261222190633_my_work_page.sql
-- Version minted by scripts/new-migration.sh (real UTC stamp) — do not hand-edit
-- the version; the filename must match the remote ledger row (gotcha-55).
--
-- What this migration does:
--   Adds public.get_my_work_page: one page of the open items a person is on in
--   one organisation, searched, filtered, grouped and counted BEFORE the page
--   is cut (never in the app after a limit). No table, column, policy or row
--   changes, and get_my_open_work / get_my_open_work_v2 stay for their callers.
--
--   * "Open", "due" and "status" come from public.item_facts, and owner or
--     supporting from public.items_with_role, so this page agrees with every
--     other surface. Sub-items are included and name their parent.
--   * p_due: all | overdue | today | week | later | none | supporting. The five
--     date values hold owned items only; everything supported is 'supporting'.
--   * p_status: null = any, '' = no status, else the label, ignoring case
--     (each board has its own options, so an option id would match one board).
--   * p_group: due | board | status. Supporting is the last group in all three.
--   * One jsonb value: rows, total (matching), groups (key, label, total),
--     counts per due value (after search, board and status; before p_due),
--     boards (what an edit on a listed board can write), choices for the two
--     filters, open_total, sub_total, and next_due for the Today block.
--   * security invoker: RLS decides what is readable. At most 100 rows a call.
--     The order ends in item_id, so pages neither repeat nor skip a row.

create function public.get_my_work_page(
  p_org_id   uuid,
  p_today    date,
  p_week_end date,
  p_search   text default null,
  p_due      text default 'all',
  p_board    uuid default null,
  p_status   text default null,
  p_group    text default 'due',
  p_limit    int  default 100,
  p_offset   int  default 0
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
set plan_cache_mode = force_custom_plan
as $func$
declare
  v_search text := lower(btrim(coalesce(p_search, '')));
  v_limit  int  := least(greatest(coalesce(p_limit, 100), 1), 100);
  v_offset int  := greatest(coalesce(p_offset, 0), 0);
begin
  return (
    with mine as materialized (
      select r.item_id, r.is_owner
      from public.items_with_role((select auth.uid())) r
    ),
    open_items as materialized (
      select
        f.item_id, f.name, f.board_id, b.name as board_name,
        g.name as group_name, i.parent_id, m.is_owner,
        f.due_date, f.status_option_id, f.status_label, f.status_color,
        f.status_column_id, f.due_column_id,
        case
          when not m.is_owner then 'supporting'
          when f.due_date is null then 'none'
          when f.due_date < p_today then 'overdue'
          when f.due_date = p_today then 'today'
          when f.due_date <= p_week_end then 'week'
          else 'later'
        end as due_key
      from mine m
      join public.item_facts f on f.item_id = m.item_id
      join public.items i on i.id = f.item_id
      join public.boards b on b.id = f.board_id
      left join public.groups g on g.id = f.group_id
      where f.org_id = p_org_id
        and not f.is_done
    ),
    base as materialized (
      select o.*
      from open_items o
      where (v_search = ''
             or strpos(lower(o.name), v_search) > 0
             or strpos(lower(o.board_name), v_search) > 0)
        and (p_board is null or o.board_id = p_board)
        and (p_status is null
             or lower(coalesce(o.status_label, '')) = lower(p_status))
    ),
    hits as materialized (
      select
        b.*,
        case
          when not b.is_owner then 'supporting'
          when p_group = 'board' then b.board_id::text
          when p_group = 'status'
            then 'status:' || lower(coalesce(b.status_label, ''))
          else b.due_key
        end as group_key,
        case
          when not b.is_owner then 9
          when p_group = 'board' then 0
          when p_group = 'status'
            then case when b.status_label is null then 1 else 0 end
          else array_position(
            array['overdue', 'today', 'week', 'later', 'none'], b.due_key)
        end as sort_n,
        case
          when not b.is_owner then ''
          when p_group = 'board' then lower(b.board_name)
          when p_group = 'status' then lower(coalesce(b.status_label, ''))
          else ''
        end as sort_t
      from base b
      where coalesce(p_due, 'all') = 'all' or b.due_key = p_due
    ),
    page as materialized (
      select h.*,
        row_number() over (
          order by h.sort_n, h.sort_t, h.group_key,
                   h.due_date asc nulls last, lower(h.name), h.item_id
        ) as rn
      from hits h
      order by rn
      limit v_limit offset v_offset
    ),
    -- One permission check and one options read per board on the page.
    page_boards as materialized (
      select d.board_id, d.status_column_id, d.due_column_id,
             public.can_edit_board(d.board_id) as can_edit,
             case when jsonb_typeof(c.settings -> 'options') = 'array'
                  then c.settings -> 'options' else '[]'::jsonb end as options
      from (select distinct p.board_id, p.status_column_id, p.due_column_id
            from page p) d
      left join public.columns c on c.id = d.status_column_id
    )
    select jsonb_build_object(
      'rows', coalesce((
        select jsonb_agg(jsonb_build_object(
          'item_id', p.item_id,
          'name', p.name,
          'board_id', p.board_id,
          'board_name', p.board_name,
          'group_name', p.group_name,
          'parent_name', pi.name,
          'is_sub_item', p.parent_id is not null,
          'role', case when p.is_owner then 'owner' else 'supporting' end,
          'due_date', p.due_date,
          'status_option_id', p.status_option_id,
          'status_label', p.status_label,
          'status_color', p.status_color,
          'group_key', p.group_key
        ) order by p.rn)
        from page p
        left join public.items pi on pi.id = p.parent_id
      ), '[]'::jsonb),
      'total', (select count(*) from hits),
      'groups', coalesce((
        select jsonb_agg(jsonb_build_object(
          'key', g.group_key, 'label', g.label, 'total', g.n)
          order by g.sort_n, g.sort_t, g.group_key)
        from (
          select h.group_key, h.sort_n, h.sort_t, count(*) as n,
            case
              when h.group_key = 'supporting' then null
              when p_group = 'board' then min(h.board_name)
              when p_group = 'status' then min(h.status_label)
            end as label
          from hits h
          group by h.group_key, h.sort_n, h.sort_t
        ) g
      ), '[]'::jsonb),
      'counts', coalesce((
        select jsonb_object_agg(k.due_key, k.n)
        from (select b.due_key, count(*) as n from base b group by b.due_key) k
      ), '{}'::jsonb),
      'boards', coalesce((
        select jsonb_object_agg(pb.board_id, jsonb_build_object(
          'can_edit', coalesce(pb.can_edit, false),
          'has_status', pb.status_column_id is not null,
          'has_due', pb.due_column_id is not null,
          'options', pb.options))
        from page_boards pb
      ), '{}'::jsonb),
      'board_choices', coalesce((
        select jsonb_agg(jsonb_build_object('id', c.board_id, 'name', c.name)
                         order by lower(c.name), c.board_id)
        from (select o.board_id, min(o.board_name) as name
              from open_items o group by o.board_id) c
      ), '[]'::jsonb),
      'status_choices', coalesce((
        select jsonb_agg(c.label order by c.label is null, lower(c.label))
        from (select min(o.status_label) as label
              from open_items o group by lower(o.status_label)) c
      ), '[]'::jsonb),
      'open_total', (select count(*) from open_items),
      'sub_total', (select count(*) from open_items o where o.parent_id is not null),
      'next_due', (
        select jsonb_build_object('name', o.name, 'due_date', o.due_date)
        from open_items o
        where o.is_owner and o.due_date is not null
        order by o.due_date, lower(o.name), o.item_id
        limit 1
      )
    )
  );
end;
$func$;

revoke execute on function public.get_my_work_page(
  uuid, date, date, text, text, uuid, text, text, int, int) from public, anon;
grant execute on function public.get_my_work_page(
  uuid, date, date, text, text, uuid, text, text, int, int)
  to authenticated, service_role;
