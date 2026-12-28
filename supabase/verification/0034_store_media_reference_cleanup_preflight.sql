-- Read-only 0034 preflight. Review missing constraints, orphans, and policies
-- before deploying the revised media deletion guard.
with expected(table_name, column_name) as (
  values
    ('media_items', 'id'),
    ('media_items', 'usage_scope'),
    ('media_items', 'media_type'),
    ('media_items', 'published'),
    ('media_items', 'storage_path'),
    ('news_media_attachments', 'media_id'),
    ('news', 'body'),
    ('news', 'featured_image'),
    ('players', 'photo_media_id'),
    ('players', 'photo_url'),
    ('team_staff', 'photo_media_id'),
    ('team_staff', 'photo_url'),
    ('club_officials', 'portrait_media_id'),
    ('club_history_media', 'media_id'),
    ('trophies', 'photo_media_id'),
    ('trophies', 'image_url'),
    ('transfers', 'image_url'),
    ('products', 'image_urls'),
    ('store_product_images', 'product_id'),
    ('store_product_images', 'media_id'),
    ('matches', 'match_report'),
    ('site_settings', 'value')
)
select
  e.table_name,
  e.column_name,
  c.data_type,
  case when c.column_name is null then 'MISSING' else 'present' end as availability
from expected e
left join information_schema.columns c
  on c.table_schema = 'public'
 and c.table_name = e.table_name
 and c.column_name = e.column_name
order by e.table_name, e.column_name;

with expected(table_name, column_name, expected_delete_action) as (
  values
    ('news_media_attachments', 'media_id', 'CASCADE'),
    ('players', 'photo_media_id', 'SET NULL'),
    ('team_staff', 'photo_media_id', 'SET NULL'),
    ('club_officials', 'portrait_media_id', 'SET NULL'),
    ('club_history_media', 'media_id', 'CASCADE'),
    ('trophies', 'photo_media_id', 'SET NULL'),
    ('store_product_images', 'media_id', 'RESTRICT')
)
select
  e.table_name,
  e.column_name,
  e.expected_delete_action,
  fk.constraint_name,
  fk.convalidated,
  fk.actual_delete_action,
  fk.actual_delete_action = e.expected_delete_action as matches_expected
from expected e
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
   and a.attname = e.column_name
   and not a.attisdropped
  where c.conrelid = to_regclass('public.' || e.table_name)
    and c.contype = 'f'
    and c.conkey = array[a.attnum]::smallint[]
    and c.confrelid = to_regclass('public.media_items')
  limit 1
) fk on true
order by e.table_name, e.column_name;

with orphans(source, orphan_count) as (
  select 'news_media_attachments.media_id', count(*)
  from public.news_media_attachments r
  left join public.media_items m on m.id = r.media_id
  where m.id is null
  union all
  select 'players.photo_media_id', count(*)
  from public.players r
  left join public.media_items m on m.id = r.photo_media_id
  where r.photo_media_id is not null and m.id is null
  union all
  select 'team_staff.photo_media_id', count(*)
  from public.team_staff r
  left join public.media_items m on m.id = r.photo_media_id
  where r.photo_media_id is not null and m.id is null
  union all
  select 'club_officials.portrait_media_id', count(*)
  from public.club_officials r
  left join public.media_items m on m.id = r.portrait_media_id
  where r.portrait_media_id is not null and m.id is null
  union all
  select 'club_history_media.media_id', count(*)
  from public.club_history_media r
  left join public.media_items m on m.id = r.media_id
  where m.id is null
  union all
  select 'trophies.photo_media_id', count(*)
  from public.trophies r
  left join public.media_items m on m.id = r.photo_media_id
  where r.photo_media_id is not null and m.id is null
  union all
  select 'store_product_images.media_id', count(*)
  from public.store_product_images r
  left join public.media_items m on m.id = r.media_id
  where m.id is null
  union all
  select 'store_product_images.product_id', count(*)
  from public.store_product_images r
  left join public.products p on p.id = r.product_id
  where p.id is null
)
select source, orphan_count from orphans order by source;

select
  spi.product_id,
  spi.media_id,
  m.storage_path,
  'missing_efcc_media_object' as issue
from public.store_product_images spi
join public.media_items m on m.id = spi.media_id
left join storage.objects o
  on o.bucket_id = 'efcc-media'
 and o.name = m.storage_path
where m.storage_path is null
   or o.id is null
order by spi.product_id, spi.media_id;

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

select
  c.relname as table_name,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as force_rls
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where (n.nspname = 'public' and c.relname = 'media_items')
   or (n.nspname = 'storage' and c.relname = 'objects')
order by n.nspname, c.relname;

select
  id as bucket_id,
  name,
  public
from storage.buckets
where id = 'efcc-media';

select
  schemaname,
  tablename,
  policyname,
  roles,
  cmd,
  qual,
  with_check
from pg_policies
where (schemaname = 'public' and tablename = 'media_items'
       and policyname = 'Media staff can delete unreferenced draft library images')
   or (schemaname = 'storage' and tablename = 'objects'
       and policyname = 'Media staff can delete unreferenced draft library objects')
order by schemaname, tablename, policyname;

select
  p.oid::regprocedure as function_signature,
  pg_get_userbyid(p.proowner) as function_owner,
  p.prosecdef as security_definer,
  has_function_privilege('anon', p.oid, 'EXECUTE') as anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_can_execute,
  position('store_product_images' in pg_get_functiondef(p.oid)) > 0 as checks_store_product_images
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.oid = to_regprocedure('public.can_delete_library_media(uuid)');
