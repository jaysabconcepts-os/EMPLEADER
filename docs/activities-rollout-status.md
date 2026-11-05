# Activities production rollout

4 November 2026, Africa/Accra. The user selected **use production** after requesting rollout.

## Released

- Production application: https://empleader.vercel.app
- Deployment: https://empleader-41lei49pe-james-ce1c.vercel.app
- Vercel deployment ID: dpl_4dqGUg4YNrzYVvLePo3VAf9rdwG8; inspected status READY, production domain alias verified.
- Vercel release build ran lint, all 116 tests, and the production build successfully.
- HTTP checks returned 200 for the production entry and every referenced entry asset. The entry references the expected index-93pj4B8Q.js release bundle.
- Deployment used the authorized local source through Vercel CLI. No Git commit or push was made; pre-existing local changes were preserved.

## Production database

Target: pkawrrhcnexejemrwgwr. Authenticated Supabase SQL Editor access was established through the existing browser session.

The read-only 109 preflight confirmed all required tables, columns, and functions, and no existing Activities tables/RPC. The existing community-management and inbox-eligibility helper definitions were inspected. The original importer definition and baseline record counts were saved outside the deployment directory at:

`/Users/endsvillefoundationhub/Documents/EMPLEADER-rollout-backups/2026-11-04/`

Supabase reports no managed backups for this Free project. The saved function/schema snapshot is a limited rollback aid, not a full database/data backup.

Migration 110_unified_activities.sql completed successfully in production. Supabase's SQL Editor warned that its parser could not see the dynamic RLS statements; the run-and-enable-RLS option was used. Post-migration script 112 confirmed:

- Seven new tables present, all with RLS enabled.
- No anonymous/authenticated direct SELECT privileges on these tables.
- Nine expected public RPCs present, all security-definer, with no anonymous execution.
- The scheduler RPC denies authenticated callers and permits service_role; other user RPCs permit authenticated calls with internal scope checks.
- Private helpers are not executable by anonymous/authenticated clients.
- Automatic birthday greeting settings are disabled in every community.

Metadata evidence: [preflight](rollout/activities-production-preflight.json), [security verification](rollout/activities-production-verification.json). These files contain schema/security metadata, not member records or credentials.

Counts before and after migration matched: 21 members, 2 communities, 7 messages, 1 event, 0 polls. No existing member/message/event/poll record was removed. Zero members are opted in to birthday greetings. No greeting was sent as part of rollout verification.

## Scheduler

Installed pg_cron in production and ran 111_activity_schedule.sql successfully. The registered job is:

- Job ID: 1
- Name: empleader-unified-activities
- Schedule: */5 * * * *
- Active: true
- Command: select public.em_run_activity_jobs();

Registration was read back successfully. cron.job_run_details confirms that the automatic scheduled run at **22:20:00 UTC / Africa/Accra on 4 November 2026 succeeded**, completing at 22:20:00.158 UTC. The verification was read-only and did not invoke the worker manually. [Job-health evidence](rollout/activities-production-job-health.json) also confirms unchanged existing record counts and disabled greeting settings. Automatic greeting delivery remains disabled until an authorized administrator explicitly configures the community and members consent.

## Live application checks

Verified through the existing authorized production browser session:

- Header bell opens a recent-alert preview and Notifications.
- Activities retains the four-item main navigation and presents Notifications, Birthdays, Member Engagement, Insights, Follow-ups, Events, and Polls.
- Notifications loads its scoped empty state and filters without setup errors.
- Birthdays loads its sub-navigation, privacy notice, member selector, and empty state.
- Member Engagement loads actual community records; members with insufficient coverage remain Untracked, and the rate says No tracking data.
- Insights loads community health, seven-/thirty-day comparisons, recorded weekly participation, and the weekly administrator digest.

Desktop screenshot inspection was performed. A mobile preview was observed loading the application/dashboard, but complete mobile/tablet acceptance, live follow-up mutations, birthday sends, and cross-account negative scenarios were not performed in production. Existing local synthetic database tests cover the permission/mutation scenarios without creating production test members or sending messages. Browser use was shared with another active user task; no unrelated dialogs or drafts were dismissed.

## Checks and remaining acceptance

Local and Vercel: 116 tests pass; lint passes; build passes. Database preflight/post-migration SQL also passed the isolated PostgreSQL test harness before production use. Whitespace check passes.

Vercel reported four moderate dependency audit findings in the ESLint development toolchain. Runtime-only npm audit reports zero vulnerabilities. No breaking dependency change was made during rollout.

Remaining: finish mobile/tablet and keyboard acceptance; test other administrator/member accounts against the deployed release; validate larger-community performance. External birthday delivery and attendance tracking remain unsupported and are not represented as delivered/recorded.

## Rollback and operation

To stop background processing: select cron.unschedule('empleader-unified-activities'). Keep the additive schema and delivery history; do not drop tables or delete successful birthday uniqueness records as a rollback.

Previous production deployment retained for rollback:
https://empleader-ci8mok82w-james-ce1c.vercel.app

Use Vercel's rollback to the previous verified deployment if needed. Restoring the original importer is available in the local backup directory, but only do so after coordinating the frontend version: the new member/import UI requires the new RPCs. Rollback is not automatic.

## Notification icon update

Deployed 4 November 2026: the header bell is icon-only, with a red badge for unread notifications on desktop and mobile (99+ for counts above 99). The accessible label retains the exact unread count; existing preview/navigation behavior is preserved.

Deployment: https://empleader-614yfww4l-james-ce1c.vercel.app (dpl_87PA6iG6XG2KmZBLgze1YbrxfZG9). Production alias: https://empleader.vercel.app. Local and Vercel validation passed all 116 tests, lint, and build. Production entry and new JavaScript/CSS assets returned HTTP 200 and contained the expected icon/badge implementation. No database changes were required.

## Mobile notification popup alignment

Deployed 4 November 2026 to https://empleader-71ma9vpff-james-ce1c.vercel.app. On viewports up to 768px, the notification popup is fixed at the viewport center with 16px side clearance, a bounded height, and vertical scrolling. The opaque mobile header disables backdrop filtering so it cannot become the fixed-position containing block. Desktop positioning is unchanged. Local lint/build passed; Vercel also ran the 116-test suite successfully. Production entry and updated CSS returned HTTP 200.

## Mobile popup top alignment correction

Deployed 4 November 2026: the mobile notification preview is horizontally centered 92px below the viewport top, just below the mobile header. Viewport clearance and bounded scrolling are preserved. Verified the production entry and updated CSS return HTTP 200. Lint, build, and Vercel release checks passed. This supersedes vertical centering.

## New Breed demonstration release — 5 November 2026

Prepared and deployed the authorized 30-member roster (16 preserved genuine profiles, 14 labelled synthetic additions), six events, three polls, announcement examples, explicit scenario analytics, and actual live-account functional checks. See [completion report](demonstration-completion.md) for exact execution evidence, demographic conflicts, source/deployment references, and responsive acceptance limits.

## Unified roster and Activities presentation — 5 November 2026

Replaced repeated per-member generated-profile badges with one clear roster-source notice. All 30 records continue to appear in the same membership list. Moved scenario verification tools and the classification methodology into Community Settings, leaving Member Engagement focused on recorded participation. Prepared sample event/message titles and follow-up provenance remain intact; no database records, consent, permissions, or analytics were changed. Local validation: 117 tests, lint and production build passed.

## Genuine production cleanup and Posts — 5 November 2026

This supersedes the earlier combined-roster presentation. Applied additive migrations 130 and 131, preserved private snapshots, and reversibly separated the reviewed fixture records from live views. New Breed now shows 16 genuine members; all 30 records remain stored. Removed scenario panels and source notices from normal screens, added permission-controlled Posts within Activities, and connected genuine participation totals, filters and member histories. No generated participation is represented as authentic activity. See [implementation and preservation report](production-cleanup.md).

Local verification: 120 tests, lint, production build and whitespace checks pass. Vercel's authenticated configuration confirms GitHub `jaysabconcepts-os/EMPLEADER` and production branch `main`; Supabase production environment values match. Final deployment/live results follow below.

Release `4f9858f` is committed and pushed to GitHub **main**. Production deployment `dpl_FTjxs8VneQNFL5BeRNsTSBymY6gT` / https://empleader-bycwos1er-james-ce1c.vercel.app reached READY and the production alias was verified. Vercel passed all 120 tests, lint and build. The production HTML and changed assets returned 200 and matched the local content-hashed release. [Database security](rollout/production-cleanup-verification.json), [record preservation](rollout/production-cleanup-preservation.json) and [live assets](rollout/production-cleanup-live-assets.json) evidence are checked in without private member records or credentials.

Live Posts/composer and Member Engagement filters/totals loaded in the authorized Dreamers Club account. That account did not expose New Breed; the user was asked to switch to its owner account for additional UI acceptance. No member permissions were expanded or fictional production participation generated. A narrow-screen follow-up corrects filter/header clipping found at 375×812. Account-specific production mutations and the final responsive recheck must not be inferred from automated test results.

Latest application release: **03bc43e**, pushed to `origin/main`. Deployment **dpl_6S3GQsmyvecSjUMQRy29TLJ5kYYn** / https://empleader-oqbynf1dv-james-ce1c.vercel.app is READY and aliased to https://empleader.vercel.app. Vercel passed 120 tests, lint and build. Final HTTP checks returned 200 for the entry and changed JS/CSS and matched `index-CVYDpZOv.js`. Narrow-screen control constraints and permission-aware Posts/Events navigation are included.

**Acceptance boundary:** the deployed Posts and engagement views were inspected in the authorized Dreamers Club account. The user agreed to switch to New Breed, but native browser control then repeatedly failed to start, including after tool reset. Final New Breed interactive acceptance, positive production member mutations and the mobile visual recheck after the clipping fix remain unverified. No permission expansion, fabricated interaction or unsupported delivery claim was used to fill that gap.
