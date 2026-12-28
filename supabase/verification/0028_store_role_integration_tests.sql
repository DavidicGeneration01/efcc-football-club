-- Rollback-only DML permission probes; this is not a read-only verification.
-- Substitute real user UUIDs. Each probe has its own BEGIN/ROLLBACK; never add
-- COMMIT or leave a probe transaction open.

-- Rollback-only RLS and role integration tests. Never run as a read-only
-- preflight or postflight, and never remove the transaction rollbacks.
begin;

select set_config('request.jwt.claim.sub', '<ADMIN_USER_ID>', true);
set local role authenticated;

insert into public.products (
  name,
  slug,
  description,
  price_ngn,
  image_urls,
  category,
  active
)
values (
  'Admin Store RLS Verification',
  'admin-store-rls-verification',
  'Temporary verification row',
  100,
  '{}',
  null,
  false
)
returning id;

rollback;

begin;

select set_config('request.jwt.claim.sub', '<SHOP_MANAGER_USER_ID>', true);
set local role authenticated;

insert into public.products (
  name,
  slug,
  description,
  price_ngn,
  image_urls,
  category,
  active
)
values (
  'Shop Manager Store RLS Verification',
  'shop-manager-store-rls-verification',
  'Temporary verification row',
  100,
  '{}',
  null,
  false
)
returning id;

select count(*) as shop_manager_visible_role_rows
from public.user_roles;

rollback;

begin;

select set_config('request.jwt.claim.sub', '<SHOP_MANAGER_USER_ID>', true);
set local role authenticated;

insert into public.matches (
  opponent,
  status,
  published
)
values (
  'Shop Manager Forbidden Verification',
  'upcoming',
  false
);

rollback;

begin;

select set_config('request.jwt.claim.sub', '<SHOP_MANAGER_USER_ID>', true);
set local role authenticated;

insert into public.news (
  title,
  slug,
  body,
  status
)
values (
  'Shop Manager Forbidden Verification',
  'shop-manager-forbidden-verification',
  'This insert must be denied',
  'draft'
);

rollback;

begin;

set local role anon;

insert into public.products (
  name,
  slug,
  description,
  price_ngn,
  image_urls,
  category,
  active
)
values (
  'Anonymous Store RLS Verification',
  'anonymous-store-rls-verification',
  'This insert must be denied',
  100,
  '{}',
  null,
  false
);

rollback;

begin;

select set_config('request.jwt.claim.sub', '<CUSTOMER_USER_ID>', true);
set local role authenticated;

insert into public.products (
  name,
  slug,
  description,
  price_ngn,
  image_urls,
  category,
  active
)
values (
  'Customer Store RLS Verification',
  'customer-store-rls-verification',
  'This insert must be denied',
  100,
  '{}',
  null,
  false
);

rollback;

begin;

select set_config('request.jwt.claim.sub', '<SHOP_MANAGER_USER_ID>', true);
set local role authenticated;

update public.orders
set status = 'cancelled'
where id = '00000000-0000-0000-0000-000000000000';

rollback;

begin;

select set_config('request.jwt.claim.sub', '<CUSTOMER_USER_ID>', true);
set local role authenticated;

update public.orders
set status = 'cancelled'
where id = '00000000-0000-0000-0000-000000000000';

rollback;
