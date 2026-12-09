# Match management operations

## Fixture records and duplicate review

The Match Manager lists all match records, including archived fixtures. Its duplicate warning is a review aid based on competition, home/away teams, exact kickoff time, and venue. It does not merge or delete records. Confirm the full fixture history before archiving a candidate.

The **Archive match** action requires confirmation, removes the fixture from public listings, and preserves the match and its related history. An archived fixture can be restored as a draft. Publish it again only after confirming its details.

## Idempotent match creation

The create form keeps a request UUID for retries in the current browser tab. The database's unique request-ID index ensures that concurrent submissions with the same request ID create at most one match. The form only clears after a successful response and refreshes the match list.

## Temporary opponent crests

Apply `0023_match_management_and_temporary_crests.sql` and deploy the `match-crest-cleanup` Edge Function before enabling this feature. Opponent uploads use the private `efcc-temporary-match-media` bucket and the `opponent_match_crest` media scope. The cleanup worker removes only media in that scope and bucket, and checks for references to shared storage objects before deleting them.

Match status/archive actions invoke cleanup immediately. To recover from temporary invocation or storage failures, configure a scheduled POST to:

```text
https://<project-ref>.supabase.co/functions/v1/match-crest-cleanup
```

Set the Edge Function secret `MATCH_CREST_CLEANUP_SECRET` to a high-entropy value and configure the scheduler to send it as `Authorization: Bearer <secret>`. Keep the secret in the scheduler's secret store and Supabase Function secrets; never put it in client code. A schedule every five minutes processes queued retries and recovers jobs left in a processing state. Until the migration, function, secret, and schedule are configured in the target project, automated cleanup is not operational there.

## API-Football formations

Apply `0024_api_football_fixture_metadata.sql` before saving provider mappings. In the match editor, set the API-Football fixture ID plus its actual home and away team IDs as a complete set; these are not the site's internal UUIDs. Configure `API_FOOTBALL_API_KEY` as a server-only environment variable. The public match page matches each returned lineup to the stored provider team ID, caches lineups for 15 minutes during live/half-time matches and one day otherwise, and never derives player positions without valid API grid coordinates. Existing club-recorded lineups remain available as a labeled fallback when official API lineups are unavailable.
