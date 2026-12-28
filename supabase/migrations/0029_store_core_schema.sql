begin;

-- Additive evolution only. public.products and public.product_variants keep
-- their existing identities and rows.
create table if not exists public.store_migration_snapshots (
  id bigint generated always as identity primary key,
  migration_name text not null,
  phase text not null check (phase in ('before', 'after')),
  products_count bigint not null,
  order_items_count bigint not null,
  null_product_id_order_items_count bigint not null,
  products_state_hash text,
  variants_state_hash text,
  measured_at timestamptz not null default now()
);

alter table public.store_migration_snapshots
  add column if not exists products_state_hash text,
  add column if not exists variants_state_hash text;

alter table public.store_migration_snapshots enable row level security;
alter table public.store_migration_snapshots force row level security;

insert into public.store_migration_snapshots (
  migration_name,
  phase,
  products_count,
  order_items_count,
  null_product_id_order_items_count,
  products_state_hash,
  variants_state_hash
)
select
  '0029',
  'before',
  (select count(*) from public.products),
  (select count(*) from public.order_items),
  (select count(*) from public.order_items where product_id is null),
  (
    select md5(
      coalesce(
        string_agg(
          jsonb_build_array(
            p.id,
            to_jsonb(p) -> 'name',
            to_jsonb(p) -> 'slug',
            to_jsonb(p) -> 'active',
            to_jsonb(p) -> 'status',
            to_jsonb(p) -> 'price_ngn',
            to_jsonb(p) -> 'promo_price_ngn'
          )::text,
          E'\n' order by p.id
        ),
        ''
      )
    )
    from public.products p
  ),
  (
    select md5(
      coalesce(
        string_agg(
          jsonb_build_array(
            v.id,
            v.product_id,
            to_jsonb(v) -> 'stock_quantity',
            coalesce(to_jsonb(v) ->> 'reserved_quantity', '0')
          )::text,
          E'\n' order by v.id
        ),
        ''
      )
    )
    from public.product_variants v
  );

alter table public.products
  add column if not exists status text,
  add column if not exists short_description text,
  add column if not exists promo_price_ngn integer,
  add column if not exists display_background text not null default 'auto',
  add column if not exists category_id uuid,
  add column if not exists subcategory_id uuid,
  add column if not exists featured boolean not null default false,
  add column if not exists new_arrival boolean not null default false,
  add column if not exists tags text[] not null default '{}',
  add column if not exists specifications jsonb not null default '{}'::jsonb;

do $column$
begin
  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'products'
      and column_name = 'price_kobo'
  ) then
    alter table public.products
      add column price_kobo bigint
      generated always as (
        case
          when price_ngn is null then null
          else price_ngn::bigint * 100
        end
      ) stored;
  end if;
end;
$column$;

alter table public.products
  alter column status set default 'draft';

do $guard$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.products'::regclass
      and conname = 'products_status_check'
  ) then
    alter table public.products
      add constraint products_status_check
      check (status in ('draft', 'published', 'unpublished', 'archived'));
  end if;
end;
$guard$;

do $guard$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.products'::regclass
      and conname = 'products_promo_price_valid'
  ) then
    alter table public.products
      add constraint products_promo_price_valid
      check (
        promo_price_ngn is null
        or (
          promo_price_ngn >= 0
          and price_ngn is not null
          and promo_price_ngn < price_ngn
        )
      );
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.products'::regclass
      and conname = 'products_display_background_check'
  ) then
    alter table public.products
      add constraint products_display_background_check
      check (display_background in ('auto', 'red', 'white', 'split'));
  end if;
end;
$guard$;
-- price_ngn is canonical; price_kobo is generated as price_ngn * 100.
alter table public.products
  alter column price_ngn drop not null;

alter table public.product_variants
  add column if not exists sku text,
  add column if not exists price_kobo bigint,
  add column if not exists sole_type text,
  add column if not exists surface text,
  add column if not exists active boolean not null default true,
  add column if not exists display_order integer not null default 0,
  add column if not exists reserved_quantity integer not null default 0,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

-- Availability and reservation arithmetic require a known reservation count.
-- A NULL means no reserved stock was recorded, so initialize only NULL values
-- to zero; preserve every known reservation and stock_quantity exactly.
do $inventory_guard$
begin
  if exists (
    select 1
    from public.product_variants
    where stock_quantity is null
      or stock_quantity < 0
    or (
      reserved_quantity is not null
      and (reserved_quantity < 0 or reserved_quantity > stock_quantity)
    )
  ) then
    raise exception
      '0029 cannot apply: existing variant stock/reserved quantities violate the non-negative reservation bounds.';
  end if;
end;
$inventory_guard$;

update public.product_variants
set reserved_quantity = 0
where reserved_quantity is null;

alter table public.product_variants
  alter column reserved_quantity set default 0,
  alter column reserved_quantity set not null,
  alter column stock_quantity set default 0;

do $guard$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.product_variants'::regclass
      and conname = 'product_variants_stock_quantity_check'
  ) then
    alter table public.product_variants
      add constraint product_variants_stock_quantity_check
      check (stock_quantity >= 0);
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.product_variants'::regclass
      and conname = 'product_variants_reserved_quantity_check'
  ) then
    alter table public.product_variants
      add constraint product_variants_reserved_quantity_check
      check (reserved_quantity >= 0 and reserved_quantity <= stock_quantity);
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.product_variants'::regclass
      and conname = 'product_variants_price_kobo_check'
  ) then
    alter table public.product_variants
      add constraint product_variants_price_kobo_check
      check (price_kobo is null or price_kobo >= 0);
  end if;
end;
$guard$;

create unique index if not exists product_variants_sku_uidx
  on public.product_variants (sku)
  where sku is not null;

create unique index if not exists product_variants_options_uidx
  on public.product_variants (
    product_id,
    coalesce(size, ''),
    coalesce(colour, ''),
    coalesce(sole_type, ''),
    coalesce(surface, '')
  );

create index if not exists product_variants_product_order_idx
  on public.product_variants (product_id, display_order);

create or replace function public.prevent_store_product_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if exists (
    select 1
    from public.order_items oi
    where oi.product_id = old.id
  ) then
    raise exception 'Cannot delete a product referenced by order_items';
  end if;

  return old;
end;
$function$;

alter function public.prevent_store_product_delete() owner to postgres;
revoke all on function public.prevent_store_product_delete() from public, anon, authenticated;

drop trigger if exists prevent_store_product_delete on public.products;
create trigger prevent_store_product_delete
before delete on public.products
for each row
execute function public.prevent_store_product_delete();

drop policy if exists "Public can read active products" on public.products;
drop policy if exists "Shop staff manage products" on public.products;
drop policy if exists "Public can read variants for active products" on public.product_variants;
drop policy if exists "Shop staff manage variants" on public.product_variants;

drop policy if exists "Public can read active products" on public.products;
create policy "Public can read active products"
on public.products
for select
to anon, authenticated
using (
  active = true
  and status = 'published'
);

drop policy if exists "Shop staff manage products" on public.products;
create policy "Shop staff manage products"
on public.products
for all
to authenticated
using (public.has_store_role())
with check (public.has_store_role());

drop policy if exists "Public can read published products" on public.products;

drop policy if exists "Public can read active variants for active products" on public.product_variants;

drop policy if exists "Public can read variants for active products" on public.product_variants;

drop policy if exists "Public can read variants for active products" on public.product_variants;
create policy "Public can read variants for active products"
on public.product_variants
for select
to anon, authenticated
using (
  active = true
  and exists (
    select 1
    from public.products p
    where p.id = product_variants.product_id
      and p.active = true
      and p.status = 'published'
  )
);

drop policy if exists "Shop staff manage variants" on public.product_variants;
create policy "Shop staff manage variants"
on public.product_variants
for all
to authenticated
using (public.has_store_role())
with check (public.has_store_role());

insert into public.store_migration_snapshots (
  migration_name,
  phase,
  products_count,
  order_items_count,
  null_product_id_order_items_count,
  products_state_hash,
  variants_state_hash
)
select
  '0029',
  'after',
  (select count(*) from public.products),
  (select count(*) from public.order_items),
  (select count(*) from public.order_items where product_id is null),
  (
    select md5(
      coalesce(
        string_agg(
          jsonb_build_array(
            p.id,
            to_jsonb(p) -> 'name',
            to_jsonb(p) -> 'slug',
            to_jsonb(p) -> 'active',
            to_jsonb(p) -> 'status',
            to_jsonb(p) -> 'price_ngn',
            to_jsonb(p) -> 'promo_price_ngn'
          )::text,
          E'\n' order by p.id
        ),
        ''
      )
    )
    from public.products p
  ),
  (
    select md5(
      coalesce(
        string_agg(
          jsonb_build_array(
            v.id,
            v.product_id,
            to_jsonb(v) -> 'stock_quantity',
            coalesce(to_jsonb(v) ->> 'reserved_quantity', '0')
          )::text,
          E'\n' order by v.id
        ),
        ''
      )
    )
    from public.product_variants v
  );

commit;
