-- Read-only preflight and postflight checks for 0020_match_centre_reconciliation.sql.
-- Run PRE-FLIGHT before the migration and POST-FLIGHT after it.
-- This file contains SELECT statements only.

-- PRE-FLIGHT 1: Verify the audited base tables, preserved view, and migration
-- targets. Expected before migration: six Match Centre tables are MISSING.
WITH expected(object_name, expected_kind) AS (
  VALUES
    ('competitions', 'table'),
    ('matches', 'table'),
    ('competition_groups', 'table'),
    ('competition_teams', 'table'),
    ('league_standings', 'view'),
    ('match_events', 'missing'),
    ('match_lineups', 'missing'),
    ('match_statistics', 'missing'),
    ('match_player_statistics', 'missing'),
    ('match_media', 'missing'),
    ('competition_standings', 'missing')
)
SELECT
  e.object_name,
  e.expected_kind,
  CASE c.relkind
    WHEN 'r' THEN 'table'
    WHEN 'p' THEN 'partitioned table'
    WHEN 'v' THEN 'view'
    WHEN 'm' THEN 'materialized view'
    ELSE CASE WHEN c.oid IS NULL THEN 'MISSING' ELSE c.relkind::text END
  END AS actual_kind,
  c.relrowsecurity AS rls_enabled,
  c.relforcerowsecurity AS rls_forced
FROM expected e
LEFT JOIN pg_class c
  ON c.relnamespace = 'public'::regnamespace
 AND c.relname = e.object_name
ORDER BY e.object_name;

-- PRE-FLIGHT 2: Existing actor columns must be absent; competition_id and
-- highlight_video_item_id must already exist and must not be re-added.
SELECT
  table_name,
  column_name,
  CASE
    WHEN column_name IN ('created_by', 'updated_by') AND c.column_name IS NULL
      THEN 'MISSING AS EXPECTED'
    WHEN column_name IN ('competition_id', 'highlight_video_item_id') AND c.column_name IS NOT NULL
      THEN 'PRESENT AS EXPECTED'
    WHEN c.column_name IS NULL THEN 'MISSING'
    ELSE 'PRESENT'
  END AS audit_status,
  c.data_type,
  c.udt_name,
  c.is_nullable,
  c.column_default
FROM (
  VALUES
    ('competitions', 'created_by'),
    ('competitions', 'updated_by'),
    ('matches', 'created_by'),
    ('matches', 'updated_by'),
    ('matches', 'competition_id'),
    ('matches', 'highlight_video_item_id')
) expected(table_name, column_name)
LEFT JOIN information_schema.columns c
  ON c.table_schema = 'public'
 AND c.table_name = expected.table_name
 AND c.column_name = expected.column_name
ORDER BY table_name, column_name;

-- PRE-FLIGHT 2b: Names for newly added actor foreign keys and the scheduled
-- visibility policy must be free before applying the migration.
WITH expected_constraints(table_name, constraint_name) AS (
  VALUES
    ('competitions', 'competitions_created_by_fkey'),
    ('competitions', 'competitions_updated_by_fkey'),
    ('matches', 'matches_created_by_fkey'),
    ('matches', 'matches_updated_by_fkey')
),
expected_policies(table_name, policy_name) AS (
  VALUES ('matches', 'Public can read due scheduled matches')
)
SELECT
  e.table_name,
  e.constraint_name,
  c.conname IS NULL AS name_available,
  CASE WHEN c.conname IS NULL THEN 'PASS' ELSE 'FAIL: constraint-name collision' END
    AS verification_status
FROM expected_constraints e
LEFT JOIN pg_constraint c
  ON c.conrelid = to_regclass(format('public.%I', e.table_name))
 AND c.conname = e.constraint_name
UNION ALL
SELECT
  e.table_name,
  e.policy_name,
  p.policyname IS NULL,
  CASE WHEN p.policyname IS NULL THEN 'PASS' ELSE 'FAIL: policy-name collision' END
FROM expected_policies e
LEFT JOIN pg_policies p
  ON p.schemaname = 'public'
 AND p.tablename = e.table_name
 AND p.policyname = e.policy_name;

-- PRE-FLIGHT 3: Existing records relevant to constraints and preservation.
SELECT
  (SELECT count(*) FROM public.matches) AS match_count,
  (SELECT count(*) FROM public.matches WHERE featured_fixture) AS featured_fixture_count,
  (SELECT count(*) FROM public.matches WHERE featured_result) AS featured_result_count,
  (SELECT count(*) FROM public.matches m
   LEFT JOIN public.media_items media ON media.id = m.opponent_crest_media_id
   WHERE m.opponent_crest_media_id IS NOT NULL AND media.id IS NULL) AS orphan_opponent_crests,
  (SELECT count(*) FROM public.matches m
   LEFT JOIN public.video_library_items video ON video.id = m.highlight_video_item_id
   WHERE m.highlight_video_item_id IS NOT NULL AND video.id IS NULL) AS orphan_highlight_videos,
  (SELECT count(*) FROM public.matches
   WHERE published IS DISTINCT FROM (publication_status = 'published')) AS publication_flag_mismatches,
  (SELECT count(*) FROM public.matches
   WHERE NOT (
     (publication_status = 'draft' AND scheduled_publish_at IS NULL AND published_at IS NULL)
     OR (publication_status = 'scheduled' AND scheduled_publish_at IS NOT NULL AND published_at IS NULL)
     OR (publication_status = 'published' AND scheduled_publish_at IS NULL AND published_at IS NOT NULL)
     OR (publication_status = 'archived' AND scheduled_publish_at IS NULL)
   )) AS schedule_constraint_violations,
  (SELECT count(*) FROM public.competitions
   WHERE char_length(name) NOT BETWEEN 1 AND 160) AS competition_name_length_violations,
  (SELECT count(*) FROM public.competitions
   WHERE char_length(slug) NOT BETWEEN 1 AND 180) AS competition_slug_length_violations,
  (SELECT count(*) FROM public.matches
   WHERE (efcc_score IS NOT NULL AND efcc_score < 0)
      OR (opponent_score IS NOT NULL AND opponent_score < 0)) AS negative_legacy_score_count,
  (SELECT count(*) FROM public.matches
   WHERE home_team_id IS NOT NULL
     AND away_team_id IS NOT NULL
     AND (
     home_away IS NULL
     OR home_score IS DISTINCT FROM CASE
       WHEN home_away = 'home' THEN efcc_score
       WHEN home_away = 'away' THEN opponent_score
     END
     OR away_score IS DISTINCT FROM CASE
       WHEN home_away = 'home' THEN opponent_score
       WHEN home_away = 'away' THEN efcc_score
     END
     )) AS linked_match_score_mismatch_count,
  (SELECT count(*) FROM public.competitions
   WHERE publication_status = 'published' AND published_at IS NULL) AS published_competitions_with_null_timestamp;

-- PRE-FLIGHT 4: Save/compare the existing policies and standings view.
SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'public'
  AND (
    (tablename = 'competitions' AND policyname IN (
      'Public can read published competitions', 'Staff manage competitions'
    ))
    OR (tablename = 'matches' AND policyname IN (
      'Public can read published matches', 'Staff manage matches'
    ))
  )
ORDER BY tablename, policyname;

SELECT
  'public.league_standings' AS view_name,
  pg_get_viewdef('public.league_standings'::regclass, true) AS view_definition;

-- POST-FLIGHT 1: All expected Match Centre tables and protected existing tables.
WITH expected(table_name) AS (
  VALUES
    ('competitions'), ('matches'), ('match_events'), ('match_lineups'),
    ('match_statistics'), ('match_player_statistics'), ('match_media'),
    ('competition_standings')
)
SELECT
  e.table_name,
  c.relkind,
  c.relrowsecurity AS rls_enabled,
  c.relforcerowsecurity AS rls_forced,
  CASE
    WHEN c.oid IS NULL THEN 'FAIL: expected table is missing'
    WHEN c.relkind <> 'r' THEN 'FAIL: expected a regular table'
    WHEN NOT c.relrowsecurity THEN 'FAIL: RLS is disabled'
    WHEN c.relforcerowsecurity THEN 'FAIL: RLS force state differs from expected'
    ELSE 'PASS'
  END AS verification_status
FROM expected e
LEFT JOIN pg_class c
  ON c.relnamespace = 'public'::regnamespace
 AND c.relname = e.table_name
ORDER BY e.table_name;

-- POST-FLIGHT 2: Actor columns and the existing duplicate-column safeguards.
WITH expected(table_name, column_name, expected_udt) AS (
  VALUES
    ('competitions', 'created_by', 'uuid'),
    ('competitions', 'updated_by', 'uuid'),
    ('matches', 'created_by', 'uuid'),
    ('matches', 'updated_by', 'uuid'),
    ('matches', 'competition_id', 'uuid'),
    ('matches', 'highlight_video_item_id', 'uuid')
)
SELECT
  e.table_name,
  e.column_name,
  e.expected_udt,
  c.data_type,
  c.udt_name,
  c.is_nullable,
  c.column_default,
  CASE
    WHEN c.column_name IS NULL THEN 'FAIL: expected column is missing'
    WHEN c.udt_name <> e.expected_udt THEN 'FAIL: unexpected column type'
    WHEN e.column_name IN ('created_by', 'updated_by')
      AND c.is_nullable <> 'YES' THEN 'FAIL: actor column must remain nullable'
    ELSE 'PASS'
  END AS verification_status
FROM expected e
LEFT JOIN information_schema.columns c
  ON c.table_schema = 'public'
 AND c.table_name = e.table_name
 AND c.column_name = e.column_name
ORDER BY e.table_name, e.column_name;

-- POST-FLIGHT 2b: Full column inventory for all affected tables.
SELECT
  table_name,
  ordinal_position,
  column_name,
  data_type,
  udt_name,
  is_nullable,
  column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN (
    'competitions', 'matches', 'match_events', 'match_lineups',
    'match_statistics', 'match_player_statistics', 'match_media',
    'competition_standings'
  )
ORDER BY table_name, ordinal_position;

-- POST-FLIGHT 3: All constraints, foreign keys and delete actions on the
-- affected existing/new tables. Compare definitions to the migration.
SELECT
  src.relname AS table_name,
  con.conname AS constraint_name,
  CASE con.contype
    WHEN 'p' THEN 'PRIMARY KEY'
    WHEN 'f' THEN 'FOREIGN KEY'
    WHEN 'u' THEN 'UNIQUE'
    WHEN 'c' THEN 'CHECK'
    ELSE con.contype::text
  END AS constraint_type,
  dst.relname AS referenced_table,
  CASE con.confdeltype
    WHEN 'a' THEN 'NO ACTION'
    WHEN 'r' THEN 'RESTRICT'
    WHEN 'c' THEN 'CASCADE'
    WHEN 'n' THEN 'SET NULL'
    WHEN 'd' THEN 'SET DEFAULT'
    ELSE 'N/A'
  END AS on_delete,
  con.convalidated,
  pg_get_constraintdef(con.oid, true) AS definition
FROM pg_constraint con
JOIN pg_class src ON src.oid = con.conrelid
LEFT JOIN pg_class dst ON dst.oid = con.confrelid
WHERE src.relnamespace = 'public'::regnamespace
  AND src.relname IN (
    'competitions', 'matches', 'match_events', 'match_lineups',
    'match_statistics', 'match_player_statistics', 'match_media',
    'competition_standings'
  )
ORDER BY src.relname, con.contype, con.conname;

-- POST-FLIGHT 4: All expected indexes and their definitions.
SELECT tablename, indexname, indexdef
FROM pg_indexes
WHERE schemaname = 'public'
  AND indexname IN (
    'matches_one_featured_fixture_idx',
    'matches_one_featured_result_idx',
    'matches_competition_status_idx',
    'matches_public_schedule_idx',
    'competitions_public_idx',
    'match_events_match_time_idx',
    'match_events_player_idx',
    'match_lineups_one_captain_idx',
    'match_lineups_match_order_idx',
    'match_player_statistics_player_idx',
    'match_media_order_idx',
    'competition_standings_order_idx'
  )
ORDER BY tablename, indexname;

-- POST-FLIGHT 4b: The featured-match indexes must be unique, partial, and
-- retain their original indexed columns and predicates.
WITH expected(index_name, expected_column, expected_predicate) AS (
  VALUES
    ('matches_one_featured_fixture_idx', 'featured_fixture', 'featured_fixture'),
    ('matches_one_featured_result_idx', 'featured_result', 'featured_result')
)
SELECT
  e.index_name,
  table_rel.relname AS table_name,
  idx.indisunique AS is_unique,
  idx.indpred IS NOT NULL AS is_partial,
  pg_get_indexdef(idx.indexrelid, 1, true) AS indexed_column,
  pg_get_expr(idx.indpred, idx.indrelid) AS predicate,
  access_method.amname AS index_method,
  coalesce(
    index_rel.relkind = 'i'
    AND access_method.amname = 'btree'
    AND idx.indisunique
    AND idx.indpred IS NOT NULL
    AND idx.indisvalid
    AND idx.indisready
    AND idx.indnatts = 1
    AND idx.indnkeyatts = 1
    AND table_rel.relnamespace = 'public'::regnamespace
    AND table_rel.relname = 'matches'
    AND pg_get_indexdef(idx.indexrelid, 1, true) = e.expected_column
    AND pg_get_expr(idx.indpred, idx.indrelid) = e.expected_predicate,
    false
  ) AS matches_expected_definition
FROM expected e
LEFT JOIN pg_class index_rel
  ON index_rel.relnamespace = 'public'::regnamespace
 AND index_rel.relname = e.index_name
LEFT JOIN pg_index idx ON idx.indexrelid = index_rel.oid
LEFT JOIN pg_class table_rel ON table_rel.oid = idx.indrelid
LEFT JOIN pg_am access_method ON access_method.oid = index_rel.relam
ORDER BY e.index_name;

-- Also inspect every actual index to ensure pre-existing indexes remain.
SELECT tablename, indexname, indexdef
FROM pg_indexes
WHERE schemaname = 'public'
  AND tablename IN (
    'competitions', 'matches', 'match_events', 'match_lineups',
    'match_statistics', 'match_player_statistics', 'match_media',
    'competition_standings'
  )
ORDER BY tablename, indexname;

-- POST-FLIGHT 5: Match Centre function definitions and security configuration.
SELECT
  p.oid::regprocedure::text AS signature,
  l.lanname AS language,
  p.prosecdef AS security_definer,
  p.proconfig AS function_settings,
  pg_get_functiondef(p.oid) AS definition
FROM pg_proc p
JOIN pg_language l ON l.oid = p.prolang
WHERE p.pronamespace = 'public'::regnamespace
  AND p.proname IN (
    'match_centre_touch_updated_at', 'record_match_event',
    'set_match_score', 'set_match_status', 'set_featured_match'
  )
ORDER BY p.proname, p.oid::regprocedure::text;

-- POST-FLIGHT 5b: RPCs must explicitly reject NULL values for enum-like inputs.
WITH expected(signature, first_guard, second_guard) AS (
  VALUES
    (
      'public.record_match_event(uuid,text,text,smallint,smallint,uuid,text,uuid,text,text,uuid)',
      'p_event_type is null',
      'p_team_side is null'
    ),
    ('public.set_match_status(uuid,text)', 'p_status is null', NULL),
    ('public.set_featured_match(uuid,text)', 'p_kind is null', NULL)
)
SELECT
  e.signature,
  p.oid IS NOT NULL AS function_exists,
  position(e.first_guard in lower(coalesce(pg_get_functiondef(p.oid), ''))) > 0
    AS first_null_guard_present,
  CASE
    WHEN e.second_guard IS NULL THEN true
    ELSE position(e.second_guard in lower(coalesce(pg_get_functiondef(p.oid), ''))) > 0
  END AS second_null_guard_present
FROM expected e
LEFT JOIN pg_proc p ON p.oid = to_regprocedure(e.signature)
ORDER BY e.signature;

-- POST-FLIGHT 6: Match Centre triggers plus the preserved fixture validator.
-- The six *_touch_updated_at triggers below are intentional.
SELECT
  tbl.relname AS table_name,
  t.tgname AS trigger_name,
  t.tgenabled,
  pg_get_triggerdef(t.oid, true) AS definition
FROM pg_trigger t
JOIN pg_class tbl ON tbl.oid = t.tgrelid
WHERE tbl.relnamespace = 'public'::regnamespace
  AND tbl.relname IN (
    'competitions', 'matches', 'match_lineups', 'match_statistics',
    'match_player_statistics', 'competition_standings'
  )
  AND NOT t.tgisinternal
ORDER BY tbl.relname, t.tgname;

-- POST-FLIGHT 6b: Every intended timestamp trigger must exist on its target
-- table. A trigger with the right name on a different table is not a pass.
WITH expected(table_name, trigger_name) AS (
  VALUES
    ('competitions', 'competitions_touch_updated_at'),
    ('matches', 'matches_touch_updated_at'),
    ('match_lineups', 'match_lineups_touch_updated_at'),
    ('match_statistics', 'match_statistics_touch_updated_at'),
    ('match_player_statistics', 'match_player_statistics_touch_updated_at'),
    ('competition_standings', 'competition_standings_touch_updated_at')
)
SELECT
  e.table_name AS expected_table,
  e.trigger_name,
  actual_ns.nspname AS actual_schema,
  actual_table.relname AS actual_table,
  coalesce(t.oid IS NOT NULL AND t.tgrelid = expected_table.oid, false)
    AS attached_to_expected_table,
  coalesce(
    t.tgenabled = 'O'
    AND position('before update' IN lower(pg_get_triggerdef(t.oid, true))) > 0
    AND position('match_centre_touch_updated_at' IN lower(pg_get_triggerdef(t.oid, true))) > 0,
    false
  ) AS enabled_before_update_uses_expected_function,
  CASE
    WHEN t.tgname IS NULL THEN 'FAIL: missing trigger'
    WHEN t.tgrelid = expected_table.oid
      AND t.tgenabled = 'O'
      AND position('before update' IN lower(pg_get_triggerdef(t.oid, true))) > 0
      AND position('match_centre_touch_updated_at' IN lower(pg_get_triggerdef(t.oid, true))) > 0
      THEN 'PASS'
    ELSE 'FAIL: trigger definition or attachment mismatch'
  END AS verification_status,
  pg_get_triggerdef(t.oid, true) AS definition
FROM expected e
LEFT JOIN pg_class expected_table
  ON expected_table.relnamespace = 'public'::regnamespace
 AND expected_table.relname = e.table_name
LEFT JOIN pg_trigger t
  ON t.tgname = e.trigger_name
 AND NOT t.tgisinternal
LEFT JOIN pg_class actual_table ON actual_table.oid = t.tgrelid
LEFT JOIN pg_namespace actual_ns ON actual_ns.oid = actual_table.relnamespace
ORDER BY e.table_name, actual_ns.nspname, actual_table.relname;

-- POST-FLIGHT 7: RLS policies, including policies intentionally preserved.
SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN (
    'competitions', 'matches', 'match_events', 'match_lineups',
    'match_statistics', 'match_player_statistics', 'match_media',
    'competition_standings'
  )
ORDER BY tablename, policyname;

-- POST-FLIGHT 7b: Required policies must exist with their expected command,
-- role scope, permissiveness, and security-condition fragments.
WITH expected(
  table_name, policy_name, expected_command, expected_permissive, expected_roles,
  qual_fragments, check_fragments
) AS (
  VALUES
    ('competitions', 'Public can read published competitions', 'SELECT', 'PERMISSIVE',
      ARRAY['anon'::name, 'authenticated'::name],
      ARRAY['publication_status = ''published''']::text[], ARRAY[]::text[]),
    ('competitions', 'Staff manage competitions', 'ALL', 'PERMISSIVE',
      ARRAY['authenticated'::name],
      ARRAY['has_staff_role']::text[], ARRAY['has_staff_role']::text[]),
    ('matches', 'Public can read published matches', 'SELECT', 'PERMISSIVE',
      ARRAY['public'::name],
      ARRAY['published = true']::text[], ARRAY[]::text[]),
    ('matches', 'Staff manage matches', 'ALL', 'PERMISSIVE',
      ARRAY['authenticated'::name],
      ARRAY['has_staff_role']::text[], ARRAY['has_staff_role']::text[]),
    ('matches', 'Public can read due scheduled matches', 'SELECT', 'PERMISSIVE',
      ARRAY['public'::name],
      ARRAY[
        'publication_status = ''scheduled''',
        'published = false',
        'scheduled_publish_at is not null',
        'scheduled_publish_at <= now()'
      ]::text[], ARRAY[]::text[]),
    ('competitions', 'Enforce competition actor on insert', 'INSERT', 'RESTRICTIVE',
      ARRAY['authenticated'::name], ARRAY[]::text[],
      ARRAY['created_by = auth.uid()', 'updated_by = auth.uid()']::text[]),
    ('competitions', 'Enforce competition actor on update', 'UPDATE', 'RESTRICTIVE',
      ARRAY['authenticated'::name], ARRAY[]::text[],
      ARRAY['updated_by = auth.uid()']::text[]),
    ('matches', 'Enforce match actor on insert', 'INSERT', 'RESTRICTIVE',
      ARRAY['authenticated'::name], ARRAY[]::text[],
      ARRAY['created_by = auth.uid()', 'updated_by = auth.uid()']::text[]),
    ('matches', 'Enforce match actor on update', 'UPDATE', 'RESTRICTIVE',
      ARRAY['authenticated'::name], ARRAY[]::text[],
      ARRAY['updated_by = auth.uid()']::text[]),
    ('match_events', 'Public can read events for published matches', 'SELECT', 'PERMISSIVE',
      ARRAY['anon'::name, 'authenticated'::name],
      ARRAY[
        'm.published is true',
        'm.publication_status = ''published''',
        'm.published_at is not null',
        'm.published_at <= now()'
      ]::text[], ARRAY[]::text[]),
    ('match_events', 'Match staff can manage events', 'ALL', 'PERMISSIVE',
      ARRAY['authenticated'::name], ARRAY['has_staff_role']::text[],
      ARRAY['created_by = auth.uid()']::text[]),
    ('match_lineups', 'Public can read lineups for published matches', 'SELECT', 'PERMISSIVE',
      ARRAY['anon'::name, 'authenticated'::name],
      ARRAY[
        'm.published is true',
        'm.publication_status = ''published''',
        'm.published_at <= now()',
        'p.publication_status = ''published''',
        'p.archived_at is null'
      ]::text[], ARRAY[]::text[]),
    ('match_lineups', 'Match staff can manage lineups', 'ALL', 'PERMISSIVE',
      ARRAY['authenticated'::name], ARRAY['has_staff_role']::text[],
      ARRAY['created_by = auth.uid()']::text[]),
    ('match_statistics', 'Public can read statistics for published matches', 'SELECT', 'PERMISSIVE',
      ARRAY['anon'::name, 'authenticated'::name],
      ARRAY[
        'm.published is true',
        'm.publication_status = ''published''',
        'm.published_at <= now()'
      ]::text[], ARRAY[]::text[]),
    ('match_statistics', 'Match staff can manage match statistics', 'ALL', 'PERMISSIVE',
      ARRAY['authenticated'::name], ARRAY['has_staff_role']::text[],
      ARRAY['updated_by = auth.uid()']::text[]),
    ('match_player_statistics', 'Public can read player statistics for published matches', 'SELECT', 'PERMISSIVE',
      ARRAY['anon'::name, 'authenticated'::name],
      ARRAY[
        'm.published is true',
        'm.publication_status = ''published''',
        'm.published_at <= now()',
        'p.publication_status = ''published''',
        'p.archived_at is null'
      ]::text[], ARRAY[]::text[]),
    ('match_player_statistics', 'Match staff can manage player statistics', 'ALL', 'PERMISSIVE',
      ARRAY['authenticated'::name], ARRAY['has_staff_role']::text[],
      ARRAY['updated_by = auth.uid()']::text[]),
    ('match_media', 'Public can read photos for published matches', 'SELECT', 'PERMISSIVE',
      ARRAY['anon'::name, 'authenticated'::name],
      ARRAY[
        'media.usage_scope = ''library''',
        'media.media_type = ''image''',
        'media.published',
        'm.published is true',
        'm.publication_status = ''published''',
        'm.published_at <= now()'
      ]::text[], ARRAY[]::text[]),
    ('match_media', 'Match staff can manage match photos', 'ALL', 'PERMISSIVE',
      ARRAY['authenticated'::name], ARRAY['has_staff_role']::text[],
      ARRAY['created_by = auth.uid()']::text[]),
    ('competition_standings', 'Public can read standings for published competitions', 'SELECT', 'PERMISSIVE',
      ARRAY['anon'::name, 'authenticated'::name],
      ARRAY['c.publication_status = ''published''']::text[], ARRAY[]::text[]),
    ('competition_standings', 'Match staff can manage competition standings', 'ALL', 'PERMISSIVE',
      ARRAY['authenticated'::name], ARRAY['has_staff_role']::text[],
      ARRAY['updated_by = auth.uid()']::text[])
)
SELECT
  e.table_name,
  e.policy_name,
  CASE
    WHEN p.policyname IS NULL THEN 'FAIL: missing policy'
    WHEN p.cmd IS DISTINCT FROM e.expected_command
      OR p.permissive IS DISTINCT FROM e.expected_permissive
      OR NOT (p.roles @> e.expected_roles AND e.expected_roles @> p.roles)
      OR EXISTS (
        SELECT 1
        FROM unnest(e.qual_fragments) AS q(fragment)
        WHERE position(q.fragment IN lower(coalesce(p.qual, ''))) = 0
      )
      OR EXISTS (
        SELECT 1
        FROM unnest(e.check_fragments) AS c(fragment)
        WHERE position(c.fragment IN lower(coalesce(p.with_check, ''))) = 0
      )
      THEN 'FAIL: policy definition or role mismatch'
    ELSE 'PASS'
  END AS verification_status,
  p.permissive AS actual_permissive,
  p.roles AS actual_roles,
  p.cmd AS actual_command,
  p.qual AS actual_using,
  p.with_check AS actual_with_check
FROM expected e
LEFT JOIN pg_policies p
  ON p.schemaname = 'public'
 AND p.tablename = e.table_name
 AND p.policyname = e.policy_name
ORDER BY e.table_name, e.policy_name;

-- POST-FLIGHT 8: Table grants. Affected tables should not have table-wide
-- SELECT for PUBLIC/anon/authenticated; required write grants remain.
SELECT table_name, grantor, grantee, privilege_type, is_grantable
FROM information_schema.table_privileges
WHERE table_schema = 'public'
  AND table_name IN (
    'competitions', 'matches', 'match_events', 'match_lineups',
    'match_statistics', 'match_player_statistics', 'match_media',
    'competition_standings'
  )
ORDER BY table_name, grantee, privilege_type;

-- Effective table grants: table-wide SELECT must be absent; new child-table
-- INSERT/DELETE grants must be limited to authenticated users.
WITH tables(table_name) AS (
  VALUES
    ('competitions'), ('matches'), ('match_events'), ('match_lineups'),
    ('match_statistics'), ('match_player_statistics'), ('match_media'),
    ('competition_standings')
),
roles(role_name) AS (
  VALUES ('anon'), ('authenticated')
),
expected(role_name, table_name, privilege_type, expected_granted) AS (
  SELECT r.role_name, t.table_name, 'SELECT', false
  FROM roles r CROSS JOIN tables t
  UNION ALL
  SELECT r.role_name, t.table_name, p.privilege_type,
    r.role_name = 'authenticated'
  FROM roles r
  CROSS JOIN (
    VALUES
      ('match_events'), ('match_lineups'), ('match_statistics'),
      ('match_player_statistics'), ('match_media'), ('competition_standings')
  ) AS t(table_name)
  CROSS JOIN (VALUES ('INSERT'), ('DELETE')) AS p(privilege_type)
  UNION ALL
  SELECT 'authenticated', t.table_name, 'INSERT', true
  FROM (VALUES ('competitions'), ('matches')) AS t(table_name)
)
SELECT
  role_name,
  table_name,
  privilege_type,
  expected_granted,
  has_table_privilege(
    role_name,
    format('public.%I', table_name),
    privilege_type
  ) AS effective_grant,
  CASE
    WHEN has_table_privilege(role_name, format('public.%I', table_name), privilege_type)
      IS NOT DISTINCT FROM expected_granted THEN 'PASS'
    ELSE 'FAIL: unexpected effective table grant'
  END AS verification_status
FROM expected
ORDER BY table_name, role_name, privilege_type;

-- POST-FLIGHT 9: Column grants, especially actor-column privacy.
SELECT table_name, column_name, grantor, grantee, privilege_type, is_grantable
FROM information_schema.column_privileges
WHERE table_schema = 'public'
  AND table_name IN (
    'competitions', 'matches', 'match_events', 'match_lineups',
    'match_statistics', 'match_player_statistics', 'match_media',
    'competition_standings'
  )
ORDER BY table_name, column_name, grantee, privilege_type;

-- Required application read columns must remain selectable by both public
-- roles. Actor columns are deliberately excluded from these allowlists.
WITH expected(role_name, table_name, column_names) AS (
  VALUES
    ('anon', 'competitions', ARRAY[
      'id', 'name', 'slug', 'season', 'competition_type', 'standings_mode',
      'publication_status', 'published_at', 'created_at', 'updated_at'
    ]::text[]),
    ('authenticated', 'competitions', ARRAY[
      'id', 'name', 'slug', 'season', 'competition_type', 'standings_mode',
      'publication_status', 'published_at', 'created_at', 'updated_at'
    ]::text[]),
    ('anon', 'matches', ARRAY[
      'id', 'opponent', 'competition', 'venue', 'kickoff_at', 'home_away',
      'efcc_score', 'opponent_score', 'status', 'match_report', 'published',
      'created_at', 'updated_at', 'competition_id', 'match_summary',
      'opponent_crest_media_id', 'highlight_video_item_id', 'efcc_formation',
      'opponent_formation', 'featured_fixture', 'featured_result',
      'publication_status', 'scheduled_publish_at', 'published_at',
      'home_team_id', 'away_team_id', 'competition_group_id', 'home_score',
      'away_score'
    ]::text[]),
    ('authenticated', 'matches', ARRAY[
      'id', 'opponent', 'competition', 'venue', 'kickoff_at', 'home_away',
      'efcc_score', 'opponent_score', 'status', 'match_report', 'published',
      'created_at', 'updated_at', 'competition_id', 'match_summary',
      'opponent_crest_media_id', 'highlight_video_item_id', 'efcc_formation',
      'opponent_formation', 'featured_fixture', 'featured_result',
      'publication_status', 'scheduled_publish_at', 'published_at',
      'home_team_id', 'away_team_id', 'competition_group_id', 'home_score',
      'away_score'
    ]::text[]),
    ('anon', 'match_events', ARRAY[
      'id', 'match_id', 'event_type', 'team_side', 'minute', 'added_minute',
      'player_id', 'player_name', 'related_player_id', 'related_player_name', 'note'
    ]::text[]),
    ('authenticated', 'match_events', ARRAY[
      'id', 'match_id', 'event_type', 'team_side', 'minute', 'added_minute',
      'player_id', 'player_name', 'related_player_id', 'related_player_name',
      'note', 'created_at'
    ]::text[]),
    ('anon', 'match_lineups', ARRAY[
      'id', 'match_id', 'team_side', 'player_id', 'player_name', 'shirt_number',
      'position', 'is_starter', 'is_captain', 'display_order'
    ]::text[]),
    ('authenticated', 'match_lineups', ARRAY[
      'id', 'match_id', 'team_side', 'player_id', 'player_name', 'shirt_number',
      'position', 'is_starter', 'is_captain', 'display_order'
    ]::text[]),
    ('anon', 'match_statistics', ARRAY[
      'id', 'match_id', 'team_side', 'shots', 'shots_on_target',
      'possession_percent', 'corners', 'fouls', 'offsides', 'yellow_cards',
      'red_cards'
    ]::text[]),
    ('authenticated', 'match_statistics', ARRAY[
      'id', 'match_id', 'team_side', 'shots', 'shots_on_target',
      'possession_percent', 'corners', 'fouls', 'offsides', 'yellow_cards',
      'red_cards'
    ]::text[]),
    ('anon', 'match_player_statistics', ARRAY[
      'id', 'match_id', 'player_id', 'minutes_played', 'goals', 'assists',
      'shots', 'passes', 'tackles', 'rating'
    ]::text[]),
    ('authenticated', 'match_player_statistics', ARRAY[
      'id', 'match_id', 'player_id', 'minutes_played', 'goals', 'assists',
      'shots', 'passes', 'tackles', 'rating'
    ]::text[]),
    ('anon', 'match_media', ARRAY[
      'id', 'match_id', 'media_id', 'caption', 'alt_text', 'display_order'
    ]::text[]),
    ('authenticated', 'match_media', ARRAY[
      'id', 'match_id', 'media_id', 'caption', 'alt_text', 'display_order'
    ]::text[]),
    ('anon', 'competition_standings', ARRAY[
      'id', 'competition_id', 'team_name', 'crest_media_id', 'position', 'played',
      'won', 'drawn', 'lost', 'goals_for', 'goals_against', 'points',
      'calculation_method'
    ]::text[]),
    ('authenticated', 'competition_standings', ARRAY[
      'id', 'competition_id', 'team_name', 'crest_media_id', 'position', 'played',
      'won', 'drawn', 'lost', 'goals_for', 'goals_against', 'points',
      'calculation_method'
    ]::text[])
)
SELECT
  e.role_name,
  e.table_name,
  required.column_name,
  has_column_privilege(
    e.role_name,
    format('public.%I', e.table_name),
    required.column_name,
    'SELECT'
  ) AS effective_select,
  CASE
    WHEN has_column_privilege(
      e.role_name,
      format('public.%I', e.table_name),
      required.column_name,
      'SELECT'
    ) THEN 'PASS'
    ELSE 'FAIL: required application read grant is missing'
  END AS verification_status
FROM expected e
CROSS JOIN LATERAL unnest(e.column_names) AS required(column_name)
ORDER BY e.table_name, e.role_name, required.column_name;

SELECT
  role_name,
  table_name,
  column_name,
  false AS expected_select,
  has_column_privilege(role_name, format('public.%I', table_name), column_name, 'SELECT')
    AS effective_select,
  CASE
    WHEN has_column_privilege(role_name, format('public.%I', table_name), column_name, 'SELECT')
      IS FALSE THEN 'PASS'
    ELSE 'FAIL: actor column is selectable'
  END AS verification_status
FROM (
  VALUES
    ('anon', 'competitions', 'created_by'),
    ('anon', 'competitions', 'updated_by'),
    ('authenticated', 'competitions', 'created_by'),
    ('authenticated', 'competitions', 'updated_by'),
    ('anon', 'matches', 'created_by'),
    ('anon', 'matches', 'updated_by'),
    ('authenticated', 'matches', 'created_by'),
    ('authenticated', 'matches', 'updated_by'),
    ('anon', 'match_events', 'created_by'),
    ('authenticated', 'match_events', 'created_by'),
    ('anon', 'match_lineups', 'created_by'),
    ('authenticated', 'match_lineups', 'created_by'),
    ('anon', 'match_media', 'created_by'),
    ('authenticated', 'match_media', 'created_by'),
    ('anon', 'match_statistics', 'updated_by'),
    ('anon', 'match_player_statistics', 'updated_by'),
    ('anon', 'competition_standings', 'updated_by'),
    ('authenticated', 'match_statistics', 'updated_by'),
    ('authenticated', 'match_player_statistics', 'updated_by'),
    ('authenticated', 'competition_standings', 'updated_by')
) expected(role_name, table_name, column_name)
ORDER BY role_name, table_name, column_name;

-- Actor protections on the new tables: creators cannot be changed after
-- insertion; stat/standing writers may set updated_by, but RLS requires it
-- to equal auth.uid(). Public event reads need minute/added_minute, not created_at.
SELECT
  role_name,
  table_name,
  column_name,
  expected_update,
  has_column_privilege(role_name, format('public.%I', table_name), column_name, 'UPDATE')
    AS effective_update,
  CASE
    WHEN has_column_privilege(role_name, format('public.%I', table_name), column_name, 'UPDATE')
      IS NOT DISTINCT FROM expected_update THEN 'PASS'
    ELSE 'FAIL: unexpected actor-column UPDATE grant'
  END AS verification_status
FROM (
  VALUES
    ('authenticated', 'match_events', 'created_by', false),
    ('authenticated', 'match_lineups', 'created_by', false),
    ('authenticated', 'match_media', 'created_by', false),
    ('authenticated', 'match_statistics', 'updated_by', true),
    ('authenticated', 'match_player_statistics', 'updated_by', true),
    ('authenticated', 'competition_standings', 'updated_by', true),
    ('authenticated', 'competitions', 'created_by', false),
    ('authenticated', 'competitions', 'updated_by', true),
    ('authenticated', 'matches', 'created_by', false),
    ('authenticated', 'matches', 'updated_by', true)
) expected(role_name, table_name, column_name, expected_update)
ORDER BY table_name, column_name;

SELECT
  role_name,
  column_name,
  expected_select,
  has_column_privilege(role_name, 'public.match_events', column_name, 'SELECT')
    AS effective_select,
  CASE
    WHEN has_column_privilege(role_name, 'public.match_events', column_name, 'SELECT')
      IS NOT DISTINCT FROM expected_select THEN 'PASS'
    ELSE 'FAIL: unexpected match-event column SELECT grant'
  END AS verification_status
FROM (
  VALUES
    ('anon', 'minute', true),
    ('anon', 'added_minute', true),
    ('anon', 'created_at', false),
    ('authenticated', 'created_at', true)
) expected(role_name, column_name, expected_select)
ORDER BY role_name, column_name;

-- POST-FLIGHT 10: Function EXECUTE privileges and preservation of existing
-- helper/validator definitions and grants.
SELECT
  routine_name,
  specific_name,
  grantor,
  grantee,
  privilege_type,
  is_grantable
FROM information_schema.routine_privileges
WHERE specific_schema = 'public'
  AND routine_name IN (
    'match_centre_touch_updated_at', 'record_match_event',
    'set_match_score', 'set_match_status', 'set_featured_match',
    'has_staff_role', 'validate_league_fixture'
  )
ORDER BY routine_name, specific_name, grantee, privilege_type;

SELECT
  p.oid::regprocedure::text AS signature,
  p.prosecdef AS security_definer,
  p.proconfig AS function_settings,
  pg_get_functiondef(p.oid) AS definition
FROM pg_proc p
WHERE p.pronamespace = 'public'::regnamespace
  AND p.proname IN ('has_staff_role', 'validate_league_fixture')
ORDER BY p.proname, p.oid::regprocedure::text;

WITH expected(signature, role_name, expected_execute) AS (
VALUES
  ('public.match_centre_touch_updated_at()', 'anon', false),
  ('public.match_centre_touch_updated_at()', 'authenticated', false),
  ('public.record_match_event(uuid,text,text,smallint,smallint,uuid,text,uuid,text,text,uuid)', 'anon', false),
  ('public.record_match_event(uuid,text,text,smallint,smallint,uuid,text,uuid,text,text,uuid)', 'authenticated', true),
  ('public.set_match_score(uuid,integer,integer,text,uuid)', 'anon', false),
  ('public.set_match_score(uuid,integer,integer,text,uuid)', 'authenticated', true),
  ('public.set_match_status(uuid,text)', 'anon', false),
  ('public.set_match_status(uuid,text)', 'authenticated', true),
  ('public.set_featured_match(uuid,text)', 'anon', false),
  ('public.set_featured_match(uuid,text)', 'authenticated', true)
)
SELECT
signature,
role_name,
expected_execute,
coalesce(has_function_privilege(role_name, to_regprocedure(signature), 'EXECUTE'), false)
  AS effective_execute,
CASE
  WHEN coalesce(has_function_privilege(role_name, to_regprocedure(signature), 'EXECUTE'), false)
    IS NOT DISTINCT FROM expected_execute THEN 'PASS'
  ELSE 'FAIL: unexpected function EXECUTE privilege'
END AS verification_status
FROM expected
ORDER BY signature, role_name;

-- POST-FLIGHT 11: Existing competition publication state. Compare these rows
-- to the preflight output; this migration intentionally performs no updates.
SELECT id, name, publication_status, published_at
FROM public.competitions
ORDER BY id;

-- POST-FLIGHT 12: The standings view must remain a view and retain its exact
-- preflight definition.
SELECT
  c.relkind,
  pg_get_viewdef('public.league_standings'::regclass, true) AS view_definition
FROM pg_class c
WHERE c.oid = 'public.league_standings'::regclass;

-- POST-FLIGHT 13: Team-linked matches must keep legacy EFCC/opponent scores
-- synchronized with the home/away columns consumed by team standings.
WITH mismatches AS (
  SELECT id
  FROM public.matches
  WHERE home_team_id IS NOT NULL
    AND away_team_id IS NOT NULL
    AND (
      home_away IS NULL
      OR home_score IS DISTINCT FROM CASE
        WHEN home_away = 'home' THEN efcc_score
        WHEN home_away = 'away' THEN opponent_score
      END
      OR away_score IS DISTINCT FROM CASE
        WHEN home_away = 'home' THEN opponent_score
        WHEN home_away = 'away' THEN efcc_score
      END
    )
)
SELECT
  count(*) AS linked_match_score_mismatch_count,
  CASE WHEN count(*) = 0 THEN 'PASS' ELSE 'FAIL: linked scores are inconsistent' END
    AS verification_status
FROM mismatches;
