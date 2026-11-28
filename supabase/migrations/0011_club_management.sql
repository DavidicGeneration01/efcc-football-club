begin;

alter table public.media_items
  drop constraint media_items_usage_scope_check;

alter table public.media_items
  add constraint media_items_usage_scope_check
  check (usage_scope in ('library', 'player_photo', 'club_content'));

create table public.club_profile_content (
  id text primary key default 'main' check (id = 'main'),
  club_name text not null default '' check (char_length(club_name) <= 160),
  introduction text not null default '' check (char_length(introduction) <= 3000),
  historical_background text not null default '' check (char_length(historical_background) <= 20000),
  vision text not null default '' check (char_length(vision) <= 5000),
  mission text not null default '' check (char_length(mission) <= 5000),
  core_values jsonb not null default '[]'::jsonb
    check (jsonb_typeof(core_values) = 'array'),
  philosophy text not null default '' check (char_length(philosophy) <= 10000),
  publication_status text not null default 'draft'
    check (publication_status in ('draft', 'published')),
  published_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint club_profile_publication_timestamp_check check (
    (publication_status = 'draft' and published_at is null)
    or (publication_status = 'published' and published_at is not null)
  )
);

create table public.club_officials (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (char_length(full_name) between 1 and 200),
  slug text not null unique check (char_length(slug) between 1 and 160),
  leadership_group text not null default 'administration'
    check (leadership_group in ('ownership', 'board', 'executive', 'administration')),
  role_title text not null check (char_length(role_title) between 1 and 120),
  department text check (department is null or char_length(department) <= 120),
  responsibilities text check (responsibilities is null or char_length(responsibilities) <= 5000),
  introduction text check (introduction is null or char_length(introduction) <= 1000),
  biography text check (biography is null or char_length(biography) <= 20000),
  appointment_date date,
  tenure text check (tenure is null or char_length(tenure) <= 160),
  public_email text check (public_email is null or char_length(public_email) <= 254),
  public_phone text check (public_phone is null or char_length(public_phone) <= 40),
  social_links jsonb not null default '[]'::jsonb
    check (jsonb_typeof(social_links) = 'array'),
  display_order integer not null default 0 check (display_order between 0 and 10000),
  portrait_media_id uuid references public.media_items(id) on delete set null,
  publication_status text not null default 'draft'
    check (publication_status in ('draft', 'published', 'archived')),
  published_at timestamptz,
  archived_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint club_official_publication_timestamp_check check (
    (publication_status = 'draft' and published_at is null)
    or (publication_status = 'published' and published_at is not null)
    or publication_status = 'archived'
  ),
  constraint club_official_archive_timestamp_check check (
    (publication_status = 'archived') = (archived_at is not null)
  )
);

create table public.club_history_milestones (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 200),
  date_label text check (date_label is null or char_length(date_label) <= 80),
  description text not null default '' check (char_length(description) <= 10000),
  display_order integer not null default 0 check (display_order between 0 and 10000),
  publication_status text not null default 'draft'
    check (publication_status in ('draft', 'published')),
  published_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint club_history_milestone_publication_timestamp_check check (
    (publication_status = 'draft' and published_at is null)
    or (publication_status = 'published' and published_at is not null)
  )
);

create table public.club_history_media (
  id uuid primary key default gen_random_uuid(),
  milestone_id uuid not null
    references public.club_history_milestones(id) on delete cascade,
  media_id uuid not null
    references public.media_items(id) on delete cascade,
  caption text not null default '' check (char_length(caption) <= 500),
  alt_text text not null check (char_length(alt_text) between 1 and 300),
  display_order integer not null default 0 check (display_order between 0 and 10000),
  created_at timestamptz not null default now(),
  unique (milestone_id, media_id)
);

alter table public.trophies
  add column photo_media_id uuid references public.media_items(id) on delete set null;

create index club_officials_public_order_idx
  on public.club_officials (leadership_group, display_order, full_name)
  where publication_status = 'published' and archived_at is null;

create index club_officials_admin_listing_idx
  on public.club_officials (publication_status, leadership_group, display_order, updated_at desc);

create index club_officials_portrait_media_idx
  on public.club_officials (portrait_media_id)
  where portrait_media_id is not null;

create index club_history_milestones_public_order_idx
  on public.club_history_milestones (display_order, date_label)
  where publication_status = 'published';

create index club_history_media_milestone_order_idx
  on public.club_history_media (milestone_id, display_order);

create index club_history_media_media_idx
  on public.club_history_media (media_id);

create index club_content_media_storage_idx
  on public.media_items (storage_path)
  where usage_scope = 'club_content';

create index trophies_photo_media_idx
  on public.trophies (photo_media_id)
  where photo_media_id is not null;

create index trophies_public_year_idx
  on public.trophies (achievement_year desc, name)
  where published = true;

alter table public.club_profile_content enable row level security;
alter table public.club_officials enable row level security;
alter table public.club_history_milestones enable row level security;
alter table public.club_history_media enable row level security;

revoke all privileges on table public.club_profile_content from public, anon, authenticated;
revoke all privileges on table public.club_officials from public, anon, authenticated;
revoke all privileges on table public.club_history_milestones from public, anon, authenticated;
revoke all privileges on table public.club_history_media from public, anon, authenticated;

revoke select on table public.club_profile_content from anon;
grant select on table public.club_profile_content to authenticated;
grant select (
  id,
  club_name,
  introduction,
  historical_background,
  vision,
  mission,
  core_values,
  philosophy,
  publication_status,
  published_at
) on table public.club_profile_content to anon;
grant insert, update, delete on table public.club_profile_content to authenticated;

revoke select on table public.club_officials from anon;
grant select on table public.club_officials to authenticated;
grant select (
  id,
  full_name,
  slug,
  leadership_group,
  role_title,
  department,
  responsibilities,
  introduction,
  biography,
  appointment_date,
  tenure,
  public_email,
  public_phone,
  social_links,
  display_order,
  portrait_media_id,
  publication_status,
  published_at,
  archived_at
) on table public.club_officials to anon;
grant insert, update, delete on table public.club_officials to authenticated;

revoke select on table public.club_history_milestones from anon;
grant select on table public.club_history_milestones to authenticated;
grant select (
  id,
  title,
  date_label,
  description,
  display_order,
  publication_status,
  published_at
) on table public.club_history_milestones to anon;
grant insert, update, delete on table public.club_history_milestones to authenticated;

revoke select on table public.club_history_media from anon;
grant select on table public.club_history_media to authenticated;
grant select (
  id,
  milestone_id,
  media_id,
  caption,
  alt_text,
  display_order
) on table public.club_history_media to anon;
grant insert, update, delete on table public.club_history_media to authenticated;

grant select (photo_media_id) on table public.trophies to anon, authenticated;
grant update (photo_media_id) on table public.trophies to authenticated;

create policy "Public can read published club profile content"
on public.club_profile_content
for select
to anon, authenticated
using (
  publication_status = 'published'
  and published_at is not null
  and published_at <= now()
);

create policy "Club staff can manage club profile content"
on public.club_profile_content
for all
to authenticated
using (public.has_staff_role(array['super_admin', 'admin', 'editor']))
with check (public.has_staff_role(array['super_admin', 'admin', 'editor']));

create policy "Public can read published club officials"
on public.club_officials
for select
to anon, authenticated
using (
  publication_status = 'published'
  and published_at is not null
  and published_at <= now()
  and archived_at is null
);

create policy "Club staff can manage club officials"
on public.club_officials
for all
to authenticated
using (public.has_staff_role(array['super_admin', 'admin', 'editor']))
with check (
  public.has_staff_role(array['super_admin', 'admin', 'editor'])
  and (
    portrait_media_id is null
    or exists (
      select 1
      from public.media_items m
      where m.id = club_officials.portrait_media_id
        and m.usage_scope = 'club_content'
        and m.media_type = 'image'
    )
  )
);

create policy "Public can read published club history milestones"
on public.club_history_milestones
for select
to anon, authenticated
using (
  publication_status = 'published'
  and published_at is not null
  and published_at <= now()
);

create policy "Club staff can manage club history milestones"
on public.club_history_milestones
for all
to authenticated
using (public.has_staff_role(array['super_admin', 'admin', 'editor']))
with check (public.has_staff_role(array['super_admin', 'admin', 'editor']));

create policy "Public can read published club history media"
on public.club_history_media
for select
to anon, authenticated
using (
  exists (
    select 1
    from public.club_history_milestones h
    where h.id = club_history_media.milestone_id
      and h.publication_status = 'published'
      and h.published_at is not null
      and h.published_at <= now()
  )
);

create policy "Club staff can manage club history media"
on public.club_history_media
for all
to authenticated
using (public.has_staff_role(array['super_admin', 'admin', 'editor']))
with check (
  public.has_staff_role(array['super_admin', 'admin', 'editor'])
  and exists (
    select 1
    from public.media_items m
    where m.id = club_history_media.media_id
      and m.usage_scope = 'club_content'
      and m.media_type = 'image'
  )
);

drop policy if exists "Staff manage trophies" on public.trophies;
create policy "Staff manage trophies"
on public.trophies
for all
to authenticated
using (public.has_staff_role(array['super_admin', 'admin', 'editor']))
with check (
  public.has_staff_role(array['super_admin', 'admin', 'editor'])
  and (
    photo_media_id is null
    or exists (
      select 1
      from public.media_items m
      where m.id = trophies.photo_media_id
        and m.usage_scope = 'club_content'
        and m.media_type = 'image'
    )
  )
);

create policy "Public can read published club content media"
on public.media_items
for select
to anon, authenticated
using (
  usage_scope = 'club_content'
  and media_type = 'image'
  and (
    exists (
      select 1
      from public.club_officials o
      where o.portrait_media_id = media_items.id
        and o.publication_status = 'published'
        and o.published_at is not null
        and o.published_at <= now()
        and o.archived_at is null
    )
    or exists (
      select 1
      from public.club_history_media hm
      join public.club_history_milestones h on h.id = hm.milestone_id
      where hm.media_id = media_items.id
        and h.publication_status = 'published'
        and h.published_at is not null
        and h.published_at <= now()
    )
    or exists (
      select 1
      from public.trophies t
      where t.photo_media_id = media_items.id
        and t.published = true
    )
  )
);

create policy "Club staff can read club content media"
on public.media_items
for select
to authenticated
using (
  usage_scope = 'club_content'
  and public.has_staff_role(array['super_admin', 'admin', 'editor'])
  and (
    uploaded_by = auth.uid()
    or exists (
      select 1
      from public.club_officials o
      where o.portrait_media_id = media_items.id
    )
    or exists (
      select 1
      from public.club_history_media hm
      where hm.media_id = media_items.id
    )
    or exists (
      select 1
      from public.trophies t
      where t.photo_media_id = media_items.id
    )
  )
);

create policy "Club staff can insert own private club content media"
on public.media_items
for insert
to authenticated
with check (
  public.has_staff_role(array['super_admin', 'admin', 'editor'])
  and uploaded_by = auth.uid()
  and media_type = 'image'
  and published = false
  and usage_scope = 'club_content'
  and split_part(storage_path, '/', 1) in ('club', 'honours')
  and split_part(storage_path, '/', 2) = auth.uid()::text
  and split_part(storage_path, '/', 3) ~
    '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$'
  and split_part(storage_path, '/', 4) = ''
);

create policy "Club staff can delete own unassociated club content media"
on public.media_items
for delete
to authenticated
using (
  public.has_staff_role(array['super_admin', 'admin', 'editor'])
  and uploaded_by = auth.uid()
  and usage_scope = 'club_content'
  and published = false
  and not exists (
    select 1
    from public.club_officials o
    where o.portrait_media_id = media_items.id
  )
  and not exists (
    select 1
    from public.club_history_media hm
    where hm.media_id = media_items.id
  )
  and not exists (
    select 1
    from public.trophies t
    where t.photo_media_id = media_items.id
  )
);

create policy "Public can read published club content objects"
on storage.objects
for select
to anon, authenticated
using (
  bucket_id = 'efcc-media'
  and exists (
    select 1
    from public.media_items m
    where m.storage_path = storage.objects.name
      and m.usage_scope = 'club_content'
      and m.media_type = 'image'
      and (
        exists (
          select 1
          from public.club_officials o
          where o.portrait_media_id = m.id
            and o.publication_status = 'published'
            and o.published_at is not null
            and o.published_at <= now()
            and o.archived_at is null
        )
        or exists (
          select 1
          from public.club_history_media hm
          join public.club_history_milestones h on h.id = hm.milestone_id
          where hm.media_id = m.id
            and h.publication_status = 'published'
            and h.published_at is not null
            and h.published_at <= now()
        )
        or exists (
          select 1
          from public.trophies t
          where t.photo_media_id = m.id
            and t.published = true
        )
      )
  )
);

create policy "Club staff can read associated club content objects"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'efcc-media'
  and public.has_staff_role(array['super_admin', 'admin', 'editor'])
  and exists (
    select 1
    from public.media_items m
    where m.storage_path = storage.objects.name
      and m.usage_scope = 'club_content'
      and (
        exists (
          select 1 from public.club_officials o
          where o.portrait_media_id = m.id
        )
        or exists (
          select 1 from public.club_history_media hm
          where hm.media_id = m.id
        )
        or exists (
          select 1 from public.trophies t
          where t.photo_media_id = m.id
        )
      )
  )
);

create policy "Club staff can preview own unassociated club content objects"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'efcc-media'
  and public.has_staff_role(array['super_admin', 'admin', 'editor'])
  and exists (
    select 1
    from public.media_items m
    where m.storage_path = storage.objects.name
      and m.usage_scope = 'club_content'
      and m.uploaded_by = auth.uid()
      and not exists (
        select 1 from public.club_officials o where o.portrait_media_id = m.id
      )
      and not exists (
        select 1 from public.club_history_media hm where hm.media_id = m.id
      )
      and not exists (
        select 1 from public.trophies t where t.photo_media_id = m.id
      )
  )
);

commit;

