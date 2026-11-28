begin;

revoke update on table public.media_items from public, anon, authenticated;
grant update (title, description, category, published)
  on table public.media_items to authenticated;
grant delete on table public.media_items to authenticated;

drop policy if exists "Media staff can update own library media"
  on public.media_items;
create policy "Media staff can update library media"
on public.media_items
for update
to authenticated
using (
  public.has_staff_role(array['super_admin', 'admin', 'media_manager'])
  and usage_scope = 'library'
  and media_type = 'image'
)
with check (
  public.has_staff_role(array['super_admin', 'admin', 'media_manager'])
  and usage_scope = 'library'
  and media_type = 'image'
);

create or replace function public.can_delete_library_media(p_media_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select
    auth.uid() is not null
    and public.has_staff_role(array['super_admin', 'admin', 'media_manager']::text[])
    and exists (
      select 1
      from public.media_items m
      where m.id = p_media_id
        and m.usage_scope = 'library'
        and m.media_type = 'image'
        and m.published = false
    )
    and not exists (
      select 1 from public.news_media_attachments a
      where a.media_id = p_media_id
    )
    and not exists (
      select 1 from public.news n
      where position(p_media_id::text in coalesce(n.body, '')) > 0
         or position(('/api/media/' || p_media_id::text) in coalesce(n.featured_image, '')) > 0
         or position(('/api/news-media/' || p_media_id::text) in coalesce(n.featured_image, '')) > 0
    )
    and not exists (
      select 1 from public.players p
      where p.photo_media_id = p_media_id
         or position(('/api/media/' || p_media_id::text) in coalesce(p.photo_url, '')) > 0
    )
    and not exists (
      select 1 from public.team_staff s
      where s.photo_media_id = p_media_id
         or position(('/api/media/' || p_media_id::text) in coalesce(s.photo_url, '')) > 0
    )
    and not exists (
      select 1 from public.club_officials o
      where o.portrait_media_id = p_media_id
    )
    and not exists (
      select 1 from public.club_history_media hm
      where hm.media_id = p_media_id
    )
    and not exists (
      select 1 from public.trophies t
      where t.photo_media_id = p_media_id
         or position(('/api/media/' || p_media_id::text) in coalesce(t.image_url, '')) > 0
    )
    and not exists (
      select 1 from public.transfers t
      where position(('/api/media/' || p_media_id::text) in coalesce(t.image_url, '')) > 0
    )
    and not exists (
      select 1 from public.products p
      where position(('/api/media/' || p_media_id::text) in coalesce(array_to_string(p.image_urls, ','), '')) > 0
    )
    and not exists (
      select 1 from public.matches m
      where position(('/api/media/' || p_media_id::text) in coalesce(m.match_report, '')) > 0
    )
    and not exists (
      select 1 from public.site_settings s
      where position(('/api/media/' || p_media_id::text) in coalesce(s.value::text, '')) > 0
    );
$function$;

alter function public.can_delete_library_media(uuid) owner to postgres;
revoke all on function public.can_delete_library_media(uuid)
  from public, anon, authenticated;
grant execute on function public.can_delete_library_media(uuid)
  to authenticated;

create policy "Media staff can delete unreferenced draft library images"
on public.media_items
for delete
to authenticated
using (public.can_delete_library_media(id));

create policy "Media staff can delete unreferenced draft library objects"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'efcc-media'
  and exists (
    select 1
    from public.media_items m
    where m.storage_path = storage.objects.name
      and public.can_delete_library_media(m.id)
  )
);

commit;
