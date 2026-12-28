
# EFCC Store implementation and deployment notes

This document describes the local Store implementation. It is not authorization
to connect to Supabase, apply migrations, enable checkout, or initiate payments.
Production remains unmodified and is not approved for deployment.

## Active migration sequence

The Store migration sequence is:

1. `0028_store_role_wrapper.sql`
2. `0029_store_core_schema.sql`
3. `0030_store_support_tables.sql`
4. `0031_profile_signup_trigger.sql`
5. `0032_store_pricing_and_publish_guard.sql`
6. `0034_store_media_reference_cleanup.sql`
7. `0035_store_media_delivery_guard.sql`
8. `0036_paystack_checkout.sql`
9. `0037_store_media_admin_access.sql`

Migration `0027_decommission_youtube_livestreaming.sql` and migration
`0033_seed_initial_store_jerseys.sql` remain under `supabase/skipped/` and must
not be moved into the active migration directory. The three initial jersey
products are not inserted or updated by this rollout.

Migration `0034` extends media deletion safeguards. Store-image references are
serialized with media cleanup and require an existing object in the private
`efcc-media` bucket. Do not remove the bucket, change its privacy, loosen its
MIME restrictions, or bypass its RLS policies.

Migration `0032` also provides the atomic staff product-save function used by
the admin editor. It preserves existing inventory quantities, validates
published variant prices, and applies the existing publish guard before a
product becomes visible.

## Payment and inventory rules

- Checkout accepts variant IDs and quantities only. The database calculates
  current prices, delivery fees, and available stock while reserving inventory.
- Customer identity is taken from the authenticated server session and checked
  against the Supabase account email in the database function.
- A verified Paystack success sets `paid`/`paid`, or `processing`/`paid` when
  the complete quantity requires staff stock review.
- A verified payment failure sets `cancelled`/`failed`; reservation expiry sets
  `cancelled`/`expired`. Both release reservations through controlled functions.
- Staff cannot manually cancel a Paystack order. Delivery moves
  `processing` → `shipped` → `completed`; `completed` means delivery confirmed.
- A refund changes the order/payment state only after provider confirmation.
  Refunds do not restock inventory. Restocking requires a staff-recorded,
  accepted physical return inspection (`after_return` policy).
- Store staff can create and edit products atomically, maintain variants and
  select a Media Library image. New products default to draft; only explicit
  publication is allowed, and the database validates publish prerequisites.
  Product editing never changes stock or reservation quantities. Inventory
  changes use the audited stock-adjustment workflow.
- Webhooks use the raw-body Paystack signature, provider verification for charge
  events, payload-hash replay checks, and database idempotency.
- Checkout and refunds are disabled unless explicitly enabled with test-mode
  credentials. The application rejects live Paystack keys.

## Environment-variable names

Configure values in the hosting environment; do not commit secret values.

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL used by the application |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Browser-safe Supabase publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only key for controlled payment RPCs |
| `SITE_URL` | Canonical site origin used to build the payment callback URL |
| `STORE_CHECKOUT_ENABLED` | Must remain `false` until checkout is deliberately enabled |
| `PAYSTACK_MODE` | Use `test` for the implemented flow |
| `PAYSTACK_SECRET_KEY` | Server-only Paystack test secret (`sk_test_…`); live keys are rejected |
| `STORE_EXPIRY_CRON_SECRET` | Server-only bearer secret of at least 32 characters |

Never prefix service-role, Paystack, or cron secrets with `NEXT_PUBLIC_`. Do not
enable real payments or set `STORE_CHECKOUT_ENABLED=true` as part of this
preparation.

## Routes and operational scheduling

- Checkout: `POST /api/store/checkout`
- Paystack callback: `GET /api/store/paystack/callback`
- Paystack webhook: `POST /api/store/paystack/webhook`
- Reservation expiry: `GET /api/cron/store-reservations`
- Staff order and inventory work: `/admin/store`
- Customer order history: `/account` and `/account/orders/{id}`

Reservation expiry is intentionally an external scheduled operation, not a
database migration. When separately authorized and configured, call the expiry
route every few minutes with `Authorization: Bearer <STORE_EXPIRY_CRON_SECRET>`.
Do not put the secret in a URL or schedule SQL in the database.

The Paystack webhook endpoint must be configured in the Paystack test
environment. The callback URL is generated from `SITE_URL`; test the full
redirect and webhook lifecycle before considering any checkout activation.

## Local validation

Read-only SQL scripts are named `*_preflight.sql` and `*_postflight.sql`.
They inspect prerequisites, schema, policies, grants, references, and data
aggregates; they do not modify records. Run them only against an explicitly
chosen disposable local PostgreSQL project for implementation testing.

| Migration | Preflight | Postflight | Rollback-only test |
| --- | --- | --- | --- |
| 0028 | `0028_store_role_preflight.sql` | `0028_store_role_postflight.sql` | `0028_store_role_integration_tests.sql` |
| 0029 | `0029_store_core_schema_preflight.sql` | `0029_store_core_schema_postflight.sql` | Preservation hashes are checked by postflight |
| 0030 | `0030_store_support_tables_preflight.sql` | `0030_store_support_tables_postflight.sql` | `0030_store_support_tables_integration_tests.sql` |
| 0031 | `0031_profile_signup_preflight.sql` | `0031_profile_signup_postflight.sql` | `0031_profile_signup_integration_tests.sql` |
| 0032 | `0032_store_pricing_publish_guard_preflight.sql` | `0032_store_pricing_publish_guard_postflight.sql` | `0032_store_pricing_publish_guard_integration_tests.sql` |
| 0034 | `0034_store_media_reference_cleanup_preflight.sql` | `0034_store_media_reference_cleanup_postflight.sql` | `0034_store_media_reference_cleanup_integration_tests.sql` |
| 0035 | `0035_store_media_delivery_guard_preflight.sql` | `0035_store_media_delivery_guard_postflight.sql` | `0035_store_media_delivery_guard_integration_tests.sql` |
| 0036 | `0036_paystack_checkout_preflight.sql` | `0036_paystack_checkout_postflight.sql` | `0036_paystack_checkout_integration_tests.sql` |
| 0037 | `0037_store_media_admin_access_preflight.sql` | `0037_store_media_admin_access_postflight.sql` | `0037_store_media_admin_access_integration_tests.sql` |

The following migration/verification files are currently untracked and must be
intentionally included in any future release:

- `supabase/migrations/0036_paystack_checkout.sql`
- `supabase/migrations/0037_store_media_admin_access.sql`
- `supabase/verification/0028_store_role_integration_tests.sql`
- `supabase/verification/0030_store_support_tables_integration_tests.sql`
- `supabase/verification/0031_profile_signup_integration_tests.sql`
- `supabase/verification/0032_store_pricing_publish_guard_integration_tests.sql`
- All three `0034_store_media_reference_cleanup_{preflight,postflight,integration_tests}.sql` scripts
- `supabase/verification/0035_store_media_delivery_guard_integration_tests.sql`
- All three `0036_paystack_checkout_{preflight,postflight,integration_tests}.sql` scripts
- All three `0037_store_media_admin_access_{preflight,postflight,integration_tests}.sql` scripts

The new application routes, product-management UI/helpers, tests, and this
deployment document are also untracked; include the application inventory
below intentionally. Keep rollback-only tests separate from read-only
preflight/postflight execution.

The Store application release inventory is:

- `app/api/store/checkout/route.ts`
- `app/api/store/paystack/callback/route.ts`
- `app/api/store/paystack/webhook/route.ts`
- `app/api/cron/store-reservations/route.ts`
- `app/api/admin/store/inventory/[id]/adjust/route.ts`
- `app/api/admin/store/orders/[id]/refund/route.ts`
- `app/api/admin/store/orders/[id]/return/route.ts`
- `app/api/admin/store/orders/[id]/status/route.ts`
- `app/api/admin/store/orders/[id]/stock-review/route.ts`
- `app/api/admin/store/products/route.ts`
- `app/api/admin/store/products/[id]/route.ts`
- `app/shop/page.tsx`
- `app/[section]/page.tsx`
- `app/account/page.tsx`
- `app/account/orders/[id]/page.tsx`
- `app/admin/(dashboard)/store/page.tsx`
- `app/admin/(dashboard)/store/products/page.tsx`
- `components/store/store-inventory-list.tsx`
- `components/store/store-order-list.tsx`
- `components/store/store-product-manager.tsx`
- `components/store/storefront.tsx`
- `lib/store/admin-products.ts`
- `lib/store/admin-api.ts`
- `lib/store/cart.ts`
- `lib/store/payment-provider.ts`
- `lib/store/paystack-core.ts`
- `lib/store/product-input.ts`
- `lib/store/server.ts`
- `tests/store-admin-products.test.mjs`
- `tests/store-cart.test.mjs`
- `tests/store-paystack.test.mjs`
- `docs/STORE_DEPLOYMENT.md`

Scripts named `*_integration_tests.sql` contain temporary DML and must be
treated as rollback-only tests, not read-only checks. Each such script must
start a transaction and end with `ROLLBACK`; never run them against Production.

Docker and Podman are unavailable. PostgreSQL 17.12 is installed and its
service is running; `pg_isready` confirms that loopback port 5432 accepts
connections. The local `psql` connection is blocked because no password source
is visible to this session (`fe_sendauth: no password supplied`), and the
standard `%APPDATA%\postgresql\pgpass.conf` file is not present. No disposable
database was created and no migration or SQL verification script was executed.
Configure local authentication without sharing its password, then create and
use a disposable database only. A plain PostgreSQL instance is not a Supabase
runtime; its auth and Storage compatibility must be established locally before
interpreting migration/RLS test results.

Paystack end-to-end tests are also unverified. The local environment has no
Paystack test secret or Supabase service-role key, and the configured Supabase
URL is hosted rather than a disposable local project. Do not use that URL for
these tests. Configure test credentials only in a separate authorized local
test environment; do not enable checkout or initiate live payments.

## Deployment gate and recovery

Before any Production deployment is considered:

1. Obtain explicit deployment authorization and confirm the target migration
   history and current read-only preflight results for that target.
2. Review preservation counts and hashes for products, variants, customers,
   orders, order items, inventory, and media references.
3. Run the complete migration sequence and rollback-only integration tests on
   a disposable local database with representative legacy data.
4. Resolve all SQL, application, security, and operational blockers; verify
   webhook delivery, timeout/failure handling, expiry scheduling, staff access,
   and customer ownership in the non-Production test environment.
5. Intentionally include the active migrations, matching verification scripts,
   application routes/components/helpers, tests, and this deployment document
   in the release. Do not include the parked `0027` or `0033` files in the
   active migration directory.
6. Only after separate approval, run the target's read-only preflight and review
   its actual output before applying anything. Run postflight immediately after
   an authorized application and compare preservation aggregates.

Apply migrations in the listed order only after a backup and a reviewed
read-only preflight. Keep checkout disabled during schema and application
deployment. After postflight passes, deploy the application and verify staff
and customer access; configure the reservation-expiry schedule and Paystack
webhook only after the non-Production lifecycle has passed. Checkout activation
requires separate authorization.

If a migration fails, stop the sequence and retain the database's migration
history and transaction error. Do not edit migration history, reset the
database, or retry against Production without reviewing the cause. These files
use transactions, but a failed postflight after a committed migration is not a
reason to reset or delete Store data: keep checkout disabled and use a reviewed,
forward-only correction after explicit approval. Restore from a backup only
through an independently approved recovery procedure.

The product editor and order filtering/pagination are implemented locally but
remain unverified against PostgreSQL and authenticated Supabase sessions.
PostgreSQL execution, Paystack test-mode end-to-end checks, and live target
preflight have not been performed. Do not enable customer checkout until these
blockers have been resolved and reviewed.
