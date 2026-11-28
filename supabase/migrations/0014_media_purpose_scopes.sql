begin;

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
    'honour_photo'
  ));

create or replace function public.can_attach_own_news_upload(
  p_news_id uuid,
  p_media_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select
    auth.uid() is not null
    and public.has_staff_role(array['super_admin', 'admin', 'editor']::text[])
    and exists (
      select 1
      from public.news n
      where n.id = p_news_id
    )
    and exists (
      select 1
      from public.media_items m
      where m.id = p_media_id
        and m.usage_scope in ('library', 'news_content')
        and m.media_type = 'image'
        and m.published = false
        and m.uploaded_by = auth.uid()
        and split_part(m.storage_path, '/', 1) = 'news'
    );
$function$;

alter function public.can_attach_own_news_upload(uuid, uuid) owner to postgres;
revoke all on function public.can_attach_own_news_upload(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.can_attach_own_news_upload(uuid, uuid)
  to authenticated;

create or replace function public.can_read_public_purpose_media(
  p_media_id uuid,
  p_usage_scope text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.media_items m
    where m.id = p_media_id
      and m.usage_scope = p_usage_scope
      and m.media_type = 'image'
      and (
        (
          p_usage_scope = 'news_content'
          and exists (
            select 1
            from public.news_media_attachments a
            join public.news n on n.id = a.news_id
            where a.media_id = m.id
              and n.status = 'published'
              and n.published_at is not null
              and n.published_at <= now()
              and position(
                '"mediaId":"' || m.id::text || '"'
                in coalesce(n.body, '')
              ) > 0
          )
        )
        or (
          p_usage_scope = 'team_staff_photo'
          and exists (
            select 1
            from public.team_staff s
            where s.photo_media_id = m.id
              and s.publication_status = 'published'
              and s.published_at is not null
              and s.published_at <= now()
          )
        )
        or (
          p_usage_scope = 'club_official_photo'
          and exists (
            select 1
            from public.club_officials o
            where o.portrait_media_id = m.id
              and o.publication_status = 'published'
              and o.published_at is not null
              and o.published_at <= now()
              and o.archived_at is null
          )
        )
        or (
          p_usage_scope = 'club_history_photo'
          and exists (
            select 1
            from public.club_history_media hm
            join public.club_history_milestones h on h.id = hm.milestone_id
            where hm.media_id = m.id
              and h.publication_status = 'published'
              and h.published_at is not null
              and h.published_at <= now()
          )
        )
        or (
          p_usage_scope = 'honour_photo'
          and exists (
            select 1
            from public.trophies t
            where t.photo_media_id = m.id
              and t.published = true
          )
        )
      )
  );
$function$;

alter function public.can_read_public_purpose_media(uuid, text) owner to postgres;
revoke all on function public.can_read_public_purpose_media(uuid, text)
  from public, anon, authenticated;
grant execute on function public.can_read_public_purpose_media(uuid, text)
  to anon, authenticated;

create policy "Public can read published purpose-scoped media"
on public.media_items
for select
to anon, authenticated
using (public.can_read_public_purpose_media(id, usage_scope));

create policy "Staff can read purpose-scoped media"
on public.media_items
for select
to authenticated
using (
  (
    usage_scope = 'news_content'
    and public.has_staff_role(array['super_admin', 'admin', 'editor'])
  )
  or (
    usage_scope = 'team_staff_photo'
    and public.has_staff_role(array['super_admin', 'admin', 'editor'])
    and (
      uploaded_by = auth.uid()
      or exists (
        select 1 from public.team_staff s
        where s.photo_media_id = media_items.id
      )
    )
  )
  or (
    usage_scope = 'club_official_photo'
    and public.has_staff_role(array['super_admin', 'admin', 'editor'])
    and (
      uploaded_by = auth.uid()
      or exists (
        select 1 from public.club_officials o
        where o.portrait_media_id = media_items.id
      )
    )
  )
  or (
    usage_scope = 'club_history_photo'
    and public.has_staff_role(array['super_admin', 'admin', 'editor'])
    and (
      uploaded_by = auth.uid()
      or exists (
        select 1 from public.club_history_media hm
        where hm.media_id = media_items.id
      )
    )
  )
  or (
    usage_scope = 'honour_photo'
    and public.has_staff_role(array['super_admin', 'admin', 'editor'])
    and (
      uploaded_by = auth.uid()
      or exists (
        select 1 from public.trophies t
        where t.photo_media_id = media_items.id
      )
    )
  )
);

create policy "Staff can insert purpose-scoped media"
on public.media_items
for insert
to authenticated
with check (
  uploaded_by = auth.uid()
  and media_type = 'image'
  and published = false
  and split_part(storage_path, '/', 2) = auth.uid()::text
  and split_part(storage_path, '/', 3) ~
    '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$'
  and split_part(storage_path, '/', 4) = ''
  and (
    (
      usage_scope = 'news_content'
      and public.has_staff_role(array['super_admin', 'admin', 'editor'])
      and split_part(storage_path, '/', 1) = 'news'
    )
    or (
      usage_scope = 'team_staff_photo'
      and public.has_staff_role(array['super_admin', 'admin', 'editor'])
      and split_part(storage_path, '/', 1) = 'team'
    )
    or (
      usage_scope in ('club_official_photo', 'club_history_photo')
      and public.has_staff_role(array['super_admin', 'admin', 'editor'])
      and split_part(storage_path, '/', 1) = 'club'
    )
    or (
      usage_scope = 'honour_photo'
      and public.has_staff_role(array['super_admin', 'admin', 'editor'])
      and split_part(storage_path, '/', 1) = 'honours'
    )
  )
);

create policy "News staff can clean up own unassociated News media"
on public.media_items
for delete
to authenticated
using (
  public.has_staff_role(array['super_admin', 'admin', 'editor'])
  and uploaded_by = auth.uid()
  and media_type = 'image'
  and usage_scope = 'news_content'
  and published = false
  and split_part(storage_path, '/', 1) = 'news'
  and not exists (
    select 1 from public.news n
    where position(media_items.id::text in coalesce(n.body, '')) > 0
       or position(('/api/news-media/' || media_items.id::text) in coalesce(n.featured_image, '')) > 0
  )
);

create policy "Team staff can clean up own unassociated staff photos"
on public.media_items
for delete
to authenticated
using (
  public.has_staff_role(array['super_admin', 'admin', 'editor'])
  and uploaded_by = auth.uid()
  and media_type = 'image'
  and usage_scope = 'team_staff_photo'
  and published = false
  and not exists (
    select 1 from public.team_staff s
    where s.photo_media_id = media_items.id
  )
);

create policy "Club staff can clean up own unassociated purpose media"
on public.media_items
for delete
to authenticated
using (
  public.has_staff_role(array['super_admin', 'admin', 'editor'])
  and uploaded_by = auth.uid()
  and media_type = 'image'
  and published = false
  and (
    (
      usage_scope = 'club_official_photo'
      and not exists (
        select 1 from public.club_officials o
        where o.portrait_media_id = media_items.id
      )
    )
    or (
      usage_scope = 'club_history_photo'
      and not exists (
        select 1 from public.club_history_media hm
        where hm.media_id = media_items.id
      )
    )
    or (
      usage_scope = 'honour_photo'
      and not exists (
        select 1 from public.trophies t
        where t.photo_media_id = media_items.id
      )
    )
  )
);

create policy "Public can read published purpose-scoped media objects"
on storage.objects
for select
to anon, authenticated
using (
  bucket_id = 'efcc-media'
  and exists (
    select 1
    from public.media_items m
    where m.storage_path = storage.objects.name
      and public.can_read_public_purpose_media(m.id, m.usage_scope)
  )
);

create policy "Staff can read purpose-scoped media objects"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'efcc-media'
  and exists (
    select 1
    from public.media_items m
    where m.storage_path = storage.objects.name
      and (
        (
          m.usage_scope = 'news_content'
          and public.has_staff_role(array['super_admin', 'admin', 'editor'])
        )
        or (
          m.usage_scope = 'team_staff_photo'
          and public.has_staff_role(array['super_admin', 'admin', 'editor'])
          and (
            m.uploaded_by = auth.uid()
            or exists (
              select 1 from public.team_staff s
              where s.photo_media_id = m.id
            )
          )
        )
        or (
          m.usage_scope = 'club_official_photo'
          and public.has_staff_role(array['super_admin', 'admin', 'editor'])
          and (
            m.uploaded_by = auth.uid()
            or exists (
              select 1 from public.club_officials o
              where o.portrait_media_id = m.id
            )
          )
        )
        or (
          m.usage_scope = 'club_history_photo'
          and public.has_staff_role(array['super_admin', 'admin', 'editor'])
          and (
            m.uploaded_by = auth.uid()
            or exists (
              select 1 from public.club_history_media hm
              where hm.media_id = m.id
            )
          )
        )
        or (
          m.usage_scope = 'honour_photo'
          and public.has_staff_role(array['super_admin', 'admin', 'editor'])
          and (
            m.uploaded_by = auth.uid()
            or exists (
              select 1 from public.trophies t
              where t.photo_media_id = m.id
            )
          )
        )
      )
  )
);

commit;
