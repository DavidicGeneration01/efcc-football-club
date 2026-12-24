-- Run after 0028_store_role_wrapper.sql.

do $verification$
declare
  store_table text;
begin
  if not exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'has_store_role'
      and p.pronargs = 0
  ) then
    raise exception 'public.has_store_role() is missing';
  end if;

  if not exists (
    select 1
    from pg_constraint con
    where con.conrelid = 'public.user_roles'::regclass
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid, true) ilike '%super_admin%'
      and pg_get_constraintdef(con.oid, true) ilike '%admin%'
      and pg_get_constraintdef(con.oid, true) ilike '%editor%'
      and pg_get_constraintdef(con.oid, true) ilike '%media_manager%'
      and pg_get_constraintdef(con.oid, true) ilike '%shop_manager%'
  ) then
    raise exception 'The live user_roles constraint is missing a verified role';
  end if;

  foreach store_table in array array[
    'products',
    'product_variants',
    'orders',
    'order_items'
  ]
  loop
    if not (
      select relrowsecurity
      from pg_class
      where oid = format('public.%I', store_table)::regclass
    ) then
      raise exception 'RLS must remain enabled on public.%', store_table;
    end if;

    if not exists (
      select 1
      from pg_policies
      where schemaname = 'public'
        and tablename = store_table
        and coalesce(qual, '') || coalesce(with_check, '')
          like '%has_store_role%'
    ) then
      raise exception 'public.% must have a store policy using public.has_store_role()', store_table;
    end if;
  end loop;
end;
$verification$;

select
  policyname,
  roles,
  cmd,
  qual,
  with_check
from pg_policies
where schemaname = 'public'
  and tablename in ('products', 'product_variants', 'orders', 'order_items')
order by tablename, policyname;
