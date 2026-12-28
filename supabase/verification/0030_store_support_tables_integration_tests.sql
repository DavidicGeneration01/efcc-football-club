-- Rollback-only transition tests. Run after 0036; requires an existing
-- shop_manager/admin user in public.user_roles and creates temporary fixtures.
begin;

do $setup$
declare
  v_staff_id uuid;
begin
  if exists (
    select 1
    from public.orders
    where id in (
      'd3000000-0000-4000-8000-000000000001',
      'd3000000-0000-4000-8000-000000000002',
      'd3000000-0000-4000-8000-000000000003',
      'd3000000-0000-4000-8000-000000000004'
    )
  ) then
    raise exception 'A fixed 0030 integration-test order ID is already in use.';
  end if;

  select user_id
  into v_staff_id
  from public.user_roles
  where role in ('super_admin', 'admin', 'shop_manager')
  order by user_id
  limit 1;

  if v_staff_id is null then
    raise exception 'Transition integration tests require an existing store-role user.';
  end if;

  perform set_config('efcc.store_transition_test_user', v_staff_id::text, true);

  insert into public.orders (
    id, customer_name, customer_email, delivery_address, total_ngn,
    status, payment_status, needs_stock_review
  )
  values
    (
      'd3000000-0000-4000-8000-000000000001',
      '0030 pending-payment fixture', '0030-pending@example.invalid',
      'Test address', 100, 'pending', 'pending'
    ),
    (
      'd3000000-0000-4000-8000-000000000002',
      '0030 legacy-cancel fixture', '0030-legacy@example.invalid',
      'Test address', 100, 'pending', null
    ),
    (
      'd3000000-0000-4000-8000-000000000003',
      '0030 delivery fixture', '0030-delivery@example.invalid',
      'Test address', 100, 'paid', 'paid', false
    ),
    (
      'd3000000-0000-4000-8000-000000000004',
      '0030 stock-review fixture', '0030-stock-review@example.invalid',
      'Test address', 100, 'processing', 'paid', true
    );
end;
$setup$;

set local role authenticated;
select set_config(
  'request.jwt.claim.sub',
  current_setting('efcc.store_transition_test_user'),
  true
);
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', current_setting('efcc.store_transition_test_user'),
    'role', 'authenticated'
  )::text,
  true
);

do $pending_payment_cannot_cancel$
begin
  begin
    perform public.store_transition_order_status(
      'd3000000-0000-4000-8000-000000000001',
      'cancelled'
    );
    raise exception 'TEST FAILURE: pending Paystack order was cancelled';
  exception when others then
    if sqlerrm = 'TEST FAILURE: pending Paystack order was cancelled'
      or sqlerrm <> 'A pending Paystack payment cannot be manually cancelled'
    then
      raise;
    end if;
  end;
end;
$pending_payment_cannot_cancel$;

do $manual_refund_is_blocked$
begin
  begin
    perform public.store_transition_order_status(
      'd3000000-0000-4000-8000-000000000003',
      'refunded'
    );
    raise exception 'TEST FAILURE: manual refund transition was allowed';
  exception when others then
    if sqlerrm = 'TEST FAILURE: manual refund transition was allowed'
      or sqlerrm <> 'Refund status must be set only after provider refund confirmation'
    then
      raise;
    end if;
  end;
end;
$manual_refund_is_blocked$;

do $stock_review_blocks_shipment$
begin
  begin
    perform public.store_transition_order_status(
      'd3000000-0000-4000-8000-000000000004',
      'shipped'
    );
    raise exception 'TEST FAILURE: unresolved stock review was shipped';
  exception when others then
    if sqlerrm = 'TEST FAILURE: unresolved stock review was shipped'
      or sqlerrm <> 'Stock review must be resolved before shipment'
    then
      raise;
    end if;
  end;
end;
$stock_review_blocks_shipment$;

select (public.store_transition_order_status(
  'd3000000-0000-4000-8000-000000000002',
  'cancelled'
)).status as legacy_pending_cancelled_status;

select (public.store_transition_order_status(
  'd3000000-0000-4000-8000-000000000003',
  'processing'
)).status as paid_to_processing_status;

select (public.store_transition_order_status(
  'd3000000-0000-4000-8000-000000000003',
  'shipped'
)).status as processing_to_shipped_status;

select (public.store_transition_order_status(
  'd3000000-0000-4000-8000-000000000003',
  'completed'
)).status as shipped_to_completed_status;

do $assertions$
begin
  if not exists (
    select 1
    from public.orders
    where id = 'd3000000-0000-4000-8000-000000000001'
      and status = 'pending'
      and payment_status = 'pending'
  ) then
    raise exception 'Pending Paystack order state changed after rejected cancellation.';
  end if;

  if not exists (
    select 1
    from public.orders
    where id = 'd3000000-0000-4000-8000-000000000002'
      and status = 'cancelled'
      and payment_status is null
  ) then
    raise exception 'Legacy pending cancellation did not preserve its NULL payment state.';
  end if;

  if not exists (
    select 1
    from public.orders
    where id = 'd3000000-0000-4000-8000-000000000003'
      and status = 'completed'
      and payment_status = 'paid'
  ) then
    raise exception 'Delivery completion changed payment state or failed to complete.';
  end if;

  if not exists (
    select 1
    from public.orders
    where id = 'd3000000-0000-4000-8000-000000000004'
      and status = 'processing'
      and payment_status = 'paid'
      and needs_stock_review = true
  ) then
    raise exception 'A stock-review order changed state after its shipment was rejected.';
  end if;

  if (
    select count(*)
    from public.store_order_status_history
    where order_id = 'd3000000-0000-4000-8000-000000000003'
      and to_status in ('processing', 'shipped', 'completed')
  ) <> 3 then
    raise exception 'Delivery transition audit history is incomplete.';
  end if;
end;
$assertions$;

reset role;
rollback;
