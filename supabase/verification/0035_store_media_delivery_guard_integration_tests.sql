-- Rollback-only integration test with temporary fixture rows; never treat as
-- a read-only postflight or commit this transaction.
begin;

do $fixture_guard$
begin
  if exists (
    select 1
    from public.media_items
    where id in (
      '10000000-0000-4000-8000-000000000001',
      '10000000-0000-4000-8000-000000000002',
      '10000000-0000-4000-8000-000000000003'
    )
  ) or exists (
    select 1
    from public.products
    where id in (
      '20000000-0000-4000-8000-000000000001',
      '20000000-0000-4000-8000-000000000002'
    )
      or slug in ('0035-draft-test-product', '0035-published-test-product')
  ) or exists (
    select 1
    from public.product_variants
    where id = '30000000-0000-4000-8000-000000000002'
      or sku = '0035-PUBLISHED-M'
  ) then
    raise exception 'A fixed 0035 integration-test fixture is already in use.';
  end if;
end;
$fixture_guard$;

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
  );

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
  );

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
);

insert into storage.objects (bucket_id, name, metadata)
values
  ('efcc-media', '0035/draft-store.jpg', '{"mimetype":"image/jpeg","size":10}'::jsonb),
  ('efcc-media', '0035/published-store.jpg', '{"mimetype":"image/jpeg","size":10}'::jsonb);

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
  );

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

rollback;
