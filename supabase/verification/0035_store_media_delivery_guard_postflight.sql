insert into public.media_items (
  id,
  title,
  media_type,
  category,
  published,
  usage_scope,
  storage_path,
  uploaded_by
)
values
  (
    '10000000-0000-4000-8000-000000000001',
    '0035 Draft Store Media',
    'image',
    'Store',
    true,
    'library',
    '0035/draft-store.jpg',
    null
  ),
  (
    '10000000-0000-4000-8000-000000000002',
    '0035 Unlinked Library Media',
    'image',
    'General Club Photography',
    true,
    'library',
    '0035/unlinked.jpg',
    null
  ),
  (
    '10000000-0000-4000-8000-000000000003',
    '0035 Published Store Media',
    'image',
    'Store',
    false,
    'library',
    '0035/published-store.jpg',
    null
  )
on conflict (id) do update
set
  title = excluded.title,
  published = excluded.published,
  usage_scope = excluded.usage_scope,
  storage_path = excluded.storage_path;

insert into public.products (
  id,
  name,
  slug,
  status,
  active,
  price_ngn,
  image_urls,
  category,
  sku
)
values
  (
    '20000000-0000-4000-8000-000000000001',
    '0035 Draft Test Product',
    '0035-draft-test-product',
    'draft',
    false,
    null,
    '{}',
    'Jerseys and Football Kits',
    null
  ),
  (
    '20000000-0000-4000-8000-000000000002',
    '0035 Published Test Product',
    '0035-published-test-product',
    'draft',
    false,
    1000,
    '{}',
    'Jerseys and Football Kits',
    null
  )
on conflict (id) do update
set
  name = excluded.name,
  status = excluded.status,
  active = excluded.active,
  price_ngn = excluded.price_ngn;

insert into public.product_variants (
  id,
  product_id,
  size,
  colour,
  sku,
  stock_quantity,
  active,
  display_order
)
values (
  '30000000-0000-4000-8000-000000000002',
  '20000000-0000-4000-8000-000000000002',
  'M',
  'Red',
  '0035-PUBLISHED-M',
  1,
  true,
  0
)
on conflict (id) do update
set
  sku = excluded.sku,
  stock_quantity = excluded.stock_quantity,
  active = excluded.active;

insert into public.store_product_images (
  product_id,
  media_id,
  display_order,
  is_primary,
  alt_text
)
values
  (
    '20000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000001',
    0,
    true,
    'Draft product test image'
  ),
  (
    '20000000-0000-4000-8000-000000000002',
    '10000000-0000-4000-8000-000000000003',
    0,
    true,
    'Published product test image'
  )
on conflict (product_id, media_id) do nothing;

update public.products
set
  status = 'published',
  active = true
where id = '20000000-0000-4000-8000-000000000002';

set local role anon;

select
  public.can_read_store_media('10000000-0000-4000-8000-000000000001')
    as draft_store_media_readable,
  public.can_read_store_media('10000000-0000-4000-8000-000000000002')
    as unlinked_media_readable,
  public.can_read_store_media('10000000-0000-4000-8000-000000000003')
    as published_store_media_readable;

select
  id
from public.media_items
where id in (
  '10000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000002',
  '10000000-0000-4000-8000-000000000003'
)
order by id;

do $verification$
begin
  if public.can_read_store_media('10000000-0000-4000-8000-000000000001') then
    raise exception 'Draft-only store media must not be readable by anon';
  end if;
  if not public.can_read_store_media('10000000-0000-4000-8000-000000000002') then
    raise exception 'Unlinked library media must remain readable by anon';
  end if;
  if not public.can_read_store_media('10000000-0000-4000-8000-000000000003') then
    raise exception 'Published active store media must be readable by anon';
  end if;
  if exists (
    select 1
    from public.media_items
    where id = '10000000-0000-4000-8000-000000000001'
  ) then
    raise exception 'Draft-only store media escaped RLS for anon';
  end if;
  if not exists (
    select 1
    from public.media_items
    where id = '10000000-0000-4000-8000-000000000002'
  ) then
    raise exception 'Unlinked published library media is not readable by anon';
  end if;
  if not exists (
    select 1
    from public.media_items
    where id = '10000000-0000-4000-8000-000000000003'
  ) then
    raise exception 'Published active store media is not readable by anon';
  end if;
end;
$verification$;
