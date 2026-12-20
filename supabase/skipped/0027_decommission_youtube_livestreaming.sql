begin;

drop view if exists public.public_livestream_events;
drop policy if exists "Staff can read YouTube livestream records" on public.livestream_events;
drop policy if exists "Public can read published YouTube livestreams" on public.livestream_events;
revoke all on public.livestream_events from public, anon, authenticated, service_role;
drop trigger if exists livestream_events_touch_updated_at on public.livestream_events;
drop index if exists public.livestream_public_schedule_idx;
drop index if exists public.livestream_reconcile_idx;
drop index if exists public.livestream_events_match_schedule_idx;

create or replace view public.public_video_library
with (security_barrier = true)
as
select v.id, v.youtube_video_id, v.category, v.title, v.description, v.thumbnail_url,
       v.published_at, v.duration_seconds, v.thumbnail_source, v.thumbnail_media_id,
       v.display_order, m.id as match_id, v.match_video_type
from public.video_library_items v
left join public.matches m
  on m.id = v.match_id
  and (
    (m.publication_status = 'published' and m.published
      and m.published_at is not null and m.published_at <= now())
    or (m.publication_status = 'scheduled'
      and m.scheduled_publish_at is not null and m.scheduled_publish_at <= now())
  )
where v.category in ('training', 'match_highlights')
  and v.cms_status = 'published'
  and v.youtube_video_id is not null
  and v.youtube_channel_id is not null
  and v.youtube_verified_at is not null
  and v.visibility = 'public'
  and v.processing_status = 'succeeded'
  and v.published_at <= now();

revoke all on public.public_video_library from public, anon, authenticated;
grant select on public.public_video_library to anon, authenticated;

commit;