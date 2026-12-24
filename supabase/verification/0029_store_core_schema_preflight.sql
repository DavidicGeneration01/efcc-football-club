select
  table_name,
  column_name,
  data_type,
  is_nullable,
  column_default
from information_schema.columns
where table_schema = 'public'
  and (
    (table_name = 'products')
    or (table_name = 'product_variants')
    or (table_name = 'orders')
    or (table_name = 'order_items')
  )
order by table_name, ordinal_position;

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
order by conrelid::regclass::text, conname;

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
  conname,
  pg_get_constraintdef(oid, true) as constraint_definition
from pg_constraint
where conrelid = 'public.orders'::regclass
  and conname = 'orders_status_check';
