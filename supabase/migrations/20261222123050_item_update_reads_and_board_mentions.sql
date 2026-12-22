-- 20261222123050_item_update_reads_and_board_mentions.sql
-- Version minted by scripts/new-migration.sh (real UTC stamp) — do not hand-edit
-- the version; the filename must match the remote ledger row (gotcha-55).
--
-- One cursor per reader and item. Client clocks never decide which update
-- was read. An older device cannot move the cursor backwards via the RPC.
create table public.item_update_reads (
  user_id uuid not null references auth.users(id) on delete cascade,
  item_id uuid not null references public.items(id) on delete cascade,
  read_through timestamptz not null,
  primary key (user_id, item_id)
);
create index item_update_reads_item_idx on public.item_update_reads(item_id);
alter table public.item_update_reads enable row level security;
revoke all on public.item_update_reads from public, anon, authenticated;
grant select, insert, update on public.item_update_reads to authenticated;

-- The items SELECT policy already applies the caller's current board access.
create policy "item_update_reads: own visible items"
  on public.item_update_reads for all to authenticated
  using (user_id = (select auth.uid()) and exists (
    select 1 from public.items i where i.id = item_update_reads.item_id
  ))
  with check (user_id = (select auth.uid()) and exists (
    select 1 from public.items i where i.id = item_update_reads.item_id
  ));

create function public.mark_item_updates_read(p_item_id uuid, p_update_id uuid)
returns boolean language sql security invoker set search_path = '' as $$
  with marked as (
    insert into public.item_update_reads as r (user_id, item_id, read_through)
    select (select auth.uid()), u.item_id, u.created_at
      from public.item_updates u
      join public.items i on i.id = u.item_id and i.board_id = u.board_id
     where u.id = p_update_id and u.item_id = p_item_id and i.archived_at is null
    on conflict (user_id, item_id) do update
      set read_through = greatest(r.read_through, excluded.read_through)
    returning 1
  )
  select exists (select from marked);
$$;
revoke execute on function public.mark_item_updates_read(uuid, uuid) from public, anon;
grant execute on function public.mark_item_updates_read(uuid, uuid) to authenticated;

-- Match the board's item cap and ordering. The item_id, created_at index
-- supplies each latest post and up to 100 unread posts (99+ in the UI).
-- Return one compact object so the 1,000-row API cap cannot drop items.
create function public.board_update_indicators(p_board_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with visible as (
    select i.id from public.items i
     where i.board_id = p_board_id and i.archived_at is null
     order by i.position, i.id limit 5000
  )
  select coalesce(jsonb_object_agg(i.id, jsonb_build_object(
    'latestId', latest.id, 'unread', unread.n,
    'mentioned', coalesce(unread.mentioned, false)
  )), '{}'::jsonb)
  from visible i
  cross join lateral (
    select u.id from public.item_updates u
     where u.item_id = i.id and u.board_id = p_board_id
     order by u.created_at desc, u.id desc limit 1
  ) latest
  left join public.item_update_reads r on r.item_id = i.id and r.user_id = (select auth.uid())
  cross join lateral (
    select count(*) as n, bool_or(
      (t.body -> 'mentions') @> jsonb_build_array(
        jsonb_build_object('kind', 'user', 'userId', (select auth.uid()))
      )
    ) as mentioned
    from (
      select u.body from public.item_updates u
       where u.item_id = i.id and u.board_id = p_board_id
         and u.created_at > coalesce(r.read_through, '-infinity'::timestamptz)
         and u.author_id <> (select auth.uid())
       order by u.created_at desc, u.id desc limit 100
    ) t
  ) unread;
$$;
revoke execute on function public.board_update_indicators(uuid) from public, anon;
grant execute on function public.board_update_indicators(uuid) to authenticated;

-- Mirror can_read_board for each recipient. A guest with a direct grant can
-- see the people on this board (guest_visible_members), even when the folder
-- itself is hidden. Return only those people's existing profile fields.
-- p_user_ids narrows the post-time check to the submitted mention IDs.
create function public.board_mentionable_users(
  p_board_id uuid,
  p_user_ids uuid[] default null
)
returns table (user_id uuid, full_name text, email text, avatar_url text)
language sql stable security definer set search_path = '' as $$
  select om.user_id, p.full_name, p.email, p.avatar_url
    from public.boards b
    cross join lateral (
      select b.created_by as user_id
      union
      select bm.user_id
        from public.board_members bm
       where bm.board_id = b.id and bm.org_id = b.org_id
      union
      select fm.user_id
        from public.folder_boards fb
        join public.folder_members fm on fm.folder_id = fb.folder_id
       where fb.board_id = b.id and fm.org_id = b.org_id
    ) readers
    join public.org_members om on om.org_id = b.org_id and om.user_id = readers.user_id
    left join public.profiles p on p.id = om.user_id
   where b.id = p_board_id
     and (select public.can_read_board(p_board_id))
     and (p_user_ids is null or readers.user_id = any(p_user_ids))
     and om.deactivated_at is null and om.role <> 'agent'
     and p.is_agent is not true;
$$;
revoke execute on function public.board_mentionable_users(uuid, uuid[]) from public, anon;
grant execute on function public.board_mentionable_users(uuid, uuid[]) to authenticated;
