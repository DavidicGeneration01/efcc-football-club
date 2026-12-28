begin;

-- Additive Paystack checkout support. Existing orders and order items remain
-- valid; new checkout writes are restricted to service-role functions.

alter table public.orders
  add column if not exists payment_provider text,
  add column if not exists payment_status text,
  add column if not exists paid_at timestamptz,
  add column if not exists amount_kobo bigint,
  add column if not exists currency text,
  add column if not exists delivery_fee_kobo bigint,
  add column if not exists reserved_until timestamptz,
  add column if not exists reservation_status text,
  add column if not exists needs_stock_review boolean not null default false,
  add column if not exists idempotency_key uuid,
  add column if not exists updated_at timestamptz,
  add column if not exists payment_reference text,
  add column if not exists paystack_initialization_status text,
  add column if not exists paystack_initialization_lease_until timestamptz,
  add column if not exists paystack_authorization_url text,
  add column if not exists refund_status text,
  add column if not exists refund_reference text,
  add column if not exists refund_requested_at timestamptz,
  add column if not exists refund_confirmed_at timestamptz;

alter table public.order_items
  add column if not exists variant_id uuid,
  add column if not exists size text,
  add column if not exists colour text,
  add column if not exists sku text;

do $guard$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.order_items'::regclass
      and conname = 'order_items_variant_id_fkey'
  ) then
    alter table public.order_items
      add constraint order_items_variant_id_fkey
      foreign key (variant_id)
      references public.product_variants(id)
      on delete set null;
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.orders'::regclass
      and conname = 'orders_paystack_payment_status_check'
  ) then
    alter table public.orders
      add constraint orders_paystack_payment_status_check
      check (
        payment_status is null
        or payment_status in ('pending', 'paid', 'failed', 'refunded', 'expired')
      );
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.orders'::regclass
      and conname = 'orders_paystack_provider_check'
  ) then
    alter table public.orders
      add constraint orders_paystack_provider_check
      check (payment_provider is null or payment_provider = 'paystack');
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.orders'::regclass
      and conname = 'orders_paystack_currency_check'
  ) then
    alter table public.orders
      add constraint orders_paystack_currency_check
      check (currency is null or currency = 'NGN');
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.orders'::regclass
      and conname = 'orders_paystack_reservation_status_check'
  ) then
    alter table public.orders
      add constraint orders_paystack_reservation_status_check
      check (
        reservation_status is null
        or reservation_status in ('reserved', 'consumed', 'expired')
      );
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.orders'::regclass
      and conname = 'orders_paystack_amount_kobo_check'
  ) then
    alter table public.orders
      add constraint orders_paystack_amount_kobo_check
      check (amount_kobo is null or amount_kobo >= 0);
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.orders'::regclass
      and conname = 'orders_paystack_amount_matches_total_check'
  ) then
    alter table public.orders
      add constraint orders_paystack_amount_matches_total_check
      check (
        amount_kobo is null
        or amount_kobo = total_ngn::bigint * 100
      );
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.orders'::regclass
      and conname = 'orders_paystack_delivery_fee_check'
  ) then
    alter table public.orders
      add constraint orders_paystack_delivery_fee_check
      check (
        delivery_fee_kobo is null
        or (delivery_fee_kobo >= 0 and delivery_fee_kobo % 100 = 0)
      );
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.orders'::regclass
      and conname = 'orders_paystack_initialization_status_check'
  ) then
    alter table public.orders
      add constraint orders_paystack_initialization_status_check
      check (
        paystack_initialization_status is null
        or paystack_initialization_status in (
          'not_started', 'initializing', 'ready'
        )
      );
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.orders'::regclass
      and conname = 'orders_paystack_refund_status_check'
  ) then
    alter table public.orders
      add constraint orders_paystack_refund_status_check
      check (
        refund_status is null
        or refund_status in ('requested', 'processing', 'confirmed', 'failed')
      );
  end if;
end;
$guard$;

do $guard$
begin
  if not exists (
    select 1
    from pg_index i
    where i.indrelid = 'public.orders'::regclass
      and i.indisunique
      and i.indnkeyatts = 1
      and i.indkey[0] = (
        select a.attnum
        from pg_attribute a
        where a.attrelid = 'public.orders'::regclass
          and a.attname = 'payment_reference'
          and not a.attisdropped
      )
  ) then
    create unique index orders_payment_reference_uidx
      on public.orders (payment_reference)
      where payment_reference is not null;
  end if;
end;
$guard$;

create unique index if not exists orders_customer_idempotency_uidx
  on public.orders (customer_id, idempotency_key)
  where customer_id is not null and idempotency_key is not null;

create unique index if not exists orders_refund_reference_uidx
  on public.orders (refund_reference)
  where refund_reference is not null;

create index if not exists order_items_variant_id_idx
  on public.order_items (variant_id)
  where variant_id is not null;

alter table public.store_inventory_movements
  add column if not exists reservation_delta integer not null default 0;

create table if not exists public.order_stock_reviews (
  order_id uuid primary key references public.orders(id) on delete cascade,
  reason text not null,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null
);

create index if not exists order_stock_reviews_order_id_idx
  on public.order_stock_reviews (order_id);

create table if not exists public.store_order_returns (
  order_id uuid primary key references public.orders(id) on delete cascade,
  inspection_status text not null
    check (inspection_status in ('accepted', 'rejected')),
  notes text not null,
  received_at timestamptz not null default now(),
  inspected_at timestamptz not null default now(),
  inspected_by uuid references auth.users(id) on delete set null,
  restocked_at timestamptz,
  restocked_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.store_order_returns enable row level security;
alter table public.store_order_returns force row level security;

drop policy if exists "Store staff read order returns"
  on public.store_order_returns;
create policy "Store staff read order returns"
on public.store_order_returns
for select
to authenticated
using (public.has_store_role());

revoke all on public.store_order_returns
  from public, anon, authenticated, service_role;
grant select on public.store_order_returns to authenticated;

alter table public.order_stock_reviews enable row level security;
alter table public.order_stock_reviews force row level security;

drop policy if exists "Store staff manage order stock reviews"
  on public.order_stock_reviews;
create policy "Store staff manage order stock reviews"
on public.order_stock_reviews
for all
to authenticated
using (public.has_store_role())
with check (public.has_store_role());

revoke all on public.order_stock_reviews from public, anon, authenticated, service_role;
grant select on public.order_stock_reviews to authenticated;

create table if not exists public.paystack_webhook_events (
  dedupe_key text primary key,
  event_type text not null,
  reference text,
  amount_kobo bigint,
  currency text,
  payload_hash text not null,
  outcome text,
  processed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint paystack_webhook_events_payload_hash_check
    check (payload_hash ~ '^[0-9a-f]{64}$')
);

alter table public.paystack_webhook_events enable row level security;
alter table public.paystack_webhook_events force row level security;
revoke all on public.paystack_webhook_events
  from public, anon, authenticated, service_role;

revoke insert, update, delete on public.orders, public.order_items
  from public, anon, authenticated;

create or replace function public.paystack_create_pending_order(
  p_customer_id uuid,
  p_customer_name text,
  p_customer_email text,
  p_customer_phone text,
  p_delivery_address text,
  p_shipping_method_id uuid,
  p_country_code text,
  p_lines jsonb,
  p_reservation_minutes integer,
  p_idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order_id uuid := pg_catalog.gen_random_uuid();
  v_payment_reference text;
  v_existing public.orders;
  v_shipping public.store_shipping_methods;
  v_fee_text text;
  v_fee_kobo bigint;
  v_total_kobo bigint := 0;
  v_total_ngn bigint;
  v_items jsonb := '[]'::jsonb;
  v_line jsonb;
  v_variant record;
  v_price_kobo bigint;
  v_quantity integer;
  v_line_count integer;
  v_item jsonb;
  v_attempt integer := 0;
begin
  if p_customer_id is null
    or p_idempotency_key is null
    or nullif(btrim(p_customer_name), '') is null
    or nullif(btrim(p_customer_email), '') is null
    or nullif(btrim(p_delivery_address), '') is null
    or p_lines is null
    or jsonb_typeof(p_lines) <> 'array'
    or p_reservation_minutes is null
    or p_reservation_minutes not between 5 and 60
    or p_country_code is null
    or p_country_code !~ '^[A-Z]{2}$'
  then
    raise exception using errcode = '22023', message = 'Invalid checkout details.';
  end if;

  if jsonb_array_length(p_lines) not between 1 and 20 then
    raise exception using errcode = '22023', message = 'An order must contain 1 to 20 lines.';
  end if;

  if not exists (
    select 1
    from auth.users u
    where u.id = p_customer_id
      and lower(u.email) = lower(btrim(p_customer_email))
  ) then
    raise exception using errcode = '22023', message = 'Verified customer account not found.';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(p_customer_id::text || ':' || p_idempotency_key::text, 0)
  );

  select *
  into v_existing
  from public.orders
  where customer_id = p_customer_id
    and idempotency_key = p_idempotency_key;

  if found then
    return jsonb_build_object(
      'outcome', 'existing',
      'order_id', v_existing.id,
      'payment_reference', v_existing.payment_reference,
      'amount_kobo', v_existing.amount_kobo
    );
  end if;

  select *
  into v_shipping
  from public.store_shipping_methods
  where id = p_shipping_method_id
    and enabled = true
    and (
      cardinality(supported_country_codes) = 0
      or p_country_code = any(supported_country_codes)
    )
  for share;

  if not found then
    raise exception using errcode = '22023', message = 'Shipping method is unavailable.';
  end if;

  v_fee_text := v_shipping.fee_minor_by_currency ->> 'NGN';
  if v_fee_text is null or v_fee_text !~ '^[0-9]+$' then
    raise exception using errcode = '22023', message = 'Shipping method has no valid NGN fee.';
  end if;
  v_fee_kobo := v_fee_text::bigint;
  if v_fee_kobo % 100 <> 0 then
    raise exception using errcode = '22023', message = 'NGN delivery fees must be whole-naira amounts.';
  end if;

  for v_line in
    select value
    from jsonb_array_elements(p_lines)
  loop
    if jsonb_typeof(v_line) <> 'object'
      or coalesce(v_line ->> 'variant_id', '') !~
        '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
      or coalesce(v_line ->> 'quantity', '') !~ '^[0-9]{1,2}$'
      or (v_line ->> 'quantity')::integer not between 1 and 10
    then
      raise exception using errcode = '22023', message = 'Invalid item or quantity.';
    end if;
  end loop;

  select count(*) into v_line_count
  from (
    select (value ->> 'variant_id')::uuid
    from jsonb_array_elements(p_lines)
    group by (value ->> 'variant_id')::uuid
  ) unique_lines;

  if v_line_count <> jsonb_array_length(p_lines) then
    raise exception using errcode = '22023', message = 'Each variant may appear only once.';
  end if;

  for v_line in
    select jsonb_build_object(
      'variant_id', line.variant_id,
      'quantity', line.quantity
    )
    from (
      select
        (value ->> 'variant_id')::uuid as variant_id,
        (value ->> 'quantity')::integer as quantity
      from jsonb_array_elements(p_lines)
    ) line
    order by line.variant_id
  loop
    v_quantity := (v_line ->> 'quantity')::integer;

    select
      pv.id,
      pv.product_id,
      pv.size,
      pv.colour,
      pv.sku,
      pv.stock_quantity,
      pv.reserved_quantity,
      pv.active as variant_active,
      p.name as product_name,
      p.status as product_status,
      p.active as product_active,
      p.price_ngn,
      p.promo_price_ngn,
      pv.price_kobo
    into v_variant
    from public.product_variants pv
    join public.products p on p.id = pv.product_id
    where pv.id = (v_line ->> 'variant_id')::uuid
    for update of pv;

    if not found
      or v_variant.variant_active is distinct from true
      or v_variant.product_status is distinct from 'published'
      or v_variant.product_active is distinct from true
    then
      raise exception using errcode = '22023', message = 'A selected item is unavailable.';
    end if;

    if v_variant.stock_quantity - v_variant.reserved_quantity < v_quantity then
      raise exception using errcode = '22023', message = 'A selected item is out of stock.';
    end if;

    v_price_kobo := case
      when v_variant.promo_price_ngn is not null
        then v_variant.promo_price_ngn::bigint * 100
      when v_variant.price_kobo is not null
        then v_variant.price_kobo
      when v_variant.price_ngn is not null
        then v_variant.price_ngn::bigint * 100
      else null
    end;

    if v_price_kobo is null or v_price_kobo <= 0 or v_price_kobo % 100 <> 0 then
      raise exception using errcode = '22023', message = 'A selected item has no valid NGN price.';
    end if;

    update public.product_variants
    set
      reserved_quantity = reserved_quantity + v_quantity,
      updated_at = now()
    where id = v_variant.id
      and stock_quantity - reserved_quantity >= v_quantity;

    if not found then
      raise exception using errcode = '40001', message = 'Inventory changed during checkout; retry.';
    end if;

    v_total_kobo := v_total_kobo + v_price_kobo * v_quantity;
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'variant_id', v_variant.id,
      'product_id', v_variant.product_id,
      'product_name', v_variant.product_name,
      'size', v_variant.size,
      'colour', v_variant.colour,
      'sku', v_variant.sku,
      'quantity', v_quantity,
      'unit_price_ngn', v_price_kobo / 100
    ));
  end loop;

  v_total_kobo := v_total_kobo + v_fee_kobo;
  if v_total_kobo % 100 <> 0 then
    raise exception using errcode = '22023', message = 'The total is not a whole-naira amount.';
  end if;
  v_total_ngn := v_total_kobo / 100;
  if v_total_ngn > 2147483647 then
    raise exception using errcode = '22003', message = 'The order total exceeds the supported limit.';
  end if;

  loop
    v_attempt := v_attempt + 1;
    v_payment_reference := pg_catalog.encode(public.gen_random_bytes(32), 'hex');
    exit when not exists (
      select 1 from public.orders o where o.payment_reference = v_payment_reference
    );
    if v_attempt >= 5 then
      raise exception 'Could not generate a unique payment reference';
    end if;
  end loop;

  insert into public.orders (
    id,
    customer_id,
    customer_name,
    customer_email,
    customer_phone,
    delivery_address,
    total_ngn,
    status,
    payment_reference,
    payment_provider,
    payment_status,
    amount_kobo,
    currency,
    delivery_fee_kobo,
    reserved_until,
    reservation_status,
    needs_stock_review,
    idempotency_key,
    updated_at,
    paystack_initialization_status
  )
  values (
    v_order_id,
    p_customer_id,
    btrim(p_customer_name),
    lower(btrim(p_customer_email)),
    nullif(btrim(p_customer_phone), ''),
    btrim(p_delivery_address),
    v_total_ngn::integer,
    'pending',
    v_payment_reference,
    'paystack',
    'pending',
    v_total_kobo,
    'NGN',
    v_fee_kobo,
    now() + make_interval(mins => p_reservation_minutes),
    'reserved',
    false,
    p_idempotency_key,
    now(),
    'not_started'
  );

  for v_item in select value from jsonb_array_elements(v_items)
  loop
    insert into public.order_items (
      order_id,
      product_id,
      product_name,
      quantity,
      unit_price_ngn,
      variant_id,
      size,
      colour,
      sku
    )
    values (
      v_order_id,
      (v_item ->> 'product_id')::uuid,
      v_item ->> 'product_name',
      (v_item ->> 'quantity')::integer,
      (v_item ->> 'unit_price_ngn')::integer,
      (v_item ->> 'variant_id')::uuid,
      v_item ->> 'size',
      v_item ->> 'colour',
      v_item ->> 'sku'
    );

    insert into public.store_inventory_movements (
      variant_id,
      delta,
      reservation_delta,
      reason,
      order_id,
      actor
    )
    values (
      (v_item ->> 'variant_id')::uuid,
      0,
      (v_item ->> 'quantity')::integer,
      'checkout_reservation',
      v_order_id,
      null
    );
  end loop;

  return jsonb_build_object(
    'outcome', 'created',
    'order_id', v_order_id,
    'payment_reference', v_payment_reference,
    'amount_kobo', v_total_kobo,
    'currency', 'NGN',
    'reserved_until', now() + make_interval(mins => p_reservation_minutes)
  );
end;
$function$;

alter function public.paystack_create_pending_order(
  uuid, text, text, text, text, uuid, text, jsonb, integer, uuid
) owner to postgres;
revoke all on function public.paystack_create_pending_order(
  uuid, text, text, text, text, uuid, text, jsonb, integer, uuid
) from public, anon, authenticated;
grant execute on function public.paystack_create_pending_order(
  uuid, text, text, text, text, uuid, text, jsonb, integer, uuid
) to service_role;

create or replace function public.paystack_claim_initialization(p_reference text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order public.orders;
begin
  select *
  into v_order
  from public.orders
  where payment_reference = p_reference
  for update;

  if not found then
    return jsonb_build_object('outcome', 'unknown_reference');
  end if;
  if v_order.payment_provider is distinct from 'paystack'
    or v_order.payment_status is distinct from 'pending'
    or v_order.status is distinct from 'pending'
    or v_order.reservation_status is distinct from 'reserved'
    or v_order.reserved_until <= now()
  then
    return jsonb_build_object('outcome', 'inactive_order', 'order_id', v_order.id);
  end if;
  if v_order.paystack_initialization_status = 'ready'
    and v_order.paystack_authorization_url is not null
  then
    return jsonb_build_object(
      'outcome', 'ready',
      'order_id', v_order.id,
      'authorization_url', v_order.paystack_authorization_url
    );
  end if;
  if v_order.paystack_initialization_status = 'initializing'
    and v_order.paystack_initialization_lease_until > now()
  then
    return jsonb_build_object('outcome', 'in_progress', 'order_id', v_order.id);
  end if;

  update public.orders
  set
    paystack_initialization_status = 'initializing',
    paystack_initialization_lease_until = now() + interval '90 seconds',
    updated_at = now()
  where id = v_order.id;

  return jsonb_build_object(
    'outcome', 'claimed',
    'order_id', v_order.id,
    'payment_reference', v_order.payment_reference,
    'amount_kobo', v_order.amount_kobo,
    'currency', v_order.currency,
    'customer_email', v_order.customer_email
  );
end;
$function$;

alter function public.paystack_claim_initialization(text) owner to postgres;
revoke all on function public.paystack_claim_initialization(text)
  from public, anon, authenticated;
grant execute on function public.paystack_claim_initialization(text)
  to service_role;

create or replace function public.paystack_save_authorization(
  p_reference text,
  p_authorization_url text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order public.orders;
begin
  if p_authorization_url is null
    or p_authorization_url !~ '^https://checkout[.]paystack[.]com/'
    or p_authorization_url ~ '[[:cntrl:]]'
  then
    raise exception using errcode = '22023', message = 'Invalid Paystack authorization URL.';
  end if;

  select *
  into v_order
  from public.orders
  where payment_reference = p_reference
  for update;

  if not found then
    return jsonb_build_object('outcome', 'unknown_reference');
  end if;
  if v_order.paystack_initialization_status = 'ready'
    and v_order.paystack_authorization_url is not null
  then
    return jsonb_build_object(
      'outcome', 'ready',
      'order_id', v_order.id,
      'authorization_url', v_order.paystack_authorization_url
    );
  end if;
  if v_order.payment_provider is distinct from 'paystack'
    or v_order.payment_status is distinct from 'pending'
    or v_order.status is distinct from 'pending'
    or v_order.paystack_initialization_status is distinct from 'initializing'
    or v_order.reserved_until <= now()
  then
    return jsonb_build_object('outcome', 'inactive_order', 'order_id', v_order.id);
  end if;

  update public.orders
  set
    paystack_initialization_status = 'ready',
    paystack_initialization_lease_until = null,
    paystack_authorization_url = p_authorization_url,
    updated_at = now()
  where id = v_order.id;

  return jsonb_build_object(
    'outcome', 'ready',
    'order_id', v_order.id,
    'authorization_url', p_authorization_url
  );
end;
$function$;

alter function public.paystack_save_authorization(text, text) owner to postgres;
revoke all on function public.paystack_save_authorization(text, text)
  from public, anon, authenticated;
grant execute on function public.paystack_save_authorization(text, text)
  to service_role;

create or replace function public.paystack_reset_initialization(p_reference text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  update public.orders
  set
    paystack_initialization_status = 'not_started',
    paystack_initialization_lease_until = null,
    updated_at = now()
  where payment_reference = p_reference
    and payment_provider = 'paystack'
    and payment_status = 'pending'
    and status = 'pending'
    and paystack_initialization_status = 'initializing';
end;
$function$;

alter function public.paystack_reset_initialization(text) owner to postgres;
revoke all on function public.paystack_reset_initialization(text)
  from public, anon, authenticated;
grant execute on function public.paystack_reset_initialization(text)
  to service_role;

create or replace function public.paystack_mark_order_paid(
  p_reference text,
  p_amount_kobo bigint,
  p_currency text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order public.orders;
  v_line record;
  v_stock integer;
  v_reserved integer;
  v_has_stock boolean := true;
  v_has_items boolean := false;
  v_from_status text;
  v_to_status text;
begin
  select *
  into v_order
  from public.orders
  where payment_reference = p_reference
  for update;

  if not found then
    return jsonb_build_object('outcome', 'unknown_reference');
  end if;

  if p_amount_kobo is null or p_amount_kobo is distinct from v_order.amount_kobo then
    return jsonb_build_object('outcome', 'rejected_amount', 'order_id', v_order.id);
  end if;
  if upper(coalesce(p_currency, '')) <> coalesce(v_order.currency, '') then
    return jsonb_build_object('outcome', 'rejected_currency', 'order_id', v_order.id);
  end if;
  if v_order.payment_provider is distinct from 'paystack' then
    return jsonb_build_object('outcome', 'rejected_provider', 'order_id', v_order.id);
  end if;
  if v_order.payment_status = 'refunded' or v_order.status = 'refunded' then
    return jsonb_build_object('outcome', 'rejected_refunded', 'order_id', v_order.id);
  end if;
  if v_order.payment_status = 'paid' then
    return jsonb_build_object('outcome', 'already_paid', 'order_id', v_order.id);
  end if;
  if v_order.payment_status is distinct from 'pending'
    and v_order.payment_status is distinct from 'expired'
  then
    return jsonb_build_object('outcome', 'rejected_status', 'order_id', v_order.id);
  end if;
  if (v_order.payment_status = 'pending' and v_order.status is distinct from 'pending')
    or (v_order.payment_status = 'expired' and v_order.status is distinct from 'cancelled')
  then
    return jsonb_build_object('outcome', 'rejected_status', 'order_id', v_order.id);
  end if;

  select exists (
    select 1 from public.order_items oi
    where oi.order_id = v_order.id
  ) into v_has_items;
  if not v_has_items or exists (
    select 1 from public.order_items oi
    where oi.order_id = v_order.id and oi.variant_id is null
  ) then
    v_has_stock := false;
  end if;

  for v_line in
    select oi.variant_id, sum(oi.quantity)::integer as quantity
    from public.order_items oi
    where oi.order_id = v_order.id
      and oi.variant_id is not null
    group by oi.variant_id
    order by oi.variant_id
  loop
    select pv.stock_quantity, pv.reserved_quantity
    into v_stock, v_reserved
    from public.product_variants pv
    where pv.id = v_line.variant_id
    for update;

    if not found then
      v_has_stock := false;
    elsif v_order.reservation_status = 'reserved' then
      if v_stock < v_line.quantity or v_reserved < v_line.quantity then
        v_has_stock := false;
      end if;
    elsif v_stock - v_reserved < v_line.quantity then
      v_has_stock := false;
    end if;
  end loop;

  v_from_status := v_order.status;
  if v_has_stock then
    for v_line in
      select oi.variant_id, sum(oi.quantity)::integer as quantity
      from public.order_items oi
      where oi.order_id = v_order.id
        and oi.variant_id is not null
      group by oi.variant_id
      order by oi.variant_id
    loop
      update public.product_variants
      set
        stock_quantity = stock_quantity - v_line.quantity,
        reserved_quantity = case
          when v_order.reservation_status = 'reserved'
            then reserved_quantity - v_line.quantity
          else reserved_quantity
        end,
        updated_at = now()
      where id = v_line.variant_id;

      insert into public.store_inventory_movements (
        variant_id,
        delta,
        reservation_delta,
        reason,
        order_id,
        actor
      )
      values (
        v_line.variant_id,
        -v_line.quantity,
        case when v_order.reservation_status = 'reserved'
          then -v_line.quantity else 0 end,
        'sale',
        v_order.id,
        null
      );
    end loop;
    v_to_status := 'paid';
  else
    insert into public.order_stock_reviews (order_id, reason)
    values (
      v_order.id,
      'Payment verified but the complete order quantity was not available; no stock was deducted.'
    )
    on conflict (order_id) do nothing;
    v_to_status := 'processing';
  end if;

  update public.orders
  set
    status = v_to_status,
    payment_status = 'paid',
    paid_at = coalesce(paid_at, now()),
    needs_stock_review = not v_has_stock,
    reservation_status = case
      when v_has_stock then 'consumed'
      else reservation_status
    end,
    updated_at = now()
  where id = v_order.id;

  if v_from_status is distinct from v_to_status then
    insert into public.store_order_status_history (
      order_id, from_status, to_status, actor
    )
    values (v_order.id, v_from_status, v_to_status, null);
  end if;

  return jsonb_build_object(
    'outcome', case when v_has_stock then 'paid' else 'paid_needs_review' end,
    'order_id', v_order.id
  );
end;
$function$;

alter function public.paystack_mark_order_paid(text, bigint, text) owner to postgres;
revoke all on function public.paystack_mark_order_paid(text, bigint, text)
  from public, anon, authenticated;
grant execute on function public.paystack_mark_order_paid(text, bigint, text)
  to service_role;

create or replace function public.paystack_mark_order_failed(p_reference text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order public.orders;
  v_line record;
begin
  select *
  into v_order
  from public.orders
  where payment_reference = p_reference
  for update;

  if not found then
    return jsonb_build_object('outcome', 'unknown_reference');
  end if;
  if v_order.payment_status = 'refunded' or v_order.status = 'refunded' then
    return jsonb_build_object('outcome', 'rejected_refunded', 'order_id', v_order.id);
  end if;
  if v_order.payment_provider is distinct from 'paystack' then
    return jsonb_build_object('outcome', 'rejected_provider', 'order_id', v_order.id);
  end if;
  if v_order.payment_status = 'paid' then
    return jsonb_build_object('outcome', 'rejected_already_paid', 'order_id', v_order.id);
  end if;
  if v_order.payment_status = 'failed' then
    return jsonb_build_object('outcome', 'already_failed', 'order_id', v_order.id);
  end if;
  if v_order.payment_status = 'expired' then
    return jsonb_build_object('outcome', 'already_expired', 'order_id', v_order.id);
  end if;
  if v_order.payment_status is distinct from 'pending'
    or v_order.status is distinct from 'pending'
  then
    return jsonb_build_object('outcome', 'rejected_status', 'order_id', v_order.id);
  end if;

  if v_order.reservation_status = 'reserved' then
    for v_line in
      select oi.variant_id, sum(oi.quantity)::integer as quantity
      from public.order_items oi
      where oi.order_id = v_order.id
      group by oi.variant_id
      order by oi.variant_id
    loop
      if v_line.variant_id is null then
        raise exception 'Cannot release reservation for an item without a variant';
      end if;

      update public.product_variants
      set
        reserved_quantity = reserved_quantity - v_line.quantity,
        updated_at = now()
      where id = v_line.variant_id
        and reserved_quantity >= v_line.quantity;
      if not found then
        raise exception 'Reservation quantity is inconsistent for order %', v_order.id;
      end if;

      insert into public.store_inventory_movements (
        variant_id, delta, reservation_delta, reason, order_id, actor
      )
      values (
        v_line.variant_id, 0, -v_line.quantity,
        'reservation_release_on_failure', v_order.id, null
      );
    end loop;
  end if;

  update public.orders
  set
    status = 'cancelled',
    payment_status = 'failed',
    reservation_status = case
      when reservation_status = 'reserved' then 'expired'
      else reservation_status
    end,
    updated_at = now()
  where id = v_order.id;

  if v_order.status is distinct from 'cancelled' then
    insert into public.store_order_status_history (
      order_id, from_status, to_status, actor
    )
    values (v_order.id, v_order.status, 'cancelled', null);
  end if;

  return jsonb_build_object('outcome', 'failed', 'order_id', v_order.id);
end;
$function$;

alter function public.paystack_mark_order_failed(text) owner to postgres;
revoke all on function public.paystack_mark_order_failed(text)
  from public, anon, authenticated;
grant execute on function public.paystack_mark_order_failed(text)
  to service_role;
comment on function public.paystack_mark_order_failed(text) is
  'Server-only. Call only after Paystack transaction verification confirms a failed status for this reference.';

create or replace function public.paystack_release_expired_reservations()
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order public.orders;
  v_line record;
  v_released integer := 0;
begin
  for v_order in
    select *
    from public.orders o
    where o.payment_status = 'pending'
      and o.reservation_status = 'reserved'
      and o.reserved_until <= now()
      and o.status = 'pending'
    order by o.reserved_until, o.id
    for update skip locked
  loop
    for v_line in
      select oi.variant_id, sum(oi.quantity)::integer as quantity
      from public.order_items oi
      where oi.order_id = v_order.id
      group by oi.variant_id
      order by oi.variant_id
    loop
      if v_line.variant_id is null then
        raise exception 'Cannot release reservation for an item without a variant';
      end if;

      update public.product_variants
      set
        reserved_quantity = reserved_quantity - v_line.quantity,
        updated_at = now()
      where id = v_line.variant_id
        and reserved_quantity >= v_line.quantity;
      if not found then
        raise exception 'Reservation quantity is inconsistent for order %', v_order.id;
      end if;

      insert into public.store_inventory_movements (
        variant_id, delta, reservation_delta, reason, order_id, actor
      )
      values (
        v_line.variant_id, 0, -v_line.quantity,
        'reservation_expired', v_order.id, null
      );
    end loop;

    update public.orders
    set
      status = 'cancelled',
      payment_status = 'expired',
      reservation_status = 'expired',
      updated_at = now()
    where id = v_order.id;

    insert into public.store_order_status_history (
      order_id, from_status, to_status, actor
    )
    values (v_order.id, v_order.status, 'cancelled', null);

    v_released := v_released + 1;
  end loop;

  return v_released;
end;
$function$;

alter function public.paystack_release_expired_reservations() owner to postgres;
revoke all on function public.paystack_release_expired_reservations()
  from public, anon, authenticated;
grant execute on function public.paystack_release_expired_reservations()
  to service_role;

create or replace function public.paystack_begin_refund(p_reference text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order public.orders;
begin
  select *
  into v_order
  from public.orders
  where payment_reference = p_reference
  for update;

  if not found then
    return jsonb_build_object('outcome', 'unknown_reference');
  end if;
  if v_order.payment_status = 'refunded'
    or v_order.refund_status = 'confirmed'
  then
    return jsonb_build_object('outcome', 'already_refunded', 'order_id', v_order.id);
  end if;
  if v_order.refund_status in ('requested', 'processing') then
    return jsonb_build_object('outcome', 'refund_in_progress', 'order_id', v_order.id);
  end if;
  if v_order.refund_status = 'failed' then
    return jsonb_build_object('outcome', 'refund_requires_review', 'order_id', v_order.id);
  end if;
  if v_order.payment_provider is distinct from 'paystack'
    or v_order.payment_status is distinct from 'paid'
    or v_order.amount_kobo is null
  then
    return jsonb_build_object('outcome', 'not_refundable', 'order_id', v_order.id);
  end if;

  update public.orders
  set
    refund_status = 'requested',
    refund_requested_at = now(),
    updated_at = now()
  where id = v_order.id;

  return jsonb_build_object(
    'outcome', 'requested',
    'order_id', v_order.id,
    'payment_reference', v_order.payment_reference,
    'amount_kobo', v_order.amount_kobo,
    'customer_email', v_order.customer_email
  );
end;
$function$;

alter function public.paystack_begin_refund(text) owner to postgres;
revoke all on function public.paystack_begin_refund(text)
  from public, anon, authenticated;
grant execute on function public.paystack_begin_refund(text)
  to service_role;

create or replace function public.paystack_record_refund(
  p_reference text,
  p_refund_reference text,
  p_provider_status text,
  p_amount_kobo bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order public.orders;
  v_status text := lower(coalesce(p_provider_status, ''));
begin
  if nullif(btrim(p_refund_reference), '') is null
    or v_status not in ('pending', 'processing', 'processed', 'failed')
  then
    raise exception using errcode = '22023', message = 'Invalid Paystack refund result.';
  end if;

  select *
  into v_order
  from public.orders
  where payment_reference = p_reference
  for update;

  if not found then
    return jsonb_build_object('outcome', 'unknown_reference');
  end if;
  if v_order.payment_provider is distinct from 'paystack' then
    return jsonb_build_object('outcome', 'rejected_provider', 'order_id', v_order.id);
  end if;
  if p_amount_kobo is null or p_amount_kobo is distinct from v_order.amount_kobo then
    return jsonb_build_object('outcome', 'rejected_amount', 'order_id', v_order.id);
  end if;
  if v_order.refund_status = 'confirmed'
    or v_order.payment_status = 'refunded'
  then
    return jsonb_build_object('outcome', 'already_refunded', 'order_id', v_order.id);
  end if;
  if v_order.payment_status is distinct from 'paid'
    or (
      v_order.refund_status is distinct from 'requested'
      and v_order.refund_status is distinct from 'processing'
    )
  then
    return jsonb_build_object('outcome', 'rejected_status', 'order_id', v_order.id);
  end if;

  if v_status = 'processed' then
    update public.orders
    set
      status = 'refunded',
      payment_status = 'refunded',
      refund_status = 'confirmed',
      refund_reference = p_refund_reference,
      refund_confirmed_at = now(),
      updated_at = now()
    where id = v_order.id;

    if v_order.status is distinct from 'refunded' then
      insert into public.store_order_status_history (
        order_id, from_status, to_status, actor
      )
      values (v_order.id, v_order.status, 'refunded', null);
    end if;
  else
    update public.orders
    set
      refund_status = case
        when v_status = 'failed' then 'failed'
        else 'processing'
      end,
      refund_reference = p_refund_reference,
      updated_at = now()
    where id = v_order.id;
  end if;

  return jsonb_build_object(
    'outcome',
    case when v_status = 'processed' then 'refunded'
      when v_status = 'failed' then 'refund_failed'
      else 'refund_in_progress'
    end,
    'order_id', v_order.id
  );
end;
$function$;

alter function public.paystack_record_refund(text, text, text, bigint)
  owner to postgres;
revoke all on function public.paystack_record_refund(text, text, text, bigint)
  from public, anon, authenticated;
grant execute on function public.paystack_record_refund(text, text, text, bigint)
  to service_role;

create or replace function public.store_resolve_order_stock_review(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order public.orders;
  v_line record;
  v_stock integer;
  v_reserved integer;
begin
  if not public.has_store_role() then
    raise exception 'Store role required';
  end if;

  select *
  into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    return jsonb_build_object('outcome', 'unknown_order');
  end if;
  if v_order.payment_status is distinct from 'paid'
    or v_order.status is distinct from 'processing'
    or v_order.needs_stock_review is distinct from true
  then
    return jsonb_build_object('outcome', 'review_not_required', 'order_id', v_order.id);
  end if;
  if not exists (
    select 1 from public.order_stock_reviews r where r.order_id = v_order.id
  ) then
    raise exception 'Stock review record is missing for order %', v_order.id;
  end if;

  for v_line in
    select oi.variant_id, sum(oi.quantity)::integer as quantity
    from public.order_items oi
    where oi.order_id = v_order.id
    group by oi.variant_id
    order by oi.variant_id
  loop
    if v_line.variant_id is null then
      return jsonb_build_object('outcome', 'missing_variant', 'order_id', v_order.id);
    end if;

    select pv.stock_quantity, pv.reserved_quantity
    into v_stock, v_reserved
    from public.product_variants pv
    where pv.id = v_line.variant_id
    for update;

    if not found then
      return jsonb_build_object('outcome', 'missing_variant', 'order_id', v_order.id);
    end if;
    if v_order.reservation_status = 'reserved' then
      if v_stock < v_line.quantity or v_reserved < v_line.quantity then
        return jsonb_build_object('outcome', 'insufficient_stock', 'order_id', v_order.id);
      end if;
    elsif v_stock - v_reserved < v_line.quantity then
      return jsonb_build_object('outcome', 'insufficient_stock', 'order_id', v_order.id);
    end if;
  end loop;

  for v_line in
    select oi.variant_id, sum(oi.quantity)::integer as quantity
    from public.order_items oi
    where oi.order_id = v_order.id
    group by oi.variant_id
    order by oi.variant_id
  loop
    update public.product_variants
    set
      stock_quantity = stock_quantity - v_line.quantity,
      reserved_quantity = case
        when v_order.reservation_status = 'reserved'
          then reserved_quantity - v_line.quantity
        else reserved_quantity
      end,
      updated_at = now()
    where id = v_line.variant_id;

    insert into public.store_inventory_movements (
      variant_id, delta, reservation_delta, reason, order_id, actor
    )
    values (
      v_line.variant_id,
      -v_line.quantity,
      case when v_order.reservation_status = 'reserved'
        then -v_line.quantity else 0 end,
      'stock_review_fulfillment',
      v_order.id,
      auth.uid()
    );
  end loop;

  update public.orders
  set
    needs_stock_review = false,
    reservation_status = 'consumed',
    updated_at = now()
  where id = v_order.id;

  update public.order_stock_reviews
  set reviewed_at = now(), reviewed_by = auth.uid()
  where order_id = v_order.id
    and reviewed_at is null;

  return jsonb_build_object('outcome', 'fulfilled', 'order_id', v_order.id);
end;
$function$;

alter function public.store_resolve_order_stock_review(uuid) owner to postgres;
revoke all on function public.store_resolve_order_stock_review(uuid)
  from public, anon;
grant execute on function public.store_resolve_order_stock_review(uuid)
  to authenticated;

create or replace function public.store_record_order_return_inspection(
  p_order_id uuid,
  p_accepted boolean,
  p_notes text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order public.orders;
  v_line record;
  v_stock integer;
begin
  if not public.has_store_role() then
    raise exception 'Store role required';
  end if;
  if p_accepted is null
    or nullif(btrim(p_notes), '') is null
    or char_length(p_notes) > 1000
  then
    raise exception using errcode = '22023', message = 'Return inspection decision and notes are required.';
  end if;

  select *
  into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    return jsonb_build_object('outcome', 'unknown_order');
  end if;
  if v_order.payment_status is distinct from 'refunded'
    or v_order.refund_status is distinct from 'confirmed'
    or v_order.status is distinct from 'refunded'
    or not exists (
      select 1
      from public.store_order_status_history h
      where h.order_id = v_order.id
        and h.to_status in ('shipped', 'completed')
    )
  then
    return jsonb_build_object('outcome', 'return_not_eligible', 'order_id', v_order.id);
  end if;
  if exists (
    select 1 from public.store_order_returns r where r.order_id = v_order.id
  ) then
    return jsonb_build_object('outcome', 'return_already_recorded', 'order_id', v_order.id);
  end if;

  if p_accepted then
    for v_line in
      select oi.variant_id, sum(oi.quantity)::integer as quantity
      from public.order_items oi
      where oi.order_id = v_order.id
      group by oi.variant_id
      order by oi.variant_id
    loop
      if v_line.variant_id is null then
        return jsonb_build_object('outcome', 'missing_variant', 'order_id', v_order.id);
      end if;

      select pv.stock_quantity
      into v_stock
      from public.product_variants pv
      where pv.id = v_line.variant_id
      for update;

      if not found or v_stock > 2147483647 - v_line.quantity then
        return jsonb_build_object('outcome', 'inventory_update_unavailable', 'order_id', v_order.id);
      end if;
    end loop;
  end if;

  insert into public.store_order_returns (
    order_id,
    inspection_status,
    notes,
    inspected_by,
    restocked_at,
    restocked_by
  )
  values (
    v_order.id,
    case when p_accepted then 'accepted' else 'rejected' end,
    btrim(p_notes),
    auth.uid(),
    case when p_accepted then now() else null end,
    case when p_accepted then auth.uid() else null end
  );

  if p_accepted then
    for v_line in
      select oi.variant_id, sum(oi.quantity)::integer as quantity
      from public.order_items oi
      where oi.order_id = v_order.id
      group by oi.variant_id
      order by oi.variant_id
    loop
      update public.product_variants
      set stock_quantity = stock_quantity + v_line.quantity, updated_at = now()
      where id = v_line.variant_id;

      insert into public.store_inventory_movements (
        variant_id, delta, reservation_delta, reason, order_id, actor
      )
      values (
        v_line.variant_id,
        v_line.quantity,
        0,
        'customer_return_restock',
        v_order.id,
        auth.uid()
      );
    end loop;
  end if;

  return jsonb_build_object(
    'outcome', case when p_accepted then 'return_accepted_restocked' else 'return_rejected' end,
    'order_id', v_order.id
  );
end;
$function$;

alter function public.store_record_order_return_inspection(uuid, boolean, text)
  owner to postgres;
revoke all on function public.store_record_order_return_inspection(uuid, boolean, text)
  from public, anon;
grant execute on function public.store_record_order_return_inspection(uuid, boolean, text)
  to authenticated;

create or replace function public.paystack_process_payment_event(
  p_dedupe_key text,
  p_event_type text,
  p_reference text,
  p_amount_kobo bigint,
  p_currency text,
  p_payload_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_inserted text;
  v_existing_hash text;
  v_result jsonb;
  v_outcome text;
begin
  if p_dedupe_key is null
    or nullif(btrim(p_dedupe_key), '') is null
    or char_length(p_dedupe_key) > 512
    or p_event_type is null
    or nullif(btrim(p_event_type), '') is null
    or p_payload_hash is null
    or p_payload_hash !~ '^[0-9a-f]{64}$'
  then
    raise exception using errcode = '22023', message = 'Invalid webhook event metadata.';
  end if;

  insert into public.paystack_webhook_events (
    dedupe_key, event_type, reference, amount_kobo, currency, payload_hash
  )
  values (
    p_dedupe_key, p_event_type, p_reference, p_amount_kobo, upper(p_currency), p_payload_hash
  )
  on conflict (dedupe_key) do nothing
  returning dedupe_key into v_inserted;

  if v_inserted is null then
    select payload_hash
    into v_existing_hash
    from public.paystack_webhook_events
    where dedupe_key = p_dedupe_key;

    if v_existing_hash is distinct from p_payload_hash then
      raise exception using
        errcode = '22000',
        message = 'A Paystack event key was replayed with a different payload.';
    end if;

    return jsonb_build_object('outcome', 'duplicate');
  end if;

  if p_event_type = 'charge.success' then
    -- The server webhook handler must first verify this reference, status,
    -- amount, and currency with Paystack's transaction verification API.
    v_result := public.paystack_mark_order_paid(
      p_reference,
      p_amount_kobo,
      upper(coalesce(p_currency, ''))
    );
    v_outcome := v_result ->> 'outcome';
  elsif p_event_type = 'charge.failed' then
    v_result := public.paystack_mark_order_failed(p_reference);
    v_outcome := v_result ->> 'outcome';
  elsif p_event_type in ('refund.processed', 'refund.failed') then
    v_result := public.paystack_record_refund(
      p_reference,
      p_dedupe_key,
      case when p_event_type = 'refund.processed' then 'processed' else 'failed' end,
      p_amount_kobo
    );
    v_outcome := v_result ->> 'outcome';
  else
    v_outcome := 'ignored';
  end if;

  update public.paystack_webhook_events
  set outcome = v_outcome, processed_at = now()
  where dedupe_key = p_dedupe_key;

  return coalesce(v_result, jsonb_build_object('outcome', v_outcome));
end;
$function$;

alter function public.paystack_process_payment_event(
  text, text, text, bigint, text, text
) owner to postgres;
revoke all on function public.paystack_process_payment_event(
  text, text, text, bigint, text, text
) from public, anon, authenticated;
grant execute on function public.paystack_process_payment_event(
  text, text, text, bigint, text, text
) to service_role;

comment on function public.paystack_create_pending_order(
  uuid, text, text, text, text, uuid, text, jsonb, integer, uuid
) is
  'Server-only. Pass customer_id only from a verified Supabase session. Amount and prices are computed from database rows.';

comment on function public.paystack_process_payment_event(
  text, text, text, bigint, text, text
) is
  'Server-only. For charge events, call only after Paystack API verification of reference, status, amount, and currency. Refund events require a verified Paystack signature. Dedupe with event type plus data.id, then data.reference, then event type plus payload hash. Schedule reservation expiry separately; do not add cron.schedule here.';

comment on column public.orders.payment_status is
  'Paystack payment state. A refund changes payment status only after provider confirmation; inventory is restocked only after an authorized return inspection.';

commit;
