select
  column_name,
  is_nullable,
  column_default,
  data_type
from information_schema.columns
where table_schema = 'public'
  and table_name = 'products'
  and column_name in ('price_ngn', 'price_kobo', 'status', 'active');

select
  conname,
  pg_get_constraintdef(oid, true) as constraint_definition
from pg_constraint
where conrelid = 'public.products'::regclass
  and (
    conname = 'products_price_kobo_check'
    or conname = 'products_published_requires_price_check'
  );

select
  trigger_name,
  event_manipulation,
  action_statement
from information_schema.triggers
where event_object_schema = 'public'
  and event_object_table in (
    'products',
    'product_variants',
    'store_product_images'
  )
order by event_object_table, trigger_name;
