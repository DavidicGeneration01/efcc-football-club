alter table public.players
  add column squad_group text
    check (squad_group in ('first_team', 'academy', 'u18', 'on_loan'));

create index players_public_squad_group_idx
  on public.players (squad_group, shirt_number, full_name)
  where squad_group is not null
    and publication_status = 'published'
    and archived_at is null;

drop policy if exists "Public can read published player profiles" on public.players;
create policy "Public can read published player profiles"
on public.players
for select
to anon, authenticated
using (
  publication_status = 'published'
  and published_at is not null
  and published_at <= now()
  and archived_at is null
  and roster_status in ('current', 'former')
  and (
    (roster_status = 'current' and is_active = true)
    or (roster_status = 'former' and is_active = false)
  )
  and squad_group in ('first_team', 'academy', 'u18', 'on_loan')
);

create policy "Staff can delete players"
on public.players
for delete
to authenticated
using (public.has_staff_role(array['super_admin', 'admin', 'editor']));
grant delete on table public.players to authenticated;

create table public.team_staff (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  slug text not null unique,
  role_title text not null,
  biography text,
  photo_url text,
  photo_media_id uuid references public.media_items(id) on delete set null,
  display_order integer not null default 0 check (display_order >= 0),
  publication_status text not null default 'draft'
    check (publication_status in ('draft', 'published')),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint team_staff_publication_timestamp_check check (
    (publication_status = 'draft' and published_at is null)
    or (publication_status = 'published' and published_at is not null)
  )
);

create index team_staff_public_listing_idx
  on public.team_staff (display_order, full_name)
  where publication_status = 'published';

create unique index team_staff_photo_media_uidx
  on public.team_staff (photo_media_id)
  where photo_media_id is not null;

alter table public.team_staff enable row level security;
revoke all privileges on table public.team_staff from public, anon, authenticated;
grant select (
  id, full_name, slug, role_title, biography, photo_url, photo_media_id,
  display_order, publication_status, published_at, created_at, updated_at
) on table public.team_staff to anon, authenticated;
grant insert, update, delete on table public.team_staff to authenticated;

create policy "Public can read published team staff"
on public.team_staff
for select
to anon, authenticated
using (
  publication_status = 'published'
  and published_at is not null
  and published_at <= now()
);

create policy "Staff can read team staff"
on public.team_staff
for select
to authenticated
using (public.has_staff_role(array['super_admin', 'admin', 'editor']));

create policy "Staff can insert team staff"
on public.team_staff
for insert
to authenticated
with check (public.has_staff_role(array['super_admin', 'admin', 'editor']));

create policy "Staff can update team staff"
on public.team_staff
for update
to authenticated
using (public.has_staff_role(array['super_admin', 'admin', 'editor']))
with check (public.has_staff_role(array['super_admin', 'admin', 'editor']));

create policy "Staff can delete team staff"
on public.team_staff
for delete
to authenticated
using (public.has_staff_role(array['super_admin', 'admin', 'editor']));

create policy "Public can read published team staff photos"
on public.media_items
for select
to anon, authenticated
using (
  usage_scope = 'player_photo'
  and media_type = 'image'
  and published = false
  and exists (
    select 1
    from public.team_staff s
    where s.photo_media_id = media_items.id
      and s.publication_status = 'published'
      and s.published_at is not null
      and s.published_at <= now()
  )
);

drop policy if exists "Public can read published library and player media"
  on public.media_items;
create policy "Public can read published library and player media"
on public.media_items
for select
to anon, authenticated
using (
  (
    usage_scope = 'library'
    and (
      published = true
      or exists (
        select 1
        from public.news_media_attachments a
        where a.media_id = media_items.id
      )
    )
  )
  or (
    usage_scope = 'player_photo'
    and media_type = 'image'
    and published = false
    and exists (
      select 1
      from public.players p
      where p.photo_media_id = media_items.id
        and p.publication_status = 'published'
        and p.published_at is not null
        and p.published_at <= now()
        and p.archived_at is null
        and p.roster_status in ('current', 'former')
        and (
          (p.roster_status = 'current' and p.is_active = true)
          or (p.roster_status = 'former' and p.is_active = false)
        )
        and p.squad_group in ('first_team', 'academy', 'u18', 'on_loan')
    )
  )
);

create policy "Team staff can read associated staff photo objects"
on public.media_items
for select
to authenticated
using (
  usage_scope = 'player_photo'
  and public.has_staff_role(array['super_admin', 'admin', 'editor'])
  and (
    uploaded_by = auth.uid()
    or exists (
      select 1
      from public.team_staff s
      where s.photo_media_id = media_items.id
    )
  )
);

drop policy if exists "Public can read published library and player media objects"
  on storage.objects;
create policy "Public can read published library and player media objects"
on storage.objects
for select
to anon, authenticated
using (
  bucket_id = 'efcc-media'
  and exists (
    select 1
    from public.media_items m
    where m.storage_path = storage.objects.name
      and (
        (
          m.usage_scope = 'library'
          and (
            m.published = true
            or exists (
              select 1
              from public.news_media_attachments a
              where a.media_id = m.id
            )
          )
        )
        or (
          m.usage_scope = 'player_photo'
          and m.media_type = 'image'
          and m.published = false
          and exists (
            select 1
            from public.players p
            where p.photo_media_id = m.id
              and p.publication_status = 'published'
              and p.published_at is not null
              and p.published_at <= now()
              and p.archived_at is null
              and p.roster_status in ('current', 'former')
              and (
                (p.roster_status = 'current' and p.is_active = true)
                or (p.roster_status = 'former' and p.is_active = false)
              )
              and p.squad_group in ('first_team', 'academy', 'u18', 'on_loan')
          )
        )
      )
  )
);

create policy "Public can read published team staff photo objects"
on storage.objects
for select
to anon, authenticated
using (
  bucket_id = 'efcc-media'
  and exists (
    select 1
    from public.media_items m
    join public.team_staff s on s.photo_media_id = m.id
    where m.storage_path = storage.objects.name
      and m.usage_scope = 'player_photo'
      and m.media_type = 'image'
      and m.published = false
      and s.publication_status = 'published'
      and s.published_at is not null
      and s.published_at <= now()
  )
);

drop policy if exists "Team staff can clean up unassociated player media"
  on public.media_items;
create policy "Team staff can clean up unassociated player media"
on public.media_items
for delete
to authenticated
using (
  public.has_staff_role(array['super_admin', 'admin', 'editor'])
  and uploaded_by = auth.uid()
  and usage_scope = 'player_photo'
  and published = false
  and not exists (
    select 1
    from public.players p
    where p.photo_media_id = media_items.id
  )
  and not exists (
    select 1
    from public.team_staff s
    where s.photo_media_id = media_items.id
  )
);

create policy "Team staff can read associated staff photo storage objects"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'efcc-media'
  and public.has_staff_role(array['super_admin', 'admin', 'editor'])
  and exists (
    select 1
    from public.media_items m
    join public.team_staff s on s.photo_media_id = m.id
    where m.storage_path = storage.objects.name
      and m.usage_scope = 'player_photo'
  )
);

drop policy if exists "Team staff can clean up unassociated player photo objects"
  on storage.objects;
create policy "Team staff can clean up unassociated player photo objects"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'efcc-media'
  and public.has_staff_role(array['super_admin', 'admin', 'editor'])
  and split_part(name, '/', 1) = 'team'
  and split_part(name, '/', 2) = auth.uid()::text
  and not exists (
    select 1
    from public.media_items m
    where m.storage_path = storage.objects.name
      and not (
        m.usage_scope = 'player_photo'
        and m.media_type = 'image'
        and m.published = false
        and m.uploaded_by = auth.uid()
        and not exists (
          select 1
          from public.players p
          where p.photo_media_id = m.id
        )
        and not exists (
          select 1
          from public.team_staff s
          where s.photo_media_id = m.id
        )
      )
  )
);
