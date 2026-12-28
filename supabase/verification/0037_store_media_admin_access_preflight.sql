select
  policyname,
  cmd,
  roles,
  qual,
  with_check
from pg_policies
where (schemaname = 'public' and tablename = 'media_items')
   or (schemaname = 'storage' and tablename = 'objects')
order by schemaname, tablename, policyname;

select
  policyname,
  roles,
  qual
from pg_policies
where schemaname = 'storage'
  and tablename = 'objects'
  and policyname = 'Staff can delete unregistered module uploads'
  and cmd = 'DELETE';

select id, public, file_size_limit, allowed_mime_types
from storage.buckets
where id = 'efcc-media';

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

do $preflight$
declare
  v_delete_qual text;
  v_bucket_public boolean;
  v_file_size_limit bigint;
  v_allowed_mime_types text[];
begin
  if to_regclass('public.media_items') is null
    or to_regclass('public.store_product_images') is null
    or to_regclass('public.user_roles') is null
    or to_regclass('storage.objects') is null
    or to_regclass('storage.buckets') is null
  then
    raise exception '0037 requires Media Library, store-image, auth-role, and Storage tables.';
  end if;

  if not exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'has_store_role'
      and p.pronargs = 0
  ) then
    raise exception '0037 requires public.has_store_role().';
  end if;

  if not (
    select relrowsecurity
    from pg_class
    where oid = 'public.media_items'::regclass
  ) then
    raise exception 'RLS must be enabled on public.media_items.';
  end if;

  if not (
    select relrowsecurity
    from pg_class
    where oid = 'storage.objects'::regclass
  ) then
    raise exception 'RLS must be enabled on storage.objects.';
  end if;

  select public, file_size_limit, allowed_mime_types
  into v_bucket_public, v_file_size_limit, v_allowed_mime_types
  from storage.buckets
  where id = 'efcc-media';
  if not found then
    raise exception 'The efcc-media Storage bucket is required.';
  end if;
  if v_bucket_public is distinct from false
    or v_file_size_limit is null
    or v_file_size_limit < 1
    or v_file_size_limit > 10485760
    or not (
      array['image/jpeg', 'image/png', 'image/webp']::text[]
      <@ coalesce(v_allowed_mime_types, array[]::text[])
    )
  then
    raise exception 'efcc-media must remain private, <= 10 MiB, and restricted to supported image MIME types.';
  end if;

  if not exists (
    select 1
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'Staff can delete unregistered module uploads'
      and cmd = 'DELETE'
  ) then
    raise exception 'Expected existing Store Media Library delete policy was not found.';
  end if;

  select qual
  into v_delete_qual
  from pg_policies
  where schemaname = 'storage'
    and tablename = 'objects'
    and policyname = 'Staff can delete unregistered module uploads'
    and cmd = 'DELETE';

  if v_delete_qual is null
    or v_delete_qual not like '%store%'
    or v_delete_qual not like '%media_manager%'
    or v_delete_qual not like '%editor%'
    or v_delete_qual like '%shop_manager%'
  then
    raise exception 'The existing store delete policy is materially different from the expected role/folder guards.';
  end if;

  if exists (
    select 1
    from pg_policies
    where (schemaname = 'public' and tablename = 'media_items'
      and policyname in (
        'Store staff can insert own unpublished library images',
        'Store staff can read own or linked library images'
      ))
      or (schemaname = 'storage' and tablename = 'objects'
        and policyname in (
          'Store staff can upload store image objects',
          'Store staff can read store image objects'
        ))
  ) then
    raise exception 'A 0037 policy name already exists; inspect the partial prior application before continuing.';
  end if;

  if exists (
    select 1
    from information_schema.columns c
    where c.table_schema = 'public'
      and c.table_name = 'media_items'
      and (
        (
          c.column_name = 'original_filename'
          and (c.data_type <> 'text' or c.is_nullable <> 'YES')
        )
        or (
          c.column_name in ('width', 'height')
          and (c.data_type <> 'integer' or c.is_nullable <> 'YES')
        )
      )
  ) then
    raise exception 'A media metadata column already exists with an incompatible type or nullability.';
  end if;
end;
$preflight$;
