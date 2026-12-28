-- Rollback-only checkout, webhook, stock, and permission integration tests.
-- Never treat this fixture script as a read-only postflight or commit it.
begin;

select
  conname,
  pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid = 'public.orders'::regclass
  and conname in (
    'orders_status_check',
    'orders_paystack_payment_status_check',
    'orders_paystack_amount_matches_total_check'
  )
order by conname;

set local role anon;
do $anon_denied$
begin
  begin
    perform public.paystack_mark_order_paid('permission-test', 1, 'NGN');
    raise exception 'anon unexpectedly executed paystack_mark_order_paid';
  exception when insufficient_privilege then
    null;
  end;
  begin
    perform public.paystack_process_payment_event(
      'permission-test', 'charge.success', 'permission-test', 1, 'NGN', repeat('0', 64)
    );
    raise exception 'anon unexpectedly executed paystack_process_payment_event';
  exception when insufficient_privilege then
    null;
  end;
  begin
    perform 1 from public.paystack_webhook_events;
    raise exception 'anon unexpectedly read paystack_webhook_events';
  exception when insufficient_privilege then
    null;
  end;
end;
$anon_denied$;
reset role;

set local role authenticated;
do $authenticated_denied$
begin
  begin
    perform public.paystack_mark_order_paid('permission-test', 1, 'NGN');
    raise exception 'authenticated unexpectedly executed paystack_mark_order_paid';
  exception when insufficient_privilege then
    null;
  end;
  begin
    perform public.paystack_process_payment_event(
      'permission-test', 'charge.success', 'permission-test', 1, 'NGN', repeat('0', 64)
    );
    raise exception 'authenticated unexpectedly executed paystack_process_payment_event';
  exception when insufficient_privilege then
    null;
  end;
  begin
    perform 1 from public.paystack_webhook_events;
    raise exception 'authenticated unexpectedly read paystack_webhook_events';
  exception when insufficient_privilege then
    null;
  end;
end;
$authenticated_denied$;
reset role;

do $verification$
declare
  v_customer_id uuid := '36000000-0000-4000-8000-000000000021';
  v_other_customer_id uuid := '36000000-0000-4000-8000-000000000022';
  v_staff_id uuid := '36000000-0000-4000-8000-000000000023';
  v_media_id uuid := '36000000-0000-4000-8000-000000000001';
  v_product_id uuid := '36000000-0000-4000-8000-000000000002';
  v_variant_paid uuid := '36000000-0000-4000-8000-000000000003';
  v_variant_short uuid := '36000000-0000-4000-8000-000000000004';
  v_variant_failed uuid := '36000000-0000-4000-8000-000000000005';
  v_shipping_id uuid := '36000000-0000-4000-8000-000000000006';
  v_created jsonb;
  v_existing jsonb;
  v_paid jsonb;
  v_short jsonb;
  v_failed jsonb;
  v_ignored jsonb;
  v_duplicate jsonb;
  v_claim jsonb;
  v_authorization jsonb;
  v_stock_review jsonb;
  v_refund jsonb;
  v_return jsonb;
  v_rejected_return jsonb;
  v_rejected_return_order_id uuid;
  v_stock_before_rejected_return integer;
  v_unknown jsonb;
  v_rejected_amount jsonb;
  v_rejected_currency jsonb;
  v_order_id uuid;
  v_reference text;
  v_released integer;
begin
  if exists (
    select 1
    from auth.users
    where id in (v_customer_id, v_other_customer_id, v_staff_id)
       or email in (
         '0036-customer@example.invalid',
         '0036-other-customer@example.invalid',
         '0036-staff@example.invalid'
       )
  ) then
    raise exception 'A fixed 0036 customer fixture is already in use.';
  end if;

  insert into auth.users (
    id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  )
  values
    (
      v_customer_id, 'authenticated', 'authenticated',
      '0036-customer@example.invalid', '', now(),
      '{}'::jsonb, '{}'::jsonb, now(), now()
    ),
    (
      v_other_customer_id, 'authenticated', 'authenticated',
      '0036-other-customer@example.invalid', '', now(),
      '{}'::jsonb, '{}'::jsonb, now(), now()
    ),
    (
      v_staff_id, 'authenticated', 'authenticated',
      '0036-staff@example.invalid', '', now(),
      '{}'::jsonb, '{}'::jsonb, now(), now()
    );

  insert into public.user_roles (user_id, role)
  values (v_staff_id, 'shop_manager');

  perform set_config('efcc.store_test_customer_id', v_customer_id::text, true);
  perform set_config('efcc.store_test_other_customer_id', v_other_customer_id::text, true);
  perform set_config('request.jwt.claim.sub', v_staff_id::text, true);

  if has_function_privilege('anon', 'public.paystack_mark_order_paid(text,bigint,text)', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.paystack_mark_order_paid(text,bigint,text)', 'EXECUTE')
    or has_function_privilege('anon', 'public.paystack_process_payment_event(text,text,text,bigint,text,text)', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.paystack_process_payment_event(text,text,text,bigint,text,text)', 'EXECUTE')
    or has_function_privilege('anon', 'public.paystack_mark_order_failed(text)', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.paystack_mark_order_failed(text)', 'EXECUTE')
    or has_function_privilege('anon', 'public.paystack_release_expired_reservations()', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.paystack_release_expired_reservations()', 'EXECUTE')
    or has_function_privilege('anon', 'public.paystack_create_pending_order(uuid,text,text,text,text,uuid,text,jsonb,integer,uuid)', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.paystack_create_pending_order(uuid,text,text,text,text,uuid,text,jsonb,integer,uuid)', 'EXECUTE')
    or has_function_privilege('anon', 'public.paystack_claim_initialization(text)', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.paystack_claim_initialization(text)', 'EXECUTE')
    or has_function_privilege('anon', 'public.paystack_save_authorization(text,text)', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.paystack_save_authorization(text,text)', 'EXECUTE')
    or has_function_privilege('anon', 'public.paystack_reset_initialization(text)', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.paystack_reset_initialization(text)', 'EXECUTE')
    or has_function_privilege('anon', 'public.paystack_begin_refund(text)', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.paystack_begin_refund(text)', 'EXECUTE')
    or has_function_privilege('anon', 'public.paystack_record_refund(text,text,text,bigint)', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.paystack_record_refund(text,text,text,bigint)', 'EXECUTE')
    or has_function_privilege('anon', 'public.store_resolve_order_stock_review(uuid)', 'EXECUTE')
    or has_function_privilege('anon', 'public.store_record_order_return_inspection(uuid,boolean,text)', 'EXECUTE')
  then
    raise exception 'Payment functions must not be executable by anon or authenticated.';
  end if;

  if not has_function_privilege('service_role', 'public.paystack_mark_order_paid(text,bigint,text)', 'EXECUTE')
    or not has_function_privilege('service_role', 'public.paystack_process_payment_event(text,text,text,bigint,text,text)', 'EXECUTE')
    or not has_function_privilege('service_role', 'public.paystack_create_pending_order(uuid,text,text,text,text,uuid,text,jsonb,integer,uuid)', 'EXECUTE')
    or not has_function_privilege('service_role', 'public.paystack_mark_order_failed(text)', 'EXECUTE')
    or not has_function_privilege('service_role', 'public.paystack_release_expired_reservations()', 'EXECUTE')
    or not has_function_privilege('service_role', 'public.paystack_claim_initialization(text)', 'EXECUTE')
    or not has_function_privilege('service_role', 'public.paystack_save_authorization(text,text)', 'EXECUTE')
    or not has_function_privilege('service_role', 'public.paystack_reset_initialization(text)', 'EXECUTE')
    or not has_function_privilege('service_role', 'public.paystack_begin_refund(text)', 'EXECUTE')
    or not has_function_privilege('service_role', 'public.paystack_record_refund(text,text,text,bigint)', 'EXECUTE')
  then
    raise exception 'service_role must be able to execute the checkout functions.';
  end if;

  if not has_function_privilege('authenticated', 'public.store_resolve_order_stock_review(uuid)', 'EXECUTE')
    or not has_function_privilege('authenticated', 'public.store_record_order_return_inspection(uuid,boolean,text)', 'EXECUTE')
  then
    raise exception 'Store staff must be able to invoke the guarded stock/return workflows.';
  end if;

  if has_table_privilege('anon', 'public.paystack_webhook_events', 'SELECT,INSERT,UPDATE,DELETE')
    or has_table_privilege('authenticated', 'public.paystack_webhook_events', 'SELECT,INSERT,UPDATE,DELETE')
    or has_table_privilege('service_role', 'public.paystack_webhook_events', 'SELECT,INSERT,UPDATE,DELETE')
  then
    raise exception 'Webhook event table privileges must be revoked; only its security-definer owner accesses it.';
  end if;

  if not (
    select relrowsecurity and relforcerowsecurity
    from pg_class where oid = 'public.paystack_webhook_events'::regclass
  ) then
    raise exception 'paystack_webhook_events must have forced RLS.';
  end if;

  if not (
    select relrowsecurity and relforcerowsecurity
    from pg_class where oid = 'public.order_stock_reviews'::regclass
  ) then
    raise exception 'order_stock_reviews must have forced RLS.';
  end if;
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'order_stock_reviews'
      and cmd = 'ALL'
      and roles = array['authenticated']::name[]
      and qual like '%has_store_role%'
      and with_check like '%has_store_role%'
  ) then
    raise exception 'order_stock_reviews must have a has_store_role()-guarded staff policy.';
  end if;
  if not (
    select relrowsecurity and relforcerowsecurity
    from pg_class where oid = 'public.store_order_returns'::regclass
  ) or has_table_privilege('authenticated', 'public.store_order_returns', 'INSERT,UPDATE,DELETE')
    or has_table_privilege('authenticated', 'public.order_stock_reviews', 'INSERT,UPDATE,DELETE')
  then
    raise exception 'Store return/review rows must be forced-RLS and writable only by guarded functions.';
  end if;

  if has_table_privilege('anon', 'public.orders', 'INSERT,UPDATE,DELETE')
    or has_table_privilege('authenticated', 'public.orders', 'INSERT,UPDATE,DELETE')
    or has_table_privilege('anon', 'public.order_items', 'INSERT,UPDATE,DELETE')
    or has_table_privilege('authenticated', 'public.order_items', 'INSERT,UPDATE,DELETE')
  then
    raise exception 'Browser roles must not write orders or order_items.';
  end if;

  if not exists (
    select 1 from pg_indexes
    where schemaname = 'public'
      and indexname = 'order_stock_reviews_order_id_idx'
  ) then
    raise exception 'Missing order_stock_reviews(order_id) index.';
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.order_items'::regclass
      and conname = 'order_items_variant_id_fkey'
      and confdeltype = 'n'
  ) then
    raise exception 'order_items.variant_id must reference product_variants with ON DELETE SET NULL.';
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'orders'
      and column_name = 'needs_stock_review'
      and is_nullable = 'NO'
      and column_default like '%false%'
  ) then
    raise exception 'orders.needs_stock_review must be NOT NULL DEFAULT false.';
  end if;

  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'orders'
      and column_name in ('stock_review_reason', 'stock_reviewed_at')
  ) then
    raise exception 'Stock review details belong only in order_stock_reviews.';
  end if;

  insert into public.media_items (
    id, title, media_type, category, published, storage_path, usage_scope
  )
  values (
    v_media_id, '0036 checkout fixture', 'image', 'Verification', false,
    'verification/0036-checkout.jpg', 'library'
  );

  insert into public.products (
    id, name, slug, status, active, price_ngn, promo_price_ngn,
    image_urls, category, sku
  )
  values (
    v_product_id, '0036 Checkout Fixture', '0036-checkout-fixture',
    'draft', false, 1500, 1000, '{}', 'Verification', null
  );

  insert into storage.objects (bucket_id, name, metadata)
  values (
    'efcc-media',
    'verification/0036-checkout.jpg',
    '{"mimetype":"image/jpeg","size":10}'::jsonb
  );

  insert into public.product_variants (
    id, product_id, size, colour, sku, stock_quantity,
    reserved_quantity, active, display_order
  )
  values
    (v_variant_paid, v_product_id, 'M', 'Red', '0036-PAID', 1, 0, true, 0),
    (v_variant_short, v_product_id, 'L', 'Red', '0036-SHORT', 1, 0, true, 1),
    (v_variant_failed, v_product_id, 'S', 'Red', '0036-FAILED', 1, 0, true, 2);

  insert into public.store_product_images (
    product_id, media_id, display_order, is_primary, alt_text
  )
  values (v_product_id, v_media_id, 0, true, 'Checkout fixture');

  insert into public.store_shipping_methods (
    id, name, fee_minor_by_currency, enabled, supported_country_codes
  )
  values (
    v_shipping_id, '0036 verification delivery',
    '{"NGN":25000}'::jsonb, true, array['NG']
  );

  begin
    perform public.paystack_create_pending_order(
      v_customer_id,
      '0036 Verification Customer',
      '0036-customer@example.invalid',
      null,
      'Verification address',
      v_shipping_id,
      'NG',
      jsonb_build_array(jsonb_build_object('variant_id', v_variant_paid, 'quantity', 1)),
      15,
      '36000000-0000-4000-8000-000000000016'
    );
    raise exception 'TEST_EXPECTED_UNPUBLISHED_PRODUCT_REJECTION';
  exception when sqlstate '22023' then
    if sqlerrm = 'TEST_EXPECTED_UNPUBLISHED_PRODUCT_REJECTION' then
      raise;
    end if;
  end;

  update public.products
  set status = 'published', active = true
  where id = v_product_id;

  v_created := public.paystack_create_pending_order(
    v_customer_id,
    '0036 Verification Customer',
    '0036-customer@example.invalid',
    null,
    'Verification address',
    v_shipping_id,
    'NG',
    jsonb_build_array(jsonb_build_object(
      'variant_id', v_variant_paid,
      'quantity', 1,
      'price_ngn', 1,
      'price_kobo', 1
    )),
    15,
    '36000000-0000-4000-8000-000000000011'
  );
  v_order_id := (v_created ->> 'order_id')::uuid;
  v_reference := v_created ->> 'payment_reference';

  if v_created ->> 'outcome' <> 'created'
    or v_created ->> 'currency' <> 'NGN'
    or (v_created ->> 'amount_kobo')::bigint <> 125000
    or length(v_reference) < 48
    or not exists (
      select 1
      from public.orders
      where id = (v_created ->> 'order_id')::uuid
        and total_ngn = 1250
        and amount_kobo = total_ngn::bigint * 100
        and delivery_fee_kobo = 25000
        and payment_provider = 'paystack'
        and currency = 'NGN'
        and status = 'pending'
        and payment_status = 'pending'
    )
  then
    raise exception 'Order creation did not calculate promo price and delivery fee correctly.';
  end if;

  v_claim := public.paystack_claim_initialization(v_reference);
  if v_claim ->> 'outcome' <> 'claimed'
    or (public.paystack_claim_initialization(v_reference) ->> 'outcome') <> 'in_progress'
  then
    raise exception 'Duplicate Paystack initialization was not serialized.';
  end if;
  v_authorization := public.paystack_save_authorization(
    v_reference,
    'https://checkout.paystack.com/verification-fixture'
  );
  if v_authorization ->> 'outcome' <> 'ready'
    or (public.paystack_claim_initialization(v_reference) ->> 'outcome') <> 'ready'
  then
    raise exception 'The Paystack authorization URL was not saved idempotently.';
  end if;

  begin
    perform public.store_transition_order_status(v_order_id, 'cancelled');
    raise exception 'TEST_EXPECTED_PENDING_CANCELLATION_BLOCK';
  exception when others then
    if sqlerrm = 'TEST_EXPECTED_PENDING_CANCELLATION_BLOCK'
      or sqlerrm <> 'A pending Paystack payment cannot be manually cancelled'
    then
      raise;
    end if;
  end;

  begin
    perform public.paystack_create_pending_order(
      v_customer_id,
      '0036 Verification Customer',
      '0036-customer@example.invalid',
      null,
      'Verification address',
      v_shipping_id,
      'NG',
      jsonb_build_array(jsonb_build_object('variant_id', v_variant_paid, 'quantity', 1)),
      15,
      '36000000-0000-4000-8000-000000000014'
    );
    raise exception 'TEST_EXPECTED_OUT_OF_STOCK';
  exception when sqlstate '22023' then
    if sqlerrm = 'TEST_EXPECTED_OUT_OF_STOCK' then
      raise;
    end if;
  end;

  v_existing := public.paystack_create_pending_order(
    v_customer_id,
    '0036 Verification Customer',
    '0036-customer@example.invalid',
    null,
    'Verification address',
    v_shipping_id,
    'NG',
    jsonb_build_array(jsonb_build_object('variant_id', v_variant_paid, 'quantity', 1)),
    15,
    '36000000-0000-4000-8000-000000000011'
  );
  if v_existing ->> 'outcome' <> 'existing'
    or v_existing ->> 'order_id' <> v_order_id::text
  then
    raise exception 'Repeated order creation did not return the original order.';
  end if;

  v_paid := public.paystack_process_payment_event(
    'charge.success:0036-paid',
    'charge.success',
    v_reference,
    125000,
    'NGN',
    repeat('a', 64)
  );
  if v_paid ->> 'outcome' <> 'paid' then
    raise exception 'The reserved last-unit order was not paid successfully.';
  end if;

  v_duplicate := public.paystack_process_payment_event(
    'charge.success:0036-paid',
    'charge.success',
    v_reference,
    125000,
    'NGN',
    repeat('a', 64)
  );
  if v_duplicate ->> 'outcome' <> 'duplicate' then
    raise exception 'Repeated verified payment event was not deduplicated.';
  end if;

  begin
    perform public.paystack_process_payment_event(
      'charge.success:0036-paid',
      'charge.success',
      v_reference,
      125000,
      'NGN',
      repeat('b', 64)
    );
    raise exception 'TEST_EXPECTED_EVENT_PAYLOAD_CONFLICT';
  exception when sqlstate '22000' then
    if sqlerrm = 'TEST_EXPECTED_EVENT_PAYLOAD_CONFLICT' then
      raise;
    end if;
  end;

  if not exists (
    select 1 from public.product_variants
    where id = v_variant_paid and stock_quantity = 0 and reserved_quantity = 0
  ) then
    raise exception 'Last-unit payment did not consume stock and reservation exactly once.';
  end if;

  if not exists (
    select 1 from public.store_inventory_movements
    where order_id = v_order_id and variant_id = v_variant_paid
      and delta = -1 and reservation_delta = -1 and reason = 'sale'
  ) then
    raise exception 'Successful checkout did not record a sale movement.';
  end if;

  if (public.paystack_process_payment_event(
        'charge.success:0036-amount',
        'charge.success',
        v_reference,
        124999,
        'NGN',
        repeat('b', 64)
      ) ->> 'outcome') <> 'rejected_amount'
  then
    raise exception 'Amount mismatch must return rejected_amount without raising.';
  end if;

  if (public.paystack_process_payment_event(
        'charge.success:0036-negative-amount',
        'charge.success',
        v_reference,
        -1,
        'NGN',
        repeat('9', 64)
      ) ->> 'outcome') <> 'rejected_amount'
  then
    raise exception 'Negative mismatched amounts must be recorded as rejected_amount.';
  end if;

  v_rejected_currency := public.paystack_process_payment_event(
    'charge.success:0036-currency',
    'charge.success',
    v_reference,
    125000,
    'USD',
    repeat('f', 64)
  );
  if v_rejected_currency ->> 'outcome' <> 'rejected_currency' then
    raise exception 'Currency mismatch must return rejected_currency without raising.';
  end if;

  if (public.paystack_process_payment_event(
        'charge.success:0036-unknown',
        'charge.success',
        'unknown-0036-reference',
        100,
        'NGN',
        repeat('c', 64)
      ) ->> 'outcome') <> 'unknown_reference'
  then
    raise exception 'Unknown references must return unknown_reference without raising.';
  end if;

  v_ignored := public.paystack_process_payment_event(
    'charge.failed:0036-ignored',
    'charge.failed',
    null,
    null,
    'NGN',
    repeat('d', 64)
  );
  v_duplicate := public.paystack_process_payment_event(
    'charge.failed:0036-ignored',
    'charge.failed',
    null,
    null,
    'NGN',
    repeat('d', 64)
  );
  if v_ignored ->> 'outcome' <> 'unknown_reference'
    or v_duplicate ->> 'outcome' <> 'duplicate'
  then
    raise exception 'Webhook ignored-event and deduplication outcomes are incorrect.';
  end if;

  v_created := public.paystack_create_pending_order(
    v_customer_id,
    '0036 Verification Customer',
    '0036-customer@example.invalid',
    null,
    'Verification address',
    v_shipping_id,
    'NG',
    jsonb_build_array(jsonb_build_object('variant_id', v_variant_short, 'quantity', 1)),
    15,
    '36000000-0000-4000-8000-000000000012'
  );
  v_order_id := (v_created ->> 'order_id')::uuid;
  v_reference := v_created ->> 'payment_reference';

  update public.orders
  set reserved_until = now() - interval '1 minute'
  where id = v_order_id;
  if not exists (
    select 1
    from public.orders
    where id <> v_order_id
      and payment_status = 'pending'
      and reservation_status = 'reserved'
      and reserved_until <= now()
      and status = 'pending'
  ) then
    v_released := public.paystack_release_expired_reservations();
    if v_released < 1 then
      raise exception 'Expired reservation release did not process the fixture.';
    end if;
  else
    update public.product_variants
    set reserved_quantity = reserved_quantity - 1
    where id = v_variant_short
      and reserved_quantity = 1;
    insert into public.store_inventory_movements (
      variant_id, delta, reservation_delta, reason, order_id
    )
    values (v_variant_short, 0, -1, 'reservation_expired', v_order_id);
    update public.orders
    set
      status = 'cancelled',
      payment_status = 'expired',
      reservation_status = 'expired'
    where id = v_order_id;
    insert into public.store_order_status_history (
      order_id, from_status, to_status, actor
    )
    values (v_order_id, 'pending', 'cancelled', null);
  end if;
  update public.product_variants
  set stock_quantity = 0
  where id = v_variant_short;

  v_short := public.paystack_process_payment_event(
    'charge.success:0036-late-short',
    'charge.success',
    v_reference,
    (v_created ->> 'amount_kobo')::bigint,
    'NGN',
    repeat('e', 64)
  );
  if v_short ->> 'outcome' <> 'paid_needs_review' then
    raise exception 'Late payment stock shortfall must be paid and flagged for review.';
  end if;
  if not exists (
    select 1
    from public.orders o
    join public.order_stock_reviews r on r.order_id = o.id
    where o.id = v_order_id
      and o.payment_status = 'paid'
      and o.status = 'processing'
      and o.needs_stock_review = true
      and o.reservation_status = 'expired'
  ) then
    raise exception 'Late payment shortfall did not retain the paid/review state.';
  end if;
  if not exists (
    select 1
    from public.store_inventory_movements m
    where m.order_id = v_order_id and m.reason = 'reservation_expired'
      and m.reservation_delta = -1
  ) then
    raise exception 'Expired reservation release was not recorded.';
  end if;
  v_stock_review := public.store_resolve_order_stock_review(v_order_id);
  if v_stock_review ->> 'outcome' <> 'insufficient_stock'
    or not exists (
      select 1 from public.product_variants
      where id = v_variant_short and stock_quantity = 0
    )
  then
    raise exception 'An insufficient stock review must not partially fulfill the order.';
  end if;

  update public.product_variants
  set stock_quantity = 1
  where id = v_variant_short;
  v_stock_review := public.store_resolve_order_stock_review(v_order_id);
  if v_stock_review ->> 'outcome' <> 'fulfilled'
    or not exists (
      select 1 from public.orders
      where id = v_order_id
        and needs_stock_review = false
        and reservation_status = 'consumed'
    )
    or not exists (
      select 1 from public.product_variants
      where id = v_variant_short and stock_quantity = 0
    )
  then
    raise exception 'Stock review did not atomically fulfill and clear the paid order.';
  end if;
  if (public.store_resolve_order_stock_review(v_order_id) ->> 'outcome')
    <> 'review_not_required'
  then
    raise exception 'Resolved stock review was not idempotent.';
  end if;
  perform public.store_transition_order_status(v_order_id, 'shipped');

  v_created := public.paystack_create_pending_order(
    v_customer_id,
    '0036 Verification Customer',
    '0036-customer@example.invalid',
    null,
    'Verification address',
    v_shipping_id,
    'NG',
    jsonb_build_array(jsonb_build_object('variant_id', v_variant_failed, 'quantity', 1)),
    15,
    '36000000-0000-4000-8000-000000000013'
  );
  v_order_id := (v_created ->> 'order_id')::uuid;
  v_reference := v_created ->> 'payment_reference';
  v_failed := public.paystack_process_payment_event(
    'charge.failed:0036-failed',
    'charge.failed',
    v_reference,
    (v_created ->> 'amount_kobo')::bigint,
    'NGN',
    repeat('1', 64)
  );
  if v_failed ->> 'outcome' <> 'failed'
    or not exists (
      select 1 from public.orders
      where id = v_order_id
        and status = 'cancelled'
        and payment_status = 'failed'
        and reservation_status = 'expired'
    )
    or not exists (
      select 1 from public.product_variants
      where id = v_variant_failed and reserved_quantity = 0
    )
  then
    raise exception 'Verified failed payment did not cancel and release its reservation.';
  end if;

  v_unknown := public.paystack_mark_order_paid(
    'unknown-0036-reference', 100, 'NGN'
  );
  if v_unknown ->> 'outcome' <> 'unknown_reference' then
    raise exception 'Unknown payment reference outcome is incorrect.';
  end if;

  v_rejected_amount := public.paystack_mark_order_paid(
    v_reference, 100, 'NGN'
  );
  if v_rejected_amount ->> 'outcome' <> 'rejected_status' then
    raise exception 'Failed orders must not be reopened by a later success call.';
  end if;

  if (public.paystack_mark_order_paid(v_reference, 125000, 'NGN') ->> 'outcome')
    <> 'rejected_status'
  then
    raise exception 'Failed orders must not be reopened by a later payment.';
  end if;

  v_created := public.paystack_create_pending_order(
    v_customer_id,
    '0036 Verification Customer',
    '0036-customer@example.invalid',
    null,
    'Verification address',
    v_shipping_id,
    'NG',
    jsonb_build_array(jsonb_build_object('variant_id', v_variant_failed, 'quantity', 1)),
    15,
    '36000000-0000-4000-8000-000000000015'
  );
  v_order_id := (v_created ->> 'order_id')::uuid;
  v_reference := v_created ->> 'payment_reference';
  if (public.paystack_process_payment_event(
        'charge.success:0036-refund',
        'charge.success',
        v_reference,
        (v_created ->> 'amount_kobo')::bigint,
        'NGN',
        repeat('2', 64)
      ) ->> 'outcome') <> 'paid'
  then
    raise exception 'Refund fixture payment did not settle.';
  end if;

  perform public.store_transition_order_status(v_order_id, 'processing');
  perform public.store_transition_order_status(v_order_id, 'shipped');

  v_refund := public.paystack_begin_refund(v_reference);
  if v_refund ->> 'outcome' <> 'requested' then
    raise exception 'Refund initiation did not return requested.';
  end if;
  v_refund := public.paystack_record_refund(
    v_reference,
    '0036-provider-refund',
    'processing',
    (v_created ->> 'amount_kobo')::bigint
  );
  if v_refund ->> 'outcome' <> 'refund_in_progress' then
    raise exception 'Provider refund processing state was not recorded.';
  end if;
  v_refund := public.paystack_process_payment_event(
    'refund.processed:0036-refund',
    'refund.processed',
    v_reference,
    (v_created ->> 'amount_kobo')::bigint,
    'NGN',
    repeat('3', 64)
  );
  if v_refund ->> 'outcome' <> 'refunded'
    or not exists (
      select 1 from public.orders
      where id = v_order_id
        and status = 'refunded'
        and payment_status = 'refunded'
        and refund_status = 'confirmed'
    )
    or not exists (
      select 1 from public.product_variants
      where id = v_variant_failed and stock_quantity = 0
    )
  then
    raise exception 'Provider-confirmed refund changed status or inventory incorrectly.';
  end if;

  v_return := public.store_record_order_return_inspection(
    v_order_id,
    true,
    'Disposable integration fixture returned and inspected.'
  );
  if v_return ->> 'outcome' <> 'return_accepted_restocked'
    or not exists (
      select 1 from public.product_variants
      where id = v_variant_failed and stock_quantity = 1
    )
  then
    raise exception 'Accepted, inspected return did not restock inventory.';
  end if;
  if (public.store_record_order_return_inspection(
        v_order_id,
        true,
        'Duplicate return fixture.'
      ) ->> 'outcome') <> 'return_already_recorded'
  then
    raise exception 'Duplicate return inspection restocked inventory again.';
  end if;

  v_created := public.paystack_create_pending_order(
    v_customer_id,
    '0036 Verification Customer',
    '0036-customer@example.invalid',
    null,
    'Verification address',
    v_shipping_id,
    'NG',
    jsonb_build_array(jsonb_build_object('variant_id', v_variant_failed, 'quantity', 1)),
    15,
    '36000000-0000-4000-8000-000000000016'
  );
  v_rejected_return_order_id := (v_created ->> 'order_id')::uuid;
  v_reference := v_created ->> 'payment_reference';
  if (public.paystack_process_payment_event(
        'charge.success:0036-rejected-return',
        'charge.success',
        v_reference,
        (v_created ->> 'amount_kobo')::bigint,
        'NGN',
        repeat('4', 64)
      ) ->> 'outcome') <> 'paid'
  then
    raise exception 'Rejected-return fixture payment did not settle.';
  end if;
  perform public.store_transition_order_status(v_rejected_return_order_id, 'processing');
  perform public.store_transition_order_status(v_rejected_return_order_id, 'shipped');
  v_refund := public.paystack_begin_refund(v_reference);
  if v_refund ->> 'outcome' <> 'requested' then
    raise exception 'Rejected-return refund initiation did not return requested.';
  end if;
  perform public.paystack_record_refund(
    v_reference,
    '0036-provider-rejected-return-refund',
    'processing',
    (v_created ->> 'amount_kobo')::bigint
  );
  v_refund := public.paystack_process_payment_event(
    'refund.processed:0036-rejected-return',
    'refund.processed',
    v_reference,
    (v_created ->> 'amount_kobo')::bigint,
    'NGN',
    repeat('5', 64)
  );
  if v_refund ->> 'outcome' <> 'refunded' then
    raise exception 'Rejected-return fixture refund was not provider-confirmed.';
  end if;

  select stock_quantity
  into v_stock_before_rejected_return
  from public.product_variants
  where id = v_variant_failed;
  v_rejected_return := public.store_record_order_return_inspection(
    v_rejected_return_order_id,
    false,
    'Physical item was damaged and is not saleable.'
  );
  if v_rejected_return ->> 'outcome' <> 'return_rejected'
    or not exists (
      select 1
      from public.product_variants
      where id = v_variant_failed
        and stock_quantity = v_stock_before_rejected_return
    )
    or not exists (
      select 1
      from public.store_order_returns
      where order_id = v_rejected_return_order_id
        and inspection_status = 'rejected'
        and restocked_at is null
        and restocked_by is null
    )
  then
    raise exception 'A damaged or unsuitable return restored saleable stock.';
  end if;

  perform set_config('efcc.store_test_order_id', v_order_id::text, true);

  if not exists (
    select 1 from public.paystack_webhook_events
    where dedupe_key = 'charge.success:0036-amount'
      and outcome = 'rejected_amount'
      and processed_at is not null
  ) or not exists (
    select 1 from public.paystack_webhook_events
    where dedupe_key = 'charge.failed:0036-failed'
      and outcome = 'failed'
      and processed_at is not null
  ) then
    raise exception 'Webhook outcomes were not persisted as processed.';
  end if;
end;
$verification$;

set local role authenticated;
select set_config(
  'request.jwt.claim.sub',
  current_setting('efcc.store_test_customer_id'),
  true
);
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', current_setting('efcc.store_test_customer_id'),
    'role', 'authenticated'
  )::text,
  true
);
do $customer_ownership$
begin
  if not exists (
    select 1
    from public.orders
    where id = current_setting('efcc.store_test_order_id')::uuid
      and customer_id = current_setting('efcc.store_test_customer_id')::uuid
  ) then
    raise exception 'A customer could not read their own order.';
  end if;
  if not exists (
    select 1
    from public.order_items oi
    where oi.order_id = current_setting('efcc.store_test_order_id')::uuid
  ) then
    raise exception 'A customer could not read their own order items.';
  end if;
end;
$customer_ownership$;

select set_config(
  'request.jwt.claim.sub',
  current_setting('efcc.store_test_other_customer_id'),
  true
);
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', current_setting('efcc.store_test_other_customer_id'),
    'role', 'authenticated'
  )::text,
  true
);
do $customer_isolation$
begin
  if exists (
    select 1
    from public.orders
    where id = current_setting('efcc.store_test_order_id')::uuid
  ) or exists (
    select 1
    from public.order_items oi
    where oi.order_id = current_setting('efcc.store_test_order_id')::uuid
  ) then
    raise exception 'A customer read another customer''s order data.';
  end if;
end;
$customer_isolation$;
reset role;

rollback;
