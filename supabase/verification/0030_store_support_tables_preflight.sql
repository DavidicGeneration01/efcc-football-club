-- Read-only preflight for 0030. Run each SELECT and resolve any MISSING or
-- INCOMPATIBLE prerequisite before applying the migration.

with required_relations(schema_name, relation_name) as (
  values
    ('public', 'products'),
    ('public', 'product_variants'),
    ('public', 'orders'),
    ('public', 'order_items'),
    ('public', 'media_items'),
    ('public', 'user_roles'),
    ('public', 'store_migration_snapshots'),
    ('auth', 'users')
)
select
  schema_name,
  relation_name,
  case
    when to_regclass(format('%I.%I', schema_name, relation_name)) is null then 'MISSING'
    else 'PRESENT'
  end as status
from required_relations
order by schema_name, relation_name;

with required_columns(table_name, column_name, data_type, added_by_0030) as (
  values
    ('orders', 'idempotency_key', 'uuid', true),
    ('orders', 'payment_status', 'text', true),
    ('orders', 'updated_at', 'timestamp with time zone', true),
    ('orders', 'customer_id', 'uuid', false),
    ('products', 'category_id', 'uuid', false),
    ('products', 'subcategory_id', 'uuid', false),
    ('products', 'status', 'text', false),
    ('products', 'active', 'boolean', false),
    ('product_variants', 'stock_quantity', 'integer', false),
    ('product_variants', 'reserved_quantity', 'integer', false)
)
select
  required.table_name,
  required.column_name,
  required.data_type as expected_data_type,
  actual.data_type as actual_data_type,
  case
    when actual.column_name is null and required.added_by_0030 then 'WILL ADD BY 0030'
    when actual.column_name is null then 'PREREQUISITE MISSING'
    when actual.data_type <> required.data_type then 'INCOMPATIBLE'
    else 'PRESENT'
  end as status,
  actual.is_nullable,
  actual.column_default
from required_columns required
left join information_schema.columns actual
  on actual.table_schema = 'public'
 and actual.table_name = required.table_name
 and actual.column_name = required.column_name
order by required.table_name, required.column_name;

select
  required.function_signature,
  case
    when to_regprocedure(required.function_signature) is null then 'MISSING'
    else 'PRESENT'
  end as status
from (
  values
    ('public.has_staff_role(text[])'),
    ('public.has_store_role()')
) required(function_signature)
order by required.function_signature;

select
  'pgcrypto' as extension_name,
  exists (
    select 1 from pg_extension where extname = 'pgcrypto'
  ) as installed;

select
  role_name,
  exists (select 1 from pg_roles where rolname = role_name) as role_exists
from (values ('anon'), ('authenticated')) roles(role_name)
order by role_name;

select
  conname as constraint_name,
  pg_get_constraintdef(oid, true) as definition
from pg_constraint
where conrelid = 'public.orders'::regclass
  and contype in ('c', 'f')
order by conname;

select
  customer_id,
  idempotency_key,
  count(*) as duplicate_count
from (
  select
    nullif(to_jsonb(o) ->> 'customer_id', '') as customer_id,
    nullif(to_jsonb(o) ->> 'idempotency_key', '') as idempotency_key
  from public.orders o
) order_keys
where customer_id is not null
  and idempotency_key is not null
group by customer_id, idempotency_key
having count(*) > 1
order by customer_id, idempotency_key;

-- Record these values; compare with the matching 0030 postflight result.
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
