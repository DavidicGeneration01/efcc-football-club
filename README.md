# EFCC Football Club website — starter

A Next.js foundation for the official EFCC Football Club website.

## Requirements
- Node.js 20.9+
- npm
- A Supabase project (optional for viewing the initial visual shell)

## Run locally
```bash
npm install
cp .env.example .env.local
npm run dev
```
Open http://localhost:3000.

The homepage and non-gallery section placeholders render without Supabase credentials. The public gallery and admin features require the environment variables when called.

## Supabase setup
1. Create a Supabase project in an account controlled by the club.
2. Copy the project URL and publishable/anon key into `.env.local`.
3. Apply the numbered migrations in `supabase/migrations/` in order using the Supabase CLI or SQL Editor. Check migration history first and do not blindly replay migrations on a live project.
4. Migration `0002_efcc_media_storage.sql` creates the `efcc-media` bucket and role-restricted upload policies. Migration `0004_media_metadata.sql` adds media metadata, makes that bucket private, and switches published image delivery to `/api/media/{id}`; review the migration's existing-URL checks before applying it.
5. Configure the first staff account using [docs/ADMIN_ACCOUNT_SETUP.md](./docs/ADMIN_ACCOUNT_SETUP.md). Do not allow public signup to assign roles.
6. Migration `0007_first_team_roster_and_staff.sql` adds nullable First Team/Academy/U18/On Loan grouping and football staff profiles. Existing players remain unassigned until staff classify them. Apply it only after checking the target project's migration history; it has not been applied to a remote project by this workspace.
7. Migration `0011_club_management.sql` prepares the Club leadership, profile, history, honours-media associations, and RLS policies. It has not been executed. Review migration history and positively confirm a staging target before applying; the dashboard previously displayed `main / Production`.

Store rollout note: `0027_decommission_youtube_livestreaming.sql` remains
intentionally parked under `supabase/skipped/`. `0033_seed_initial_store_jerseys.sql`
and its seed-specific verification files are also parked there and are not part
of the active migration sequence. The store rollout does not insert or modify
product records as a seed operation. Existing product statuses, prices, stock, and
non-NULL reserved quantities are preserved by migration `0029`; new products
default to `draft`. Existing active products with no store status retain their
legacy public visibility; new products stay unpublished until an administrator
completes their commercial information and explicitly publishes them.
Order status `completed` means delivery confirmed; pending Paystack
cancellation, payment failure, expiry and refunds must use their controlled
server-side flows. Reservation-expiry scheduling is a separate operational
task; the migration does not install a scheduler.

Store SQL files ending in `_preflight.sql` or `_postflight.sql` are read-only.
Files ending in `_integration_tests.sql`, plus
`0028_store_role_verification.sql`, perform temporary DML inside explicit
transactions ending in `ROLLBACK`; they are not read-only and must never be
committed. Run those behavioral tests only in a controlled non-production
environment.

## Important
- Never expose a Supabase service-role key in browser code.
- The initial SQL is a starting schema and must be reviewed/tested before production.
- Checkout, payment verification and live video delivery are not implemented yet.
- Replace the text-based EFCC crest placeholder with the official club-supplied logo when available.
- Demo copy and placeholders are not claims about actual club fixtures, players, achievements or products.

## Design reference
Real Madrid's website is used only as a reference for general information architecture and UX patterns. This project uses original EFCC code and branding.
# efcc-football-club
