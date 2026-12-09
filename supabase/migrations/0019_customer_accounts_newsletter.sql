begin;

alter table public.orders
  add column customer_id uuid references auth.users(id) on delete set null;

create index orders_customer_history_idx
  on public.orders (customer_id, created_at desc)
  where customer_id is not null;

grant select on public.orders, public.order_items to authenticated;

create policy "Customers can read their own orders"
on public.orders
for select
to authenticated
using (customer_id = auth.uid());

create policy "Customers can read their own order items"
on public.order_items
for select
to authenticated
using (
  exists (
    select 1
    from public.orders o
    where o.id = order_items.order_id
      and o.customer_id = auth.uid()
  )
);

create table public.newsletter_subscriptions (
  id uuid primary key default gen_random_uuid(),
  email text not null
    check (
      char_length(email) between 3 and 254
      and email = lower(btrim(email))
      and email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
    ),
  consented_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create unique index newsletter_subscriptions_email_uidx
  on public.newsletter_subscriptions (lower(email));

alter table public.newsletter_subscriptions enable row level security;
revoke all on public.newsletter_subscriptions from public, anon, authenticated;
grant insert (email) on public.newsletter_subscriptions to anon, authenticated;
grant all on public.newsletter_subscriptions to service_role;

create policy "Visitors can explicitly subscribe to the newsletter"
on public.newsletter_subscriptions
for insert
to anon, authenticated
with check (
  email = lower(btrim(email))
  and char_length(email) between 3 and 254
);

comment on table public.newsletter_subscriptions is
  'Explicit newsletter opt-ins. Subscriber data is not readable by browser roles.';
comment on column public.orders.customer_id is
  'Authenticated customer owner. Set only by a future server-side order creation flow after verified checkout.';

commit;
