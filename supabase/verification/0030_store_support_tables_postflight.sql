-- Read-only postflight for 0030. Compare preservation totals with the
-- corresponding preflight output; this script performs no DML.

select
  c.relname as table_name,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as rls_forced,
  count(p.policyname) as policy_count
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
left join pg_policies p
  on p.schemaname = n.nspname
 and p.tablename = c.relname
where n.nspname = 'public'
  and c.relname in (
    'store_categories',
    'store_product_images',
    'store_product_prices',
    'store_exchange_rates',
    'store_shipping_methods',
    'store_inventory_movements',
    'store_order_status_history',
    'store_order_notes',
    'store_customer_addresses',
    'store_promo_banners'
  )
group by c.relname, c.relrowsecurity, c.relforcerowsecurity
order by c.relname;

select
  column_name,
  data_type,
  is_nullable,
  column_default
from information_schema.columns
where table_schema = 'public'
  and table_name = 'orders'
  and column_name in (
    'idempotency_key',
    'payment_status',
    'updated_at',
    'expires_at'
  )
order by column_name;

select
  conname as constraint_name,
  pg_get_constraintdef(oid, true) as definition
from pg_constraint
where conrelid = 'public.orders'::regclass
order by conname;

select
  indexname,
  indexdef
from pg_indexes
where schemaname = 'public'
  and indexname in (
    'orders_customer_idempotency_uidx',
    'store_product_images_product_media_uidx',
    'store_product_images_primary_uidx',
    'store_product_images_product_order_idx'
  )
order by indexname;

select
  policyname,
  tablename,
  cmd,
  roles,
  qual,
  with_check
from pg_policies
where schemaname = 'public'
  and tablename in (
    'store_categories',
    'store_product_images',
    'store_product_prices',
    'store_exchange_rates',
    'store_shipping_methods',
    'store_inventory_movements',
    'store_order_status_history',
    'store_order_notes',
    'store_customer_addresses',
    'store_promo_banners'
  )
order by tablename, policyname;

select
  p.oid::regprocedure as function_signature,
  pg_get_userbyid(p.proowner) as function_owner,
  p.prosecdef as security_definer,
  pg_get_functiondef(p.oid) as function_definition
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'store_transition_order_status',
    'store_record_order_note',
    'store_adjust_variant_stock'
  )
order by p.proname;

select
  function_signature,
  role_name,
  case
    when to_regprocedure(function_signature) is null then 'FUNCTION MISSING'
    when has_function_privilege(role_name, function_signature, 'EXECUTE')
      then 'GRANTED'
    else 'NOT GRANTED'
  end as execute_status
from (
  values
    ('public.store_transition_order_status(uuid,text)', 'anon'),
    ('public.store_transition_order_status(uuid,text)', 'authenticated'),
    ('public.store_adjust_variant_stock(uuid,integer,text)', 'anon'),
    ('public.store_adjust_variant_stock(uuid,integer,text)', 'authenticated'),
    ('public.store_record_order_note(uuid,text)', 'anon'),
    ('public.store_record_order_note(uuid,text)', 'authenticated')
) expected(function_signature, role_name)
order by function_signature, role_name;

-- Record these values and compare with 0030 preflight. Differences require
-- investigation; 0030 must not change products, variants, orders, or items.
select
  (select count(*) from public.products) as products_count,
  (select count(*) from public.product_variants) as variants_count,
  (select count(*) from public.orders) as orders_count,
  (select count(*) from public.orders where payment_reference is not null)
    as orders_with_payment_reference_count,
  (select count(distinct payment_reference) from public.orders
   where payment_reference is not null) as distinct_payment_references_count,
  (select count(*) from public.order_items) as order_items_count,
  (select count(*) from public.order_items where product_id is null)
    as null_product_id_order_items_count,
  (select coalesce(sum(stock_quantity), 0) from public.product_variants)
    as stock_quantity_total,
  (select coalesce(sum(reserved_quantity), 0) from public.product_variants)
    as reserved_quantity_total;

select
  migration_name,
  phase,
  products_count,
  order_items_count,
  null_product_id_order_items_count,
  measured_at
from public.store_migration_snapshots
where migration_name = '0030'
order by measured_at, phase;

select
  name,
  slug,
  parent_id,
  active
from public.store_categories
where active = true
order by
  coalesce(parent_id, '00000000-0000-0000-0000-000000000000'),
  display_order,
  name;
