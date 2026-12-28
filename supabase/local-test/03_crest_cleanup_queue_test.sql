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
  IF to_regclass('public.match_crest_cleanup_jobs') IS NULL
     OR to_regprocedure('public.enqueue_match_crest_cleanup(uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION 'Apply migration 0023 in the local database before this test';
  END IF;
END;
$local_guard$;

SELECT (:'EFCC_LOCAL_TEST_APPROVED' = '1')::text AS efcc_local_test_approved \gset
\if :efcc_local_test_approved
\else
\echo 'EFCC_LOCAL_TEST_APPROVED must be exactly 1.'
\quit 3
\endif

DO $bucket_guard$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM storage.buckets
    WHERE id = 'efcc-temporary-match-media'
      AND name = 'efcc-temporary-match-media'
      AND public = false
      AND file_size_limit = 10485760
      AND allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp']
  ) THEN
    RAISE EXCEPTION 'Expected local temporary match media bucket settings are missing';
  END IF;
END;
$bucket_guard$;

INSERT INTO auth.users (id, email, raw_user_meta_data)
VALUES (
  '90000000-0000-4000-8000-000000000003',
  'crest-cleanup@example.invalid',
  '{"display_name":"Synthetic Cleanup Test"}'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.media_items (
  id, title, media_type, category, asset_url, published,
  storage_path, uploaded_by, usage_scope
)
VALUES (
  '50000000-0000-4000-8000-000000000001',
  'Synthetic crest',
  'image',
  'Synthetic',
  '/api/media/50000000-0000-4000-8000-000000000001',
  false,
  'matches/synthetic/crest.png',
  '90000000-0000-4000-8000-000000000003',
  'opponent_match_crest'
);
INSERT INTO storage.objects (bucket_id, name)
VALUES ('efcc-temporary-match-media', 'matches/synthetic/crest.png');

INSERT INTO public.matches (
  id, opponent, status, published, competition_id,
  home_team_id, away_team_id, competition_group_id
)
VALUES (
  '40000000-0000-4000-8000-000000000004',
  'Synthetic Cleanup Opponent',
  'upcoming',
  false,
  NULL,
  NULL,
  NULL,
  NULL
);

UPDATE public.matches
SET opponent_crest_media_id = '50000000-0000-4000-8000-000000000001',
    status = 'cancelled'
WHERE id = '40000000-0000-4000-8000-000000000004';

DO $match_update_assertion$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.matches
    WHERE id = '40000000-0000-4000-8000-000000000004'
      AND opponent_crest_media_id = '50000000-0000-4000-8000-000000000001'
      AND status = 'cancelled'
  ) THEN
    RAISE EXCEPTION 'Synthetic terminal match was not updated';
  END IF;
END;
$match_update_assertion$;

DO $crest_queue_assertion$
BEGIN
  -- This checks only that the queue leaves a compatibility-table row intact;
  -- it does not exercise Storage RLS or the Supabase Storage service.
  IF NOT EXISTS (
    SELECT 1 FROM public.match_crest_cleanup_jobs
    WHERE match_id = '40000000-0000-4000-8000-000000000004'
      AND media_id = '50000000-0000-4000-8000-000000000001'
      AND storage_path = 'matches/synthetic/crest.png'
      AND status = 'pending'
  ) THEN
    RAISE EXCEPTION 'Terminal-match crest was not queued for cleanup';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM storage.objects
    WHERE bucket_id = 'efcc-temporary-match-media'
      AND name = 'matches/synthetic/crest.png'
  ) THEN
    RAISE EXCEPTION 'Enqueue function directly removed a Storage object';
  END IF;
END;
$crest_queue_assertion$;

ROLLBACK;
