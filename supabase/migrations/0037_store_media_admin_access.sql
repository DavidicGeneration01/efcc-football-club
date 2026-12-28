begin;

alter table public.media_items
  add column if not exists original_filename text,
  add column if not exists width integer,
  add column if not exists height integer;

do $guard$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.media_items'::regclass
      and conname = 'media_items_original_filename_length_check'
  ) then
    alter table public.media_items
      add constraint media_items_original_filename_length_check
      check (
        original_filename is null
        or char_length(original_filename) between 1 and 255
      );
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.media_items'::regclass
      and conname = 'media_items_width_range_check'
  ) then
    alter table public.media_items
      add constraint media_items_width_range_check
      check (width is null or width between 1 and 20000);
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.media_items'::regclass
      and conname = 'media_items_height_range_check'
  ) then
    alter table public.media_items
      add constraint media_items_height_range_check
      check (height is null or height between 1 and 20000);
  end if;
end;
$guard$;

drop policy if exists "Store staff can insert own unpublished library images"
on public.media_items;
create policy "Store staff can insert own unpublished library images"
on public.media_items
for insert
to authenticated
with check (
  public.has_store_role()
  and usage_scope = 'library'
  and media_type = 'image'
  and published = false
  and uploaded_by = auth.uid()
  and storage_path ~ (
    '^store/' || auth.uid()::text ||
    '/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}[.](jpg|png|webp)$'
  )
);

drop policy if exists "Store staff can read own or linked library images"
on public.media_items;
create policy "Store staff can read own or linked library images"
on public.media_items
for select
to authenticated
using (
  public.has_store_role()
  and usage_scope = 'library'
  and media_type = 'image'
  and (
    (
      uploaded_by = auth.uid()
      and storage_path ~ (
        '^store/' || auth.uid()::text ||
        '/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}[.](jpg|png|webp)$'
      )
    )
    or exists (
      select 1
      from public.store_product_images spi
      where spi.media_id = media_items.id
    )
  )
);

drop policy if exists "Store staff can upload store image objects"
on storage.objects;
create policy "Store staff can upload store image objects"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'efcc-media'
  and public.has_store_role()
  and name ~ (
    '^store/' || auth.uid()::text ||
    '/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}[.](jpg|png|webp)$'
  )
);

drop policy if exists "Store staff can read store image objects"
on storage.objects;
create policy "Store staff can read store image objects"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'efcc-media'
  and public.has_store_role()
  and exists (
    select 1
    from public.media_items m
    where m.storage_path = storage.objects.name
      and m.usage_scope = 'library'
      and m.media_type = 'image'
      and (
        (
          m.uploaded_by = auth.uid()
          and m.storage_path ~ (
            '^store/' || auth.uid()::text ||
            '/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}[.](jpg|png|webp)$'
          )
        )
        or exists (
          select 1
          from public.store_product_images spi
          where spi.media_id = m.id
        )
      )
  )
);

commit;
