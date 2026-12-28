\set ON_ERROR_STOP on
\if :{?EFCC_LOCAL_TEST_APPROVED}
\else
\echo 'Draft disabled. Review README.md, then explicitly set EFCC_LOCAL_TEST_APPROVED.'
\quit 3
\endif

BEGIN;

DO $local_guard$
DECLARE
  server_addr inet := inet_server_addr();
BEGIN
  IF current_database() <> 'efcc_store_test' THEN
    RAISE EXCEPTION 'Local test script is restricted to efcc_store_test';
  END IF;
  IF server_addr IS NULL
     OR server_addr NOT IN (inet '127.0.0.1', inet '::1') THEN
    RAISE EXCEPTION 'Local test script requires a loopback PostgreSQL connection';
  END IF;
  IF inet_server_port() IS DISTINCT FROM 5432 THEN
    RAISE EXCEPTION 'Local test script requires PostgreSQL port 5432';
  END IF;
  IF current_user <> 'postgres'
     OR NOT EXISTS (
       SELECT 1 FROM pg_roles WHERE rolname = current_user AND rolsuper
     ) THEN
    RAISE EXCEPTION 'Function catalog alignment requires the local postgres superuser';
  END IF;
  IF to_regprocedure('public.validate_league_fixture()') IS NULL
     OR to_regprocedure('public.match_centre_touch_updated_at()') IS NULL
     OR to_regprocedure('public.queue_match_crest_cleanup_on_change()') IS NULL
     OR to_regprocedure('public.enqueue_match_crest_cleanup(uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION 'Apply local migrations through 0023 before function catalog alignment';
  END IF;
END;
$local_guard$;

SELECT (:'EFCC_LOCAL_TEST_APPROVED' = '1')::text AS efcc_local_test_approved \gset
\if :efcc_local_test_approved
\else
\echo 'EFCC_LOCAL_TEST_APPROVED must be exactly 1.'
\quit 3
\endif

ALTER FUNCTION public.validate_league_fixture() OWNER TO postgres;
ALTER FUNCTION public.validate_league_fixture() SECURITY INVOKER;
ALTER FUNCTION public.validate_league_fixture() RESET search_path;
REVOKE ALL ON FUNCTION public.validate_league_fixture()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.validate_league_fixture()
  TO PUBLIC, postgres, anon, authenticated, service_role;

ALTER FUNCTION public.match_centre_touch_updated_at() OWNER TO postgres;
ALTER FUNCTION public.match_centre_touch_updated_at() SECURITY INVOKER;
ALTER FUNCTION public.match_centre_touch_updated_at() SET search_path TO '';
REVOKE ALL ON FUNCTION public.match_centre_touch_updated_at()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.match_centre_touch_updated_at()
  TO postgres, service_role;

ALTER FUNCTION public.queue_match_crest_cleanup_on_change() OWNER TO postgres;
ALTER FUNCTION public.queue_match_crest_cleanup_on_change() SECURITY DEFINER;
ALTER FUNCTION public.queue_match_crest_cleanup_on_change() SET search_path TO '';
REVOKE ALL ON FUNCTION public.queue_match_crest_cleanup_on_change()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.queue_match_crest_cleanup_on_change()
  TO postgres, service_role;

ALTER FUNCTION public.enqueue_match_crest_cleanup(uuid, uuid) OWNER TO postgres;
ALTER FUNCTION public.enqueue_match_crest_cleanup(uuid, uuid) SECURITY DEFINER;
ALTER FUNCTION public.enqueue_match_crest_cleanup(uuid, uuid) SET search_path TO '';
REVOKE ALL ON FUNCTION public.enqueue_match_crest_cleanup(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.enqueue_match_crest_cleanup(uuid, uuid)
  TO postgres, service_role;

DO $catalog_assertions$
DECLARE
  function_oid oid;
  expected_path text[];
  expected_security_definer boolean;
  expected_acl text[];
  actual_acl text[];
BEGIN
  FOR function_oid, expected_security_definer, expected_path, expected_acl IN
    SELECT *
    FROM (VALUES
      (
        to_regprocedure('public.validate_league_fixture()')::oid,
        false,
        NULL::text[],
        ARRAY[
          'PUBLIC=X/postgres', 'anon=X/postgres', 'authenticated=X/postgres',
          'postgres=X/postgres', 'service_role=X/postgres'
        ]::text[]
      ),
      (
        to_regprocedure('public.match_centre_touch_updated_at()')::oid,
        false,
        ARRAY['search_path=""']::text[],
        ARRAY['postgres=X/postgres', 'service_role=X/postgres']::text[]
      ),
      (
        to_regprocedure('public.queue_match_crest_cleanup_on_change()')::oid,
        true,
        ARRAY['search_path=""']::text[],
        ARRAY['postgres=X/postgres', 'service_role=X/postgres']::text[]
      ),
      (
        to_regprocedure('public.enqueue_match_crest_cleanup(uuid,uuid)')::oid,
        true,
        ARRAY['search_path=""']::text[],
        ARRAY['postgres=X/postgres', 'service_role=X/postgres']::text[]
      )
    ) AS expected(function_oid, security_definer, function_path, acl)
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_proc p
      WHERE p.oid = function_oid
        AND p.proowner = 'postgres'::regrole::oid
        AND p.prosecdef = expected_security_definer
        AND p.proconfig IS NOT DISTINCT FROM expected_path
    ) THEN
      RAISE EXCEPTION 'Function owner/security/search_path metadata mismatch for %',
        function_oid::regprocedure;
    END IF;

    SELECT array_agg(
      CASE
        WHEN acl.grantee = 0 THEN 'PUBLIC'
        ELSE pg_get_userbyid(acl.grantee)
      END || '=X/' || pg_get_userbyid(acl.grantor)
        || CASE WHEN acl.is_grantable THEN '/grantable' ELSE '' END
      ORDER BY (
        CASE
          WHEN acl.grantee = 0 THEN 'PUBLIC'
          ELSE pg_get_userbyid(acl.grantee)
        END || '=X/' || pg_get_userbyid(acl.grantor)
          || CASE WHEN acl.is_grantable THEN '/grantable' ELSE '' END
      ) COLLATE "C"
    )
    INTO actual_acl
    FROM pg_proc p
    CROSS JOIN LATERAL aclexplode(p.proacl) AS acl
    WHERE p.oid = function_oid
      AND acl.privilege_type = 'EXECUTE';

    IF actual_acl IS DISTINCT FROM expected_acl THEN
      RAISE EXCEPTION 'Function EXECUTE ACL mismatch for %: %',
        function_oid::regprocedure, actual_acl;
    END IF;
  END LOOP;
END;
$catalog_assertions$;

COMMIT;
