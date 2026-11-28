# EFCC YouTube integration

## Architecture

YouTube is the only host for video and livestream content. Browser chunks go
directly to YouTube's resumable upload URL; Edge Functions handle identity,
permissions, upload-session setup/recovery, metadata, and status only. Video
bytes must never pass through Supabase or enter Storage. Existing photo
Gallery, Media Library, and `efcc-media` Storage workflows are separate and
unchanged.

The Admin has Training Videos, Match Highlights, and EFCC Live workflows.
YouTube privacy is stored separately from EFCC website publication. Uploads
start private and unpublished; a video can appear on the public site only when
YouTube reports processing succeeded, YouTube privacy is public, and staff
publish it in the CMS.

## Main project callback

The callback URI is constructed from the Edge Functions `SUPABASE_URL`:

`https://onvslvjxeeatvanybjsk.supabase.co/functions/v1/youtube-oauth-callback`

Register that exact URI on the `EFCC Admin YouTube Integration` Web Application
OAuth client if the Main project uses its standard Supabase URL. Confirm the
project's actual API URL in Supabase before adding it; this repository does not
verify custom-domain or dashboard settings. Staging requires its own separate
callback URI.

The callback handles both grants. The management grant requests
`youtube.force-ssl`, `openid`, and `email`; the upload grant requests
`youtube.upload`, `openid`, and `email`. The OAuth callback verifies the
channel ID using the management grant, then requires the upload grant to come
from the same Google account subject. Browser requests receive only a
short-lived upload-scope access token; the management token never leaves the
Edge Function.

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
  for post-OAuth redirects.
- `YOUTUBE_RECONCILE_SECRET` — high-entropy secret for the scheduled
  reconciliation function, which is not JWT-gated.

Supabase Edge Functions provide `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and
`SUPABASE_SERVICE_ROLE_KEY` in their runtime. The service-role key is used only
server-side. Do not copy it into Next.js public environment variables. Rotate
the encryption key only with a migration/re-encryption procedure for existing
ciphertexts.

## Upload security and recovery

The `youtube-media` function verifies the staff JWT and one of the
`super_admin`, `admin`, or `media_manager` roles for each operation. It validates
category, title/description bounds, MIME type, file size, staff ownership,
fingerprint, and allowed state transitions. A content-derived fingerprint is
computed in bounded 8 MiB slices and prevents duplicate active uploads by the
same user. The browser sends 8 MiB chunks (multiples of YouTube's 256 KiB
alignment) directly to YouTube.

The Edge Function encrypts the resumable session URI at rest. The browser must
hold the session URI and a short-lived access token in memory to make direct
YouTube requests; both are bearer-like sensitive data. They are never put in
URLs, browser storage, logs, audit records, or error messages. If a browser
cannot read YouTube's `Range` response header, it asks the authenticated Edge
Function to probe the session and report YouTube's acknowledged byte range.
If the session has expired, a new upload is required.

The browser's file picker MIME type is only a claim. YouTube validates the
actual media because no Supabase function receives the file bytes. The local
maximum is YouTube's published 256 GB (256,000,000,000 bytes) maximum; adjust only with a reviewed
product requirement.

## Database and publication boundaries

Migration `0018_youtube_media_management.sql` creates the video, upload-job,
livestream, channel-connection, OAuth-state, and action-log tables. It enables
RLS on each, denies browser writes, keeps OAuth state/session/token ciphertext
server-only, and grants public reads only through filtered views. The
`public_video_library` view excludes private, unlisted, unpublished, and
unprocessed videos. The livestream view will expose a replay ID only when that
replay is itself publicly published.

The Admin website continues to use the existing photo workflows independently.
The Media Centre displays existing photos plus public YouTube videos/live
events; `/gallery` remains photo-only.

## Function deployment and reconciliation

Functions in this feature:

- `youtube-oauth` — staff-gated OAuth start.
- `youtube-oauth-callback` — one-use state validation and server-side code
  exchange; configured with `verify_jwt = false` because Google redirects here.
- `youtube-media` — direct-upload session creation/probing, completion
  verification, metadata, privacy, and publication.
- `youtube-live` — broadcast scheduling, reusable-stream binding, status,
  transitions, and replay linking.
- `youtube-reconcile` — scheduled metadata/status refresh, authenticated by
  `YOUTUBE_RECONCILE_SECRET`.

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
3. Perform both OAuth grants and verify the configured channel ID and same
   Google account subject.
4. Browser-test YouTube preflight/CORS for `PUT`, `Authorization`,
   `Content-Range`, and access to the `Range` response header. The app includes
   a server-side recovery probe if `Range` is not browser-readable, but the
   actual browser upload must still pass CORS.
5. Test private upload, direct transfer network traces, interruption/resume,
   expired session behavior, duplicate protection, token expiry, processing,
   privacy/publication separation, RLS as anonymous and each staff role, and
   existing photo upload/gallery regression.
6. Test the reusable OBS stream's readiness and transitions, then verify replay
   association and public visibility.

No YouTube API upload, stream creation, staging migration, or deployment is
performed as part of this source implementation.
