# Customer accounts, store readiness, and newsletter

## Customer accounts

Customer registration, sign-in, sign-out, email verification, password recovery,
profile-name updates, and account pages use the existing Supabase Auth server
client. Registration does not insert into `user_roles` or assign any staff role.
`/admin` continues to require a server-verified existing staff role.

The email callback route is `/auth/callback`. Configure the Supabase Auth
redirect allow-list to include the deployed site's
`/auth/callback?next=...` destination (and the local development callback when
needed). Set `SITE_URL` to the canonical public origin in production; auth
email links are built from this setting.

## Store and payment status

The current public Store is not connected to the existing `products` table and
has no catalogue, cart, checkout, payment provider, or verified payment
webhook. Do not accept orders or change an order to `paid` until a reviewed
server-side order-creation flow and payment-provider webhook verification are
implemented.

Migration `0019_customer_accounts_newsletter.sql` adds nullable
`orders.customer_id` ownership and customer-only read policies for an
authenticated user's own orders and order items. Historical orders remain
unlinked. Applying the migration alone does not provide checkout or populate
customer ownership; a future trusted server-side order process must associate
an order with its authenticated customer. No customer-write policy is added.

## Newsletter

The delayed signup prompt requires a separate affirmative checkbox and writes
only a normalized email and database-generated consent timestamp. A unique
case-insensitive index prevents duplicate subscriptions. RLS grants only
insertion to `anon` and `authenticated`; browser roles cannot query subscriber
records. The migration is forward-only and must be applied before the form can
persist subscriptions.

Email delivery, unsubscribe handling, subscriber administration, and provider
configuration are not implemented. The form tells visitors that delivery
setup is pending; captured opt-ins do not trigger email messages.

## Cookie preferences

The consent selection is stored in browser local storage and can be reopened
from the footer. Supabase Auth session cookies are necessary for account
sessions. Optional analytics and marketing categories default off. No
analytics or advertising scripts are currently configured; any future
integration must check saved consent before loading or setting optional
tracking.
