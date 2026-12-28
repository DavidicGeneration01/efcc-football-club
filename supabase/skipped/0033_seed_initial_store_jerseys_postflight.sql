-- Parked verification for the excluded 0033 product seed migration.
do $verification$
begin
  if (
    select count(*)
    from public.products
    where slug in (
      'efcc-red-home-jersey',
      'efcc-white-away-kit',
      'efcc-white-alternative-jersey'
    )
  ) <> 3 then
    raise exception 'Exactly three initial jersey products must exist';
  end if;

  if exists (
    select 1
    from public.products
    where slug in (
      'efcc-red-home-jersey',
      'efcc-white-away-kit',
      'efcc-white-alternative-jersey'
    )
    and (
      status <> 'unpublished'
      or active <> false
      or promo_price_ngn is not null
      or display_background <> 'auto'
      or price_ngn is not null
      or sku is not null
    )
  ) then
    raise exception 'Initial jersey products must remain unpublished with no seed price or SKU';
  end if;

  if exists (
    select 1
    from public.product_variants
    where product_id in (
      select id
      from public.products
      where slug in (
        'efcc-red-home-jersey',
        'efcc-white-away-kit',
        'efcc-white-alternative-jersey'
      )
    )
  ) then
    raise exception 'Initial jersey seed must not create variants';
  end if;

  if exists (
    select 1
    from public.store_product_images
    where product_id in (
      select id
      from public.products
      where slug in (
        'efcc-red-home-jersey',
        'efcc-white-away-kit',
        'efcc-white-alternative-jersey'
      )
    )
  ) then
    raise exception 'Initial jersey seed must not create image records';
  end if;
end;
$verification$;

select
  p.name,
  p.slug,
  p.status,
  p.active,
  p.price_ngn,
  p.sku,
  parent_category.slug as category_slug,
  subcategory.slug as subcategory_slug
from public.products p
join public.store_categories parent_category
  on parent_category.id = p.category_id
join public.store_categories subcategory
  on subcategory.id = p.subcategory_id
where p.slug in (
  'efcc-red-home-jersey',
  'efcc-white-away-kit',
  'efcc-white-alternative-jersey'
)
order by p.slug;

begin;
set local role anon;

select count(*) as anon_visible_seed_products
from public.products
where slug in (
  'efcc-red-home-jersey',
  'efcc-white-away-kit',
  'efcc-white-alternative-jersey'
)
and status = 'published';

rollback;

do $verification$
declare
  before_row record;
  after_row record;
begin
  select *
  into before_row
  from public.store_migration_snapshots
  where migration_name = '0033'
    and phase = 'before'
  order by id desc
  limit 1;

  select *
  into after_row
  from public.store_migration_snapshots
  where migration_name = '0033'
    and phase = 'after'
  order by id desc
  limit 1;

  if before_row.order_items_count is distinct from after_row.order_items_count
    or before_row.null_product_id_order_items_count is distinct from after_row.null_product_id_order_items_count
  then
    raise exception '0033 changed order_items invariants';
  end if;

  if after_row.products_count < before_row.products_count
    or after_row.products_count > before_row.products_count + 3
  then
    raise exception '0033 added an unexpected number of products';
  end if;
end;
$verification$;
