-- Read-only postflight for 0035. Fixture-based access tests are separate in
-- 0035_store_media_delivery_guard_integration_tests.sql.

select
  p.oid::regprocedure as function_signature,
  pg_get_userbyid(p.proowner) as function_owner,
  p.prosecdef as security_definer,
  pg_get_functiondef(p.oid) as function_definition
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'can_read_store_media';

select
  indexname,
  indexdef
from pg_indexes
where schemaname = 'public'
  and indexname = 'store_product_images_media_id_idx';

select
  schemaname,
  tablename,
  policyname,
  roles,
  cmd,
  qual,
  with_check
from pg_policies
where (schemaname = 'public'
       and tablename = 'media_items'
       and policyname = 'Public can read published library and player media')
   or (schemaname = 'storage'
       and tablename = 'objects'
       and policyname = 'Public can read published library and player media objects')
order by schemaname, tablename, policyname;

select
  role_name,
  case
    when to_regprocedure('public.can_read_store_media(uuid)') is null
      then 'FUNCTION MISSING'
    when has_function_privilege(
      role_name,
      'public.can_read_store_media(uuid)',
      'EXECUTE'
    ) then 'GRANTED'
    else 'NOT GRANTED'
  end as execute_status
from (values ('anon'), ('authenticated')) roles(role_name)
order by role_name;

select
  count(*) as linked_store_image_count,
  count(*) filter (
    where p.status = 'published' and p.active = true
  ) as public_store_image_count
from public.store_product_images spi
join public.products p on p.id = spi.product_id;

select
  c.relname as table_name,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as rls_forced
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where (n.nspname = 'public' and c.relname = 'media_items')
   or (n.nspname = 'storage' and c.relname = 'objects')
order by n.nspname, c.relname;
