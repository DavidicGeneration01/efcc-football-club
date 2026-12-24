select
  p.proname,
  pg_get_userbyid(p.proowner) as proowner,
  p.prosecdef
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'can_read_store_media';

select
  policyname,
  roles,
  cmd,
  qual,
  with_check
from pg_policies
where schemaname = 'public'
  and tablename = 'media_items'
  and policyname in (
    'Public can read published library and player media',
    'Staff can read all media'
  )
order by policyname;

select
  policyname,
  roles,
  cmd,
  qual,
  with_check
from pg_policies
where schemaname = 'storage'
  and tablename = 'objects'
  and policyname = 'Public can read published library and player media objects';
