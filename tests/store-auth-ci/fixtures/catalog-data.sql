-- Synthetic-only rows used by the disposable local authorization workflow.
insert into public.products (id, name, slug, price_ngn, active, status) values
  ('10000000-0000-4000-8000-000000000001', 'CI Published Product', 'ci-published', 100, true, 'published'),
  ('10000000-0000-4000-8000-000000000002', 'CI Inactive Product', 'ci-inactive', 100, false, 'published'),
  ('10000000-0000-4000-8000-000000000003', 'CI Unpublished Product', 'ci-unpublished', 100, true, 'unpublished');

insert into public.product_variants (
  id, product_id, size, colour, sku, price_kobo, stock_quantity, reserved_quantity, active, display_order
) values
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'M', 'Red', 'CI-PUBLISHED', 10000, 7, 2, true, 1),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'L', 'Red', 'CI-INACTIVE-VARIANT', 10000, 5, 1, false, 2),
  ('20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000002', 'M', 'Black', 'CI-INACTIVE-PRODUCT', 10000, 9, 0, true, 1),
  ('20000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000003', 'S', 'White', 'CI-UNPUBLISHED-PRODUCT', 10000, 4, 0, true, 1);
