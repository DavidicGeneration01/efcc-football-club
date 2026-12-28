begin;

-- Additive migration: teach existing library-media cleanup that
-- store_product_images is an in-use reference.
create or replace function public.can_delete_library_media(p_media_id uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $function$
declare
  v_media public.media_items;
begin
  if auth.uid() is null
    or not public.has_staff_role(array['super_admin', 'admin', 'media_manager']::text[])
  then
    return false;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('efcc-media-reference:' || p_media_id::text, 0)
  );

  select *
  into v_media
  from public.media_items m
  where m.id = p_media_id
  for update;

  if not found
    or v_media.usage_scope is distinct from 'library'
    or v_media.media_type is distinct from 'image'
    or v_media.published is distinct from false
  then
    return false;
  end if;

  return not exists (
      select 1
      from public.news_media_attachments a
      where a.media_id = p_media_id
    )
    and not exists (
      select 1
      from public.news n
      where position(p_media_id::text in coalesce(n.body, '')) > 0
         or position(('/api/media/' || p_media_id::text) in coalesce(n.featured_image, '')) > 0
         or position(('/api/news-media/' || p_media_id::text) in coalesce(n.featured_image, '')) > 0
    )
    and not exists (
      select 1
      from public.players p
      where p.photo_media_id = p_media_id
         or position(('/api/media/' || p_media_id::text) in coalesce(p.photo_url, '')) > 0
    )
    and not exists (
      select 1
      from public.team_staff s
      where s.photo_media_id = p_media_id
         or position(('/api/media/' || p_media_id::text) in coalesce(s.photo_url, '')) > 0
    )
    and not exists (
      select 1
      from public.club_officials o
      where o.portrait_media_id = p_media_id
    )
    and not exists (
      select 1
      from public.club_history_media hm
      where hm.media_id = p_media_id
    )
    and not exists (
      select 1
      from public.trophies t
      where t.photo_media_id = p_media_id
         or position(('/api/media/' || p_media_id::text) in coalesce(t.image_url, '')) > 0
    )
    and not exists (
      select 1
      from public.transfers t
      where position(('/api/media/' || p_media_id::text) in coalesce(t.image_url, '')) > 0
    )
    and not exists (
      select 1
      from public.products p
      where position(('/api/media/' || p_media_id::text) in coalesce(array_to_string(p.image_urls, ','), '')) > 0
    )
    and not exists (
      select 1
      from public.store_product_images spi
      where spi.media_id = p_media_id
    )
    and not exists (
      select 1
      from public.matches m
      where position(('/api/media/' || p_media_id::text) in coalesce(m.match_report, '')) > 0
    )
    and not exists (
      select 1
      from public.site_settings s
      where position(('/api/media/' || p_media_id::text) in coalesce(s.value::text, '')) > 0
    );
end;
$function$;

alter function public.can_delete_library_media(uuid) owner to postgres;
revoke all on function public.can_delete_library_media(uuid)
  from public, anon, authenticated;
grant execute on function public.can_delete_library_media(uuid)
  to authenticated;

create or replace function public.guard_store_product_media_reference()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_storage_path text;
  v_object_name text;
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      'efcc-media-reference:' || new.media_id::text,
      0
    )
  );

  select m.storage_path
  into v_storage_path
  from public.media_items m
  where m.id = new.media_id
    and m.usage_scope = 'library'
    and m.media_type = 'image'
  for key share;

  if not found or v_storage_path is null then
    raise exception 'Store product images require a library image with a Storage path.';
  end if;

  select o.name
  into v_object_name
  from storage.objects o
  where o.bucket_id = 'efcc-media'
    and o.name = v_storage_path
  for key share;

  if not found then
    raise exception 'Store product images require an existing efcc-media Storage object.';
  end if;

  return new;
end;
$function$;

alter function public.guard_store_product_media_reference() owner to postgres;
revoke all on function public.guard_store_product_media_reference()
  from public, anon, authenticated, service_role;

drop trigger if exists store_product_images_require_storage_object
  on public.store_product_images;
create trigger store_product_images_require_storage_object
before insert or update of media_id
on public.store_product_images
for each row
execute function public.guard_store_product_media_reference();

commit;
