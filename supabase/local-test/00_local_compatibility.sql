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
  postgres_role record;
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
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname = current_user AND rolsuper
  ) THEN
    RAISE EXCEPTION 'Role setup requires a local PostgreSQL superuser';
  END IF;
  SELECT rolsuper, rolbypassrls, rolcanlogin
    INTO postgres_role
  FROM pg_roles
  WHERE rolname = 'postgres';
  IF NOT FOUND
     OR postgres_role.rolsuper IS DISTINCT FROM true
     OR postgres_role.rolbypassrls IS DISTINCT FROM true
     OR postgres_role.rolcanlogin IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Local postgres role flags do not match the recovered Main values';
  END IF;
END;
$local_guard$;

SELECT (:'EFCC_LOCAL_TEST_APPROVED' = '1')::text AS efcc_local_test_approved \gset
\if :efcc_local_test_approved
\else
\echo 'EFCC_LOCAL_TEST_APPROVED must be exactly 1.'
\quit 3
\endif

-- Roles are cluster-global. Existing roles are validated, never altered.
DO $local_roles$
DECLARE
  role_name text;
  should_bypass boolean;
  existing_role record;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated', 'service_role']
  LOOP
    should_bypass := role_name = 'service_role';
    SELECT rolsuper, rolbypassrls, rolcanlogin
      INTO existing_role
    FROM pg_roles
    WHERE rolname = role_name;

    IF FOUND THEN
      IF existing_role.rolsuper
         OR existing_role.rolbypassrls IS DISTINCT FROM should_bypass
         OR existing_role.rolcanlogin THEN
        RAISE EXCEPTION
          'Existing cluster role % has attributes inconsistent with the local test shim; no role was changed',
          role_name;
      END IF;
    ELSIF should_bypass THEN
      EXECUTE 'CREATE ROLE service_role NOLOGIN NOSUPERUSER BYPASSRLS';
    ELSE
      EXECUTE format('CREATE ROLE %I NOLOGIN NOSUPERUSER NOBYPASSRLS', role_name);
    END IF;

    SELECT rolsuper, rolbypassrls, rolcanlogin
      INTO existing_role
    FROM pg_roles
    WHERE rolname = role_name;
    IF NOT FOUND
       OR existing_role.rolsuper IS DISTINCT FROM false
       OR existing_role.rolbypassrls IS DISTINCT FROM should_bypass
       OR existing_role.rolcanlogin IS DISTINCT FROM false THEN
      RAISE EXCEPTION
        'Role % does not have the recovered rolsuper/rolbypassrls/rolcanlogin values',
        role_name;
    END IF;
  END LOOP;
END;
$local_roles$;

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE SCHEMA auth;
CREATE SCHEMA storage;

CREATE TABLE auth.users (
  id uuid PRIMARY KEY,
  email text,
  raw_user_meta_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  raw_app_meta_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE FUNCTION auth.uid()
RETURNS uuid
LANGUAGE sql
STABLE
SET search_path = ''
AS $function$
  SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$function$;

CREATE TABLE storage.buckets (
  id text PRIMARY KEY,
  name text NOT NULL,
  public boolean NOT NULL DEFAULT false,
  file_size_limit bigint,
  allowed_mime_types text[]
);

CREATE TABLE storage.objects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bucket_id text NOT NULL,
  name text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (bucket_id, name)
);

-- Table-level Storage ACLs are deliberately omitted because Main's exact
-- storage.objects grants have not been recovered. Storage RLS is out of scope.
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
GRANT USAGE ON SCHEMA storage TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role;

COMMIT;
