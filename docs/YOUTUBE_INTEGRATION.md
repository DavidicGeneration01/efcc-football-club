# EFCC YouTube integration

## Architecture

YouTube is the only host for video and livestream content. The Admin's current
Training Videos and Match Videos workflow accepts links to existing videos;
it does not present a video-file upload control. Video bytes must never pass
through Supabase or enter Storage. Existing photo Gallery, Media Library, and
`efcc-media` Storage workflows are separate.

The authenticated `youtube-media` Edge Function verifies each link with the
YouTube Data API using the management grant, confirms the video belongs to
`YOUTUBE_CHANNEL_ID`, and returns thumbnails actually listed by YouTube. API
errors are surfaced separately from a successful lookup with no usable
thumbnail. In the latter case, staff may upload an optional custom thumbnail to
the private `efcc-media` bucket. Migration
`0021_youtube_link_video_management.sql` adds the thumbnail source/reference,
match association, and display order. Migration
`0022_match_media_integration.sql` adds match-video types, livestream match
association, and safe public-view fields. Public delivery of a custom thumbnail
is allowed only while its verified video is published; its database media
record remains the source of truth.

YouTube privacy is stored separately from EFCC website publication. A video
can appear publicly only after official-channel verification, successful
processing, public YouTube visibility, and CMS publication. The older
resumable upload tables are retained for compatibility, but all legacy
video-file upload actions return `410 Gone`; video bytes are not sent to
Supabase or an Edge Function.

## Main project callback

The callback URI is constructed from the Edge Functions `SUPABASE_URL`:

`https://onvslvjxeeatvanybjsk.supabase.co/functions/v1/youtube-oauth-callback`

Register that exact URI on the `EFCC Admin YouTube Integration` Web Application
OAuth client if the Main project uses its standard Supabase URL. Confirm the
project's actual API URL in Supabase before adding it; this repository does not
verify custom-domain or dashboard settings. Staging requires its own separate
callback URI.

The callback handles both existing grants. The management grant requests
`youtube.force-ssl`, `openid`, and `email`; this already authorizes the
`videos.list` metadata and thumbnail lookup used by link verification, so this
change does not require an additional OAuth scope or reauthorization. The
legacy upload grant requests `youtube.upload`, `openid`, and `email`, but is no
longer used by the video-link workflow. The OAuth callback verifies the channel
ID using the management grant, then requires any retained upload grant to come
from the same Google account subject. Management tokens remain inside Edge
Functions.

Google External / Testing apps are subject to Google's test-user and
authorization-expiry limits. Verify the Cloud OAuth audience, publishing
status, verified domains, and applicable API-scope verification requirements
before production authorization. Keep the consent screen privacy disclosure
accurate for YouTube API data use.

## Edge Function secrets

The implementation reads these exact Google secret names:

- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`

They are read only in Edge Functions; their values are not in source, logs, or
browser code. The function environment also needs:

- `YOUTUBE_CHANNEL_ID` — expected official channel ID used for server-side
  ownership checks.
- `YOUTUBE_REUSABLE_STREAM_ID` — reusable OBS stream ID, never a stream key.
- `YOUTUBE_TOKEN_ENCRYPTION_KEY` — base64-encoded 32-byte random key used for
  AES-256-GCM encryption of refresh tokens and resumable session URIs.
- `EFCC_SITE_URL` — exact public EFCC origin allowed by function CORS and used
  for post-OAuth redirects. Set only the origin (scheme, hostname and optional
  port), without a path. Optional `EFCC_ALLOWED_ORIGINS` is a comma-separated
  allowlist for additional exact origins, such as a separately approved local
  development origin; do not use `*`.
- `YOUTUBE_RECONCILE_SECRET` — high-entropy secret for the scheduled
  reconciliation function, which is not JWT-gated.

Supabase Edge Functions provide `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and
`SUPABASE_SERVICE_ROLE_KEY` in their runtime. The service-role key is used only
server-side. Do not copy it into Next.js public environment variables. Rotate
the encryption key only with a migration/re-encryption procedure for existing
ciphertexts.

## Video-link and thumbnail workflow

The Admin UI accepts supported HTTPS YouTube URLs, verifies ownership and
metadata with the management grant, then stores only the video ID and metadata.
Match Videos record a match association and one of the supported types
(highlights, full match, or other). A custom thumbnail is accepted only when
YouTube returns no usable thumbnail; it uses the private image-media workflow.
The Edge Function independently verifies channel ownership and publication
eligibility before saving.

The old resumable-upload tables are retained as historical compatibility data
only. `createUpload`, `resumeUpload`, `recordProgress`, and `completeUpload`
are explicitly disabled.

## Database and publication boundaries

Migration `0018_youtube_media_management.sql` creates the video, upload-job,
livestream, channel-connection, OAuth-state, and action-log tables. It enables
RLS on each, denies browser writes, keeps OAuth state/session/token ciphertext
server-only, and limits public reads to filtered views and explicitly granted
public columns. The
`public_video_library` view excludes private, unlisted, unpublished, and
unprocessed videos. The livestream view will expose a replay ID only when that
replay is itself publicly published.
Authenticated staff receive only the video and livestream columns required by
the Admin UI; the public `anon` role receives only public listing columns.
Public-row policies on the base tables apply to `anon`, while signed-in
non-staff public pages use the filtered views. Upload-job and channel-connection
tables remain inaccessible to browser roles.

Existing video rows are not trusted as verified during migration. The
`youtube_verified_at` field remains null until the Admin's Verify / refresh
action rechecks the video with the YouTube Data API and confirms the configured
EFCC channel. Until then, the row and its publication metadata remain stored,
but the public view intentionally omits it. A successful recheck preserves its
published state only when YouTube still reports the video as public and
processed; API errors and channel mismatches do not mark it verified. Staff
must review all pre-existing videos before expecting them to reappear publicly.

The Admin website continues to use the existing photo workflows independently.
The Media Centre displays existing photos plus public YouTube videos/live
events; `/gallery` remains photo-only.

## Function deployment and reconciliation

Functions in this feature:

- `youtube-oauth` — staff-gated OAuth start.
- `youtube-oauth-callback` — one-use state validation and server-side code
  exchange; configured with `verify_jwt = false` because Google redirects here.
- `youtube-media` — official-channel link verification, video metadata,
  privacy/publication, and legacy upload-action rejection.
- `youtube-live` — broadcast scheduling, reusable-stream binding, status,
  match association, stream-health checks, transitions, archive detection, and
  reviewed replay publication.
- `youtube-reconcile` — scheduled metadata/status refresh, authenticated by
  `YOUTUBE_RECONCILE_SECRET`. It refreshes active broadcasts and checks ended
  broadcasts for delayed YouTube archives; missing archives remain unlinked.

The browser-invoked `youtube-oauth`, `youtube-media`, and `youtube-live`
functions require a verified Supabase user JWT and independently check the
staff role. The callback and reconciliation function have JWT verification
disabled only because Google redirects and the configured reconciliation
secret provide their respective authentication.

The Go Live transition is gated by a fresh YouTube broadcast check and an
active, healthy reusable stream. Public broadcast state is derived from
YouTube's lifecycle status, while the separate Match Centre status and scores
remain staff-managed match data. An ended archive is linked only after
YouTube's API confirms the official-channel video; it stays unpublished until
it is processed, public, embeddable, and explicitly approved.

YouTube API quota is not measured locally. Each administrator status refresh
uses a broadcast lookup and, for readiness, a stream lookup; ended broadcasts
also use a video lookup. Scheduled reconciliation is bounded to 50 records per
invocation, but its external schedule and project quota budget must be reviewed
before production use.

The callback URL and Supabase project reference are recorded in
`supabase/config.toml`. This is local configuration only. No migration or
function is applied or deployed by this change. Schedule `youtube-reconcile`
through an approved external scheduler or Supabase Cron only after the staging
security review; do not expose its secret to the browser.

## Required staging proof before production use

1. Apply the migration and deploy functions in staging only after reviewing
   the real staging migration history.
2. Verify function secrets and OAuth callback registration without printing
   secret values.
3. Perform the management OAuth grant and verify the configured channel ID.
4. Verify valid and invalid YouTube URL formats, metadata API failures,
   official-channel rejection, API-provided and unavailable thumbnails, and
   optional custom-thumbnail upload/preview.
5. Test publication, ordering, match association, custom-thumbnail RLS and
   signed delivery as anonymous, public authenticated, and each staff role.
   Verify that private, deleted, unprocessed, or unverified videos are omitted
   and that YouTube iframe errors display the unavailable state.
6. Confirm legacy video-upload actions return `410 Gone`, and verify existing
   photo upload/gallery behavior remains unchanged.
7. Test the reusable OBS stream's readiness and transitions, then verify replay
   association and public visibility.

No YouTube API upload, stream creation, staging migration, or deployment is
performed as part of this source implementation.
