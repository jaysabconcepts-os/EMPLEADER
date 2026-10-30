# Member access and messaging — implementation and review

Status: **live database rollout reported successful** in export (12): 13 feature tables, all 13 with RLS, and both readiness flags true. Application login/inbox smoke tests are still pending. Earlier notes below record the preparation stages. No database records were modified and no messages were transmitted. The updated public key passes the Auth settings request. The project URL was corrected to remove its `/rest/v1/` suffix. Full OpenAPI metadata still returns HTTP 401 with “Secret API key required”; this is an endpoint privilege requirement, not evidence that the public key is invalid. The SQL files below are review drafts, deliberately outside `supabase/migrations` so that normal migration commands cannot apply them accidentally.

## Existing project review

The project uses React/Vite, the existing `src/supabase.js` client, Supabase Auth, and state-based navigation in `App.jsx`. There is no router or existing migrations directory. Member CRUD already lives inside a community, in `MemberManager.jsx`. Existing integrations refer to `workspaces`, `workspace_members`, `communities`, `members`, `community_access`, `groups`, `group_members`, `leadership_roles`, `leadership_appointments`, and `activity_logs`.

Existing role operations use `em_is_workspace_admin` and `em_set_workspace_admin`. `community_access.role = 'leader'` is separate from membership and leadership appointments. The new code reuses these concepts rather than treating a connected member as a leader. Existing authentication, member CRUD, communities, groups, analytics, leader assignments and workspace selection are retained. `src/supabase.js` and the existing schema have not been changed.

Read-only public API checks now verify the column names used by the existing workspace/community/member and leadership features. Invalid-value filters returning UUID cast errors also verify UUID IDs on workspaces, communities and members, without returning any rows. Auth settings confirms `mailer_autoconfirm = false` (email confirmation required). The sanitized report is `supabase/review/public-api-schema-check.json`.

The full `schema_audit` export (11) has now been reviewed: 10 public tables, 75 columns, 30 policies, 23 trigger/event entries, 8 public functions, 52 constraints, 127 table-grant entries, 5 extensions and no public views. All 10 tables have RLS enabled. `pgcrypto` is installed in `extensions`, matching the token functions. This is metadata review, not a successful runtime authorization test.

`group_members`, `leadership_roles` and `leadership_appointments` have no `community_id`. Their existing leader SELECT policies derive access through members/groups or workspace leader assignments. Owners/admins have mutation rights; assigned community leaders have scoped reads. `workspace_members` also allows users to read their own memberships. Draft 001's blanket restrictive policies would have blocked some of these legitimate reads, so they were removed. Existing tables, grants and policies now remain unchanged.

The existing admin helper checks workspace ownership or the database `admin` membership role. It does not treat the ordinary `member` role as admin or trust editable user metadata. The admin-changing RPC checks the workspace owner and existing Auth user. The remaining definer functions are workspace-owner/activity trigger functions; the synchronization and community validation functions run as invokers. These findings do not replace staging tests of actual queries, trigger cascades or concurrent operations.

`communities.member_portal_enabled` already exists. Draft 001 initializes new settings from that flag, and the settings RPC keeps it synchronized. Member permission checks and the inbox helper honor it as an additional gate. Importing existing settings does not link any account, invite anyone or enable a previously disabled portal.

Storage bucket settings, realtime configuration and production Auth redirect settings still need separate verification. The audit shows no public views and no storage policy entries; it does not establish that storage/realtime are configured or secure. No member records were requested during the earlier public API checks.

## Implementation stages

### 1. Inspect and reuse

Reviewed the components, Supabase calls, authentication, navigation, member profile and existing access management. Saved the initial lint result: 16 errors and 4 warnings predate this change. Existing CSS redesign files and uncommitted work were preserved.

The complete metadata export has been received and reviewed. Next: review the revised SQL and test it in an isolated staging database before approving any live migration. Do not put a secret/service-role key in Vite or chat.

### 2. Navigation

`src/App.jsx`: main workspace navigation is **Communities | Messages | Activities**. Communities is the initial page. Dashboard remains in secondary navigation, together with existing functionality. The workspace Members navigation/view was removed; `MemberDirectory` is retained in its original file for reuse. Dashboard member metrics now open Communities. Mobile navigation has the three main destinations plus More.

Files: `src/App.jsx`, `src/DashboardOverview.jsx`, `src/features/messaging/Messages.css`.

Checks: production build passes. Existing authentication logic and community member CRUD were preserved. Browser visual checks could not run because the browser access host is unavailable.

### 3. Member access

Community Access Settings supports managed-only/invitation access and information, announcement, activity and reply permissions. Existing community leader assignments remain separate. Member list rows have access states; a selected profile has Grant Access, Resend, Cancel, Revoke and individual permission controls.

Invitation RPC drafts generate 256-bit random tokens, store SHA-256 hashes, expire tokens after 48 hours, invalidate prior pending links on resend, lock the member record to serialize accept/revoke races, require the same verified email, and link the authenticated account to the existing member record. Acceptance inserts no members and grants no admin or community-leader role. Revoking one member/community record does not remove another community's access. Pending and revoked states retain records and audit history.

Delivery of invitation links is manual in this release: the leader copies and privately shares a link. The UI explicitly states that no email or SMS was sent. There is no automatic invitation delivery adapter. Existing Supabase email confirmation remains part of account signup, distinct from community access acceptance.

Files: `src/MemberManager.jsx`, `src/Auth.jsx`, `src/features/access/*`, `index.html`. Auth only adds an invitation-aware email confirmation redirect. The HTML referrer policy avoids forwarding invitation query parameters in outbound referrers. Invitations require verified email; **enable Supabase email confirmations before release** (currently enabled according to the read-only Auth settings check), since auto-confirmed signup cannot prove control of an email address.

Setup: approve and adapt migration 001 after schema inspection. Add the application's exact invitation-aware confirmation redirect to Supabase Auth's redirect allowlist. Keep `em_private` out of exposed API schemas. Review the existing `em_is_workspace_admin` implementation; it must not trust editable user metadata or consider ordinary members administrators.

### 4. Messaging interface and database workflows

`src/features/messaging/Messages.jsx` includes recipient selection (individual, selected communities, workspace), channels, subject/body, templates, saving/editing drafts, explicit send, saved schedules, search, history, delivery labels and conversations. Channels include Member inbox plus SMS/email/WhatsApp. External channels are always labeled unavailable. Built-in templates are immediately usable; the database includes a future workspace-template table, but custom template editing is not implemented.

The review RPC resolves recipients on the server within the selected workspace, snapshots recipient associations and deduplicates deliveries by message/channel/destination. Email destinations are lowercased; phone destinations must already be valid international numbers. Duplicate member records are not merged or deleted. An opt-out at a matching destination within the workspace suppresses external delivery. Consent defaults to denied and is tied to the destination, so changing contact details does not silently transfer old consent.

Member inbox visibility requires current community and individual announcement permission, granted access, matching scope and invitation mode. Every member read/reply checks the database again. The member portal displays only a limited projection of permitted community information, inbox messages and the member's own permitted access activity. It does not expose directories, member contact data, group administration, financial data, or leader tools. Messages and replies have timestamps, unread counts and read receipts. Conversation history uses 50-row keyset pagination. The inbox list is the latest 100 conversations; conversation-list pagination is not yet implemented. Message history is capped at 100 campaigns and 200 delivery records, explicitly labeled in the UI.

Scheduled messages are stored only. **No scheduler or external worker is installed; schedules do not dispatch automatically.** External delivery records cannot become delivered through the UI. A successful draft save is distinct from delivery. An inbox publication reports the number of eligible member records, which can exceed deduplicated account destinations.

Files: `src/features/messaging/*`, `src/features/access/MemberPortal.jsx`, `src/features/access/SessionGate.jsx`. Draft SQL: `supabase/review/002_messaging.sql`.

### 5. Database and authorization — approval gate

Review in this order:

1. `supabase/review/000_schema_audit.sql` — read-only columns, constraints, RLS and function definitions.
2. `supabase/review/001_member_access.sql` — additive access/settings/invitation/audit tables, checked RPCs, and reuse of the existing community portal switch. Existing RLS policies are preserved.
3. `supabase/review/002_messaging.sql` — messages, recipient snapshots, conversations, deliveries, consent, replies, reads, template and audit tables, plus checked RPCs.

Both migration drafts require a deliberate `SET em.reviewed = 'yes'` in the same database session and run in transactions. This setting is a reviewer safeguard, not authorization to run them. Core column types, relationship definitions and existing function signatures have now been checked against the complete metadata export. Incompatible assumptions must be corrected before approval. The drafts are not designed to be rerun after success.

The reviewed existing policies already restrict legacy data to owner/admin mutation access and authorized leader reads. No blanket restrictive policies are added, and connected members receive no new direct grants on legacy tables. New member reads use narrow checked RPCs, and new tables have RLS plus restricted grants. Preserve existing admin/leader separation. Re-run the audit before staging/deployment to detect changes since the snapshot. Runtime security tests, storage settings and realtime configuration remain release requirements.

No destructive data operations or legacy policy drops are included. New FK references intentionally preserve access/message history and prevent deletion of referenced members or communities. Member removal now explains this protection inside the profile when a foreign-key constraint blocks deletion, and directs the leader to revoke platform access while preserving records. Members without referencing history retain the existing removal workflow. Archival/search filtering is not implemented; history-bearing members remain in the directory. No unrelated record is deleted to work around this.

Do not use automatic database reset. Copy approved/adapted SQL to your migration workflow only after review, take a backup, test on staging, then apply the approved version. Rolling back an applied migration needs a separate reviewed migration; do not drop history-bearing tables casually.

### 6. External providers — deliberately inactive

`supabase/functions/_shared/providers.ts` defines server-only provider and verified webhook event contracts, outbound idempotency keys and bounded backoff. The provider registry is empty. `supabase/functions/message-webhook/index.ts` fails closed with HTTP 503 when no adapter exists; it never acknowledges an event as processed. These are integration scaffolds, not operational delivery services, and have not been deployed.

Still required after provider/cost approval: an actual vendor adapter, server secrets, sender registration, durable outbox/claiming, retries, consent collection/editing with evidence, STOP/opt-out ingestion, verified webhook signature/timestamp checks, durable event deduplication, monotonic delivery status processing, incoming sender/thread resolution, quarantine for ambiguous shared contacts, schedule worker and authenticated dispatch endpoint. Inbound external replies are not currently accepted, matched or displayed. Do not match solely by display name or an unverified email/phone. Keep all provider keys server-side; never use `VITE_` for secrets.

Relevant implementation references: [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [database function security](https://supabase.com/docs/guides/database/functions), [Auth users/invitations](https://supabase.com/docs/guides/auth/users).

### 7. Verification and remaining acceptance tests

Executed locally:

- `npm run build` — passes; existing large-bundle warning remains.
- `node --test tests/messaging.test.mjs` — 6 tests pass, covering target/channel validation, empty/oversized bodies, email subjects, scheduling including invalid dates, and migration-unavailable errors.
- `npx eslint src/features src/Auth.jsx src/DashboardOverview.jsx` — passes.
- Full `npm run lint` — remains at 16 errors / 4 warnings in existing app/backups/leadership/member code; no new feature-file errors.
- `git diff --check` — passes.

Not executed: live Supabase Auth/API smoke tests, provider/Edge Function tests, browser screenshots/responsiveness. There is no native PostgreSQL CLI or browser access host here; isolated PostgreSQL WASM integration checks are now available and documented below. The 6 client tests do not validate backend security.

Staging acceptance matrix before release:

- Sign in as an existing owner, workspace admin and assigned community leader; confirm their previous permitted workflows, and test leader appointment/admin functions.
- Confirm existing workspace creation, community creation, member CRUD, group/leadership workflows, analytics and activity logging still work. Resolve archival semantics for records with new history references.
- Use two unrelated workspaces and two communities per workspace. Test direct table reads, every exposed RPC and storage requests as anonymous, unrelated authenticated user, managed member, connected member, community leader, workspace admin and owner.
- Exercise grant, resend, expired link, cancel, acceptance, replay, wrong verified email, unverified email, same account in multiple communities, and concurrent accept/revoke. Verify member row counts do not increase on acceptance.
- Revoke one community; immediately verify fresh portal/thread/reply RPCs deny that community while another granted community remains available. Repeat with managed-only mode and each global/individual permission switch.
- Try body/channel/recipient manipulation and cross-workspace recipient IDs directly against RPCs. Verify access/audit/message tables reject unauthorized direct writes.
- Test draft save/reopen, member inbox publication, no eligible recipients, duplicates across communities, changed contact details, opt-outs, missing consent and invalid phone numbers. Confirm external statuses never become delivered.
- Exchange leader/member replies, disable replies, check timestamps/read indicators and page through >50-message conversations. Test revoked access and failed refresh without exposing old conversations as current authorized content.
- Confirm schedules remain visibly inactive until a reviewed worker is installed; no provider costs or external delivery occur during these tests.

This is a reviewable local implementation, not a claim that the full production rollout or external integrations are complete.

## Audit export follow-up

The supplied `Supabase Snippet Untitled query (9).csv` contains only the original audit's final result: 23 trigger/event entries. These identify workspace-owner insertion, group/leadership synchronization, activity logging and community-access validation triggers. They do not include function bodies, RLS policies or column/constraint results. Trigger existence alone does not verify the authorization performed inside a trigger.

`000_schema_audit.sql` now uses one SELECT returning a single `schema_audit` JSON value with nine sections: columns, policies, table_security, functions, constraints, extensions, table_grants, views and triggers. Run the entire updated query and export its one result to capture all sections together. The function section includes all ordinary public functions/procedures, their owners and grants; constraints include complete foreign-key/check definitions. This remains read-only. Migrations 001/002 remain unapplied and under review.

## Full audit review completed

Export (11) contains the complete nine-section document. The earlier trigger-only exports are no longer blocking the metadata review. Revised files: `supabase/review/001_member_access.sql`, `supabase/review/002_messaging.sql`, and this guide. No migration has been executed. The user subsequently authorized proceeding on the only, live project. The member-removal workflow now handles history-protected records explicitly; local database validation and a combined rollout file were prepared before live application.

## Authorized live rollout preparation

The user confirmed that this is the live project and authorized proceeding. No additional approval is being requested. No live SQL has been executed by this agent.

`tests/database.integration.mjs` reconstructs all 10 audited tables, constraints, functions, grants, policies and triggers in an ephemeral PGlite PostgreSQL engine, then creates synthetic users/workspaces/members. It never reads `.env.local`, connects to Supabase or imports real member records. The temporary engine was installed under `/tmp/empleader-db-check`, leaving project dependencies unchanged. The test uses the locally extracted metadata JSON at `/tmp/empleader-full-audit.json`; this input can be supplied through `EMPLEADER_SCHEMA_AUDIT` and the engine's module directory through `EMPLEADER_DB_TEST_MODULES`. PGlite and its bundled pgcrypto extension are documented at https://pglite.dev/extensions/.

The combined rollout and 41 database checks pass. Coverage includes both migrations executing, opt-in enforcement, all 13 new tables having RLS, preservation of existing policies and leader reads, accepted/replayed/expired/cancelled/resent invitations, verified-email binding, member directory isolation, cross-workspace recipient rejection, inaccessible token hashes and campaign tables, direct-write denial, inbox deduplication, provider-unavailable delivery status, replies, revocation, managed-only mode, the existing portal flag, overview/status/activity RPCs, draft double-submit prevention, history pagination, schedule limitations and history-protected deletion. These checks validate database behavior under reconstructed authenticated roles; they do not replace a live Supabase Auth end-to-end test, provider validation or concurrency testing.

Build the single atomic rollout file with `node scripts/prepare-live-rollout.mjs`. It combines migrations 001 and 002 under one transaction and includes lock/statement timeouts, the already-authorized review opt-in, and final readiness metadata. The exact generated `supabase/review/010_live_rollout.sql` was executed in the integration tests. Do not also run 001 and 002 individually after running 010.

Apply the entire 010 file once in the Supabase SQL editor using its normal administrative database role, after retaining an available backup or schema/data export. The agent's existing public API connection cannot execute administrative SQL, so this step must be performed in SQL Editor. The expected final result is `feature_tables = 13`, `feature_tables_with_rls = 13`, `member_access_rpc_ready = true`, and `messaging_rpc_ready = true`. On any error, stop and share the error; do not reset the database or delete tables to rerun. A failure before COMMIT cannot commit a partial feature schema. A network interruption after COMMIT may leave the changes applied; inspect readiness before retrying.

After success, refresh the local app and verify existing leader login/workspace/community access first. Existing communities keep their current portal switch; no new member access is granted by the migration. Access remains invitation-only. Provider delivery and automatic schedules remain inactive. New member invitation/response smoke tests should use explicit test records and accounts, and not contact existing real members without instructions. Configure the application's Auth confirmation redirect allowlist before inviting a new account.

## Live rollout result received

The user supplied `Supabase Snippet Untitled query (12).csv` with one row: `feature_tables=13`, `feature_tables_with_rls=13`, `member_access_rpc_ready=true`, `messaging_rpc_ready=true`. This matches the combined rollout's expected final readiness result. Do not rerun 010 or its source migrations. This confirms the reported schema readiness, not live end-to-end authentication, invitation or messaging behavior.

Next: refresh the application, sign in as the existing leader, confirm the original workspace/community/member records remain available, then open Messages and inspect Community Member Access Settings. Before creating any invitations, verify the Supabase Auth confirmation redirect allowlist includes the actual app URL. Test access and inbox replies with explicitly designated test accounts/records. No paid provider, external send or automatic schedule worker is activated by the schema rollout.
