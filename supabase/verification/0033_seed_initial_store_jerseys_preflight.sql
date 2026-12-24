select
  slug,
  name,
  status,
  active,
  sku,
  category_id,
  subcategory_id
from public.products
where slug in (
  'efcc-red-home-jersey',
  'efcc-white-away-kit',
  'efcc-white-alternative-jersey'
);

select
  slug,
  name,
  parent_id,
  active
from public.store_categories
where slug in (
  'jerseys-and-football-kits',
  'home-jersey',
  'away-jersey',
  'third-jersey'
)
order by slug;
