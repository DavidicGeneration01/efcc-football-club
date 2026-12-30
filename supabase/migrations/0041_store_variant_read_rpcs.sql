-- Forward-only read APIs for Store variants. Do not expose exact stock counts
-- through public or ordinary authenticated base-table SELECT privileges.
begin;

do $preflight$
begin
  if to_regclass('public.products') is null
    or to_regclass('public.product_variants') is null
    or to_regprocedure('auth.uid()') is null
    or to_regprocedure('public.has_store_role()') is null then
    raise exception '0041 preflight: Store catalog or authorization dependency is missing';
  end if;
  if to_regprocedure('public.store_public_product_variants(uuid[])') is not null
    or to_regprocedure('public.store_admin_product_variants(uuid[])') is not null then
    raise exception '0041 preflight: a variant read RPC already exists; inspect its definition and privileges';
  end if;
  if has_column_privilege('anon','public.product_variants','stock_quantity','SELECT')
    or has_column_privilege('anon','public.product_variants','reserved_quantity','SELECT')
    or has_column_privilege('authenticated','public.product_variants','stock_quantity','SELECT')
    or has_column_privilege('authenticated','public.product_variants','reserved_quantity','SELECT') then
    raise exception '0041 preflight: public or authenticated base-table access exposes exact variant inventory';
  end if;
end;
$preflight$;

create function public.store_public_product_variants(p_product_ids uuid[])
returns table (
  id uuid,
  product_id uuid,
  size text,
  colour text,
  price_kobo bigint,
  display_order integer,
  available boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  if p_product_ids is null or cardinality(p_product_ids) > 100 then
    raise exception using errcode = '22023', message = 'A list of at most 100 product IDs is required';
  end if;

  return query
  select
    v.id,
    v.product_id,
    v.size,
    v.colour,
    v.price_kobo,
    v.display_order,
    v.stock_quantity > v.reserved_quantity
  from public.product_variants as v
  join public.products as p on p.id = v.product_id
  where v.product_id = any (p_product_ids)
    and v.active = true
    and p.active = true
    and p.status = 'published'
  order by v.product_id, v.display_order, v.id;
end;
$function$;

alter function public.store_public_product_variants(uuid[]) owner to postgres;
revoke all on function public.store_public_product_variants(uuid[])
  from public, anon, authenticated, service_role;
grant execute on function public.store_public_product_variants(uuid[])
  to anon, authenticated;

create function public.store_admin_product_variants(p_product_ids uuid[])
returns table (
  id uuid,
  product_id uuid,
  size text,
  colour text,
  sku text,
  price_kobo bigint,
  stock_quantity integer,
  reserved_quantity integer,
  active boolean,
  display_order integer
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or not public.has_store_role() then
    raise exception using errcode = '42501', message = 'Store staff access is required';
  end if;
  if p_product_ids is null or cardinality(p_product_ids) > 500 then
    raise exception using errcode = '22023', message = 'A list of at most 500 product IDs is required';
  end if;

  return query
  select
    v.id,
    v.product_id,
    v.size,
    v.colour,
    v.sku,
    v.price_kobo,
    v.stock_quantity,
    v.reserved_quantity,
    v.active,
    v.display_order
  from public.product_variants as v
  where v.product_id = any (p_product_ids)
  order by v.product_id, v.display_order, v.id;
end;
$function$;

alter function public.store_admin_product_variants(uuid[]) owner to postgres;
revoke all on function public.store_admin_product_variants(uuid[])
  from public, anon, authenticated, service_role;
grant execute on function public.store_admin_product_variants(uuid[])
  to authenticated;

commit;
