do $verification$
begin
  if (
    select count(*)
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'products'
      and column_name in (
        'status','short_description','price_ngn','price_kobo','promo_price_ngn','display_background',
        'category_id','subcategory_id','featured','new_arrival','tags','specifications'
      )
  ) <> 12 then
    raise exception 'One or more required product columns are missing';
  end if;

  if (
    select count(*)
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'product_variants'
      and column_name in (
        'sku','price_kobo','sole_type','surface','active','display_order',
        'reserved_quantity','created_at','updated_at'
      )
  ) <> 9 then
    raise exception 'One or more required product variant columns are missing';
  end if;

  if (
    select count(*)
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'orders'
      and column_name in (
        'order_reference','subtotal_kobo','delivery_fee_kobo','total_kobo',
        'currency','exchange_rate_snapshot','delivery_address_snapshot',
        'idempotency_key','payment_status','updated_at'
      )
  ) <> 10 then
    raise exception 'One or more required order columns are missing';
  end if;

  if (
    select count(*)
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'order_items'
      and column_name in (
        'unit_price_ngn','product_name','quantity','product_id'
      )
  ) <> 4 then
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
  if before_row.products_state_hash is distinct from after_row.products_state_hash then
    raise exception '0029 changed existing product identity, status, or price data';
  end if;
  if before_row.variants_state_hash is distinct from after_row.variants_state_hash then
    raise exception '0029 changed existing variant identity, stock, or non-NULL reserved quantities';
  end if;
end;
$verification$;

select
  migration_name,
  phase,
  products_count,
  order_items_count,
  null_product_id_order_items_count,
  products_state_hash,
  variants_state_hash,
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
    'prevent_store_product_delete'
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

-- Compare these hashes and counts with the values captured by the preflight.
select
  (select count(*) from public.products) as products_count,
  (select count(*) from public.product_variants) as variants_count,
  (
    select md5(
      coalesce(
        string_agg(
          jsonb_build_array(
            p.id,
            to_jsonb(p) -> 'name',
            to_jsonb(p) -> 'slug',
            to_jsonb(p) -> 'active',
            to_jsonb(p) -> 'status',
            to_jsonb(p) -> 'price_ngn',
            to_jsonb(p) -> 'promo_price_ngn'
          )::text,
          E'\n' order by p.id
        ),
        ''
      )
    )
    from public.products p
  ) as products_state_hash,
  (
    select md5(
      coalesce(
        string_agg(
          jsonb_build_array(
            v.id,
            v.product_id,
            to_jsonb(v) -> 'stock_quantity',
            coalesce(to_jsonb(v) ->> 'reserved_quantity', '0')
          )::text,
          E'\n' order by v.id
        ),
        ''
      )
    )
    from public.product_variants v
  ) as variants_stock_state_hash;

select
  to_jsonb(p) ->> 'status' as store_status,
  p.active as legacy_active_status,
  count(*) as product_count
from public.products p
group by to_jsonb(p) ->> 'status', p.active
order by store_status nulls first, p.active;

select
  count(*) filter (where reserved_quantity = 0) as zero_reserved_quantity_count,
  count(*) filter (where reserved_quantity > 0) as positive_reserved_quantity_count,
  count(*) filter (
    where reserved_quantity < 0 or reserved_quantity > stock_quantity
  ) as invalid_reserved_quantity_count,
  coalesce(sum(stock_quantity), 0) as stock_quantity_total,
  coalesce(sum(reserved_quantity), 0) as reserved_quantity_total
from public.product_variants;
