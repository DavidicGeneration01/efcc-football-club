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
