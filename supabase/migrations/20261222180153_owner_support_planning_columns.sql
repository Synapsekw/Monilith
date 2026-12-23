-- 20261222180153_owner_support_planning_columns.sql
-- Version minted by scripts/new-migration.sh (real UTC stamp) — do not hand-edit
-- the version; the filename must match the remote ledger row (gotcha-55).
--
-- What this migration does:
--   One Owner, Support and Start column per board, beside the due column that
--   already exists, read by every surface.
--   * boards.work_owner_column_id / work_support_column_id /
--     work_start_column_id: null = guess by column name.
--   * public.board_work_columns (new view): resolves the three per board. The
--     rule text lives only here; the TypeScript twin is resolveWorkRule in
--     src/lib/boards/work-guess.ts (parity: work-roles.sql.test.ts).
--   * Ties go to the oldest column (created_at, id), never to position, so
--     reordering columns cannot change a role. item_facts' due guess gets the
--     same tie-break; nothing else in that view changes.
--   * items_with_role (new): the items a person is on, and whether as owner.
--   * get_my_open_work_v2 (new): My Work with a role ('owner' / 'supporting')
--     per item; owned items sort first, before the limit. get_my_open_work is
--     left untouched for the app already deployed; it can be dropped once no
--     deployed build calls it.
--   * get_focus_today_v2 is deliberately NOT changed here. Owners-only reasons
--     follow in a later migration, once the My Work "Supporting" group is live
--     (owner's decision, 2026-12-22; see the design doc, Rollout).
--   * _work_item_flags (folders, health widget, digest): the owner column
--     instead of the first people column by position.
--   * workload_rollup: planned work goes to owners, spread from start to due.
--   Signatures of _work_item_flags and workload_rollup are unchanged.

-- ── 1. Settings ─────────────────────────────────────────────────────────────
alter table public.boards
  add column work_owner_column_id uuid
    references public.columns (id) on delete set null,
  add column work_support_column_id uuid
    references public.columns (id) on delete set null,
  add column work_start_column_id uuid
    references public.columns (id) on delete set null;

comment on column public.boards.work_owner_column_id is
  'People column holding who is accountable. Null = guess by name, see public.board_work_columns.';
comment on column public.boards.work_support_column_id is
  'People column holding who helps. Null = a support-like name, else none. See public.board_work_columns.';
comment on column public.boards.work_start_column_id is
  'Date column holding the planned start. Null = a start-like name, else none. See public.board_work_columns.';

-- ── 2. The rule ─────────────────────────────────────────────────────────────
-- A lone Start column can be both the start guess here and the due guess in
-- item_facts; readers of both ignore the start column in that case.
create view public.board_work_columns
with (security_invoker = true)
as
select
  b.id   as board_id,
  b.org_id,
  oc.id  as owner_column_id,
  su.id  as support_column_id,
  st.id  as start_column_id
from public.boards b
left join lateral (
  select c.id
  from public.columns c
  where c.board_id = b.id
    and c.kind = 'people'
    and (c.id = b.work_owner_column_id
      or (b.work_owner_column_id is null
        and c.id is distinct from b.work_support_column_id
        and c.name !~* '(^|[^[:alpha:]])(support|supporting|supporter|supporters|contributor|contributors|helper|helpers)([^[:alpha:]]|$)'))
  order by
    coalesce(c.name ~* '(^|[^[:alpha:]])(owner|owners|assignee|assignees|assigned|responsible|lead|rep)([^[:alpha:]]|$)', false) desc,
    c.created_at asc, c.id asc
  limit 1
) oc on true
left join lateral (
  select c.id
  from public.columns c
  where c.board_id = b.id
    and c.kind = 'people'
    and (c.id = b.work_support_column_id
      or (b.work_support_column_id is null
        and c.id is distinct from oc.id
        and c.name ~* '(^|[^[:alpha:]])(support|supporting|supporter|supporters|contributor|contributors|helper|helpers)([^[:alpha:]]|$)'))
  order by c.created_at asc, c.id asc
  limit 1
) su on true
left join lateral (
  select c.id
  from public.columns c
  where c.board_id = b.id
    and c.kind = 'date'
    and (c.id = b.work_start_column_id
      or (b.work_start_column_id is null
        and c.id is distinct from b.work_due_column_id
        and c.name ~* '(^|[^[:alpha:]])(start|begin|kickoff)([^[:alpha:]]|$)'))
  order by c.created_at asc, c.id asc
  limit 1
) st on true
where b.archived_at is null;

revoke all on public.board_work_columns from public, anon;
grant select on public.board_work_columns to authenticated, service_role;

-- ── 3. item_facts: due ties go to the oldest column ─────────────────────────
create or replace view public.item_facts
with (security_invoker = true)
as
select
  i.id          as item_id,
  i.org_id,
  i.board_id,
  i.group_id,
  i.name,
  i.updated_at,
  sc.id         as status_column_id,
  nullif(scv.value ->> 'optionId', '') as status_option_id,
  so.label      as status_label,
  so.color      as status_color,
  coalesce(
    case
      when b.work_status_column_id is not null
       and b.work_done_option_ids is not null
        then (scv.value ->> 'optionId') = any (b.work_done_option_ids)
      -- Guess: says done / complete / cancel(l)ed and is not a negated form
      -- (Incomplete, In complete, Not done, Undone, Uncompleted); any
      -- non-letter counts as a word boundary. Twin of looksDoneLabel in
      -- src/lib/boards/work-guess.ts.
      else so.label ~* '(done|complete|cancel)'
       and so.label !~* '(^|[^[:alpha:]])(not[\s-]*|un[\s-]*|in[\s-]*)(done|complete)'
    end,
    false
  )             as is_done,
  dc.id         as due_column_id,
  case
    when left(coalesce(nullif(dcv.value ->> 'end', ''), dcv.value ->> 'date'), 10)
           ~ '^\d{4}-\d{2}-\d{2}$'
     and pg_input_is_valid(
           left(coalesce(nullif(dcv.value ->> 'end', ''), dcv.value ->> 'date'), 10),
           'date')
      then left(coalesce(nullif(dcv.value ->> 'end', ''), dcv.value ->> 'date'), 10)::date
  end           as due_date
from public.items i
join public.boards b
  on b.id = i.board_id and b.archived_at is null
join public.groups g
  on g.id = i.group_id and g.archived_at is null
left join lateral (
  select c.id, c.settings
  from public.columns c
  where c.board_id = b.id
    and c.kind = 'status'
    and (b.work_status_column_id is null or c.id = b.work_status_column_id)
  order by c.position asc, c.id asc
  limit 1
) sc on true
left join lateral (
  select c.id
  from public.columns c
  where c.board_id = b.id
    and c.kind = 'date'
    and (b.work_due_column_id is null or c.id = b.work_due_column_id)
  -- Guess (an explicit column leaves one candidate, so the order is moot).
  -- Keys: (1) due-like and not baseline-like first; (2) start-like last;
  -- (3) baseline-like after the rest; (4) created_at, then id (never position). Tiers: live due
  -- names ("Due", "due_date"), neutral names, baseline names ("Original
  -- due"), start names. Any non-letter is a word boundary, so "Calendar" and
  -- "Weekend" are not due-like. Twin of guessDueColumn in
  -- src/lib/boards/work-guess.ts.
  order by
    coalesce(c.name ~* '(^|[^[:alpha:]])(due|deadline|end|finish|target)([^[:alpha:]]|$)' and c.name !~* '(^|[^[:alpha:]])(original|baseline|planned|initial|previous|old)([^[:alpha:]]|$)', false) desc,
    coalesce(c.name ~* '(^|[^[:alpha:]])(start|begin|kickoff|created)([^[:alpha:]]|$)', false) asc,
    coalesce(c.name ~* '(^|[^[:alpha:]])(original|baseline|planned|initial|previous|old)([^[:alpha:]]|$)', false) asc,
    c.created_at asc, c.id asc
  limit 1
) dc on true
left join public.cell_values scv
  on scv.item_id = i.id and scv.column_id = sc.id
left join public.cell_values dcv
  on dcv.item_id = i.id and dcv.column_id = dc.id
left join lateral (
  select o ->> 'label' as label, o ->> 'color' as color
  from jsonb_array_elements(
    case when jsonb_typeof(sc.settings -> 'options') = 'array'
         then sc.settings -> 'options' else '[]'::jsonb end
  ) as o
  where o ->> 'id' = scv.value ->> 'optionId'
  limit 1
) so on true
where i.archived_at is null;

revoke all on public.item_facts from public, anon;
grant select on public.item_facts to authenticated, service_role;

comment on column public.boards.work_due_column_id is
  'Date column that holds the due date. Null = guess: due-like names (due, deadline, end, finish, target) that are not baseline-like (original, baseline, planned, initial, previous, old) first, start-like names (start, begin, kickoff, created) last, baseline-like after the rest, then the oldest column (created_at, id). See src/lib/boards/work-guess.ts.';

-- ── 4. The items a person is on, and as what ────────────────────────────────
-- is_owner = the person is in the board's owner column. Any other people
-- column makes them supporting. Boards are resolved once each, not per cell.
create function public.items_with_role(p_user uuid)
returns table (item_id uuid, is_owner boolean)
language sql
stable
security invoker
set search_path = ''
as $func$
  with mine as materialized (
    select cv.item_id, cv.board_id, cv.column_id
    from public.cell_values cv
    where cv.value ? 'userIds'
      and (cv.value -> 'userIds') @> jsonb_build_array(p_user::text)
  ),
  roles as materialized (
    select w.board_id, w.owner_column_id
    from public.board_work_columns w
    where w.board_id in (select m.board_id from mine m)
  )
  select m.item_id,
         coalesce(bool_or(m.column_id = r.owner_column_id), false)
  from mine m
  left join roles r on r.board_id = m.board_id
  group by m.item_id
$func$;

revoke execute on function public.items_with_role(uuid) from public, anon;
grant execute on function public.items_with_role(uuid) to authenticated, service_role;

-- ── 5. My Work: + role, owned items first ───────────────────────────────────
create function public.get_my_open_work_v2(
  p_org_id uuid,
  p_limit int default 500
)
returns table (
  item_id uuid,
  item_name text,
  board_id uuid,
  board_name text,
  group_name text,
  due_date text,
  status_label text,
  status_color text,
  role text
)
language sql
stable
security invoker
set search_path = ''
as $func$
  with mine as materialized (
    select r.item_id, r.is_owner
    from public.items_with_role((select auth.uid())) r
  )
  select
    f.item_id, f.name, f.board_id, b.name, g.name,
    f.due_date::text, f.status_label, f.status_color,
    case when m.is_owner then 'owner' else 'supporting' end
  from mine m
  join public.item_facts f on f.item_id = m.item_id
  join public.boards b on b.id = f.board_id
  left join public.groups g on g.id = f.group_id
  where f.org_id = p_org_id
    and not f.is_done
  order by m.is_owner desc, f.due_date asc nulls last, f.item_id
  limit least(greatest(coalesce(p_limit, 500), 1), 500)
$func$;

revoke execute on function public.get_my_open_work_v2(uuid, int) from public, anon;
grant execute on function public.get_my_open_work_v2(uuid, int) to authenticated, service_role;

-- ── 6. Folder, health and digest flags: the owner column ────────────────────
-- has_people_col = the board has an owner column.
create or replace function public._work_item_flags(p_board_ids uuid[], p_today date)
returns table (
  board_id uuid,
  group_id uuid,
  item_id uuid,
  item_name text,
  item_created_at timestamptz,
  item_updated_at timestamptz,
  status_column_id uuid,
  status_label text,
  has_status boolean,
  is_done boolean,
  due_date date,
  is_overdue boolean,
  has_people_col boolean,
  has_owner boolean,
  owner_ids text[],
  is_incomplete boolean
)
language sql stable security definer set search_path = '' as $$
  with pc as materialized (
    select w.board_id, w.owner_column_id as people_col
    from public.board_work_columns w
    where w.board_id = any (p_board_ids)
  ),
  base as (
    select
      f.board_id,
      f.group_id,
      f.item_id,
      f.name,
      i.created_at,
      f.updated_at,
      f.status_column_id,
      f.status_label,
      f.is_done,
      f.due_date,
      f.due_column_id,
      (pc.people_col is not null) as has_people_col,
      case when jsonb_typeof(pcv.value -> 'userIds') = 'array'
           then pcv.value -> 'userIds' else '[]'::jsonb end as owners
    from public.item_facts f
    join public.items i on i.id = f.item_id and i.parent_id is null
    join pc on pc.board_id = f.board_id
    left join public.cell_values pcv
      on pcv.item_id = f.item_id and pcv.column_id = pc.people_col
    where f.board_id = any (p_board_ids)
  )
  select
    b.board_id,
    b.group_id,
    b.item_id,
    b.name,
    b.created_at,
    b.updated_at,
    b.status_column_id,
    b.status_label,
    (b.status_label is not null),
    b.is_done,
    b.due_date,
    (not b.is_done and b.due_date is not null and b.due_date < p_today),
    b.has_people_col,
    (jsonb_array_length(b.owners) > 0),
    array(select jsonb_array_elements_text(b.owners)),
    (not b.is_done and (
      (b.has_people_col and jsonb_array_length(b.owners) = 0)
      or (b.due_column_id is not null and b.due_date is null)
    ))
  from base b
$$;

revoke execute on function public._work_item_flags(uuid[], date)
  from public, anon, authenticated;

-- ── 7. Workload: owners, from start to due ──────────────────────────────────
-- Start = the start column's date when it is on or before the due date, else
-- the due cell's own range start, else the due date. An item with a start but
-- no due date is planned on its start. Supporters get no planned hours: there
-- is no per-person allocation on an item. Logged time is counted elsewhere.
create or replace function public.workload_rollup(p_from date, p_to date)
returns table (
  item_id       uuid,
  board_id      uuid,
  item_name     text,
  user_id       uuid,
  start_date    date,
  end_date      date,
  estimate_secs bigint
)
language plpgsql security definer set search_path = '' as $$
begin
  return query
  with wc as materialized (
    -- readable, in-org boards with their roles
    select w.board_id, w.owner_column_id, w.start_column_id
    from public.board_work_columns w
    where public.is_org_member(w.org_id)
      and public.can_read_board(w.board_id)
  ),
  raw as (
    select
      f.item_id, f.board_id, f.name, f.due_date, wc.owner_column_id,
      left(sv.value ->> 'date', 10) as start_txt,
      left(dv.value ->> 'date', 10) as due_from_txt
    from wc
    join public.item_facts f on f.board_id = wc.board_id
    join public.items i on i.id = f.item_id and i.parent_id is null
    left join public.cell_values sv
      on sv.item_id = f.item_id
     and sv.column_id = wc.start_column_id
     and wc.start_column_id is distinct from f.due_column_id
    left join public.cell_values dv
      on dv.item_id = f.item_id and dv.column_id = f.due_column_id
  ),
  parsed as (
    select r.*,
      case when r.start_txt ~ '^\d{4}-\d{2}-\d{2}$' and pg_input_is_valid(r.start_txt, 'date')
           then r.start_txt::date end as start_on,
      case when r.due_from_txt ~ '^\d{4}-\d{2}-\d{2}$' and pg_input_is_valid(r.due_from_txt, 'date')
           then r.due_from_txt::date end as due_from
    from raw r
  ),
  dated as (
    select p.item_id, p.board_id, p.name, p.owner_column_id,
      case
        when p.due_date is null then p.start_on
        when p.start_on <= p.due_date then p.start_on
        when p.due_from <= p.due_date then p.due_from
        else p.due_date
      end as s,
      coalesce(p.due_date, p.start_on) as e
    from parsed p
  )
  select d.item_id, d.board_id, d.name,
         (u.uid)::uuid as user_id,
         d.s, d.e,
         -- estimate from the item's time_tracking cell, if any
         (
           select (cv.value ->> 'estimateSeconds')::bigint
           from public.cell_values cv
           join public.columns tc on tc.id = cv.column_id and tc.kind = 'time_tracking'
           where cv.item_id = d.item_id
           limit 1
         ) as estimate_secs
  from dated d
  left join public.cell_values ov
    on ov.item_id = d.item_id and ov.column_id = d.owner_column_id
  left join lateral (
    select x.uid
    from jsonb_array_elements_text(
      case when jsonb_typeof(ov.value -> 'userIds') = 'array'
           then ov.value -> 'userIds' else '[]'::jsonb end
    ) as x(uid)
  ) u on true
  -- overlap test against the horizon
  where d.s <= p_to and d.e >= p_from
  limit 5000;
end; $$;

revoke execute on function public.workload_rollup(date, date) from public, anon;
grant execute on function public.workload_rollup(date, date) to authenticated, service_role;
