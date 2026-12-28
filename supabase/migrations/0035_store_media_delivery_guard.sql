begin;

create or replace function public.can_read_store_media(p_media_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select
    case
      when public.has_store_role()
        and exists (
          select 1
          from public.store_product_images spi
          where spi.media_id = p_media_id
        )
      then true
      when exists (
        select 1
        from public.store_product_images spi
        where spi.media_id = p_media_id
      )
      then exists (
        select 1
        from public.store_product_images spi
        join public.products p on p.id = spi.product_id
        where spi.media_id = p_media_id
          and p.status = 'published'
          and p.active = true
      )
      else exists (
        select 1
        from public.media_items m
        where m.id = p_media_id
          and m.usage_scope = 'library'
          and (
            m.published = true
            or exists (
              select 1
              from public.news_media_attachments a
              where a.media_id = m.id
            )
          )
      )
    end;
$function$;

alter function public.can_read_store_media(uuid) owner to postgres;
revoke all on function public.can_read_store_media(uuid) from public, anon, authenticated;
grant execute on function public.can_read_store_media(uuid) to anon, authenticated;

create index if not exists store_product_images_media_id_idx
  on public.store_product_images (media_id);

drop policy if exists "Public can read published library and player media"
  on public.media_items;
create policy "Public can read published library and player media"
on public.media_items
for select
to anon, authenticated
using (
  (
    usage_scope = 'library'
    and public.can_read_store_media(id)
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

commit;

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
          and public.can_read_store_media(m.id)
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
