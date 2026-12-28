do $preflight$
declare
  v_missing text;
begin
  select string_agg(required.table_name || '.' || required.column_name, ', ')
  into v_missing
  from (
    values
      ('products', 'id'),
      ('products', 'name'),
      ('products', 'slug'),
      ('products', 'description'),
      ('products', 'price_ngn'),
      ('products', 'image_urls'),
      ('products', 'category'),
      ('products', 'sku'),
      ('products', 'active'),
      ('products', 'created_at'),
      ('products', 'updated_at'),
      ('product_variants', 'id'),
      ('product_variants', 'product_id'),
      ('product_variants', 'size'),
      ('product_variants', 'colour'),
      ('product_variants', 'stock_quantity'),
      ('orders', 'id'),
      ('orders', 'customer_name'),
      ('orders', 'customer_email'),
      ('orders', 'customer_phone'),
      ('orders', 'delivery_address'),
      ('orders', 'total_ngn'),
      ('orders', 'status'),
      ('orders', 'payment_reference'),
      ('orders', 'created_at'),
      ('order_items', 'id'),
      ('order_items', 'order_id'),
      ('order_items', 'product_id'),
      ('order_items', 'product_name'),
      ('order_items', 'quantity'),
      ('order_items', 'unit_price_ngn')
  ) as required(table_name, column_name)
  left join information_schema.columns c
    on c.table_schema = 'public'
   and c.table_name = required.table_name
   and c.column_name = required.column_name
  where c.column_name is null;

  if v_missing is not null then
    raise exception '0029 preflight failed; missing baseline columns: %', v_missing;
  end if;
end;
$preflight$;

select
  table_name,
  column_name,
  data_type,
  is_nullable,
  column_default
from information_schema.columns
where table_schema = 'public'
  and (
    (table_name = 'products')
    or (table_name = 'product_variants')
    or (table_name = 'orders')
    or (table_name = 'order_items')
  )
order by table_name, ordinal_position;

select
  conname,
  pg_get_constraintdef(oid, true) as constraint_definition
from pg_constraint
where conrelid in (
  'public.products'::regclass,
  'public.product_variants'::regclass,
  'public.orders'::regclass,
  'public.order_items'::regclass
)
order by conrelid::regclass::text, conname;

select
  table_name,
  column_name,
  is_nullable
from information_schema.columns
where table_schema = 'public'
  and (
    (table_name = 'products' and column_name = 'price_ngn')
    or (table_name = 'orders' and column_name = 'total_ngn')
    or (table_name = 'order_items' and column_name = 'unit_price_ngn')
  )
order by table_name, column_name;

-- These duplicates would prevent 0029 from creating its unique indexes.
select sku, count(*) as duplicate_count
from public.product_variants
where sku is not null
group by sku
having count(*) > 1
order by sku;

select
  product_id,
  coalesce(size, '') as normalized_size,
  coalesce(colour, '') as normalized_colour,
  coalesce(to_jsonb(v) ->> 'sole_type', '') as normalized_sole_type,
  coalesce(to_jsonb(v) ->> 'surface', '') as normalized_surface,
  count(*) as duplicate_count
from public.product_variants v
group by
  product_id,
  coalesce(size, ''),
  coalesce(colour, ''),
  coalesce(to_jsonb(v) ->> 'sole_type', ''),
  coalesce(to_jsonb(v) ->> 'surface', '')
having count(*) > 1
order by product_id, normalized_size, normalized_colour;

select
  conname,
  pg_get_constraintdef(oid, true) as constraint_definition
from pg_constraint
where conrelid = 'public.orders'::regclass
  and conname = 'orders_status_check';

-- Capture these counts and hashes and compare them with the 0029 postflight.
-- The status key is read from the row JSON so this also works before the
-- status column exists. NULL/absent reservations normalize to zero because
-- 0029 initializes only unknown reservation values.
select
  (select count(*) from public.products) as products_count,
  (select count(*) from public.product_variants) as variants_count,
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
  ) as products_state_hash,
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
  ) as variants_stock_state_hash;

select
  to_jsonb(p) ->> 'status' as existing_store_status,
  p.active as legacy_active_status,
  count(*) as product_count
from public.products p
group by to_jsonb(p) ->> 'status', p.active
order by existing_store_status nulls first, p.active;

with variant_quantities as (
  select
    v.stock_quantity,
    to_jsonb(v) ->> 'reserved_quantity' as reserved_text
  from public.product_variants v
)
select
  count(*) filter (
    where reserved_text is null
  ) as null_or_missing_reserved_quantity_count,
  count(*) filter (
    where case
      when reserved_text ~ '^-?[0-9]+$'
        then reserved_text::numeric < 0
          or reserved_text::numeric > stock_quantity
      else reserved_text is not null
    end
  ) as invalid_existing_reserved_quantity_count,
  count(*) filter (
    where stock_quantity is null or stock_quantity < 0
  ) as invalid_existing_stock_quantity_count
from variant_quantities;

select
  table_name,
  column_name,
  data_type,
  is_nullable,
  column_default
from information_schema.columns
where table_schema = 'public'
  and (
    (table_name = 'products' and column_name in (
      'status', 'active', 'price_ngn', 'promo_price_ngn'
    ))
    or (table_name = 'product_variants' and column_name in (
      'stock_quantity', 'reserved_quantity'
    ))
  )
order by table_name, column_name;
