-- Run before 0028_store_role_wrapper.sql.
-- This reports the live role constraint and store policy definitions.

select
  con.conname,
  pg_get_constraintdef(con.oid, true) as constraint_definition
from pg_constraint con
where con.conrelid = 'public.user_roles'::regclass
  and con.contype = 'c'
  and pg_get_constraintdef(con.oid, true) ilike '%role%'
order by con.conname;

select
  schemaname,
  tablename,
  policyname,
  roles,
  cmd,
  qual,
  with_check
from pg_policies
where schemaname = 'public'
  and tablename in (
    'products',
    'product_variants',
    'orders',
    'order_items',
    'matches',
    'news',
    'media_items',
    'user_roles'
  )
order by tablename, policyname;

select
  role,
  count(*) as role_rows
from public.user_roles
group by role
order by role;

select
  c.relname as table_name,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as rls_forced,
  count(p.policyname) as policy_count
from pg_class c
left join pg_policies p
  on p.schemaname = 'public'
 and p.tablename = c.relname
where c.relnamespace = 'public'::regnamespace
  and c.relname in (
    'products',
    'product_variants',
    'orders',
    'order_items',
    'matches',
    'news',
    'media_items',
    'user_roles'
  )
group by c.relname, c.relrowsecurity, c.relforcerowsecurity
order by c.relname;

select
  trigger_name,
  event_manipulation,
  event_object_schema,
  event_object_table,
  action_statement
from information_schema.triggers
where event_object_schema = 'auth'
  and event_object_table = 'users'
order by trigger_name;

select
  trigger_name,
  event_manipulation,
  action_statement
from information_schema.triggers
where event_object_schema = 'public'
  and event_object_table = 'profiles'
order by trigger_name;
