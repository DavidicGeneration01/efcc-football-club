begin;

-- Live-safe store authorization helper. This wraps the existing generic
-- has_staff_role(text[]) helper and does not replace or change that function.
create or replace function public.has_store_role()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select public.has_staff_role(
    array['super_admin', 'admin', 'shop_manager']::text[]
  );
$function$;

revoke all on function public.has_store_role() from public, anon;
grant execute on function public.has_store_role() to authenticated;
alter function public.has_store_role() owner to postgres;

alter table public.orders
  add column if not exists customer_id uuid;

do $block$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.orders'::regclass
      and conname = 'orders_customer_id_fkey'
  ) then
    alter table public.orders
      add constraint orders_customer_id_fkey
      foreign key (customer_id)
      references auth.users(id)
      on delete set null;
  end if;
end;
$block$;

-- Replace only the exact live store policies named in the verified policy set.
drop policy if exists "Staff manage orders" on public.orders;
create policy "Staff manage orders"
on public.orders
for select
to authenticated
using (public.has_store_role());

drop policy if exists "Staff manage order items" on public.order_items;
create policy "Staff manage order items"
on public.order_items
for select
to authenticated
using (public.has_store_role());

drop policy if exists "Customers can read their own orders" on public.orders;
create policy "Customers can read their own orders"
on public.orders
for select
to authenticated
using (customer_id = auth.uid());

drop policy if exists "Customers can read their own order items" on public.order_items;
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

commit;
