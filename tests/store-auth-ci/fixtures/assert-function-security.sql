\set ON_ERROR_STOP on
do $assertions$
declare
  public_rpc oid := to_regprocedure('public.store_public_product_variants(uuid[])');
  staff_rpc oid := to_regprocedure('public.store_admin_product_variants(uuid[])');
  public_definition text;
  staff_definition text;
begin
  if public_rpc is null or staff_rpc is null then
    raise exception '0041 RPC definitions are missing';
  end if;

  if pg_get_userbyid((select proowner from pg_proc where oid = public_rpc)) <> 'postgres'
    or pg_get_userbyid((select proowner from pg_proc where oid = staff_rpc)) <> 'postgres' then
    raise exception '0041 RPC owner must be postgres';
  end if;
  if not (select prosecdef from pg_proc where oid = public_rpc)
    or not (select prosecdef from pg_proc where oid = staff_rpc) then
    raise exception '0041 RPCs must use SECURITY DEFINER';
  end if;
  if (select provolatile from pg_proc where oid = public_rpc) <> 's'
    or (select provolatile from pg_proc where oid = staff_rpc) <> 's' then
    raise exception '0041 RPCs must be STABLE';
  end if;
  if not (select coalesce(proconfig, '{}'::text[]) @> array['search_path=""']
    from pg_proc where oid = public_rpc)
    or not (select coalesce(proconfig, '{}'::text[]) @> array['search_path=""']
    from pg_proc where oid = staff_rpc) then
    raise exception '0041 RPC search_path must be empty';
  end if;

  public_definition := pg_get_functiondef(public_rpc);
  staff_definition := pg_get_functiondef(staff_rpc);
  if public_definition not like '%v.stock_quantity > v.reserved_quantity%'
    or public_definition not like '%p.status = ''published''%'
    or public_definition not like '%v.active = true%'
    or public_definition like '%returns table (%stock_quantity%' then
    raise exception 'Public RPC definition differs from migration 0041 safe catalog behavior';
  end if;
  if staff_definition not like '%auth.uid() is null or not public.has_store_role()%'
    or staff_definition not like '%v.stock_quantity%'
    or staff_definition not like '%v.reserved_quantity%' then
    raise exception 'Staff RPC definition differs from migration 0041 role-gated inventory behavior';
  end if;

  if has_function_privilege('anon', public_rpc, 'EXECUTE') is not true
    or has_function_privilege('authenticated', public_rpc, 'EXECUTE') is not true
    or has_function_privilege('service_role', public_rpc, 'EXECUTE') is not false
    or has_function_privilege('anon', staff_rpc, 'EXECUTE') is not false
    or has_function_privilege('authenticated', staff_rpc, 'EXECUTE') is not true
    or has_function_privilege('service_role', staff_rpc, 'EXECUTE') is not false then
    raise exception 'Effective RPC EXECUTE privileges differ from migration 0041';
  end if;

  if exists (
    select 1 from aclexplode(coalesce((select proacl from pg_proc where oid = public_rpc), acldefault('f', (select proowner from pg_proc where oid = public_rpc)))) a
    where a.grantee = 0 and a.privilege_type = 'EXECUTE'
  ) or exists (
    select 1 from aclexplode(coalesce((select proacl from pg_proc where oid = staff_rpc), acldefault('f', (select proowner from pg_proc where oid = staff_rpc)))) a
    where a.grantee = 0 and a.privilege_type = 'EXECUTE'
  ) then
    raise exception 'An RPC has unintended PUBLIC EXECUTE privilege';
  end if;

  if pg_has_role('anon', 'authenticated', 'USAGE')
    or pg_has_role('service_role', 'authenticated', 'USAGE')
    or pg_has_role('authenticated', 'anon', 'USAGE') then
    raise exception 'Unexpected API-role membership can inherit RPC privileges';
  end if;
end;
$assertions$;
\echo '0041 function security and effective privilege assertions passed'
