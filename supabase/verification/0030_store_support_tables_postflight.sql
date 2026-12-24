do $verification$
declare
  store_table text;
begin
  foreach store_table in array array[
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
  ]
  loop
    if to_regclass(format('public.%I', store_table)) is null then
      raise exception 'Missing store table public.%', store_table;
    end if;

    if not (
      select relrowsecurity and relforcerowsecurity
      from pg_class
      where oid = format('public.%I', store_table)::regclass
    ) then
      raise exception 'RLS must be enabled and forced on public.%', store_table;
    end if;
  end loop;
end;
$verification$;

select
  c.relname as table_name,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as rls_forced,
  count(p.policyname) as policy_count
from pg_class c
left join pg_policies p
  on p.schemaname = 'public'
 and p.tablename = c.relname
where c.relnamespace = 'public'::regnamespace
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
  indexname,
  indexdef
from pg_indexes
where schemaname = 'public'
  and indexname in (
    'store_product_images_product_media_uidx',
    'store_product_images_primary_uidx'
  )
order by indexname;

select
  policyname,
  cmd,
  roles,
  qual,
  with_check
from pg_policies
where schemaname = 'public'
  and tablename in (
    'store_inventory_movements',
    'store_order_status_history',
    'store_order_notes'
  )
order by tablename, policyname;

select
  p.proname,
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
  c.relname,
  pg_get_userbyid(c.relowner) as relowner
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in (
    'store_variant_availability',
    'store_inventory_movements',
    'store_order_status_history',
    'store_order_notes'
  )
order by c.relname;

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

do $verification$
declare
  before_row record;
  after_row record;
begin
  select *
  into before_row
  from public.store_migration_snapshots
  where migration_name = '0030'
    and phase = 'before'
  order by id desc
  limit 1;

  select *
  into after_row
  from public.store_migration_snapshots
  where migration_name = '0030'
    and phase = 'after'
  order by id desc
  limit 1;

  if before_row.products_count is distinct from after_row.products_count
    or before_row.order_items_count is distinct from after_row.order_items_count
    or before_row.null_product_id_order_items_count is distinct from after_row.null_product_id_order_items_count
  then
    raise exception '0030 changed products or order_items invariants';
  end if;
end;
$verification$;
