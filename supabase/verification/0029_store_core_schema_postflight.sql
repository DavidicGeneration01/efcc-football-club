do $verification$
begin
  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'products'
      and column_name in (
        'status','short_description','price_ngn','price_kobo','promo_price_ngn','display_background',
        'category_id','subcategory_id','featured','new_arrival','tags','specifications'
      )
  ) then
    raise exception 'One or more required product columns are missing';
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'product_variants'
      and column_name in (
        'sku','price_kobo','sole_type','surface','active','display_order',
        'reserved_quantity','created_at','updated_at'
      )
  ) then
    raise exception 'One or more required product variant columns are missing';
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'orders'
      and column_name in (
        'order_reference','subtotal_kobo','delivery_fee_kobo','total_kobo',
        'currency','exchange_rate_snapshot','delivery_address_snapshot',
        'idempotency_key','payment_status','updated_at'
      )
  ) then
    raise exception 'One or more required order columns are missing';
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'order_items'
      and column_name in (
        'unit_price_ngn','product_name','quantity','product_id'
      )
  ) then
    raise exception 'One or more required order item columns are missing';
  end if;
end;
$verification$;

select
  indexname,
  indexdef
from pg_indexes
where schemaname = 'public'
  and indexname in (
    'product_variants_sku_uidx',
    'product_variants_product_order_idx',
    'orders_order_reference_uidx',
    'orders_customer_idempotency_uidx'
  )
order by indexname;

select
  viewname,
  definition
from pg_views
where schemaname = 'public'
  and viewname = 'store_variant_availability';

select
  c.relname,
  pg_get_userbyid(c.relowner) as relowner,
  c.reloptions
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname = 'store_variant_availability';

select
  p.proname,
  pg_get_userbyid(p.proowner) as proowner
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'has_store_role',
    'store_inventory_for_role',
    'store_transition_order_status',
    'store_adjust_variant_stock',
    'store_record_order_note'
  )
order by p.proname;

do $verification$
begin
  if exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'has_store_role',
        'store_inventory_for_role',
        'store_transition_order_status',
        'store_adjust_variant_stock',
        'store_record_order_note'
      )
      and pg_get_userbyid(p.proowner) <> 'postgres'
  ) then
    raise exception 'Store SECURITY DEFINER functions must be owned by postgres';
  end if;

  if not exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'store_variant_availability'
      and pg_get_userbyid(c.relowner) = 'postgres'
      and coalesce(array_to_string(c.reloptions, ','), '') like '%security_barrier=true%'
  ) then
    raise exception 'store_variant_availability must be security-barrier and owned by postgres';
  end if;
end;
$verification$;

select
  conname,
  pg_get_constraintdef(oid, true) as constraint_definition
from pg_constraint
where conrelid in (
  'public.products'::regclass,
  'public.product_variants'::regclass,
  'public.orders'::regclass,
  'public.order_items'::regclass
)
and (
  conname like '%status%'
  or conname like '%money%'
  or conname like '%reserved%'
  or conname like '%currency%'
  or conname like '%price_kobo%'
)
order by conrelid::regclass::text, conname;

select
  c.relname,
  c.relrowsecurity,
  c.relforcerowsecurity
from pg_class c
where c.relnamespace = 'public'::regnamespace
  and c.relname in (
    'products',
    'product_variants',
    'orders',
    'order_items'
  )
order by c.relname;

select
  grantee,
  table_name,
  column_name,
  privilege_type
from information_schema.column_privileges
where table_schema = 'public'
  and table_name = 'product_variants'
  and column_name in ('stock_quantity', 'reserved_quantity')
order by grantee, column_name, privilege_type;

select
  grantee,
  column_name,
  privilege_type
from information_schema.column_privileges
where table_schema = 'public'
  and table_name = 'product_variants'
  and column_name in (
    'id','product_id','size','colour','sku','price_kobo','sole_type',
    'surface','active','display_order','stock_quantity','reserved_quantity'
  )
order by grantee, column_name, privilege_type;

do $verification$
declare
  before_row record;
  after_row record;
begin
  select *
  into before_row
  from public.store_migration_snapshots
  where migration_name = '0029'
    and phase = 'before'
  order by id desc
  limit 1;

  select *
  into after_row
  from public.store_migration_snapshots
  where migration_name = '0029'
    and phase = 'after'
  order by id desc
  limit 1;

  if before_row.products_count is distinct from after_row.products_count then
    raise exception '0029 changed public.products count';
  end if;
  if before_row.order_items_count is distinct from after_row.order_items_count then
    raise exception '0029 changed public.order_items count';
  end if;
  if before_row.null_product_id_order_items_count is distinct from after_row.null_product_id_order_items_count then
    raise exception '0029 changed the count of order_items with null product_id';
  end if;
end;
$verification$;

select
  migration_name,
  phase,
  products_count,
  order_items_count,
  null_product_id_order_items_count,
  measured_at
from public.store_migration_snapshots
where migration_name = '0029'
order by measured_at, phase;

select
  trigger_name,
  event_manipulation,
  action_statement
from information_schema.triggers
where event_object_schema = 'public'
  and event_object_table = 'products'
  and trigger_name in (
    'prevent_store_product_delete',
  )
order by trigger_name;

select
  table_name,
  column_name,
  is_nullable
from information_schema.columns
where table_schema = 'public'
  and (
    (table_name = 'products' and column_name = 'price_ngn')
    or (table_name = 'orders' and column_name = 'total_ngn')
    or (table_name = 'order_items' and column_name = 'unit_price_ngn')
  )
order by table_name, column_name;

select
  table_name,
  column_name,
  is_generated,
  generation_expression
from information_schema.columns
where table_schema = 'public'
  and table_name = 'products'
  and column_name = 'price_kobo';

select
  conname,
  pg_get_constraintdef(oid, true) as constraint_definition
from pg_constraint
where conrelid = 'public.orders'::regclass
  and conname = 'orders_status_check';

select
  indexname,
  indexdef
from pg_indexes
where schemaname = 'public'
  and indexname = 'product_variants_options_uidx';
