-- Read-only: every returned product must be reviewed before applying 0032.
-- Existing published products are not changed by the migration; 0032 will
-- refuse to apply while any published product violates these requirements.
select
  p.id as product_id,
  p.name,
  p.slug,
  p.active,
  p.status,
  p.price_ngn,
  case when p.active is distinct from true then 'not_active' end as inactive_violation,
  case when p.price_ngn is null or p.price_ngn <= 0 then 'non_positive_price' end as price_violation,
  case when not exists (
    select 1
    from public.product_variants pv
    where pv.product_id = p.id
      and pv.active = true
      and pv.sku is not null
      and btrim(pv.sku) <> ''
  ) then 'missing_active_sku_variant' end as variant_violation,
  case when exists (
    select 1
    from public.product_variants pv
    where pv.product_id = p.id
      and pv.active = true
      and pv.price_kobo is not null
      and (pv.price_kobo <= 0 or pv.price_kobo % 100 <> 0)
  ) then 'invalid_active_variant_price' end as variant_price_violation,
  case when not exists (
    select 1
    from public.store_product_images spi
    where spi.product_id = p.id
  ) then 'missing_store_image' end as image_violation
from public.products p
where p.status = 'published'
  and (
    p.active is distinct from true
    or p.price_ngn is null
    or p.price_ngn <= 0
    or not exists (
      select 1
      from public.product_variants pv
      where pv.product_id = p.id
        and pv.active = true
        and pv.sku is not null
        and btrim(pv.sku) <> ''
    )
    or exists (
      select 1
      from public.product_variants pv
      where pv.product_id = p.id
        and pv.active = true
        and pv.price_kobo is not null
        and (pv.price_kobo <= 0 or pv.price_kobo % 100 <> 0)
    )
    or not exists (
      select 1
      from public.store_product_images spi
      where spi.product_id = p.id
    )
  )
order by p.id;

select
  count(*) as published_product_count,
  count(*) filter (where p.active is distinct from true) as inactive_published_count,
  count(*) filter (
    where p.price_ngn is null or p.price_ngn <= 0
  ) as non_positive_price_count,
  count(*) filter (
    where not exists (
      select 1
      from public.product_variants pv
      where pv.product_id = p.id
        and pv.active = true
        and pv.sku is not null
        and btrim(pv.sku) <> ''
    )
  ) as missing_active_sku_variant_count,
  count(*) filter (
    where exists (
      select 1
      from public.product_variants pv
      where pv.product_id = p.id
        and pv.active = true
        and pv.price_kobo is not null
        and (pv.price_kobo <= 0 or pv.price_kobo % 100 <> 0)
    )
  ) as invalid_active_variant_price_count,
  count(*) filter (
    where not exists (
      select 1
      from public.store_product_images spi
      where spi.product_id = p.id
    )
  ) as missing_store_image_count
from public.products p
where p.status = 'published';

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
      'id', 'name', 'slug', 'active', 'status', 'price_ngn'
    ))
    or (table_name = 'product_variants' and column_name in (
      'product_id', 'active', 'sku', 'price_kobo'
    ))
    or (table_name = 'store_product_images' and column_name in (
      'product_id', 'media_id'
    ))
  )
order by table_name, column_name;

select
  c.conname as constraint_name,
  pg_get_constraintdef(c.oid, true) as definition,
  c.convalidated
from pg_constraint c
where c.conrelid = 'public.products'::regclass
  and c.conname in (
    'products_published_requires_price_check',
    'products_status_check'
  )
order by c.conname;

select
  c.relname as table_name,
  t.tgname as trigger_name,
  pg_get_triggerdef(t.oid, true) as definition
from pg_trigger t
join pg_class c on c.oid = t.tgrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in (
    'products', 'product_variants', 'store_product_images'
  )
  and not t.tgisinternal
order by c.relname, t.tgname;
