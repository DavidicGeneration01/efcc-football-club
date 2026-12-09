begin;

alter table public.matches
  add column create_request_id uuid;

create unique index matches_create_request_id_uidx
  on public.matches (create_request_id)
  where create_request_id is not null;

grant select (create_request_id) on public.matches to authenticated;

alter table public.media_items
  drop constraint media_items_usage_scope_check,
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
      'video_thumbnail',
      'opponent_match_crest'
    ));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'efcc-temporary-match-media',
  'efcc-temporary-match-media',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

do $bucket_check$
begin
  if not exists (
    select 1
    from storage.buckets
    where id = 'efcc-temporary-match-media'
      and name = 'efcc-temporary-match-media'
      and public = false
      and file_size_limit = 10485760
      and allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
  ) then
    raise exception '0023 preflight: temporary match media bucket exists with unexpected settings';
  end if;
end;
$bucket_check$;

create table public.match_crest_cleanup_jobs (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null,
  media_id uuid not null,
  storage_path text not null,
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'completed')),
  attempts integer not null default 0 check (attempts >= 0),
  next_attempt_at timestamptz not null default now(),
  last_error_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (media_id, storage_path)
);

alter table public.match_crest_cleanup_jobs enable row level security;
alter table public.match_crest_cleanup_jobs force row level security;
revoke all on public.match_crest_cleanup_jobs from public, anon, authenticated;
grant all on public.match_crest_cleanup_jobs to service_role;

create index match_crest_cleanup_jobs_pending_idx
  on public.match_crest_cleanup_jobs (next_attempt_at, created_at)
  where status = 'pending';

create or replace function public.can_read_public_match_crest(p_media_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.matches m
    join public.media_items media
      on media.id = m.opponent_crest_media_id
    where media.id = p_media_id
      and media.usage_scope = 'opponent_match_crest'
      and media.media_type = 'image'
      and m.status not in ('full_time', 'cancelled')
      and (
        (
          m.publication_status = 'published'
          and m.published is true
          and m.published_at is not null
          and m.published_at <= now()
        )
        or (
          m.publication_status = 'scheduled'
          and m.scheduled_publish_at is not null
          and m.scheduled_publish_at <= now()
        )
      )
  );
$function$;

alter function public.can_read_public_match_crest(uuid) owner to postgres;
revoke all on function public.can_read_public_match_crest(uuid)
  from public, anon, authenticated;
grant execute on function public.can_read_public_match_crest(uuid)
  to anon, authenticated;

create or replace function public.can_read_public_match_crest_object(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.media_items media
    where media.storage_path = p_path
      and media.usage_scope = 'opponent_match_crest'
      and public.can_read_public_match_crest(media.id)
  );
$function$;

alter function public.can_read_public_match_crest_object(text) owner to postgres;
revoke all on function public.can_read_public_match_crest_object(text)
  from public, anon, authenticated;
grant execute on function public.can_read_public_match_crest_object(text)
  to anon, authenticated;

create policy "Match staff can read temporary opponent crests"
on public.media_items
for select
to authenticated
using (
  usage_scope = 'opponent_match_crest'
  and public.has_staff_role(array['super_admin', 'admin', 'editor']::text[])
  and (
    uploaded_by = auth.uid()
    or exists (
      select 1 from public.matches m
      where m.opponent_crest_media_id = media_items.id
    )
  )
);

create policy "Public can read active match opponent crests"
on public.media_items
for select
to anon, authenticated
using (
  usage_scope = 'opponent_match_crest'
  and public.can_read_public_match_crest(id)
);

create policy "Match staff can upload temporary opponent crests"
on public.media_items
for insert
to authenticated
with check (
  public.has_staff_role(array['super_admin', 'admin', 'editor']::text[])
  and uploaded_by = auth.uid()
  and usage_scope = 'opponent_match_crest'
  and media_type = 'image'
  and published = false
  and split_part(storage_path, '/', 1) = 'matches'
  and split_part(storage_path, '/', 2) = auth.uid()::text
  and split_part(storage_path, '/', 3) ~
    '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$'
  and split_part(storage_path, '/', 4) = ''
);

create policy "Match staff can clean up unassociated opponent crests"
on public.media_items
for delete
to authenticated
using (
  public.has_staff_role(array['super_admin', 'admin', 'editor']::text[])
  and uploaded_by = auth.uid()
  and usage_scope = 'opponent_match_crest'
  and published = false
  and not exists (
    select 1 from public.matches m
    where m.opponent_crest_media_id = media_items.id
  )
);

create policy "Match staff can upload temporary opponent crest objects"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'efcc-temporary-match-media'
  and public.has_staff_role(array['super_admin', 'admin', 'editor']::text[])
  and split_part(name, '/', 1) = 'matches'
  and split_part(name, '/', 2) = auth.uid()::text
  and split_part(name, '/', 3) ~
    '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$'
  and split_part(name, '/', 4) = ''
);

create policy "Match staff can delete unassociated opponent crest objects"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'efcc-temporary-match-media'
  and public.has_staff_role(array['super_admin', 'admin', 'editor']::text[])
  and exists (
    select 1
    from public.media_items media
    where media.storage_path = storage.objects.name
      and media.usage_scope = 'opponent_match_crest'
      and media.uploaded_by = auth.uid()
      and not exists (
        select 1 from public.matches m
        where m.opponent_crest_media_id = media.id
      )
  )
);

create policy "Match staff can read own temporary opponent crest objects"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'efcc-temporary-match-media'
  and public.has_staff_role(array['super_admin', 'admin', 'editor']::text[])
  and (
    split_part(name, '/', 2) = auth.uid()::text
    or public.can_read_public_match_crest_object(name)
  )
);

create policy "Public can read active opponent crest objects"
on storage.objects
for select
to anon, authenticated
using (
  bucket_id = 'efcc-temporary-match-media'
  and public.can_read_public_match_crest_object(name)
);

create or replace function public.enqueue_match_crest_cleanup(
  p_match_id uuid,
  p_media_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  insert into public.match_crest_cleanup_jobs (match_id, media_id, storage_path)
  select p_match_id, media.id, media.storage_path
  from public.media_items media
  where media.id = p_media_id
    and media.usage_scope = 'opponent_match_crest'
    and media.media_type = 'image'
    and media.storage_path is not null
  on conflict (media_id, storage_path) do update
    set match_id = excluded.match_id,
        status = 'pending',
        next_attempt_at = now(),
        last_error_code = null,
        updated_at = now()
    where public.match_crest_cleanup_jobs.status = 'completed';
end;
$function$;

alter function public.enqueue_match_crest_cleanup(uuid, uuid) owner to postgres;
revoke all on function public.enqueue_match_crest_cleanup(uuid, uuid)
  from public, anon, authenticated;

create or replace function public.queue_match_crest_cleanup_on_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if tg_op = 'INSERT' then
    if new.opponent_crest_media_id is not null
      and (
        new.status in ('full_time', 'cancelled')
        or new.publication_status = 'archived'
      ) then
      perform public.enqueue_match_crest_cleanup(new.id, new.opponent_crest_media_id);
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if old.opponent_crest_media_id is not null
      and old.opponent_crest_media_id is distinct from new.opponent_crest_media_id then
      perform public.enqueue_match_crest_cleanup(old.id, old.opponent_crest_media_id);
    end if;

    if new.opponent_crest_media_id is not null
      and (
        new.status in ('full_time', 'cancelled')
        or new.publication_status = 'archived'
      )
      and (
        old.opponent_crest_media_id is distinct from new.opponent_crest_media_id
        or (
          old.status not in ('full_time', 'cancelled')
          and old.publication_status <> 'archived'
        )
      ) then
      perform public.enqueue_match_crest_cleanup(new.id, new.opponent_crest_media_id);
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if old.opponent_crest_media_id is not null then
      perform public.enqueue_match_crest_cleanup(old.id, old.opponent_crest_media_id);
    end if;
    return old;
  end if;
  return null;
end;
$function$;

alter function public.queue_match_crest_cleanup_on_change() owner to postgres;
revoke all on function public.queue_match_crest_cleanup_on_change()
  from public, anon, authenticated;

create trigger matches_queue_opponent_crest_cleanup
after insert or update on public.matches
for each row execute function public.queue_match_crest_cleanup_on_change();

create trigger matches_queue_deleted_opponent_crest_cleanup
after delete on public.matches
for each row execute function public.queue_match_crest_cleanup_on_change();

commit;
