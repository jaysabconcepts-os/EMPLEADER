# Production cleanup and genuine participation — 5 November 2026

## Scope and implementation

Preserved the existing interface, branding, responsive styles and four main navigation items. Added Posts inside Activities using the existing Supabase shared-message storage and community/group access checks. Authorized participants can create posts and comments; authors with current write permission and authorized moderators can edit or remove their content. Removed posts are archived; original text is retained in restricted revision history. Broadcasts migrated from earlier messages remain readable and cannot be rewritten through the Posts controls.

Messages retain community broadcasts, group channels and individual conversations, chronological cursor pagination, previews, read state, reply permissions and genuine sender identities. No generated conversations or assumed external delivery were added. Posts and replies share the same source of truth across Messages and Activities.

Member Engagement now supports community selection through the existing community selector, group/member/activity/date filters, separate post/reply/poll/RSVP totals and clickable member histories. The member detail also shows recorded engagement and last activity. Histories use scoped, paginated database queries. Imported members do not need accounts. Anonymous poll votes appear in aggregate totals without being attributed to individual members.

Scoring: one per current qualifying post, comment/reply, non-anonymous vote or RSVP. Very active requires 10 interactions across 4 community-local days; Active requires 3 across 2 days; Less active requires positive participation; Inactive requires zero and full supported tracking coverage. Otherwise the UI says Insufficient data. Editing posts does not create extra engagement. Deleted/archived posts and fixture context are excluded. No attendance or offline interaction is inferred.

## Data and security

Applied `130_live_activity_support.sql` and `131_reviewed_fixture_archival.sql` to Supabase `pkawrrhcnexejemrwgwr`. The changes add archive timestamps, restricted post revisions, filtered live readers, post CRUD, activity totals and scoped history APIs. New tables retain RLS; clients access guarded APIs, not revision/archive tables. The former browser-accessible scenario endpoints are disabled. Existing genuine permissions and consent settings are unchanged.

A private pre-cleanup data/function snapshot, refreshed review snapshot and exact archive invocation are retained outside this repository in `/Users/endsvillefoundationhub/Documents/EMPLEADER-rollout-backups/2026-11-05/`. This is an application-table snapshot, not a full Supabase managed backup.

The reviewed archive transaction completed with `hard_deleted: 0`, batch `936b51c0-dba4-4784-898a-e28364e13e78`: 14 fixture members, 6 fixture events, 3 fixture polls, 6 fixture announcements, 1 fixture direct message, 4 fixture follow-ups, 4 related alerts and 5 testing-only group descriptions. Group records and assignments remain stored. The descriptions were cleared only where they exactly matched the known testing placeholder. All prior record contents are retained in restricted archive audit rows. New Breed has 16 genuine live members; all 30 member records remain stored. Generated activity was not relabelled as authentic participation.

The first archive attempt detected a poll status change and rolled back atomically. Review confirmed the same unmodified fixture question/options had been closed. A refreshed snapshot was reviewed before retrying. No genuine member or permission was changed to satisfy a test.

Removed the frontend scenario component, roster-source banner, repeated fixture annotations and temporary verification controls. Existing audit documentation remains historical evidence and is not rendered in normal application screens.

## Validation and release

Local checks: 120 automated tests passed, lint passed, production build passed, whitespace checks passed. Coverage includes existing messaging/invitation/group/event/poll workflows, scoped Posts CRUD and moderation, revoked write permission, anonymous/outsider denial, member history pagination, type filtering, genuine engagement counts, changed-record archive abort, atomic fixture separation and unchanged genuine records. Test data exists only in the isolated database harness.

Vercel configuration verified by authenticated project API: `jaysabconcepts-os/EMPLEADER`, production branch `main`, project `prj_9jMi1qiZgZZnbxvDcfRF0Sxz9EJV`. Production Supabase URL and publishable key match the authorized local configuration; credentials are not recorded here. Existing HTML cache policy is `public, max-age=0, must-revalidate`, and Vite uses new content-hashed assets for changed code.

Deployment and interactive verification results are recorded in the rollout status after release. Real member cross-account production mutations require an authorized member session; isolated positive/negative scenarios do not establish historical production usage.

## Changed files

- `src/MemberManager.jsx`, `features/access/MemberAccess.jsx`: clean genuine roster and linked activity history, clear participation permission label.
- `src/features/activities/{ActivitiesHub,DashboardHealth,EngagementMethodology,MemberActivityHistory}.jsx`, `model.mjs`, `Activities.css`: Posts tab, filters, totals, histories, insufficient-data language and testing UI removal.
- `src/features/platform/{SharedChannel,CommunitySettings,PlatformShell}.jsx`, `memberHome.mjs`: shared Posts CRUD, author identities, clean settings, member navigation.
- `src/features/messaging/{ConversationThread.jsx,thread.mjs}`: actual sender identity and archive-aware thread refresh.
- Removed `src/features/activities/Demonstration.jsx`.
- `supabase/review/130_live_activity_support.sql`, `131_reviewed_fixture_archival.sql`: additive database support and guarded database-owner-only archival.
- `tests/{frontend,frontend-render,member-home,platform.database}.test.mjs`: regression and integration coverage.

## Recovery

Keep the additive schema and audit tables. Reverting only the frontend does not restore archived fixture records. A database owner can recover a reviewed row using its `em_fixture_archive_audit.before_record` or private snapshot, after checking it has not since changed; restore its original archive timestamp, or the original placeholder description if intentionally required. Genuine data should never be replaced wholesale with the earlier snapshot. Post revision history retains originals for authorized recovery. No destructive reset/drop script is part of this release.

## Verified production results

Release commit `4f9858f` was pushed to GitHub `main`. Vercel deployment `dpl_FTjxs8VneQNFL5BeRNsTSBymY6gT` reached READY at `https://empleader-bycwos1er-james-ce1c.vercel.app`, aliased to `https://empleader.vercel.app`. The Vercel build passed lint, all 120 tests and the production build. HTTP verification returned 200 and byte-matched the expected changed JS/CSS assets, including `index-DNT2-_IL.js`.

[Database security evidence](rollout/production-cleanup-verification.json) confirms both new tables have RLS, neither exposes direct client reads, all user APIs deny anonymous execution, and browser execution of fixture/archive tools is disabled. The five-minute scheduler remains active; recent scheduled executions succeeded. [Preservation evidence](rollout/production-cleanup-preservation.json) compares snapshots taken immediately around the cleanup: all 48 then-stored member records remain (14 reviewed fixtures archived, 34 others unchanged), all five access records unchanged, seven genuine messages unchanged, two existing genuine shared posts unchanged, one genuine event unchanged, and all group assignments/responses retained. Additional genuine members added during this work were preserved. The 16-live/30-stored count applies specifically to New Breed.

The production browser loaded Posts with its composer and professional empty state, and Member Engagement loaded all new filters, separate totals, Insufficient data and clickable-history table headings without setup errors. The current browser account at that check had access only to Dreamers Club, so this does not establish that a New Breed member posted, replied, voted or RSVP'd in production. No production verification message or fictitious member action was created for this release. Positive/negative participant mutation coverage is in the isolated test database.

A 375×812 mobile inspection identified filter/header clipping; a follow-up constrains controls and stacks the added filters on narrow screens while preserving desktop styling. Further responsive and New Breed account-specific verification is recorded in the rollout status. Private screenshots and data snapshots are stored outside the repository.

Member navigation now follows successful scoped API access per community: members with message access can open Posts; members with Activities access can open Events/Polls even when the lists are empty. Restricted secondary tabs stay hidden, and an unauthorized deep link falls back to a permitted tab. Server permissions remain authoritative. Regression render checks cover posts-only and events-only members. The full suite remains 120 passing tests.

## Final application release and acceptance boundary

Application commit `03bc43e230f90da7629d03c4f5400f3d44a18603` is pushed to `origin/main`. Vercel deployment `dpl_6S3GQsmyvecSjUMQRy29TLJ5kYYn` (`https://empleader-oqbynf1dv-james-ce1c.vercel.app`) is READY, production-aliased and includes both the mobile control constraints in `src/features/platform/Design.css` / `Activities.css` and the member navigation permission correction. Vercel again passed lint, all 120 tests and the build. The live entry references `index-CVYDpZOv.js`; changed JS/CSS assets returned 200 and byte-matched the local build. The final read-only anonymous API probes denied all nine checked user/archive/scenario endpoints with HTTP 401 / PostgreSQL 42501.

The user agreed to switch to the New Breed owner account. Before that final account-specific check could run, native browser control repeatedly failed with `Sky Computer Use native pipe startup failed`, including after resetting the tool connection. Consequently, the final New Breed interactive check, positive production member mutations and the responsive visual recheck after the mobile fix remain **unverified**. No alternative account was impersonated or granted wider access. Automated permission/workflow tests and HTTP/database read-back evidence are complete, but are not substitutes for those remaining interactive checks.
