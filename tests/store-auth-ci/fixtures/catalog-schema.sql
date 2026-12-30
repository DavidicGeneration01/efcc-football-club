-- Purpose-built local fixture derived from migrations 0001, 0005, 0028, 0029,
-- and 0040. It contains only the auth role table/helper and Store catalog
-- surface required by migration 0041. Never apply this fixture to a hosted DB.
create extension if not exists pgcrypto with schema extensions;

create table public.user_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('super_admin','admin','editor','media_manager','shop_manager')),
  created_at timestamptz not null default now()
);
alter table public.user_roles enable row level security;
create policy "Users read own role" on public.user_roles
  for select to authenticated using (user_id = auth.uid());

create function public.has_staff_role(allowed_roles text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1 from public.user_roles
    where user_id = auth.uid() and role = any(allowed_roles)
  );
$function$;
alter function public.has_staff_role(text[]) owner to postgres;
revoke all on function public.has_staff_role(text[]) from public, anon;
grant execute on function public.has_staff_role(text[]) to authenticated;

-- Exact authorization wrapper from migration 0028.
create function public.has_store_role()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select public.has_staff_role(
    array['super_admin', 'admin', 'shop_manager']::text[]
  );
$function$;
revoke all on function public.has_store_role() from public, anon;
grant execute on function public.has_store_role() to authenticated;
alter function public.has_store_role() owner to postgres;

-- Products and variants follow the 0001 baseline and the relevant 0029
-- catalog columns/checks. The additional fields are those read by migration 0041.
create table public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  description text,
  price_ngn integer check (price_ngn is null or price_ngn >= 0),
  image_urls text[] not null default '{}',
  category text,
  sku text unique,
  active boolean not null default false,
  status text not null default 'draft' check (status in ('draft','published','unpublished','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  size text,
  colour text,
  sku text,
  price_kobo bigint check (price_kobo is null or price_kobo >= 0),
  stock_quantity integer not null default 0 check (stock_quantity >= 0),
  reserved_quantity integer not null default 0 check (reserved_quantity >= 0 and reserved_quantity <= stock_quantity),
  active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, size, colour)
);

alter table public.products enable row level security;
alter table public.product_variants enable row level security;

create policy "Public can read active products" on public.products
  for select to anon, authenticated using (active = true and status = 'published');
create policy "Shop staff manage products" on public.products
  for all to authenticated using (public.has_store_role()) with check (public.has_store_role());
create policy "Public can read variants for active products" on public.product_variants
  for select to anon, authenticated using (
    active = true and exists (
      select 1 from public.products p where p.id = product_variants.product_id
        and p.active = true and p.status = 'published'
    )
  );
create policy "Shop staff manage variants" on public.product_variants
  for all to authenticated using (public.has_store_role()) with check (public.has_store_role());

-- Migration 0005's final column-level SELECT boundary, followed by 0040's
-- final write revocations. No exact inventory SELECT grant is introduced here.
grant select on public.products to anon, authenticated;
revoke all privileges on table public.product_variants from public, anon, authenticated;
grant select (id, product_id, size, colour) on table public.product_variants to anon, authenticated;
grant insert, update, delete on table public.product_variants to authenticated;
revoke insert, update, delete on public.products, public.product_variants
  from public, anon, authenticated;

grant insert on public.user_roles to service_role;
