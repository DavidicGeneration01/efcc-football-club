-- Read-only 0034 postflight. Run after the migration and compare the data
-- aggregates with the preflight output; none of these checks writes data.
do $verification$
declare
  v_signature regprocedure := to_regprocedure('public.can_delete_library_media(uuid)');
begin
  if v_signature is null then
    raise exception 'can_delete_library_media(uuid) is missing';
  end if;

  if not exists (
    select 1
    from pg_proc p
    where p.oid = v_signature
      and p.prosecdef
      and pg_get_userbyid(p.proowner) = 'postgres'
      and p.provolatile = 'v'
      and not has_function_privilege('anon', p.oid, 'EXECUTE')
      and has_function_privilege('authenticated', p.oid, 'EXECUTE')
      and position('pg_advisory_xact_lock' in pg_get_functiondef(p.oid)) > 0
      and position('store_product_images' in pg_get_functiondef(p.oid)) > 0
      and position('news_media_attachments' in pg_get_functiondef(p.oid)) > 0
      and position('site_settings' in pg_get_functiondef(p.oid)) > 0
  ) then
    raise exception 'Media deletion helper is missing required references, ownership, or grants';
  end if;

  if not exists (
    select 1
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    join pg_proc p on p.oid = t.tgfoid
    where n.nspname = 'public'
      and c.relname = 'store_product_images'
      and t.tgname = 'store_product_images_require_storage_object'
      and not t.tgisinternal
      and p.prosecdef
      and pg_get_userbyid(p.proowner) = 'postgres'
      and position('pg_advisory_xact_lock' in pg_get_functiondef(p.oid)) > 0
      and position('storage.objects' in pg_get_functiondef(p.oid)) > 0
  ) then
    raise exception 'Store image references must serialize with media cleanup and require a Storage object';
  end if;

  if not exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'media_items'
      and c.relrowsecurity
  ) or not exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'storage'
      and c.relname = 'objects'
      and c.relrowsecurity
  ) then
    raise exception 'RLS must remain enabled on media_items and storage.objects';
  end if;

  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'media_items'
      and policyname = 'Media staff can delete unreferenced draft library images'
      and cmd = 'DELETE'
      and position('can_delete_library_media' in coalesce(qual, '')) > 0
  ) then
    raise exception 'Media-item deletion policy is missing or bypasses the helper';
  end if;

  if not exists (
    select 1
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'Media staff can delete unreferenced draft library objects'
      and cmd = 'DELETE'
      and position('can_delete_library_media' in coalesce(qual, '')) > 0
  ) then
    raise exception 'Storage-object deletion policy is missing or bypasses the helper';
  end if;

  if exists (
    with expected(table_name, column_name, expected_action) as (
      values
        ('news_media_attachments', 'media_id', 'CASCADE'),
        ('players', 'photo_media_id', 'SET NULL'),
        ('team_staff', 'photo_media_id', 'SET NULL'),
        ('club_officials', 'portrait_media_id', 'SET NULL'),
        ('club_history_media', 'media_id', 'CASCADE'),
        ('trophies', 'photo_media_id', 'SET NULL'),
        ('store_product_images', 'media_id', 'RESTRICT')
    ),
    actual as (
      select
        e.table_name,
        e.column_name,
        e.expected_action,
        c.convalidated,
        case c.confdeltype
          when 'a' then 'NO ACTION'
          when 'r' then 'RESTRICT'
          when 'c' then 'CASCADE'
          when 'n' then 'SET NULL'
          when 'd' then 'SET DEFAULT'
        end as actual_action
      from expected e
      left join pg_class tbl
        on tbl.oid = to_regclass('public.' || e.table_name)
      left join pg_attribute a
        on a.attrelid = tbl.oid
       and a.attname = e.column_name
       and not a.attisdropped
      left join pg_constraint c
        on c.conrelid = tbl.oid
       and c.contype = 'f'
       and c.conkey = array[a.attnum]::smallint[]
       and c.confrelid = to_regclass('public.media_items')
    )
    select 1
    from actual
    where actual_action is distinct from expected_action
       or convalidated is distinct from true
  ) then
    raise exception 'One or more media foreign keys are missing or have unsafe delete actions';
  end if;

  if exists (
    select 1
    from public.news_media_attachments r
    left join public.media_items m on m.id = r.media_id
    where m.id is null
    union all
    select 1
    from public.players r
    left join public.media_items m on m.id = r.photo_media_id
    where r.photo_media_id is not null and m.id is null
    union all
    select 1
    from public.team_staff r
    left join public.media_items m on m.id = r.photo_media_id
    where r.photo_media_id is not null and m.id is null
    union all
    select 1
    from public.club_officials r
    left join public.media_items m on m.id = r.portrait_media_id
    where r.portrait_media_id is not null and m.id is null
    union all
    select 1
    from public.club_history_media r
    left join public.media_items m on m.id = r.media_id
    where m.id is null
    union all
    select 1
    from public.trophies r
    left join public.media_items m on m.id = r.photo_media_id
    where r.photo_media_id is not null and m.id is null
    union all
    select 1
    from public.store_product_images spi
    left join public.media_items m on m.id = spi.media_id
    where m.id is null
    union all
    select 1
    from public.store_product_images spi
    left join public.products p on p.id = spi.product_id
    where p.id is null
  ) then
    raise exception 'Media or store-image orphaned references were found';
  end if;
end;
$verification$;

select
  (select count(*) from public.media_items) as media_items_count,
  (select count(*) from public.store_product_images) as store_product_images_count,
  (select count(*) from public.products) as products_count,
  (select count(*) from public.product_variants) as variants_count,
  (select count(*) from public.orders) as orders_count,
  (select count(*) from public.order_items) as order_items_count;

select
  p.oid::regprocedure as function_signature,
  pg_get_userbyid(p.proowner) as function_owner,
  p.prosecdef as security_definer,
  has_function_privilege('anon', p.oid, 'EXECUTE') as anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_can_execute,
  pg_get_functiondef(p.oid) as function_definition
from pg_proc p
where p.oid = to_regprocedure('public.can_delete_library_media(uuid)');

select
  schemaname,
  tablename,
  policyname,
  roles,
  cmd,
  qual
from pg_policies
where (schemaname = 'public' and tablename = 'media_items'
       and policyname = 'Media staff can delete unreferenced draft library images')
   or (schemaname = 'storage' and tablename = 'objects'
       and policyname = 'Media staff can delete unreferenced draft library objects')
order by schemaname, tablename, policyname;

select
  table_name,
  column_name,
  expected_delete_action,
  fk.constraint_name,
  fk.convalidated,
  fk.actual_delete_action
from (
  values
    ('news_media_attachments', 'media_id', 'CASCADE'),
    ('players', 'photo_media_id', 'SET NULL'),
    ('team_staff', 'photo_media_id', 'SET NULL'),
    ('club_officials', 'portrait_media_id', 'SET NULL'),
    ('club_history_media', 'media_id', 'CASCADE'),
    ('trophies', 'photo_media_id', 'SET NULL'),
    ('store_product_images', 'media_id', 'RESTRICT')
) expected(table_name, column_name, expected_delete_action)
left join lateral (
  select
    c.conname as constraint_name,
    c.convalidated,
    case c.confdeltype
      when 'a' then 'NO ACTION'
      when 'r' then 'RESTRICT'
      when 'c' then 'CASCADE'
      when 'n' then 'SET NULL'
      when 'd' then 'SET DEFAULT'
      else 'UNKNOWN'
    end as actual_delete_action
  from pg_constraint c
  join pg_attribute a
    on a.attrelid = c.conrelid
   and a.attname = expected.column_name
   and not a.attisdropped
  where c.conrelid = to_regclass('public.' || expected.table_name)
    and c.contype = 'f'
    and c.conkey = array[a.attnum]::smallint[]
    and c.confrelid = to_regclass('public.media_items')
  limit 1
) fk on true
order by table_name, column_name;

select
  source,
  referenced_media_count
from (
  select 'news_media_attachments' as source, count(distinct a.media_id) as referenced_media_count
  from public.news_media_attachments a
  union all
  select 'news body/featured_image', count(*)
  from public.media_items m
  where exists (
    select 1 from public.news n
    where position(m.id::text in coalesce(n.body, '')) > 0
       or position(('/api/media/' || m.id::text) in coalesce(n.featured_image, '')) > 0
       or position(('/api/news-media/' || m.id::text) in coalesce(n.featured_image, '')) > 0
  )
  union all
  select 'players media_id/photo_url', count(*)
  from public.media_items m
  where exists (
    select 1 from public.players p
    where p.photo_media_id = m.id
       or position(('/api/media/' || m.id::text) in coalesce(p.photo_url, '')) > 0
  )
  union all
  select 'team_staff media_id/photo_url', count(*)
  from public.media_items m
  where exists (
    select 1 from public.team_staff s
    where s.photo_media_id = m.id
       or position(('/api/media/' || m.id::text) in coalesce(s.photo_url, '')) > 0
  )
  union all
  select 'club_officials.portrait_media_id', count(distinct o.portrait_media_id)
  from public.club_officials o
  where o.portrait_media_id is not null
  union all
  select 'club_history_media.media_id', count(distinct hm.media_id)
  from public.club_history_media hm
  union all
  select 'trophies media_id/image_url', count(*)
  from public.media_items m
  where exists (
    select 1 from public.trophies t
    where t.photo_media_id = m.id
       or position(('/api/media/' || m.id::text) in coalesce(t.image_url, '')) > 0
  )
  union all
  select 'transfers.image_url', count(*)
  from public.media_items m
  where exists (
    select 1 from public.transfers t
    where position(('/api/media/' || m.id::text) in coalesce(t.image_url, '')) > 0
  )
  union all
  select 'products.image_urls', count(*)
  from public.media_items m
  where exists (
    select 1 from public.products p
    where position(('/api/media/' || m.id::text) in coalesce(array_to_string(p.image_urls, ','), '')) > 0
  )
  union all
  select 'store_product_images.media_id', count(distinct spi.media_id)
  from public.store_product_images spi
  union all
  select 'matches.match_report', count(*)
  from public.media_items m
  where exists (
    select 1 from public.matches match_row
    where position(('/api/media/' || m.id::text) in coalesce(match_row.match_report, '')) > 0
  )
  union all
  select 'site_settings.value', count(*)
  from public.media_items m
  where exists (
    select 1 from public.site_settings s
    where position(('/api/media/' || m.id::text) in coalesce(s.value::text, '')) > 0
  )
) refs
order by source;
