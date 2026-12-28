-- Read-only preflight for 0036. Compare the preservation aggregates with the
-- postflight output. Resolve duplicates or incompatible existing schema first.

with required_relations(schema_name, relation_name) as (
  values
    ('public', 'orders'),
    ('public', 'order_items'),
    ('public', 'products'),
    ('public', 'product_variants'),
    ('public', 'store_inventory_movements'),
    ('public', 'store_shipping_methods'),
    ('public', 'store_order_status_history'),
    ('public', 'order_stock_reviews'),
    ('public', 'store_order_returns'),
    ('public', 'paystack_webhook_events'),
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

select
  column_name,
  data_type,
  is_nullable,
  column_default
from information_schema.columns
where table_schema = 'public'
  and (
    (table_name = 'orders' and column_name in (
      'customer_id', 'payment_reference', 'idempotency_key', 'payment_status',
      'payment_provider', 'updated_at', 'total_ngn', 'status',
      'paystack_initialization_status', 'paystack_initialization_lease_until',
      'paystack_authorization_url', 'refund_status', 'refund_reference',
      'refund_requested_at', 'refund_confirmed_at'
    ))
    or (table_name = 'order_items' and column_name in (
      'order_id', 'product_id', 'variant_id', 'quantity', 'unit_price_ngn'
    ))
    or (table_name = 'product_variants' and column_name in (
      'id', 'stock_quantity', 'reserved_quantity'
    ))
    or (table_name = 'store_inventory_movements' and column_name in (
      'variant_id', 'delta', 'order_id', 'reason'
    ))
    or (table_name = 'store_shipping_methods' and column_name in (
      'fee_minor_by_currency', 'enabled', 'supported_country_codes'
    ))
  )
order by table_name, column_name;

select
  conname as constraint_name,
  pg_get_constraintdef(oid, true) as definition
from pg_constraint
where conrelid = to_regclass('public.orders')
  and contype in ('c', 'u')
order by conname;

select
  payment_reference,
  count(*) as duplicate_count
from public.orders
where payment_reference is not null
group by payment_reference
having count(*) > 1
order by payment_reference;

select
  customer_id,
  idempotency_key,
  count(*) as duplicate_count
from public.orders
where customer_id is not null
  and idempotency_key is not null
group by customer_id, idempotency_key
having count(*) > 1
order by customer_id, idempotency_key;

select
  payment_status,
  count(*) as order_count
from public.orders
where payment_status is not null
  and payment_status not in ('pending', 'paid', 'failed', 'refunded', 'expired')
group by payment_status
order by payment_status;

select
  count(*) filter (
    where amount_kobo_text is not null
      and amount_kobo_text !~ '^-?[0-9]+$'
  ) as existing_amount_values_not_integer,
  count(*) filter (
    where amount_kobo_text ~ '^-?[0-9]+$'
      and amount_kobo_text::numeric is distinct from total_ngn::numeric * 100
  ) as existing_amount_mismatches
from (
  select
    total_ngn,
    nullif(to_jsonb(o) ->> 'amount_kobo', '') as amount_kobo_text
  from public.orders o
) current_orders;

-- Record these values; compare them with the matching 0036 postflight output.
select
  (select count(*) from public.products) as products_count,
  (select count(*) from public.product_variants) as variants_count,
  (select count(*) from public.orders) as orders_count,
  (select count(*) from public.orders where payment_reference is not null)
    as orders_with_payment_reference_count,
  (select count(distinct payment_reference) from public.orders
   where payment_reference is not null) as distinct_payment_references_count,
  (select count(*) from public.order_items) as order_items_count,
  (select count(*) from public.store_inventory_movements)
    as inventory_movements_count,
  (select coalesce(sum(delta), 0) from public.store_inventory_movements)
    as inventory_delta_total,
  (select coalesce(sum(stock_quantity), 0) from public.product_variants)
    as stock_quantity_total,
  (select coalesce(sum(reserved_quantity), 0) from public.product_variants)
    as reserved_quantity_total;
