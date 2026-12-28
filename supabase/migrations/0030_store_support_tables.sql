begin;

alter table public.orders
  add column if not exists idempotency_key uuid,
  add column if not exists payment_status text,
  add column if not exists updated_at timestamptz;

insert into public.store_migration_snapshots (
  migration_name,
  phase,
  products_count,
  order_items_count,
  null_product_id_order_items_count
)
select
  '0030',
  'before',
  (select count(*) from public.products),
  (select count(*) from public.order_items),
  (select count(*) from public.order_items where product_id is null);

create table if not exists public.store_categories (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.store_categories(id) on delete cascade,
  name text not null,
  slug text not null unique,
  display_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists store_categories_parent_name_uidx
  on public.store_categories (coalesce(parent_id, '00000000-0000-0000-0000-000000000000'), name);

do $block$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.products'::regclass
      and conname = 'products_category_id_fkey'
  ) then
    alter table public.products
      add constraint products_category_id_fkey
      foreign key (category_id) references public.store_categories(id) on delete set null;
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.products'::regclass
      and conname = 'products_subcategory_id_fkey'
  ) then
    alter table public.products
      add constraint products_subcategory_id_fkey
      foreign key (subcategory_id) references public.store_categories(id) on delete set null;
  end if;
end;
$block$;

insert into public.store_categories (name, slug, display_order, active)
values
  ('Jerseys and Football Kits', 'jerseys-and-football-kits', 1, true),
  ('Football Boots', 'football-boots', 2, true),
  ('Football Socks and Stockings', 'football-socks-and-stockings', 3, true),
  ('Goalkeeper Equipment', 'goalkeeper-equipment', 4, true),
  ('Protective Equipment', 'protective-equipment', 5, true),
  ('Football Accessories', 'football-accessories', 6, true)
on conflict (slug) do nothing;

with parent(name, subcategory_name, subcategory_slug, display_order) as (values
  ('Jerseys and Football Kits', 'Home jersey', 'home-jersey', 1),
  ('Jerseys and Football Kits', 'Away jersey', 'away-jersey', 2),
  ('Jerseys and Football Kits', 'Third jersey', 'third-jersey', 3),
  ('Jerseys and Football Kits', 'Goalkeeper jersey', 'goalkeeper-jersey', 4),
  ('Jerseys and Football Kits', 'Complete football kit', 'complete-football-kit', 5),
  ('Jerseys and Football Kits', 'Training kit', 'training-kit', 6),
  ('Football Boots', 'Training boots', 'training-boots', 1),
  ('Football Boots', 'Match boots (studded)', 'match-boots-studded', 2),
  ('Football Boots', 'Match boots (flat sole)', 'match-boots-flat-sole', 3),
  ('Football Boots', 'Firm-ground', 'firm-ground', 4),
  ('Football Boots', 'Soft-ground', 'soft-ground', 5),
  ('Football Boots', 'Artificial-ground', 'artificial-ground', 6),
  ('Football Boots', 'Indoor/futsal', 'indoor-futsal', 7),
  ('Football Socks and Stockings', 'Match socks', 'match-socks', 1),
  ('Football Socks and Stockings', 'Training socks', 'training-socks', 2),
  ('Football Socks and Stockings', 'Football stockings', 'football-stockings', 3),
  ('Goalkeeper Equipment', 'Goalkeeper gloves', 'goalkeeper-gloves', 1),
  ('Goalkeeper Equipment', 'Training gloves', 'training-gloves', 2),
  ('Goalkeeper Equipment', 'Match gloves', 'match-gloves', 3),
  ('Protective Equipment', 'Ankle support kits', 'ankle-support-kits', 1),
  ('Protective Equipment', 'Knee pads and knee support', 'knee-pads-and-knee-support', 2),
  ('Protective Equipment', 'Shin guards', 'shin-guards', 3),
  ('Protective Equipment', 'Other approved protective accessories', 'other-protective-accessories', 4),
  ('Football Accessories', 'Wristbands and hand bands', 'wristbands-and-hand-bands', 1),
  ('Football Accessories', 'Headbands and head gear', 'headbands-and-head-gear', 2),
  ('Football Accessories', 'Other football accessories', 'other-football-accessories', 3)
)
insert into public.store_categories (
  parent_id,
  name,
  slug,
  display_order,
  active
)
select
  category.id,
  parent.subcategory_name,
  parent.subcategory_slug,
  parent.display_order,
  true
from parent
join public.store_categories category on category.name = parent.name
  and category.parent_id is null
on conflict (slug) do nothing;

create table if not exists public.store_product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  media_id uuid not null references public.media_items(id) on delete restrict,
  display_order integer not null default 0,
  is_primary boolean not null default false,
  alt_text text not null,
  created_at timestamptz not null default now()
);

create unique index if not exists store_product_images_product_media_uidx
  on public.store_product_images (product_id, media_id);

create unique index if not exists store_product_images_primary_uidx
  on public.store_product_images (product_id)
  where is_primary;

create index if not exists store_product_images_product_order_idx
  on public.store_product_images (product_id, display_order);

create table if not exists public.store_product_prices (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  variant_id uuid references public.product_variants(id) on delete cascade,
  currency text not null,
  amount_minor bigint not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

do $guard$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.store_product_prices'::regclass
      and conname = 'store_product_prices_currency_check'
  ) then
    alter table public.store_product_prices
      add constraint store_product_prices_currency_check
      check (currency in ('NGN', 'USD', 'GBP', 'EUR'));
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.store_product_prices'::regclass
      and conname = 'store_product_prices_amount_check'
  ) then
    alter table public.store_product_prices
      add constraint store_product_prices_amount_check
      check (amount_minor >= 0);
  end if;
end;
$guard$;

create unique index if not exists store_product_prices_unique_uidx
  on public.store_product_prices (
    product_id,
    coalesce(variant_id, '00000000-0000-0000-0000-000000000000'),
    currency
  );

create table if not exists public.store_exchange_rates (
  id uuid primary key default gen_random_uuid(),
  currency text not null,
  rate_per_ngn numeric(20, 10) not null,
  updated_by uuid references auth.users(id) on delete set null,
  effective_at timestamptz not null default now()
);

do $guard$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.store_exchange_rates'::regclass
      and conname = 'store_exchange_rates_currency_check'
  ) then
    alter table public.store_exchange_rates
      add constraint store_exchange_rates_currency_check
      check (currency in ('USD', 'GBP', 'EUR'));
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.store_exchange_rates'::regclass
      and conname = 'store_exchange_rates_positive_check'
  ) then
    alter table public.store_exchange_rates
      add constraint store_exchange_rates_positive_check
      check (rate_per_ngn > 0);
  end if;
end;
$guard$;

create index if not exists store_exchange_rates_lookup_idx
  on public.store_exchange_rates (currency, effective_at desc);

create table if not exists public.store_shipping_methods (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  fee_minor_by_currency jsonb not null default '{}'::jsonb,
  enabled boolean not null default true,
  supported_country_codes text[] not null default '{}',
  estimated_delivery text,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.store_inventory_movements (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references public.product_variants(id) on delete restrict,
  delta integer not null,
  reason text not null,
  order_id uuid references public.orders(id) on delete set null,
  actor uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.store_order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  from_status text,
  to_status text not null,
  actor uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.store_order_notes (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  note text not null,
  actor uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.store_customer_addresses (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references auth.users(id) on delete cascade,
  recipient_name text not null,
  phone text,
  line1 text not null,
  line2 text,
  city text not null,
  state text,
  postal_code text,
  country_code text not null,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists store_customer_addresses_owner_idx
  on public.store_customer_addresses (customer_id, is_default);

create table if not exists public.store_promo_banners (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  image_media_id uuid references public.media_items(id) on delete set null,
  href text,
  display_order integer not null default 0,
  enabled boolean not null default true,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.orders
  add column if not exists expires_at timestamptz;

create unique index if not exists orders_customer_idempotency_uidx
  on public.orders (customer_id, idempotency_key)
  where customer_id is not null and idempotency_key is not null;

-- Force RLS on new store tables only and replace policies with explicit
-- public, customer, and has_store_role() boundaries.
alter table public.store_categories enable row level security;
alter table public.store_categories force row level security;
alter table public.store_product_images enable row level security;
alter table public.store_product_images force row level security;
alter table public.store_product_prices enable row level security;
alter table public.store_product_prices force row level security;
alter table public.store_exchange_rates enable row level security;
alter table public.store_exchange_rates force row level security;
alter table public.store_shipping_methods enable row level security;
alter table public.store_shipping_methods force row level security;
alter table public.store_inventory_movements enable row level security;
alter table public.store_inventory_movements force row level security;
alter table public.store_order_status_history enable row level security;
alter table public.store_order_status_history force row level security;
alter table public.store_order_notes enable row level security;
alter table public.store_order_notes force row level security;
alter table public.store_customer_addresses enable row level security;
alter table public.store_customer_addresses force row level security;
alter table public.store_promo_banners enable row level security;
alter table public.store_promo_banners force row level security;

drop policy if exists "Public can read active store categories" on public.store_categories;
create policy "Public can read active store categories"
on public.store_categories
for select
to anon, authenticated
using (active = true);

drop policy if exists "Shop staff manage store categories" on public.store_categories;
create policy "Shop staff manage store categories"
on public.store_categories
for all
to authenticated
using (public.has_store_role())
with check (public.has_store_role());

drop policy if exists "Public can read published product images" on public.store_product_images;
create policy "Public can read published product images"
on public.store_product_images
for select
to anon, authenticated
using (
  exists (
    select 1
    from public.products p
    where p.id = store_product_images.product_id
      and p.status = 'published'
      and p.active = true
  )
);

drop policy if exists "Shop staff manage store product images" on public.store_product_images;
create policy "Shop staff manage store product images"
on public.store_product_images
for all
to authenticated
using (public.has_store_role())
with check (public.has_store_role());

drop policy if exists "Public can read active published product prices" on public.store_product_prices;
create policy "Public can read active published product prices"
on public.store_product_prices
for select
to anon, authenticated
using (
  active = true
  and exists (
    select 1
    from public.products p
    where p.id = store_product_prices.product_id
      and p.status = 'published'
  )
);

drop policy if exists "Shop staff manage store product prices" on public.store_product_prices;
create policy "Shop staff manage store product prices"
on public.store_product_prices
for all
to authenticated
using (public.has_store_role())
with check (public.has_store_role());

drop policy if exists "Shop staff manage store exchange rates" on public.store_exchange_rates;
create policy "Shop staff manage store exchange rates"
on public.store_exchange_rates
for all
to authenticated
using (public.has_store_role())
with check (public.has_store_role());

drop policy if exists "Public can read store exchange rates" on public.store_exchange_rates;
create policy "Public can read store exchange rates"
on public.store_exchange_rates
for select
to anon, authenticated
using (effective_at <= now());

drop policy if exists "Public can read enabled shipping methods" on public.store_shipping_methods;
create policy "Public can read enabled shipping methods"
on public.store_shipping_methods
for select
to anon, authenticated
using (enabled = true);

drop policy if exists "Shop staff manage store shipping methods" on public.store_shipping_methods;
create policy "Shop staff manage store shipping methods"
on public.store_shipping_methods
for all
to authenticated
using (public.has_store_role())
with check (public.has_store_role());

drop policy if exists "Shop staff manage store inventory movements" on public.store_inventory_movements;
create policy "Shop staff manage store inventory movements"
on public.store_inventory_movements
for select
to authenticated
using (public.has_store_role());

drop policy if exists "Shop staff manage store order status history" on public.store_order_status_history;
create policy "Shop staff manage store order status history"
on public.store_order_status_history
for select
to authenticated
using (public.has_store_role());

drop policy if exists "Customers can read own store order status history" on public.store_order_status_history;
create policy "Customers can read own store order status history"
on public.store_order_status_history
for select
to authenticated
using (
  exists (
    select 1
    from public.orders o
    where o.id = store_order_status_history.order_id
      and o.customer_id = auth.uid()
  )
);

drop policy if exists "Shop staff read store order notes" on public.store_order_notes;
create policy "Shop staff read store order notes"
on public.store_order_notes
for select
to authenticated
using (public.has_store_role());

drop policy if exists "Customers manage own store addresses" on public.store_customer_addresses;
create policy "Customers manage own store addresses"
on public.store_customer_addresses
for all
to authenticated
using (
  customer_id = auth.uid()
  and not public.has_store_role()
)
with check (
  customer_id = auth.uid()
  and not public.has_store_role()
);

drop policy if exists "Shop staff manage store customer addresses" on public.store_customer_addresses;
create policy "Shop staff manage store customer addresses"
on public.store_customer_addresses
for all
to authenticated
using (public.has_store_role())
with check (public.has_store_role());

drop policy if exists "Public can read enabled store promo banners" on public.store_promo_banners;
create policy "Public can read enabled store promo banners"
on public.store_promo_banners
for select
to anon, authenticated
using (
  enabled = true
  and (starts_at is null or starts_at <= now())
  and (ends_at is null or ends_at >= now())
);

drop policy if exists "Shop staff manage store promo banners" on public.store_promo_banners;
create policy "Shop staff manage store promo banners"
on public.store_promo_banners
for all
to authenticated
using (public.has_store_role())
with check (public.has_store_role());

create or replace function public.store_transition_order_status(
  p_order_id uuid,
  p_to_status text
)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order public.orders;
  v_from text;
begin
  if not public.has_store_role() then
    raise exception 'Store role required';
  end if;

  if p_to_status is null
    or p_to_status not in (
      'pending', 'paid', 'processing', 'shipped',
      'completed', 'cancelled', 'refunded'
    )
  then
    raise exception 'Unsupported order status';
  end if;

  if p_to_status = 'paid' then
    raise exception 'Paid status must be set only by verified payment functions';
  end if;

  if p_to_status = 'refunded' then
    raise exception 'Refund status must be set only after provider refund confirmation';
  end if;

  select *
  into v_order
  from public.orders
  where id = p_order_id
  for update;

  if v_order.id is null then
    raise exception 'Order not found';
  end if;

  v_from := v_order.status;

  if v_from = 'pending' and p_to_status = 'cancelled' then
    if v_order.payment_provider = 'paystack'
      or v_order.payment_status = 'pending'
    then
      raise exception 'A pending Paystack payment cannot be manually cancelled';
    elsif v_order.payment_status is not null then
      raise exception 'Payment failure or expiry must use its controlled flow';
    end if;
  elsif v_from = 'paid' and p_to_status = 'processing' then
    if v_order.payment_status is distinct from 'paid' then
      raise exception 'Only paid orders can enter processing';
    end if;
  elsif v_from = 'processing' and p_to_status = 'shipped' then
    if v_order.payment_status is distinct from 'paid' then
      raise exception 'Only paid orders can be shipped';
    end if;
    if coalesce(
      (pg_catalog.to_jsonb(v_order) ->> 'needs_stock_review')::boolean,
      false
    ) then
      raise exception 'Stock review must be resolved before shipment';
    end if;
  elsif v_from = 'shipped' and p_to_status = 'completed' then
    if v_order.payment_status is distinct from 'paid' then
      raise exception 'Only paid orders can be completed';
    end if;
  else
    raise exception 'Invalid order status transition';
  end if;

  update public.orders
  set
    status = p_to_status,
    updated_at = now()
  where id = p_order_id
  returning * into v_order;

  insert into public.store_order_status_history (
    order_id,
    from_status,
    to_status,
    actor
  )
  values (
    p_order_id,
    v_from,
    p_to_status,
    auth.uid()
  );

  return v_order;
end;
$function$;

revoke all on function public.store_transition_order_status(uuid, text) from public, anon;
grant execute on function public.store_transition_order_status(uuid, text) to authenticated;
alter function public.store_transition_order_status(uuid, text) owner to postgres;
comment on function public.store_transition_order_status(uuid, text) is
  'Staff delivery workflow: completed means delivery confirmed. Pending Paystack cancellation, failure, expiry, and refunds use controlled provider flows.';

create or replace function public.store_adjust_variant_stock(
  p_variant_id uuid,
  p_delta integer,
  p_reason text
)
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_stock integer;
  v_reserved integer;
begin
  if not public.has_store_role() then
    raise exception 'Store role required';
  end if;

  if p_delta = 0 then
    raise exception 'Stock delta must be non-zero';
  end if;

  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'Adjustment reason is required';
  end if;

  select stock_quantity, reserved_quantity
  into v_stock, v_reserved
  from public.product_variants
  where id = p_variant_id
  for update;

  if v_stock is null then
    raise exception 'Variant not found';
  end if;

  if v_stock + p_delta < v_reserved then
    raise exception 'Stock cannot be below reserved quantity';
  end if;

  update public.product_variants
  set
    stock_quantity = v_stock + p_delta,
    updated_at = now()
  where id = p_variant_id;

  insert into public.store_inventory_movements (
    variant_id,
    delta,
    reason,
    actor
  )
  values (
    p_variant_id,
    p_delta,
    btrim(p_reason),
    auth.uid()
  );

  return v_stock + p_delta;
end;
$function$;

revoke all on function public.store_adjust_variant_stock(uuid, integer, text) from public, anon;
grant execute on function public.store_adjust_variant_stock(uuid, integer, text) to authenticated;
alter function public.store_adjust_variant_stock(uuid, integer, text) owner to postgres;

create or replace function public.store_record_order_note(
  p_order_id uuid,
  p_note text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_status text;
begin
  if not public.has_store_role() then
    raise exception 'Store role required';
  end if;

  if coalesce(btrim(p_note), '') = '' then
    raise exception 'A note is required';
  end if;

  select status
  into v_status
  from public.orders
  where id = p_order_id;

  if v_status is null then
    raise exception 'Order not found';
  end if;

  insert into public.store_order_notes (
    order_id,
    note,
    actor
  )
  values (
    p_order_id,
    btrim(p_note),
    auth.uid()
  );
end;
$function$;

revoke all on function public.store_record_order_note(uuid, text) from public, anon;
grant execute on function public.store_record_order_note(uuid, text) to authenticated;
alter function public.store_record_order_note(uuid, text) owner to postgres;

insert into public.store_migration_snapshots (
  migration_name,
  phase,
  products_count,
  order_items_count,
  null_product_id_order_items_count
)
select
  '0030',
  'after',
  (select count(*) from public.products),
  (select count(*) from public.order_items),
  (select count(*) from public.order_items where product_id is null);

commit;
