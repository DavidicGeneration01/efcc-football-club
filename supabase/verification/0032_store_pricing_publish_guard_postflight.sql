-- Read-only structural and data postflight for migration 0032.
do $verification$
declare
  before_row record;
  after_row record;
begin
  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'products'
      and column_name = 'price_ngn'
      and is_nullable = 'YES'
  ) then
    raise exception 'products.price_ngn must be nullable';
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.products'::regclass
      and conname = 'products_published_requires_price_check'
      and convalidated
  ) then
    raise exception 'Validated products_published_requires_price_check is missing';
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'products'
      and column_name = 'status'
      and column_default like '%draft%'
  ) then
    raise exception 'New products must default to draft status';
  end if;

  if exists (
    select 1
    from public.products p
    where p.status = 'published'
      and (
        p.active is distinct from true
        or p.price_ngn is null
        or p.price_ngn <= 0
        or not exists (
          select 1
          from public.product_variants pv
          where pv.product_id = p.id
            and pv.active = true
            and pv.sku is not null
            and btrim(pv.sku) <> ''
        )
        or exists (
          select 1
          from public.product_variants pv
          where pv.product_id = p.id
            and pv.active = true
            and pv.price_kobo is not null
            and (pv.price_kobo <= 0 or pv.price_kobo % 100 <> 0)
        )
        or not exists (
          select 1
          from public.store_product_images spi
          where spi.product_id = p.id
        )
      )
  ) then
    raise exception 'A published product violates 0032 publish requirements';
  end if;

  if not exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'store_default_product_status'
      and p.prosecdef
      and pg_get_userbyid(p.proowner) = 'postgres'
      and not has_function_privilege('anon', p.oid, 'EXECUTE')
      and not has_function_privilege('authenticated', p.oid, 'EXECUTE')
  ) then
    raise exception 'Product draft-default function ownership/privileges are unsafe';
  end if;

  if not exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'store_assert_product_publishable'
      and p.prosecdef
      and pg_get_userbyid(p.proowner) = 'postgres'
      and not has_function_privilege('anon', p.oid, 'EXECUTE')
      and not has_function_privilege('authenticated', p.oid, 'EXECUTE')
  ) then
    raise exception 'Publish assertion function ownership/privileges are unsafe';
  end if;

  if not exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'store_validate_product_publish'
      and p.prosecdef
      and pg_get_userbyid(p.proowner) = 'postgres'
      and not has_function_privilege('anon', p.oid, 'EXECUTE')
      and not has_function_privilege('authenticated', p.oid, 'EXECUTE')
  ) then
    raise exception 'Product publish trigger function ownership/privileges are unsafe';
  end if;

  if not exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'store_admin_save_product'
      and oidvectortypes(p.proargtypes) = 'uuid, jsonb, jsonb, uuid, text'
      and p.prosecdef
      and pg_get_userbyid(p.proowner) = 'postgres'
      and has_function_privilege('authenticated', p.oid, 'EXECUTE')
      and not has_function_privilege('anon', p.oid, 'EXECUTE')
  ) then
    raise exception 'Staff-only atomic product save function ownership/privileges are unsafe';
  end if;

  if not exists (
    select 1
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'products'
      and t.tgname = 'store_default_product_status_before_insert'
      and not t.tgisinternal
      and pg_get_triggerdef(t.oid, true) ilike '%BEFORE INSERT%'
  ) then
    raise exception 'New products are not defaulted to draft before insertion';
  end if;

  if not exists (
    select 1
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'products'
      and t.tgname = 'store_validate_product_publish'
      and not t.tgisinternal
      and pg_get_triggerdef(t.oid, true) ilike '%AFTER%'
  ) then
    raise exception 'Product publish validation trigger is missing or not AFTER-row';
  end if;

  if not exists (
    select 1
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'product_variants'
      and t.tgname = 'store_validate_variant_publish_insert'
      and not t.tgisinternal
  ) then
    raise exception 'Variant publish trigger is missing';
  end if;

  if not exists (
    select 1
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'store_product_images'
      and t.tgname = 'store_validate_product_image_publish_change'
      and not t.tgisinternal
  ) then
    raise exception 'Product image publish trigger is missing';
  end if;

  select *
  into before_row
  from public.store_migration_snapshots
  where migration_name = '0032'
    and phase = 'before'
  order by id desc
  limit 1;

  select *
  into after_row
  from public.store_migration_snapshots
  where migration_name = '0032'
    and phase = 'after'
  order by id desc
  limit 1;

  if before_row.id is null or after_row.id is null then
    raise exception '0032 before/after migration snapshots are missing';
  end if;

  if before_row.products_count is distinct from after_row.products_count
    or before_row.order_items_count is distinct from after_row.order_items_count
    or before_row.null_product_id_order_items_count is distinct from after_row.null_product_id_order_items_count
  then
    raise exception '0032 changed product or order_items row counts';
  end if;
end;
$verification$;

select
  c.relname as table_name,
  pg_get_userbyid(c.relowner) as table_owner,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as force_rls
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in (
    'products',
    'product_variants',
    'store_product_images'
  )
order by c.relname;

select
  p.id,
  p.name,
  p.status,
  p.active,
  p.price_ngn
from public.products p
where p.status = 'published'
order by p.id;

select
  p.proname,
  pg_get_userbyid(p.proowner) as function_owner,
  p.prosecdef as security_definer,
  has_function_privilege('anon', p.oid, 'EXECUTE') as anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_can_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'store_assert_product_publishable',
      'store_default_product_status',
    'store_validate_product_publish',
    'store_validate_variant_publish',
    'store_validate_product_image_publish',
    'store_admin_save_product'
  )
order by p.proname;
