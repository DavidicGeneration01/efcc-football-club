# EFCC Football Club Progress

This checklist records the state evidenced by the local project. A checked item
means the foundation or verification exists; it does not imply the complete
feature is production-ready.

## Foundation and audit

- [x] Next.js App Router, TypeScript, Tailwind CSS v4 configured.
- [x] Manrope and EFCC red/black/white visual foundation.
- [x] Homepage shell, shared header/footer, generic section placeholders.
- [x] Supabase browser/server helpers use URL and publishable-key variable names.
- [x] Initial migration defines application tables and RLS policies.
- [x] `.env.local` is ignored by `.gitignore`.
- [x] Architecture, implementation audit, database plan, roadmap, and environment
      setup documented.
- [x] `/admin` sign-in and role-checked dashboard routes added.
- [x] Admin image upload UI and Storage policy migration added.
- [ ] Apply the Storage migration, then
      verify sign-in, role restrictions, and an actual upload.
- [ ] Resolve the existing unused `index` lint warning in `app/page.tsx`.
- [ ] Replace example `metadataBase` with the approved canonical site URL.
- [ ] Add automated tests and CI.

## Supabase and security

- [x] Configure the required Supabase environment variable names locally;
      `.env.local` remains ignored and values are not recorded here.
- [ ] Confirm whether the initial migration has been applied remotely.
- [ ] Test a fresh local/disposable migration run.
- [ ] Add automated RLS positive/negative policy tests.
- [ ] Review public variant stock visibility and profile timestamp updates.
- [x] Add a guarded trusted initial Super Admin provisioning procedure and staff-account runbook.
- [ ] Apply the role-provisioning migration, provision the confirmed first account, and test staff/ordinary-user access against the club's Supabase project.
- [x] Add session-refresh middleware and server-side role guards; live Supabase
      authorization remains unverified.
- [x] Add a public image bucket and role-restricted write policies in
      `0002_efcc_media_storage.sql`; migration not applied or tested remotely.

## Public website and CMS

- [ ] Replace generic section placeholders incrementally with feature routes.
- [ ] Connect homepage to published Supabase news and matches.
- [ ] Implement news listing, detail, validation, and staff CRUD.
- [x] Add public player cards, profile pages, roster sections, and admin squad classification locally.
- [x] Add football staff profiles, portrait upload, publication, and permanent-delete workflows locally.
- [x] Add The Club admin hub, configurable leadership CRUD, club profile and history editors, public leadership routes, and honours management against the existing `trophies` table locally.
- [ ] Review and apply `0011_club_management.sql` only after the target is positively confirmed as staging; verify its RLS and private-media delivery.
- [ ] Apply migration `0007_first_team_roster_and_staff.sql` to the intended Supabase project and verify RLS/Storage policy behavior before marking First Team complete.
- [ ] Implement published fixtures/results and match management.
- [ ] Implement transfers and management.
- [ ] Implement galleries, media library, and provider-backed video/live pages.
- [ ] Implement sponsors and FAQ using club-approved information.

## Store and payments

- [ ] Implement product catalogue, variants, and inventory management.
- [ ] Define cart and server-side order creation.
- [ ] Select and integrate a payment provider only after verified webhook and
      idempotency design.
- [ ] Test payment reconciliation, order status transitions, and refunds.

## Release readiness

- [ ] Accessibility and responsive testing across real target devices.
- [ ] Performance, caching, pagination, and image optimization validation.
- [ ] SEO metadata, sitemap, robots, and canonical URLs.
- [ ] Staging and production environment/runbook validation.
- [ ] Backup/restore, monitoring, and rollback procedure.

## Latest checks

- `npx tsc --noEmit`: passed after the Club Management implementation.
- `npm run lint`: passed.
- `npm run build`: passed in an isolated output directory using a temporary
  reserved `.invalid` origin for the production URL guard; the output and
  temporary config changes were removed. This is not a production deployment.
- Club Management migration `0011_club_management.sql` is prepared locally and
  has not been executed. The Supabase dashboard still indicated `main /
  Production`, so runtime RLS, uploads, and CRUD remain unverified.
- `npm run dev`: homepage returned HTTP 200; `/admin` and `/admin/media` no longer
  return 404 and redirect to the sign-in page when signed out; login form renders.
- `npm run lint`: passed with one warning (`index` unused in `app/page.tsx`).
- `npx tsc --noEmit`: passed after adding admin routes and upload UI.
- `npm run build`: passed; `/admin` routes are dynamically rendered and the
  build reports the same existing lint warning.
- Actual staff login and upload remain unverified; Supabase configuration is
  present locally, but the remote migration and authenticated workflows have not
  been verified by this implementation.
- First Team roster/staff UI and additive migration `0007_first_team_roster_and_staff.sql`
  are implemented locally; remote migration, live RLS, portrait upload, and
  responsive browser checks still require verification.
