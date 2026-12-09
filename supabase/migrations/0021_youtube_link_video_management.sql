begin;

alter table public.video_library_items
  add column thumbnail_source text not null default 'none',
  add column thumbnail_media_id uuid references public.media_items(id) on delete restrict,
  add column match_id uuid references public.matches(id) on delete set null,
  add column display_order integer not null default 0,
  add column youtube_verified_at timestamptz;

update public.video_library_items
set thumbnail_url = null
where thumbnail_url is not null
  and thumbnail_url ~ '^[[:space:]]*$';

update public.video_library_items
set thumbnail_source = case
  when thumbnail_url is not null and thumbnail_url !~ '^[[:space:]]*$' then 'youtube'
  else 'none'
end;

alter table public.video_library_items
  add constraint video_library_thumbnail_source_check check (
    (thumbnail_source = 'youtube' and thumbnail_url is not null and thumbnail_media_id is null)
    or (thumbnail_source = 'custom' and thumbnail_url is null and thumbnail_media_id is not null)
    or (thumbnail_source = 'none' and thumbnail_url is null and thumbnail_media_id is null)
  ),
  add constraint video_library_display_order_check
    check (display_order between 0 and 100000);

create index video_library_match_idx
  on public.video_library_items (match_id)
  where match_id is not null;
create index video_library_category_order_idx
  on public.video_library_items (category, display_order, created_at desc);

grant select (thumbnail_source, thumbnail_media_id, display_order, match_id, youtube_verified_at)
  on public.video_library_items to authenticated;

revoke select (
  id, youtube_video_id, category, title, description, thumbnail_url,
  visibility, cms_status, processing_status, scheduled_publish_at,
  published_at, duration_seconds, created_at, updated_at
) on table public.video_library_items from public, anon, authenticated;
revoke select (
  id, title, description, scheduled_start_at, scheduled_end_at,
  visibility, cms_status, lifecycle_status, replay_video_item_id,
  actual_start_at, actual_end_at, created_at, updated_at
) on table public.livestream_events from public, anon, authenticated;
revoke select on public.video_library_items, public.livestream_events
  from public, anon, authenticated;
grant select (
  id, youtube_video_id, category, title, description, thumbnail_url,
  visibility, cms_status, processing_status, created_at, published_at,
  thumbnail_source, thumbnail_media_id, match_id, display_order,
  youtube_verified_at
) on public.video_library_items to authenticated;
grant select (
  id, youtube_broadcast_id, title, description, scheduled_start_at,
  scheduled_end_at, visibility, cms_status, lifecycle_status,
  replay_video_item_id
) on public.livestream_events to authenticated;

alter table public.media_items
  drop constraint media_items_usage_scope_check;

alter table public.media_items
  add constraint media_items_usage_scope_check
  check (usage_scope in (
    'library',
    'news_content',
    'player_photo',
    'team_staff_photo',
    'club_content',
    'club_official_photo',
    'club_history_photo',
    'honour_photo',
    'video_thumbnail'
  ));

create or replace function public.can_read_public_video_thumbnail(p_media_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.media_items m
    join public.video_library_items v on v.thumbnail_media_id = m.id
    where m.id = p_media_id
      and m.usage_scope = 'video_thumbnail'
      and m.media_type = 'image'
      and v.youtube_video_id is not null
      and v.youtube_channel_id is not null
      and v.youtube_verified_at is not null
      and v.cms_status = 'published'
      and v.visibility = 'public'
      and v.processing_status = 'succeeded'
      and v.published_at is not null
      and v.published_at <= now()
  );
$function$;

alter function public.can_read_public_video_thumbnail(uuid) owner to postgres;
revoke all on function public.can_read_public_video_thumbnail(uuid)
  from public, anon, authenticated;
grant execute on function public.can_read_public_video_thumbnail(uuid)
  to anon, authenticated;

create or replace function public.can_read_public_video_thumbnail_object(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.media_items m
    join public.video_library_items v on v.thumbnail_media_id = m.id
    where m.storage_path = p_path
      and m.usage_scope = 'video_thumbnail'
      and m.media_type = 'image'
      and v.youtube_video_id is not null
      and v.youtube_channel_id is not null
      and v.youtube_verified_at is not null
      and v.cms_status = 'published'
      and v.visibility = 'public'
      and v.processing_status = 'succeeded'
      and v.published_at is not null
      and v.published_at <= now()
  );
$function$;

alter function public.can_read_public_video_thumbnail_object(text) owner to postgres;
revoke all on function public.can_read_public_video_thumbnail_object(text)
  from public, anon, authenticated;
grant execute on function public.can_read_public_video_thumbnail_object(text)
  to anon, authenticated;

create policy "Video staff can insert private thumbnail media"
on public.media_items
for insert
to authenticated
with check (
  public.has_staff_role(array['super_admin', 'admin', 'media_manager']::text[])
  and uploaded_by = auth.uid()
  and usage_scope = 'video_thumbnail'
  and media_type = 'image'
  and published = false
  and split_part(storage_path, '/', 1) = 'matches'
  and split_part(storage_path, '/', 2) = auth.uid()::text
  and split_part(storage_path, '/', 3) ~
    '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$'
  and split_part(storage_path, '/', 4) = ''
);

create policy "Public can read thumbnails for published YouTube videos"
on public.media_items
for select
to anon, authenticated
using (
  usage_scope = 'video_thumbnail'
  and public.can_read_public_video_thumbnail(id)
);

create policy "Video staff can delete unassociated thumbnail media"
on public.media_items
for delete
to authenticated
using (
  public.has_staff_role(array['super_admin', 'admin', 'media_manager']::text[])
  and uploaded_by = auth.uid()
  and usage_scope = 'video_thumbnail'
  and published = false
  and not exists (
    select 1
    from public.video_library_items v
    where v.thumbnail_media_id = media_items.id
  )
);

create policy "Public can read thumbnails for published YouTube videos"
on storage.objects
for select
to anon, authenticated
using (
  bucket_id = 'efcc-media'
  and public.can_read_public_video_thumbnail_object(name)
);

create or replace view public.public_video_library
with (security_barrier = true)
as
select id, youtube_video_id, category, title, description, thumbnail_url,
       published_at, duration_seconds, thumbnail_source, thumbnail_media_id,
       display_order
from public.video_library_items
where cms_status = 'published'
  and youtube_video_id is not null
  and youtube_channel_id is not null
  and youtube_verified_at is not null
  and visibility = 'public'
  and processing_status = 'succeeded'
  and published_at <= now();

revoke all on public.public_video_library from public, anon, authenticated;
grant select on public.public_video_library to anon, authenticated;

comment on column public.video_library_items.youtube_verified_at is
  'Set only after YouTube confirms the configured EFCC channel; existing rows remain unverified until explicitly rechecked.';
comment on column public.video_library_items.thumbnail_media_id is
  'Private efcc-media image, exposed publicly only while its verified video is published.';

commit;
