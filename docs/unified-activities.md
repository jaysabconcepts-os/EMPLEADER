# Unified Activities implementation and rollout

Production rollout was authorized and performed on 4 November 2026. The database migration and frontend are deployed; automatic greetings remain disabled by default. See [production rollout status](activities-rollout-status.md) for verified deployment evidence, scheduler status, rollback records, and remaining acceptance. Initial implementation inspection used the checked-in migrations, schema fixture, messaging code, authorization helpers, and test harness; the rollout subsequently checked live prerequisites and RPC/table security.

## Implemented behavior

The four main navigation items stay unchanged. Authorized community administrators see Notifications, Birthdays, Member Engagement, Insights, and Follow-ups inside Activities, alongside the existing Events and Polls interfaces. Members retain their existing Events/Polls access rules. The header bell is shown only for a selected community that the account manages. Its preview links into Notifications.

Notifications share one store, deduplication keys, per-account read receipts, category preferences, timestamps, and contextual destinations. Sources include daily birthday summaries, weekly upcoming birthdays, greeting publication/failure summaries, private reply review, event reminders, grouped RSVP updates, poll deadlines/results, participation decreases, returning participants, follow-up suggestions, and weekly digest reminders. Repetitive replies and RSVPs are grouped by conversation/event and day. Follow-up and decrease alerts retain a single key until their condition resolves. Notification preferences hide optional categories for that administrator and community; this subsystem does not handle or suppress security notifications. The list and preview show the latest 200 alerts, while unread count and mark-all-read cover all alerts.

Birthday records contain month/day, explicit greeting consent, and administrator-only privacy. Existing date_of_birth values are preserved and backfilled without inferring consent. The member form saves identity and birthday preferences atomically. CSV imports reuse the existing RPC and support optional birthday_month, birthday_day, and birthday_opted_in columns. Consent accepts true/false and defaults to false. For example:

```csv
full_name,email,birthday_month,birthday_day,birthday_opted_in
Alex Member,alex@example.test,2,29,false
```

Each community has independent automation settings, default message, supported template variables, live preview, sending time, IANA timezone (default Africa/Accra), leap-day policy, and delivery history. A test action explicitly sends to a selected consented member through the existing in-app inbox. Manual tests are separate from automatic birthday delivery history and may be repeated deliberately. Members can withdraw consent under Profile & settings. Administrators may record consent on behalf of offline members; they must first obtain that consent.

Follow-ups support 7/14/30/60 days, last recorded activity, a targeted private-message destination, private notes, needs-attention/in-progress/completed/dismissed states, and snoozing. Completed, dismissed, and snoozed records remain visible in recorded follow-ups but disappear from active suggestions. No contact is sent automatically by the follow-up workflow.

Insights show actual participation, classification distribution, preceding-period comparisons, weekly and monthly changes, eight weekly participant buckets, poll vote counts, RSVP counts, and a rolling seven-day administrator digest. Group filters select members; each member's counts still describe their participation in that community. The weekly digest and weekly/monthly trend panels explicitly cover all community groups.

## Engagement methodology and limits

One recorded human shared post/reply, private member reply, non-anonymous poll vote, or current RSVP record counts once. Shared posts inherited from legacy broadcasts are excluded; automatic birthday messages live in the existing inbox tables and never contribute. Financial data and notifications never contribute. Group administrator human posts can contribute where linked to a member identity. Private administrator replies are not counted as member replies.

Classifications are descriptive thresholds, not personal commitment scores:

- Very active: at least 10 qualifying records across at least 4 local calendar days.
- Active: at least 3 records across at least 2 local days.
- Less active: any other positive recorded participation.
- Inactive: no qualifying records, an eligible verified linked account with a currently supported means of participation, and tracking coverage for the entire selected interval.
- Untracked: no recorded participation and insufficient coverage/account capability.

Coverage begins no earlier than this migration and the member access row's latest update. Existing positive historical records may be counted, but missing historical records never establish inactivity before coverage began. Account linking is community-specific; offline/imported records without accounts stay untracked. Follow-up suggestions additionally require a currently supported tracking capability and coverage for the selected inactivity duration. Tracking cannot measure offline participation, attendance, or unsupported post systems. Anonymous votes remain anonymous: they appear only in community vote totals.

Participation rate is the proportion of classifiable members with at least one qualifying record. Untracked members are excluded from its denominator, which is displayed. No denominator means unavailable, rather than a fabricated percentage. Changes are percentage-point differences only when both periods have denominators. The decrease notification requires a prior seven-day baseline of at least five participants and a drop of at least 30%, with fourteen days of community tracking coverage.

RSVP tables store one mutable response per event/account. Their timestamps describe current responses last updated in a period, not a historical ledger of every RSVP change. No attendance rate or event attendance is inferred. Custom ranges use inclusive UTC dates in the UI and an exclusive end boundary in the database, with a maximum interval of 366 days. Classification days use the community timezone; weekly chart buckets use UTC and label the current week as partial.

## Files

New frontend module: src/features/activities/ActivitiesHub.jsx, Activities.css, NotificationBell.jsx, BirthdayConsent.jsx, useActivities.js, and model.mjs.

Integration changes: src/features/platform/PlatformShell.jsx, CommunityHeader.jsx, AccountSettings.jsx, MemberImport.jsx, model.mjs, and src/MemberManager.jsx. Existing Activities.jsx remains the Events/Polls implementation.

Tests: tests/activities.test.mjs, tests/platform.database.test.mjs, and tests/frontend-render.test.mjs. Existing uncommitted project changes were preserved; the repository-wide diff includes work predating this feature.

## Database migrations and authorization

1. Review supabase/review/110_unified_activities.sql against the actual deployment schema. Prerequisites are the existing platform migrations through 100, including 070 shared communication and 080 community/group authorization. External delivery migration 040 is not required.
2. Apply 110 to an isolated staging database first. It adds seven tables: em_activity_notifications, em_notification_reads, em_notification_preferences, em_member_birthdays, em_birthday_settings, em_birthday_deliveries, and em_followups. Existing events, polls, messages, members, and conversations are reused. Existing full birth dates remain intact. No duplicate engagement event ledger is introduced; analytics query existing records.
3. All seven new tables enable RLS and deny direct client privileges. Security-definer RPCs have an empty search_path and check the existing community administrator helper on every operation. Self-service consent updates are restricted to the caller's linked member identity. Private functions are not callable by authenticated/anonymous clients. Only service_role can call the scheduler RPC; a database-owner Cron job can also execute it. No client uses privileged credentials.
4. Deploy the frontend only after its required RPCs are present. Before migration, Events/Polls stay accessible and the new hub reports its setup error, but updated member add/edit/import workflows require the new migration.
5. Obtain explicit approval before any production database change or deployment. Migration 110 and schedule 111 were subsequently applied under the user’s production rollout authorization; see the rollout status.

The automatic-delivery primary key is (community_id, member_id, birthday_year). Notifications are unique by (community_id, dedupe_key). New indexes support community history and member activity lookups. Member/birthday writes and each automatic inbox publication are transactional.

## Scheduler and environment

No new environment variables are required. The frontend continues using VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY. Never add a service key to VITE variables.

After approval and successful staging validation, enable pg_cron in Supabase Database Extensions. Review and run supabase/review/111_activity_schedule.sql as the database owner. It registers the named job empleader-unified-activities every five minutes, executing public.em_run_activity_jobs(). The script includes inspection, monitoring, and unscheduling commands. It is separate from migration 110 and is not exercised by the local in-memory database harness.

The worker uses each community's local date and time, catches publication failures per recipient, and serializes overlapping invocations with a transaction advisory lock. It rechecks administrator authority, active membership, consent, and existing inbox eligibility. Successful publication and the birthday delivery record commit together, so a retry cannot duplicate a committed automatic greeting. Failed/unavailable records retry at most three times, at least one hour apart, only on that birthday's local date. There is no next-day catch-up for missed scheduler runs. February 29 can map to February 28, March 1, or leap years only.

If the configuring administrator loses authority, the send fails and is logged. Another authorized administrator must save settings again. Examine failed deliveries and Cron job run history. Do not clear successful uniqueness records to force a resend. After the retry budget expires, reconcile the failure before sending an explicit manual test/message.

## Messaging delivery limitation

Automatic greetings currently use only the supported in-app inbox mechanism. inbox_available confirms that a message and recipient were transactionally published to an eligible linked inbox. It does not claim that the member read it, that an external provider delivered it, or that an offline imported member received it. Missing account links/portal permissions produce unavailable records with a reason. No email, SMS, WhatsApp, push, or external birthday job is queued. Existing external messaging functionality is preserved.

Supporting offline birthday delivery requires an approved integration with the existing external-job/provider system, per-channel consent and destination validation, idempotent provider dispatch/reconciliation, and provider-confirmed delivery statuses. That integration is outstanding, rather than simulated.

## Validation and manual acceptance

Local validation uses PGlite/PostgreSQL reconstructed from the checked-in schema, never production records. Automated coverage includes birthday parsing, optional year, leap policies, consent opt-out, unavailable and failed publication, one greeting per birthday year, safe retry limits, another timezone and sending-time gate, atomic member/import rollback, read/unread and duplicate notifications, private notes/status updates, scoped authorization, shared identities across communities, period filtering, all five engagement classifications, self-service consent ownership, and role-aware server-rendered navigation. Existing messaging/event/poll tests remain in the full suite.

Final commands: npm test, npm run lint, npm run build. The recorded results for this implementation are 116 passing tests, zero failures; lint passed; production build passed. These are local checks, not proof of live-schema compatibility or actual Cron execution.

Before production acceptance:

- Audit live schema/privileges against the prerequisites; run the migration and full scenarios in staging.
- Install Cron, confirm successful job runs while the app is closed, and verify administrator revocation/consent changes around scheduled execution.
- Check desktop, tablet, and mobile widths, light/dark themes, keyboard operation, long member names, empty/error states, the bell preview, filtering, and private-message destinations with real test accounts. Responsive layouts and role-aware markup are implemented; interactive visual browser QA has not been performed here.
- Validate anonymous poll privacy and community/group scoping with the organization's real authorization setup.
- Assess large-community query performance and retention needs using realistic staging volumes. Notification and delivery lists currently display at most 200 records; analytics/member birthday data is community-scoped but not server-paginated. Add pagination/retention and tune aggregation before very large deployments.

The production Cron run was verified successful at 22:20 UTC on 4 November 2026. Outstanding acceptance is complete responsive/keyboard checks, cross-account deployed checks, large-volume tuning, and any approved external birthday delivery or future attendance integration. There are no fabricated attendance records or external delivery confirmations.

## Rollout progress

See [Activities rollout status](activities-rollout-status.md) for the current target/access checks and prepared read-only preflight/verification scripts.

## Genuine participation and Posts extension — 5 November 2026

Migrations 130/131 add Posts, revision-preserving edit/removal, filtered authentic activity readers, member/type/date filtering and paginated member history. The display label for `untracked` is now **Insufficient data**; scoring thresholds and coverage safeguards remain unchanged. Posts use existing shared-message storage and the existing `can_reply` participation permission (now explicitly labelled Create posts and send replies), with community-wide permission and active verified membership checks. Community administrators retain moderation authority. Fixture provenance is retained internally while archived fixtures are excluded from normal production screens. See [production cleanup](production-cleanup.md) for preservation and release details.
