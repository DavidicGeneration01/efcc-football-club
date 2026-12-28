-- Parked: this seed migration is excluded from the active rollout.
do $seed_guard$
begin
  if not exists (
    select 1
    from public.store_categories
    where slug = 'jerseys-and-football-kits'
      and parent_id is null
  ) then
    raise exception 'Missing store category: jerseys-and-football-kits';
  end if;

  if (
    select count(*)
    from public.store_categories
    where slug in (
      'home-jersey',
      'away-jersey',
      'third-jersey'
    )
      and parent_id = (
        select id
        from public.store_categories
        where slug = 'jerseys-and-football-kits'
          and parent_id is null
      )
  ) <> 3 then
    raise exception 'Missing one or more EFCC jersey seed subcategories';
  end if;
end;
$seed_guard$;

insert into public.store_migration_snapshots (
  migration_name,
  phase,
  products_count,
  order_items_count,
  null_product_id_order_items_count
)
select
  '0033',
  'before',
  (select count(*) from public.products),
  (select count(*) from public.order_items),
  (select count(*) from public.order_items where product_id is null);

-- Seed only the three named products. No variants, SKUs, stock, prices,
-- descriptions, specifications or images are invented.
insert into public.products (
  name,
  slug,
  description,
  price_ngn,
  image_urls,
  category,
  category_id,
  subcategory_id,
  sku,
  status,
  active,
  promo_price_ngn,
  display_background,
  featured,
  new_arrival,
  tags,
  specifications
)
select
  seed.name,
  seed.slug,
  null,
  null,
  '{}'::text[],
  'Jerseys and Football Kits',
  parent_category.id,
  subcategory.id,
  null,
  'unpublished',
  false,
  null,
  'auto',
  false,
  false,
  '{}'::text[],
  '{}'::jsonb
from (
  values
    ('EFCC Red Home Jersey', 'efcc-red-home-jersey', 'home-jersey'),
    ('EFCC White Away Kit', 'efcc-white-away-kit', 'away-jersey'),
    ('EFCC White Alternative Jersey', 'efcc-white-alternative-jersey', 'third-jersey')
) as seed(name, slug, subcategory_slug)
join public.store_categories parent_category
  on parent_category.slug = 'jerseys-and-football-kits'
 and parent_category.parent_id is null
join public.store_categories subcategory
  on subcategory.slug = seed.subcategory_slug
 and subcategory.parent_id = parent_category.id
on conflict (slug) do nothing;

do $seed_guard$
begin
  if (
    select count(*)
    from public.products
    where slug in (
      'efcc-red-home-jersey',
      'efcc-white-away-kit',
      'efcc-white-alternative-jersey'
    )
      and category_id is not null
      and subcategory_id is not null
  ) <> 3 then
    raise exception 'Exactly 3 seeded jersey products must have category and subcategory IDs';
  end if;
end;
$seed_guard$;

insert into public.store_migration_snapshots (
  migration_name,
  phase,
  products_count,
  order_items_count,
  null_product_id_order_items_count
)
select
  '0033',
  'after',
  (select count(*) from public.products),
  (select count(*) from public.order_items),
  (select count(*) from public.order_items where product_id is null);
