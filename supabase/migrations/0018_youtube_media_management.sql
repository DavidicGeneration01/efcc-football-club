begin;

create table public.youtube_channel_connections (
  id uuid primary key default gen_random_uuid(),
  youtube_channel_id text not null unique,
  channel_title text,
  google_account_sub text not null,
  upload_refresh_token_ciphertext text,
  management_refresh_token_ciphertext text,
  upload_granted_scopes text[] not null default '{}',
  management_granted_scopes text[] not null default '{}',
  connected_by uuid references auth.users(id) on delete set null,
  upload_connected_at timestamptz,
  management_connected_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint youtube_channel_id_format check (youtube_channel_id ~ '^UC[A-Za-z0-9_-]{22}$')
);

create table public.youtube_oauth_states (
  state_hash text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  purpose text not null check (purpose in ('upload', 'management')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index youtube_oauth_states_expiry_idx on public.youtube_oauth_states (expires_at);

create table public.video_library_items (
  id uuid primary key default gen_random_uuid(),
  youtube_video_id text unique,
  youtube_channel_id text,
  category text not null check (category in ('training', 'match_highlights')),
  title text not null check (char_length(title) between 1 and 100),
  description text not null default '' check (char_length(description) <= 5000),
  thumbnail_url text,
  visibility text not null default 'private' check (visibility in ('private', 'unlisted', 'public')),
  cms_status text not null default 'draft' check (cms_status in ('draft', 'published', 'archived')),
  processing_status text not null default 'pending'
    check (processing_status in ('pending', 'processing', 'succeeded', 'failed', 'deleted')),
  scheduled_publish_at timestamptz,
  published_at timestamptz,
  duration_seconds integer check (duration_seconds is null or duration_seconds >= 0),
  uploaded_by uuid not null references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint youtube_video_publication_check check (
    (
      cms_status = 'published'
      and visibility = 'public'
      and processing_status = 'succeeded'
      and youtube_video_id is not null
      and youtube_channel_id is not null
      and published_at is not null
    )
    or (cms_status <> 'published' and published_at is null)
  )
);

create table public.youtube_upload_jobs (
  id uuid primary key default gen_random_uuid(),
  video_item_id uuid not null unique references public.video_library_items(id) on delete cascade,
  uploader_id uuid not null references auth.users(id) on delete restrict,
  category text not null check (category in ('training', 'match_highlights')),
  file_name text not null check (char_length(file_name) between 1 and 255),
  file_size_bytes bigint not null check (file_size_bytes between 1 and 256000000000),
  mime_type text not null check (mime_type like 'video/%' or mime_type = 'application/octet-stream'),
  client_fingerprint text not null check (char_length(client_fingerprint) between 32 and 128),
  session_uri_ciphertext text,
  bytes_uploaded bigint not null default 0 check (bytes_uploaded >= 0 and bytes_uploaded <= file_size_bytes),
  status text not null default 'initiating'
    check (status in ('initiating', 'uploading', 'completed', 'failed', 'expired', 'cancelled')),
  last_error_code text,
  session_expires_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index youtube_upload_jobs_active_fingerprint_uidx
  on public.youtube_upload_jobs (uploader_id, client_fingerprint)
  where status in ('initiating', 'uploading');
create index youtube_upload_jobs_status_updated_idx
  on public.youtube_upload_jobs (status, updated_at);
create index video_library_public_listing_idx
  on public.video_library_items (category, published_at desc)
  where cms_status = 'published' and visibility = 'public';
create index video_library_staff_listing_idx
  on public.video_library_items (category, created_at desc);

create table public.livestream_events (
  id uuid primary key default gen_random_uuid(),
  youtube_broadcast_id text unique,
  youtube_stream_id text,
  creation_key uuid not null unique,
  title text not null check (char_length(title) between 1 and 100),
  description text not null default '' check (char_length(description) <= 5000),
  scheduled_start_at timestamptz not null,
  scheduled_end_at timestamptz,
  visibility text not null default 'private' check (visibility in ('private', 'unlisted', 'public')),
  cms_status text not null default 'draft' check (cms_status in ('draft', 'published', 'archived')),
  lifecycle_status text not null default 'scheduled'
    check (lifecycle_status in ('creating', 'scheduled', 'ready', 'testing', 'live', 'ended', 'failed', 'cancelled')),
  replay_video_item_id uuid references public.video_library_items(id) on delete set null,
  created_by uuid not null references auth.users(id) on delete restrict,
  updated_by uuid references auth.users(id) on delete set null,
  actual_start_at timestamptz,
  actual_end_at timestamptz,
  last_synced_at timestamptz,
  last_error_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint livestream_schedule_check check (
    scheduled_end_at is null or scheduled_end_at > scheduled_start_at
  )
);
create index livestream_public_schedule_idx
  on public.livestream_events (scheduled_start_at)
  where cms_status = 'published' and lifecycle_status in ('scheduled', 'ready', 'live');
create index livestream_reconcile_idx
  on public.livestream_events (last_synced_at)
  where lifecycle_status in ('scheduled', 'ready', 'testing', 'live');

create table public.youtube_action_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null check (char_length(action) between 1 and 80),
  target_type text not null check (target_type in ('video', 'upload', 'livestream', 'connection')),
  target_id text,
  outcome text not null check (outcome in ('success', 'failure')),
  error_code text,
  request_id text,
  created_at timestamptz not null default now()
);
create index youtube_action_logs_recent_idx on public.youtube_action_logs (created_at desc);
create index youtube_action_logs_actor_idx on public.youtube_action_logs (actor_id, created_at desc);

create function public.youtube_touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  new.updated_at := now();
  return new;
end;
$function$;
revoke all on function public.youtube_touch_updated_at() from public, anon, authenticated;

create trigger youtube_channel_connections_touch_updated_at
before update on public.youtube_channel_connections
for each row execute function public.youtube_touch_updated_at();
create trigger video_library_items_touch_updated_at
before update on public.video_library_items
for each row execute function public.youtube_touch_updated_at();
create trigger youtube_upload_jobs_touch_updated_at
before update on public.youtube_upload_jobs
for each row execute function public.youtube_touch_updated_at();
create trigger livestream_events_touch_updated_at
before update on public.livestream_events
for each row execute function public.youtube_touch_updated_at();

alter table public.youtube_channel_connections enable row level security;
alter table public.youtube_oauth_states enable row level security;
alter table public.video_library_items enable row level security;
alter table public.youtube_upload_jobs enable row level security;
alter table public.livestream_events enable row level security;
alter table public.youtube_action_logs enable row level security;

revoke all on public.youtube_channel_connections from public, anon, authenticated;
revoke all on public.youtube_oauth_states from public, anon, authenticated;
revoke all on public.youtube_upload_jobs from public, anon, authenticated;
revoke all on public.youtube_action_logs from public, anon, authenticated;
revoke all on public.video_library_items from public, anon, authenticated;
revoke all on public.livestream_events from public, anon, authenticated;
grant all on public.youtube_channel_connections, public.youtube_oauth_states,
  public.youtube_upload_jobs, public.youtube_action_logs,
  public.video_library_items, public.livestream_events to service_role;
grant usage, select on sequence public.youtube_action_logs_id_seq to service_role;

grant select on public.video_library_items, public.livestream_events to authenticated;
grant select (
  id, youtube_video_id, category, title, description, thumbnail_url,
  visibility, cms_status, processing_status, scheduled_publish_at,
  published_at, duration_seconds, created_at, updated_at
) on public.video_library_items to anon, authenticated;
grant select (
  id, title, description, scheduled_start_at, scheduled_end_at,
  visibility, cms_status, lifecycle_status, replay_video_item_id,
  actual_start_at, actual_end_at, created_at, updated_at
) on public.livestream_events to anon, authenticated;

create policy "Staff can read YouTube video records"
on public.video_library_items for select to authenticated
using (public.has_staff_role(array['super_admin', 'admin', 'media_manager']));

create policy "Public can read published public YouTube videos"
on public.video_library_items for select to anon, authenticated
using (
  youtube_video_id is not null
  and youtube_channel_id is not null
  and cms_status = 'published'
  and visibility = 'public'
  and processing_status = 'succeeded'
  and published_at <= now()
);

create policy "Staff can read YouTube livestream records"
on public.livestream_events for select to authenticated
using (public.has_staff_role(array['super_admin', 'admin', 'media_manager']));

create policy "Public can read published YouTube livestreams"
on public.livestream_events for select to anon, authenticated
using (
  cms_status = 'published'
  and visibility = 'public'
  and lifecycle_status in ('scheduled', 'ready', 'live', 'ended')
);

create view public.public_video_library
with (security_barrier = true)
as
select id, youtube_video_id, category, title, description, thumbnail_url,
       published_at, duration_seconds
from public.video_library_items
where cms_status = 'published'
  and youtube_video_id is not null
  and youtube_channel_id is not null
  and visibility = 'public'
  and processing_status = 'succeeded'
  and published_at <= now();

create view public.public_livestream_events
with (security_barrier = true)
as
select e.id, e.youtube_broadcast_id, e.title, e.description, e.scheduled_start_at, e.scheduled_end_at,
       e.lifecycle_status, e.actual_start_at, e.actual_end_at,
       v.youtube_video_id as replay_video_id
from public.livestream_events e
left join public.video_library_items v
  on v.id = e.replay_video_item_id
  and v.cms_status = 'published'
  and v.visibility = 'public'
  and v.processing_status = 'succeeded'
  and v.published_at <= now()
where e.cms_status = 'published'
  and e.visibility = 'public'
  and e.lifecycle_status in ('scheduled', 'ready', 'live', 'ended');

revoke all on public.public_video_library, public.public_livestream_events from public, anon, authenticated;
grant select on public.public_video_library, public.public_livestream_events to anon, authenticated;

comment on table public.youtube_channel_connections is
  'Server-only encrypted OAuth refresh tokens. Never grant client access.';
comment on column public.youtube_channel_connections.upload_refresh_token_ciphertext is
  'AES-GCM ciphertext encrypted by an Edge Function secret key; upload-only OAuth grant.';
comment on column public.youtube_channel_connections.management_refresh_token_ciphertext is
  'AES-GCM ciphertext encrypted by an Edge Function secret key; server-only management grant.';
comment on column public.youtube_upload_jobs.session_uri_ciphertext is
  'AES-GCM ciphertext for the YouTube resumable URI; browser receives it only during upload/resume.';

commit;
