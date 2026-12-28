# EFCC local PostgreSQL migration test drafts

These files are review drafts only. None of the SQL here has been executed.
They are intended only for the local PostgreSQL 17.12 instance and the
disposable database `efcc_store_test`; they contain no Supabase URL, credentials,
Production data, or Paystack operations.

## Files

- `00_local_compatibility.sql` — opt-in-gated local roles and minimal Auth and
  Storage compatibility objects. Storage table ACLs and Storage RLS behavior
  are deliberately outside this test bundle.
- `01_match_centre_prerequisites.sql` — recovered Main prerequisite objects
  needed immediately before migration 0020. It deliberately represents the
  pre-0020 state for columns, constraints, policies, indexes and triggers that
  migration 0020 itself adds.
- `02_synthetic_fixtures.sql` — fake accounts, teams, competitions, fixtures,
  standings assertions and Main ACL/RLS checks, before migration 0020. The
  entire fixture runs in a transaction and rolls back.
- `03_crest_cleanup_queue_test.sql` — queue-only crest cleanup test after
  migration 0023. It asserts enqueueing and that enqueue does not remove the
  synthetic row from the Storage compatibility table. It does not test Storage
  RLS or Storage service behavior. The transaction rolls back.
- `04_reconcile_verified_function_catalog.sql` — **required member of this
  intended bundle** for local alignment and assertion of all four recovered
  function owners, security settings, `search_path` values and exact EXECUTE
  ACLs. Run after migration 0023. It is persistent local catalog setup, not a
  rollback-only test.

The scripts require `psql` and an explicit `EFCC_LOCAL_TEST_APPROVED` variable.
They also verify the database name, loopback server address, and port 5432. Do
not remove those safeguards. The role-creation block changes cluster-global
PostgreSQL roles, not just objects in one database; review the local cluster
for role name collisions and other databases before opting in.

## Dependency order

1. Use the existing blank `efcc_store_test`; do not drop, recreate, or overwrite
   it. Verify the PostgreSQL connection is to `127.0.0.1:5432` and that
   `current_database()` is `efcc_store_test`.
2. Review and, only after separate approval, run `00_local_compatibility.sql`.
   This provides `pgcrypto`, test-only roles, `auth.users`, `auth.uid()`, and
   minimum `storage.buckets`/`storage.objects` tables.
3. Apply tracked migrations 0001–0015 in numeric order. Treat 0016 as a
   separately reviewed staging-specific migration: its preflight expects
   staging-shaped policy definitions, including the policies
   `"Editors can preview own unpublished module media"` (SELECT) and
   `"Staff can delete unregistered module uploads"` (DELETE) on
   `storage.objects`. Do not invent those objects to make the migration pass.
   Until the exact preconditions are established from authoritative local
   history, a complete historical replay is blocked. Do not silently skip 0016
   and describe the result as a full replay. A Main-compatible local schema
   reconstruction is a separate test mode, not proof of historical migration
   replay. Do not proceed to 0017–0019 as a claimed historical replay until
   this blocker is resolved. A distinct reconstruction sequence would need
   separate documentation and approval; it is not defined by this runbook.
   Steps 4 onward describe dependencies for that future target state, not an
   authorization to continue the current historical replay.
4. Once the preceding baseline has been established through an approved path,
   run `01_match_centre_prerequisites.sql` after 0019 and before 0020. It adds
   the authoritative competition/team objects and the existing match-centre
   columns/objects which 0020's preflight assumes. It does not create
   0020-owned actor columns, checks, indexes, functions, triggers, policies, or
   child tables.
5. Run `02_synthetic_fixtures.sql` before 0020 to check the recovered
   pre-0020 fixture validator, standings view, Main ACL discrepancies, and RLS.
6. Apply 0020–0026 in order, then 0028–0032, 0034–0037 in order. Do not include
   parked 0027 or 0033.
7. After 0023, run `04_reconcile_verified_function_catalog.sql` as local
   `postgres`. This is required for the bundle's exact Main function-catalog
   reconstruction; excluding it means function-catalog setup is incomplete.
   It applies the verified metadata locally and does not rewrite migrations.
8. Run `03_crest_cleanup_queue_test.sql` after the metadata alignment and
   before any external worker is invoked; it does not call the Edge Function.
9. Review the 0020 postflight ACL results before treating its resulting state as
   equivalent to Main. Then review other migration pre/postflight scripts.

## Migration dependency map

| Migration | Key local prerequisite/dependency |
|---|---|
| 0001 | `pgcrypto`; `auth.users(id)`; `auth.uid()`; `anon` and `authenticated`; core public tables and `has_staff_role`. |
| 0002 | `storage.buckets`, `storage.objects`; authenticated roles and `has_staff_role`. |
| 0003 | 0001 `user_roles`; Supabase role names. |
| 0004 | 0001 media/news/player/etc. tables; Storage bucket/object relations; `auth.users`. |
| 0005 | 0002/0004 media policies and bucket row. |
| 0006 | 0001 tables and 0004 media columns; Auth and Storage; creates player CMS and news-media attachment structures. |
| 0007 | 0006 players/media policies; creates `team_staff`; Storage relations. |
| 0008 | 0006 `news_media_attachments`; `news`, `media_items`, Auth helper. |
| 0009 | 0008 attachment helper/policy. |
| 0010 | 0007 `players` and `team_staff`. |
| 0011 | 0006/0007 media tables and 0001 trophies; creates club/history tables. |
| 0012 | Existing media table/policies; creates media deletion helper. |
| 0013 | 0012 deletion helper and media schema. |
| 0014 | News attachments, players, staff/club/history/trophy objects and Storage. |
| 0015 | 0006 scope constraint and 0008 attachment helper. |
| 0016 | 0006/0008 policy/helper baseline and a staging-shaped scope check. |
| 0017 | 0011 club-media schema and policies. |
| 0018 | `auth.users`, `pgcrypto`; creates video library and YouTube metadata. |
| 0019 | 0001 orders, `auth.users`, `auth.uid()`. |
| 0020 | The prerequisite script's teams/competition schema, expanded matches,
  `league_standings`, validator function/trigger, media/video/player tables,
  Auth, and exact pre-existing policies. |
| 0021 | 0018 video library and 0014/0018 media structures. |
| 0022 | Matches, competitions, video/livestream views. |
| 0023 | Matches, media items, Storage; adds crest media and retry queue/triggers. |
| 0024 | Matches; adds provider fixture metadata. |
| 0025 | 0020 lineups and matches. |
| 0026 | Matches, players, lineups, Auth, and 0025 lineup functions. |
| 0028 | 0019 orders/customer relation and `user_roles`. |
| 0029 | 0001 products, variants, orders/items; Store role helper. |
| 0030 | 0029 Store core; adds categories, images, shipping, inventory and audit tables. |
| 0031 | `auth.users`, profiles; signup trigger. |
| 0032 | 0029/0030 products, variants, Store images/prices, staff-role helper. |
| 0034 | Media library and all content/media references checked by the cleanup guard. |
| 0035 | Media items, Storage objects, Store product images and publication state. |
| 0036 | 0029/0030 orders, variants, inventory/shipping, Auth, and role helpers. |
| 0037 | 0030 Store images, media items and Storage objects. |

The repository does not create `public.teams`, `competitions`,
`competition_groups`, `competition_teams`, `league_standings`, or
`validate_league_fixture()`. The 0020 prerequisite script is therefore a
local-only bridge based on recovered Main catalog information, not a
repository migration. This Main-compatible reconstruction is separate from
the incomplete historical replay described above.

## Main ACL preservation and migration drift

The prerequisite draft applies the recovered Main ACL state for
`competitions` and `matches` before migration 0020. Migration 0020 itself
revokes/regrants column privileges: it grants SELECT columns on
`competitions` and `matches` to `anon` and `authenticated`, and UPDATE columns
on both tables to `authenticated`. Those grants conflict with the reported
current Main effective ACLs. The migration is not changed here. A postflight
comparison must report the drift; it must not silently restore or broaden
permissions.

For `teams`, `competition_groups` and `competition_teams`, Main gives
`anon`, `authenticated` and `service_role` the exact `arwdDxtm` privileges.
The prerequisite script grants these role-specific privileges, revokes
PostgreSQL `PUBLIC`, then checks the exact direct ACL privilege sets, absence
of grant options, and absence of unexpected grantees. These role grants do not
mean PostgreSQL `PUBLIC` is granted access.

The recovered raw `league_standings` ACL says `anon` and `authenticated` have
full relation ACL entries. The view uses `security_invoker=true`, while the
recovered Main permissions deny `anon` and `authenticated` SELECT on
`competitions`; public standings access is therefore expected to fail and is
tested as a known Main issue.

## Synthetic-data and reset policy

All fixture identities are fixed fake UUIDs. Synthetic email addresses use
`example.invalid`; fixture data contains no copied Production records.
Both fixture scripts end in `ROLLBACK`, including all inserted rows and test
mutations.

There is no database-drop/reset command in this package. To reset a future
test, use a newly created, uniquely named local disposable database after
review; leave `efcc_store_test` intact. Never use `DROP DATABASE`, a remote
connection string, or a Supabase CLI command for cleanup.

## Future local invocation

No SQL has been run. After separately reviewing and approving the drafts,
invoke each file individually from PowerShell with an explicit local endpoint,
database, and opt-in variable, for example:

```powershell
psql -X -v EFCC_LOCAL_TEST_APPROVED=1 -h 127.0.0.1 -p 5432 -U postgres -d efcc_store_test -f .\supabase\local-test\00_local_compatibility.sql
```

Use the same fixed connection arguments and replace only the `-f` path for
each draft. The `04` alignment script requires local `postgres`, changes
function ownership/settings/ACLs in the local database, and must be treated as
persistent setup. Apply historical migrations locally, one at a time, only
after resolving the 0016 replay blocker; do not use a Supabase CLI command.
The opt-in variable does not bypass the SQL guards.

## Compatibility limitations and remaining blockers

- The local `auth.uid()` shim reads a session setting and is not GoTrue, JWT
  validation, or Supabase request-context injection.
- The Storage tables are minimal SQL compatibility relations; they do not
  reproduce Supabase Storage APIs, object serving, signed URLs, Storage RLS
  behavior, or service behavior. Exact Main Storage table ACLs have not been
  recovered, so the shim intentionally adds no table-level grants and this
  bundle excludes Storage RLS tests. The queue test checks only that enqueueing
  does not remove its synthetic compatibility-table row.
- The actual crest deletion worker is the Supabase Edge Function
  `supabase/functions/match-crest-cleanup/index.ts`; it cannot be fully
  exercised without Supabase Auth, REST, and Storage services.
- The function owners, security settings, `search_path` values, and exact
  EXECUTE ACLs for all four recovered functions are now independently
  verified. The prerequisite draft sets the validator metadata directly;
  `04_reconcile_verified_function_catalog.sql` aligns and asserts the three
  functions created by migrations 0020 and 0023. Migration 0020/0023 source
  does not express every verified Main ACL explicitly, so this local-only
  alignment preserves Main's catalog state without editing those migrations.
- The scripts check only the recovered `rolsuper`, `rolbypassrls` and
  `rolcanlogin` values: `anon` and `authenticated` are `(false, false, false)`,
  `service_role` is `(false, true, false)`, and `postgres` is
  `(true, true, true)` in `(rolsuper, rolbypassrls, rolcanlogin)` order. Other
  role attributes are not asserted or changed because their expected values
  are not part of the recovered facts. Local superuser execution can bypass
  RLS; policy checks must `SET ROLE` to `anon`/`authenticated`.
- The supplied standings view joins `competition_teams` without excluding
  `registration_status = 'withdrawn'`. Consequently, previously played
  matches remain counted and withdrawn teams remain in its registered-team
  population. This differs from the stated “valid registered teams” summary.
  The draft preserves the exact supplied view and includes a regression
  assertion for this behavior; it does not add a status filter.
- Supabase CLI and Docker are unavailable, so this plan uses the installed
  PostgreSQL compatibility harness. These files have not been parsed by
  PostgreSQL or executed; neither parser nor execution testing has occurred.

## Migration 0023 crest queue static comparison

The local migration's queue table columns, named constraints, unique
`(media_id, storage_path)` key, pending partial index, forced RLS/no policies,
and service-role grant match the supplied Main summary. The enqueue function
filters to image media in the opponent-crest scope with a non-NULL storage
path, and its conflict update requeues only completed jobs. The trigger
function handles INSERT/UPDATE/DELETE and only enqueues work; it does not call
Storage deletion. Its owner and `search_path`/security settings are explicitly
set to `postgres`, `search_path = ''`, and `SECURITY DEFINER` in 0023.

The Main catalog independently verifies the queue table owner as `postgres`
and `service_role` as `BYPASSRLS`. The migration assumes the cluster-global
role and does not explicitly assign the queue table owner; the local role shim
does not alter an existing role.

The four verified function catalog entries are:

| Function | Owner | Security | `search_path` | EXECUTE |
|---|---|---|---|---|
| `validate_league_fixture()` | `postgres` | INVOKER | Default (`NULL`) | PUBLIC, postgres, anon, authenticated, service_role |
| `match_centre_touch_updated_at()` | `postgres` | INVOKER | Empty | postgres, service_role |
| `queue_match_crest_cleanup_on_change()` | `postgres` | DEFINER | Empty | postgres, service_role |
| `enqueue_match_crest_cleanup(uuid, uuid)` | `postgres` | DEFINER | Empty | postgres, service_role |

Each EXECUTE ACL entry is non-grantable and granted by `postgres`. The local
alignment script verifies exact ACL entries, not only effective privileges.
