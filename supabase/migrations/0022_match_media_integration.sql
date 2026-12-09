begin;

alter table public.livestream_events
  add column match_id uuid references public.matches(id) on delete set null;

create index livestream_events_match_schedule_idx
  on public.livestream_events (match_id, scheduled_start_at desc)
  where match_id is not null;

alter table public.video_library_items
  add column match_video_type text;

update public.video_library_items
set match_video_type = 'highlights'
where category = 'match_highlights';

alter table public.video_library_items
  drop constraint if exists video_library_items_category_check,
  add constraint video_library_items_category_check
    check (category in ('training', 'match_highlights', 'live_replay')),
  add constraint video_library_match_type_check
    check (
      (category = 'match_highlights' and match_video_type is not null
        and match_video_type in ('highlights', 'full_match', 'other'))
      or (category in ('training', 'live_replay') and match_video_type is null)
    );

grant select (match_id) on public.livestream_events to authenticated;
grant select (match_video_type) on public.video_library_items to authenticated;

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
where v.cms_status = 'published'
  and v.youtube_video_id is not null
  and v.youtube_channel_id is not null
  and v.youtube_verified_at is not null
  and v.visibility = 'public'
  and v.processing_status = 'succeeded'
  and v.published_at <= now();

create or replace view public.public_livestream_events
with (security_barrier = true)
as
select e.id, e.youtube_broadcast_id, e.title, e.description,
       e.scheduled_start_at, e.scheduled_end_at, e.lifecycle_status,
       e.actual_start_at, e.actual_end_at, v.youtube_video_id as replay_video_id,
       m.id as match_id, v.title as replay_title, v.thumbnail_url as replay_thumbnail_url,
       v.thumbnail_source as replay_thumbnail_source,
       v.thumbnail_media_id as replay_thumbnail_media_id,
       v.processing_status as replay_processing_status,
       m.opponent as match_opponent, m.kickoff_at as match_kickoff_at,
       m.home_away as match_home_away, m.status as match_status,
       m.efcc_score as match_efcc_score, m.opponent_score as match_opponent_score,
       coalesce(c.name, m.competition) as match_competition_name,
       c.season as competition_season
from public.livestream_events e
left join public.video_library_items v
  on v.id = e.replay_video_item_id
  and v.youtube_video_id is not null
  and v.youtube_channel_id is not null
  and v.youtube_verified_at is not null
  and v.cms_status = 'published'
  and v.visibility = 'public'
  and v.processing_status = 'succeeded'
  and v.published_at <= now()
left join public.matches m
  on m.id = e.match_id
  and (
    (m.publication_status = 'published' and m.published is not false and m.published_at <= now())
    or (m.publication_status = 'scheduled' and m.scheduled_publish_at <= now())
  )
left join public.competitions c
  on c.id = m.competition_id
  and c.publication_status = 'published'
  and c.published_at <= now()
where e.cms_status = 'published'
  and e.visibility = 'public'
  and e.youtube_broadcast_id is not null
  and e.lifecycle_status in ('scheduled', 'ready', 'testing', 'live', 'ended');

revoke all on public.public_video_library, public.public_livestream_events
  from public, anon, authenticated;
grant select on public.public_video_library, public.public_livestream_events
  to anon, authenticated;

comment on column public.livestream_events.match_id is
  'Optional link to the existing EFCC match associated with this YouTube broadcast.';
comment on column public.video_library_items.match_video_type is
  'Describes a match video as highlights, a full match, or another match recording.';

commit;
