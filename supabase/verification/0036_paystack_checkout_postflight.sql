-- Read-only postflight for 0036. Checkout and webhook behavior tests are
-- isolated in 0036_paystack_checkout_integration_tests.sql.

select
  table_name,
  column_name,
  data_type,
  is_nullable,
  column_default
from information_schema.columns
where table_schema = 'public'
  and (
    (table_name = 'orders' and column_name in (
      'payment_provider', 'payment_status', 'paid_at', 'amount_kobo',
      'currency', 'delivery_fee_kobo', 'reserved_until',
      'reservation_status', 'needs_stock_review', 'idempotency_key',
      'updated_at', 'payment_reference', 'paystack_initialization_status',
      'paystack_initialization_lease_until', 'paystack_authorization_url',
      'refund_status', 'refund_reference', 'refund_requested_at',
      'refund_confirmed_at'
    ))
    or (table_name = 'order_items' and column_name in (
      'variant_id', 'size', 'colour', 'sku'
    ))
    or (table_name = 'store_inventory_movements'
        and column_name = 'reservation_delta')
  )
order by table_name, column_name;

select
  conname as constraint_name,
  pg_get_constraintdef(oid, true) as definition
from pg_constraint
where conrelid = 'public.orders'::regclass
   or conrelid = 'public.order_items'::regclass
order by conrelid::regclass::text, conname;

select
  index_relation.relname as index_name,
  idx.indisunique as is_unique,
  pg_get_indexdef(idx.indexrelid) as index_definition
from pg_index idx
join pg_class table_relation on table_relation.oid = idx.indrelid
join pg_namespace table_schema on table_schema.oid = table_relation.relnamespace
join pg_class index_relation on index_relation.oid = idx.indexrelid
where table_schema.nspname = 'public'
  and (
    (table_relation.relname = 'orders'
      and pg_get_indexdef(idx.indexrelid) like '%payment_reference%')
    or index_relation.relname in (
      'orders_customer_idempotency_uidx',
      'order_items_variant_id_idx',
      'order_stock_reviews_order_id_idx'
    )
  )
order by index_name;

select
  c.relname as table_name,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as rls_forced,
  has_table_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,DELETE')
    as anon_has_table_privileges,
  has_table_privilege('authenticated', c.oid, 'SELECT,INSERT,UPDATE,DELETE')
    as authenticated_has_table_privileges,
  has_table_privilege('service_role', c.oid, 'SELECT,INSERT,UPDATE,DELETE')
    as service_role_has_table_privileges
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('order_stock_reviews', 'paystack_webhook_events')
order by c.relname;

select
  schemaname,
  tablename,
  policyname,
  roles,
  cmd,
  qual,
  with_check
from pg_policies
where schemaname = 'public'
  and tablename in (
    'orders', 'order_items', 'order_stock_reviews',
    'store_order_returns', 'paystack_webhook_events'
  )
order by tablename, policyname;

select
  function_name,
  role_name,
  case
    when to_regprocedure(function_name) is null then 'FUNCTION MISSING'
    when has_function_privilege(role_name, function_name, 'EXECUTE')
      then 'GRANTED'
    else 'NOT GRANTED'
  end as execute_status
from (
  values
    ('public.paystack_create_pending_order(uuid,text,text,text,text,uuid,text,jsonb,integer,uuid)', 'anon'),
    ('public.paystack_create_pending_order(uuid,text,text,text,text,uuid,text,jsonb,integer,uuid)', 'authenticated'),
    ('public.paystack_create_pending_order(uuid,text,text,text,text,uuid,text,jsonb,integer,uuid)', 'service_role'),
    ('public.paystack_process_payment_event(text,text,text,bigint,text,text)', 'anon'),
    ('public.paystack_process_payment_event(text,text,text,bigint,text,text)', 'authenticated'),
    ('public.paystack_process_payment_event(text,text,text,bigint,text,text)', 'service_role'),
    ('public.paystack_mark_order_paid(text,bigint,text)', 'anon'),
    ('public.paystack_mark_order_paid(text,bigint,text)', 'authenticated'),
    ('public.paystack_mark_order_paid(text,bigint,text)', 'service_role'),
    ('public.paystack_mark_order_failed(text)', 'anon'),
    ('public.paystack_mark_order_failed(text)', 'authenticated'),
    ('public.paystack_mark_order_failed(text)', 'service_role'),
    ('public.paystack_release_expired_reservations()', 'anon'),
    ('public.paystack_release_expired_reservations()', 'authenticated'),
    ('public.paystack_release_expired_reservations()', 'service_role'),
    ('public.paystack_claim_initialization(text)', 'anon'),
    ('public.paystack_claim_initialization(text)', 'authenticated'),
    ('public.paystack_claim_initialization(text)', 'service_role'),
    ('public.paystack_save_authorization(text,text)', 'anon'),
    ('public.paystack_save_authorization(text,text)', 'authenticated'),
    ('public.paystack_save_authorization(text,text)', 'service_role'),
    ('public.paystack_reset_initialization(text)', 'anon'),
    ('public.paystack_reset_initialization(text)', 'authenticated'),
    ('public.paystack_reset_initialization(text)', 'service_role'),
    ('public.paystack_begin_refund(text)', 'anon'),
    ('public.paystack_begin_refund(text)', 'authenticated'),
    ('public.paystack_begin_refund(text)', 'service_role'),
    ('public.paystack_record_refund(text,text,text,bigint)', 'anon'),
    ('public.paystack_record_refund(text,text,text,bigint)', 'authenticated'),
    ('public.paystack_record_refund(text,text,text,bigint)', 'service_role'),
    ('public.store_resolve_order_stock_review(uuid)', 'anon'),
    ('public.store_resolve_order_stock_review(uuid)', 'authenticated'),
    ('public.store_record_order_return_inspection(uuid,boolean,text)', 'anon'),
    ('public.store_record_order_return_inspection(uuid,boolean,text)', 'authenticated')
) expected(function_name, role_name)
order by function_name, role_name;

select
  p.oid::regprocedure as function_signature,
  pg_get_userbyid(p.proowner) as function_owner,
  p.prosecdef as security_definer,
  pg_get_functiondef(p.oid) as function_definition
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname like 'paystack_%'
order by p.proname;

-- Compare with preflight to detect unintended writes/reservation changes.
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
