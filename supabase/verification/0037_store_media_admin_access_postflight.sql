select
  required.relation_name,
  case
    when to_regclass(required.relation_name) is null then 'MISSING'
    else 'PRESENT'
  end as status
from (
  values
    ('auth.users'),
    ('public.media_items'),
    ('public.user_roles'),
    ('public.products'),
    ('public.store_product_images'),
    ('storage.objects')
) as required(relation_name)
order by required.relation_name;

select
  column_name,
  data_type,
  is_nullable,
  column_default
from information_schema.columns
where table_schema = 'public'
  and table_name = 'media_items'
  and column_name in ('original_filename', 'width', 'height')
order by column_name;

select
  required.constraint_name,
  case
    when tbl.oid is null then 'TABLE MISSING'
    when con.oid is null then 'CONSTRAINT MISSING'
    else 'PRESENT'
  end as status,
  pg_get_constraintdef(con.oid) as definition
from (
  values
    ('media_items_original_filename_length_check'),
    ('media_items_width_range_check'),
    ('media_items_height_range_check')
) as required(constraint_name)
left join pg_namespace n on n.nspname = 'public'
left join pg_class tbl
  on tbl.relnamespace = n.oid
  and tbl.relname = 'media_items'
left join pg_constraint con
  on con.conrelid = tbl.oid
  and con.conname = required.constraint_name
order by required.constraint_name;

select
  column_name,
  data_type,
  is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name = 'user_roles'
  and column_name in ('user_id', 'role')
order by ordinal_position;

select
  case
    when tbl.oid is null then 'TABLE MISSING'
    when exists (
      select 1
      from pg_constraint c
      where c.conrelid = tbl.oid
        and c.contype in ('p', 'u')
        and c.conkey = array[
          (
            select a.attnum
            from pg_attribute a
            where a.attrelid = tbl.oid
              and a.attname = 'user_id'
              and not a.attisdropped
          )
        ]::smallint[]
    ) then 'PRESENT'
    else 'UNIQUE KEY ON user_id MISSING'
  end as user_roles_user_id_unique_key
from (values (1)) as singleton(n)
left join pg_namespace n on n.nspname = 'public'
left join pg_class tbl
  on tbl.relnamespace = n.oid
  and tbl.relname = 'user_roles';

select
  n.nspname as schema_name,
  c.relname as table_name,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as rls_forced
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where (n.nspname = 'public'
       and c.relname in (
         'media_items',
         'store_product_images',
         'products',
         'user_roles'
       ))
   or (n.nspname = 'storage' and c.relname = 'objects')
order by schema_name, table_name;

select id, public, file_size_limit, allowed_mime_types
from storage.buckets
where id = 'efcc-media';

do $verification$
declare
  v_public boolean;
  v_size_limit bigint;
  v_mime_types text[];
begin
  select public, file_size_limit, allowed_mime_types
  into v_public, v_size_limit, v_mime_types
  from storage.buckets
  where id = 'efcc-media';

  if not found
    or v_public is distinct from false
    or v_size_limit is null
    or v_size_limit < 1
    or v_size_limit > 10485760
    or not (
      array['image/jpeg', 'image/png', 'image/webp']::text[]
      <@ coalesce(v_mime_types, array[]::text[])
    )
  then
    raise exception 'efcc-media must remain private, <= 10 MiB, and restricted to supported image MIME types.';
  end if;

  if not exists (
    select 1
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'Store staff can upload store image objects'
      and cmd = 'INSERT'
      and position('has_store_role' in coalesce(with_check, '')) > 0
  ) or not exists (
    select 1
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'Store staff can read store image objects'
      and cmd = 'SELECT'
      and position('has_store_role' in coalesce(qual, '')) > 0
  ) then
    raise exception 'Store Storage policies must enforce the server-side store-role helper.';
  end if;
end;
$verification$;

select
  schemaname,
  tablename,
  policyname,
  cmd,
  roles,
  qual,
  with_check
from pg_policies
where (schemaname = 'public'
       and tablename in (
         'media_items',
         'store_product_images',
         'products',
         'user_roles'
       ))
   or (schemaname = 'storage' and tablename = 'objects')
order by schemaname, tablename, policyname;

select
  grantee,
  table_schema,
  table_name,
  privilege_type,
  is_grantable
from information_schema.role_table_grants
where table_schema in ('public', 'storage')
  and table_name in (
    'media_items',
    'store_product_images',
    'products',
    'user_roles',
    'objects'
  )
  and grantee in ('anon', 'authenticated', 'service_role')
order by table_schema, table_name, grantee, privilege_type;

select
  grantee,
  table_schema,
  table_name,
  column_name,
  privilege_type,
  is_grantable
from information_schema.role_column_grants
where table_schema in ('public', 'storage')
  and table_name in (
    'media_items',
    'store_product_images',
    'products',
    'user_roles',
    'objects'
  )
  and grantee in ('anon', 'authenticated', 'service_role')
order by table_schema, table_name, column_name, grantee, privilege_type;

select
  role_name,
  case
    when to_regprocedure('public.has_store_role()') is null then 'FUNCTION MISSING'
    when has_function_privilege(
      role_name,
      'public.has_store_role()',
      'EXECUTE'
    ) then 'GRANTED'
    else 'NOT GRANTED'
  end as has_store_role_execute
from (values ('anon'), ('authenticated'), ('service_role')) roles(role_name)
order by role_name;

select
  fixture_name,
  fixture_id,
  exists (
    select 1
    from auth.users u
    where u.id = fixture.fixture_id
  ) as occupied
from (
  values
    ('shop_manager user', '37000000-0000-4000-8000-000000000007'::uuid),
    ('second user', '37000000-0000-4000-8000-000000000008'::uuid)
) as fixture(fixture_name, fixture_id)
order by fixture_name;

select
  fixture_name,
  fixture_email,
  case
    when exists (
      select 1
      from auth.users u
      where lower(u.email) = lower(fixture.fixture_email)
    ) then 'OCCUPIED'
    else 'AVAILABLE'
  end as status
from (
  values
    (
      'shop_manager user',
      '0037-shop-37000000-0000-4000-8000-000000000007@example.invalid'
    ),
    (
      'second user',
      '0037-other-37000000-0000-4000-8000-000000000008@example.invalid'
    )
) as fixture(fixture_name, fixture_email)
order by fixture_name;

select
  fixture_name,
  fixture_id,
  exists (
    select 1
    from public.products p
    where p.id = fixture.fixture_id
  ) as occupied
from (
  values ('product', '37000000-0000-4000-8000-000000000005'::uuid)
) as fixture(fixture_name, fixture_id)
union all
select
  fixture.fixture_name,
  fixture.fixture_id,
  exists (
    select 1
    from public.media_items m
    where m.id = fixture.fixture_id
  ) as occupied
from (
  values
    ('store media', '37000000-0000-4000-8000-000000000001'::uuid),
    ('linked media', '37000000-0000-4000-8000-000000000002'::uuid),
    ('news media', '37000000-0000-4000-8000-000000000003'::uuid),
    ('public media', '37000000-0000-4000-8000-000000000004'::uuid),
    ('forbidden media', '37000000-0000-4000-8000-000000000006'::uuid)
) as fixture(fixture_name, fixture_id)
order by fixture_name;

select
  fixture_name,
  fixture_path,
  exists (
    select 1
    from storage.objects o
    where o.bucket_id = 'efcc-media'
      and o.name = fixture.fixture_path
  ) as occupied
from (
  values
    (
      'store image',
      'store/37000000-0000-4000-8000-000000000007/37000000-0000-4000-8000-000000000011.png'
    ),
    (
      'linked library image',
      'library/37000000-0000-4000-8000-000000000008/37000000-0000-4000-8000-000000000012.png'
    ),
    (
      'news image',
      'news/37000000-0000-4000-8000-000000000008/37000000-0000-4000-8000-000000000013.png'
    ),
    (
      'published public image',
      'library/37000000-0000-4000-8000-000000000008/37000000-0000-4000-8000-000000000014.png'
    ),
    (
      'forbidden scope image',
      'store/37000000-0000-4000-8000-000000000007/37000000-0000-4000-8000-000000000016.png'
    )
) as fixture(fixture_name, fixture_path)
order by fixture_name;

select
  'store_product_images fixture product' as fixture_name,
  exists (
    select 1
    from public.store_product_images spi
    where spi.product_id = '37000000-0000-4000-8000-000000000005'
  ) as present;
