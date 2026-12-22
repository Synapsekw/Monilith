-- dry-run-my-work-page.sql
--
-- Checks supabase/migrations/20261222190633_my_work_page.sql on LIVE data, with
-- nothing kept.
--
-- HOW TO RUN: `supabase db query --linked --workdir <main checkout> -f <this
-- file>` against DEV (one implicit transaction). Do NOT apply the migration
-- first. The batch ENDS with `raise exception 'MY_WORK_PAGE %', <json>`, which
-- rolls the function back. There is no begin / commit / rollback on purpose.
--
-- What it asserts, as the real role with RLS on, for the ten busiest people:
--   * the open total and the ids of all pages equal get_my_open_work_v2;
--   * for every grouping and due value: group totals add up to the total, and
--     pages of 7 neither repeat nor skip a row;
--   * counts per due value add up to the unfiltered total;
--   * search treats % and _ as plain characters; the limit is clamped;
--   * no user and another organisation's member get nothing; anon cannot run it.
-- Ids and counts only: no names leave the database.
--
-- The migration body below must stay a verbatim copy of the migration file;
-- src/lib/my-work/my-work-page.sql.test.ts fails when they differ.

select set_config('statement_timeout', '120s', true);
select set_config('lock_timeout', '3s', true);

-- >>> MIGRATION BODY BEGIN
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
-- <<< MIGRATION BODY END

create temp table _dry_mw on commit drop as
  select u.uid::uuid as uid, cv.org_id, count(*) as n
  from public.cell_values cv
  cross join lateral jsonb_array_elements_text(
    case when jsonb_typeof(cv.value -> 'userIds') = 'array'
         then cv.value -> 'userIds' else '[]'::jsonb end) as u(uid)
  join public.org_members m on m.user_id::text = u.uid and m.org_id = cv.org_id
    and m.deactivated_at is null
  group by 1, 2 order by n desc limit 10;
grant select on _dry_mw to authenticated;

do $report$
declare
  p record; v_group text; v_due text; v_page jsonb; v_all jsonb;
  v_ids text[]; v_off int; v_total int; v_sum int; v_v2 text[];
  v_failed text[] := '{}'; v_report jsonb := '[]'; v_t0 timestamptz; v_ms numeric;
  v_out uuid; v_today date := current_date;
  v_end date := (date_trunc('week', current_date) + interval '6 days')::date;
begin
  if has_function_privilege('anon', 'public.get_my_work_page(uuid,date,date,text,text,uuid,text,text,int,int)', 'execute') then
    v_failed := v_failed || 'anon can run it'::text;
  end if;
  for p in select * from _dry_mw loop
    select m.user_id into v_out from public.org_members m
      where m.deactivated_at is null and not exists (select 1 from public.org_members x
        where x.user_id = m.user_id and x.org_id = p.org_id) limit 1;
    perform set_config('request.jwt.claims',
      json_build_object('sub', p.uid::text, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);

    v_t0 := clock_timestamp();
    v_all := public.get_my_work_page(p.org_id, v_today, v_end);
    v_ms := extract(milliseconds from clock_timestamp() - v_t0);
    v_total := (v_all ->> 'total')::int;
    select coalesce(array_agg(w.item_id::text order by w.item_id::text), '{}') into v_v2
      from public.get_my_open_work_v2(p.org_id, 500) w;
    if v_total < 500 and v_total <> cardinality(v_v2) then
      v_failed := v_failed || format('total %s, v2 %s', v_total, cardinality(v_v2));
    end if;
    if (v_all ->> 'open_total')::int <> v_total then
      v_failed := v_failed || 'open total'::text; end if;
    select coalesce(sum(e.value::int), 0) into v_sum
      from jsonb_each_text(v_all -> 'counts') e;
    if v_sum <> v_total then v_failed := v_failed || 'counts'::text; end if;

    foreach v_group in array array['due', 'board', 'status'] loop
      foreach v_due in array array['all', 'overdue', 'today', 'week', 'later', 'none', 'supporting'] loop
        v_page := public.get_my_work_page(p.org_id, v_today, v_end, null, v_due, null, null, v_group, 100, 0);
        v_total := (v_page ->> 'total')::int;
        select coalesce(sum((g ->> 'total')::int), 0) into v_sum
          from jsonb_array_elements(v_page -> 'groups') g;
        if v_sum <> v_total
           or (v_due <> 'all' and v_total <> coalesce((v_all -> 'counts' ->> v_due)::int, 0)) then
          v_failed := v_failed || format('%s/%s totals', v_group, v_due); end if;
        if v_due = 'all' and v_total <= 200 then
          v_ids := '{}'; v_off := 0;
          while v_off < v_total loop
            select v_ids || coalesce(array_agg(r ->> 'item_id'), '{}') into v_ids
              from jsonb_array_elements(public.get_my_work_page(p.org_id, v_today, v_end,
                null, 'all', null, null, v_group, 7, v_off) -> 'rows') r;
            v_off := v_off + 7;
          end loop;
          if (select coalesce(array_agg(x order by x), '{}') from unnest(v_ids) x) is distinct from v_v2 then
            v_failed := v_failed || format('%s pages differ from v2', v_group); end if;
        end if;
      end loop;
    end loop;

    if jsonb_array_length(public.get_my_work_page(p.org_id, v_today, v_end, p_limit => 100000) -> 'rows')
       <> least((v_all ->> 'total')::int, 100) then
      v_failed := v_failed || 'limit not clamped'::text; end if;
    -- Each filter finds exactly the rows that have the value.
    if v_total > 0 and (v_all ->> 'total')::int <= 100 then
      select count(*) into v_sum from jsonb_array_elements(v_all -> 'rows') r
        where r ->> 'board_id' = v_all -> 'rows' -> 0 ->> 'board_id';
      if (public.get_my_work_page(p.org_id, v_today, v_end,
            p_board => (v_all -> 'rows' -> 0 ->> 'board_id')::uuid) ->> 'total')::int <> v_sum then
        v_failed := v_failed || 'board filter'::text; end if;
      select count(*) into v_sum from jsonb_array_elements(v_all -> 'rows') r
        where lower(coalesce(r ->> 'status_label', '')) = lower(coalesce(v_all -> 'rows' -> 0 ->> 'status_label', ''));
      if (public.get_my_work_page(p.org_id, v_today, v_end,
            p_status => upper(coalesce(v_all -> 'rows' -> 0 ->> 'status_label', ''))) ->> 'total')::int <> v_sum then
        v_failed := v_failed || 'status filter'::text; end if;
      if not exists (select 1 from jsonb_array_elements(public.get_my_work_page(p.org_id, v_today, v_end,
            p_search => upper(left(v_all -> 'rows' -> 0 ->> 'name', 20))) -> 'rows') r
          where r ->> 'item_id' = v_all -> 'rows' -> 0 ->> 'item_id') then
        v_failed := v_failed || 'search misses a match'::text; end if;
    end if;
    if (public.get_my_work_page(p.org_id, v_today, v_end, p_search => '%_%') ->> 'total')::int > 0 then
      v_failed := v_failed || 'search reads wildcards'::text; end if;

    if v_out is not null then
      perform set_config('request.jwt.claims',
        json_build_object('sub', v_out::text, 'role', 'authenticated')::text, true);
      if (public.get_my_work_page(p.org_id, v_today, v_end) ->> 'open_total')::int <> 0 then
        v_failed := v_failed || 'outsider sees rows'::text; end if;
    end if;
    perform set_config('role', 'postgres', true);
    v_report := v_report || jsonb_build_object('open', v_all -> 'open_total',
      'sub', v_all -> 'sub_total', 'counts', v_all -> 'counts', 'ms', v_ms);
  end loop;

  perform set_config('request.jwt.claims', '', true);
  for p in select * from _dry_mw limit 1 loop
    if (public.get_my_work_page(p.org_id, v_today, v_end) ->> 'open_total')::int <> 0 then
      v_failed := v_failed || 'no user sees rows'::text; end if;
  end loop;
  raise exception 'MY_WORK_PAGE %', jsonb_build_object(
    'ok', cardinality(v_failed) = 0, 'failed', to_jsonb(v_failed), 'people', v_report)::text;
end;
$report$;
