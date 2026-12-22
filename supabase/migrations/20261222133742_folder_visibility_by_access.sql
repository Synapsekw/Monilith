-- Folder visibility follows access. A folder grant already reaches all its
-- boards via can_read_board. The reverse path only exposes the parent of a
-- readable live board. It must never create a folder_members grant.
-- Keep this in sync with the service-client projection in nav-filter.ts.
create or replace function public.can_see_folder(p_folder_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.folders f
    where f.id = p_folder_id
      and public.is_org_member(f.org_id)
      and (
        public.can_manage_folder(f.id)
        or public.is_folder_member(f.id)
        or exists (
          select 1
          from public.folder_boards fb
          join public.boards b on b.id = fb.board_id
          where fb.folder_id = f.id
            and b.org_id = f.org_id and b.workspace_id = f.workspace_id
            and b.archived_at is null
            and public.can_read_board(b.id)
        )
      )
  );
$$;

-- The stable helper cannot re-read a just-inserted row in INSERT RETURNING.
-- Check the creator on the row itself too, still requiring active membership.
alter policy "folders: read if member" on public.folders
  using (
    org_id in (select public.auth_user_orgs())
    and (
      (created_by = (select auth.uid()) and not public.is_org_guest(org_id))
      or public.can_see_folder(id)
    )
  );

-- A readable placement gives the folder name and a board-filtered overview,
-- never the right to change the folder or file more boards in it.
alter policy "folders: update if member" on public.folders
  using (
    public.can_manage_folder(id)
    or (org_id in (select public.auth_user_full_orgs()) and public.is_folder_member(id))
  );
alter policy "folders: delete if member" on public.folders
  using (public.can_manage_folder(id));

create or replace function public.folder_accepts_board(p_folder_id uuid, p_board_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.folders f
    join public.boards b on b.id = p_board_id
    where f.id = p_folder_id
      and public.is_org_member(f.org_id) and not public.is_org_guest(f.org_id)
      and (public.can_manage_folder(f.id) or public.is_folder_member(f.id))
      and b.workspace_id = f.workspace_id and b.org_id = f.org_id
      and public.can_read_board(b.id)
  );
$$;

-- A board-only viewer must not be able to unfile someone else's board.
-- Keep the original shared-folder trigger on top of these checks.
alter policy "folder_boards: update if member" on public.folder_boards
  using (
    public.folder_accepts_board(folder_id, board_id)
    or exists (
      select 1 from public.boards b where b.id = folder_boards.board_id
        and b.created_by = (select auth.uid())
        and b.org_id in (select public.auth_user_full_orgs())
    )
  );
alter policy "folder_boards: delete if member" on public.folder_boards
  using (
    public.folder_accepts_board(folder_id, board_id)
    or exists (
      select 1 from public.boards b where b.id = folder_boards.board_id
        and b.created_by = (select auth.uid())
        and b.org_id in (select public.auth_user_full_orgs())
    )
  );

-- Keep the existing non-guest and tenant checks on layout writes. A folder
-- visible just through a board is not a layout customization target.
create policy "folder_layouts: require folder access" on public.folder_layouts
  as restrictive for all to authenticated
  using (public.can_manage_folder(folder_id) or public.is_folder_member(folder_id))
  with check (public.can_manage_folder(folder_id) or public.is_folder_member(folder_id));

-- A guest's direct board share previously exposed no folder roster. Keep
-- that boundary even though the parent is now visible.
alter policy "folder_members: read if can see folder" on public.folder_members
  using (
    public.can_see_folder(folder_id)
    and (not public.is_org_guest(org_id) or public.is_folder_member(folder_id))
  );

create or replace function public.board_folder_grants(p_board_id uuid)
returns table (user_id uuid, access_level public.board_access, folder_name text)
language sql stable security definer set search_path = '' as $$
  select fm.user_id, fm.access_level, f.name
  from public.folder_boards fb
  join public.folders f on f.id = fb.folder_id
  join public.folder_members fm on fm.folder_id = fb.folder_id
  where fb.board_id = p_board_id
    and public.can_read_board(p_board_id)
    and public.can_see_folder(fb.folder_id)
    and (not public.is_org_guest(f.org_id) or public.is_folder_member(f.id));
$$;
