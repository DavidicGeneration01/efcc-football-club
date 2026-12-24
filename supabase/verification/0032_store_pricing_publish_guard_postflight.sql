do $verification$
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
  ) then
    raise exception 'products_published_requires_price_check is missing';
  end if;

  if not exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'store_assert_product_publishable'
  ) then
    raise exception 'store_assert_product_publishable is missing';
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
  ) then
    raise exception 'Product publish trigger is missing';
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
end;
$verification$;

select
  c.relname,
  pg_get_userbyid(c.relowner) as relowner
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in (
    'products',
    'product_variants',
    'store_product_images'
  )
order by c.relname;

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
      and column_name = 'store_publish_managed'
  ) then
    raise exception 'store_publish_managed is missing';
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

  if before_row.products_count is distinct from after_row.products_count
    or before_row.order_items_count is distinct from after_row.order_items_count
    or before_row.null_product_id_order_items_count is distinct from after_row.null_product_id_order_items_count
  then
    raise exception '0032 changed products or order_items invariants';
  end if;
end;
$verification$;
