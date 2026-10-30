# EMPLEADER community platform upgrade

Implemented locally on 30 October 2026. **Not deployed. The database migration
has not been applied to Supabase.** Earlier production versions remain unchanged.

## Features implemented

- Community-first account shell, replacing the active workspace picker and
  terminology. Existing workspace IDs remain internal compatibility keys; no
  production records or relationship columns are removed.
- Main desktop/mobile navigation: Dashboard, Communities, Messages, Activities.
  Community sections: Overview, Members, Groups, Messages, Activities, Settings.
  Members see only their permitted community content.
- Personalized greeting, prominent community name, remembered community selection,
  All Communities overview, authorized member/group totals, recent messages,
  upcoming events, active polls, and recent activity, using Supabase APIs.
- Community creation/editing with the member-portal toggle, plus existing global
  and individual member permission controls.
- Scoped owner/administrator/member authority; email-addressed administrator
  invitations, verified-email acceptance, revocation, and member invitations.
  Owners manage administrators under **Members & Administrators**.
- Supabase Auth one-time sign-in email requests for invitations, with manual secure
  link sharing if the request fails. No privileged Auth key is used. No actual
  invitation emails were requested by the agent during implementation.
- Member add/edit, CSV import with preview and validation, multiple-group
  membership, group creation/editing/removal, and safe archival instead of deleting
  member/group history. Archived members lose portal access; relationships remain.
- Individual, selected-group, and whole-community inbox messages, replies,
  templates, draft editing, message history, older-thread pagination, and saved
  inactive schedules. Legacy single-community/individual drafts are mapped safely;
  broader legacy drafts can be reviewed and copied into a chosen community.
- Events: draft/publication, editing, cancellation, dates/times, physical/online
  locations, scoped audiences, inbox announcements, RSVP updates, and aggregate
  Going/Maybe/Not Going totals.
- Polls: draft/publication/closure, questions, 2–10 options, scoped audiences,
  closing dates, announcements, one vote per account per poll, and aggregate
  results. Anonymous polls expose no voter identity through the application API;
  privileged database administrators can still inspect stored vote records.
- Member participation is checked server-side against verified member identity,
  community mode, portal enabled status, individual/global permissions, audience,
  event/poll state, and deadlines. Disabling a portal does not remove records.
- Feature-level lazy loading; the previous large-entry-bundle warning is removed.

## Database status and exact blocker

The authorized Supabase connection was inspected and reported:

- `current_user = supabase_read_only_user`
- `transaction_read_only = on`

The connected tools expose SQL inspection but **no `apply_migration` capability**.
No database write credential is configured in the process environment. A browser
inspection attempt also returned **browser access host unavailable**.

Consequently **zero migrations were applied live**. No production database
records, tables, policies, functions, or Auth settings were changed. No attempt
was made to bypass the read-only role or authentication controls.

Executable upgrade: `supabase/review/020_community_platform.sql`.
Read-only follow-up: `supabase/review/021_community_platform_audit.sql`.

The new UI displays an administrator-setup message if its versioned account RPC
is unavailable. It does not substitute mock business data or pretend the upgrade
is installed. Until the migration is applied, a signed-in local preview cannot
complete the new community workflows against the existing live database.

## Migration contents

Eight new tables:

1. `em_profiles`
2. `em_community_memberships`
3. `em_administrator_invitations`
4. `em_events`
5. `em_event_rsvps`
6. `em_polls`
7. `em_poll_options`
8. `em_poll_votes`

Existing structures:

- `members` and `groups`: add `archived_at`, active-record indexes and scope
  validation. Existing rows and group memberships are retained.
- `em_member_access`: default activity permission for new access rows is enabled;
  existing individual flags remain unchanged. Global community settings still
  control actual permission. New invitation forms expose the flag for review.
- `em_messages`: add community/audience metadata and index; backfill only
  unambiguous legacy scopes without changing message bodies or recipient history.
- Backfill community owners, existing account administrators and assigned
  community leaders into scoped community authority. Insert missing Group Leader
  definitions without replacing existing definitions.
- Existing account-wide administrator helper remains true for an account owner,
  or for a user authorized in every community under that historical container.
  Revoking one community therefore cannot be bypassed through legacy policies.
- Preserve old RPC definitions unless explicitly adapted for scoped authority,
  archival or new activity defaults. Legacy UI source remains in `src/LegacyApp.jsx`
  for reference; it is not imported by the active application.
- New checked RPCs implement account/profile, community, invitations, import,
  archival, messages, events, polls, RSVPs and votes. Functions use fixed empty
  search paths and explicit authorization. Invitation tokens are hashed at rest.
- RLS stays enabled. New tables have scoped/own-row read policies or deny direct
  client access. Client mutations use checked RPCs; raw vote identities and
  invitation token hashes are inaccessible to client roles. Legacy anonymous table
  grants and authenticated truncate/reference/trigger privileges are revoked;
  required authenticated row operations remain available.
- Scope triggers prevent silently moving member/group history into another
  community. RSVP/vote paths serialize member access checks with access changes.
- No table/column is dropped. The migration does not delete member, group,
  message, event or poll records. Explicit runtime administrator revocation removes
  authority assignments only; existing content is retained.

## Safe application sequence

1. Review/retain an available database backup or export using an authorized admin.
2. Confirm the existing 010 feature schema is installed; it was inspected as the
   baseline. **Do not rerun 010, 001, or 002.**
3. Apply **only 020 once**, as a complete transaction, using a migration-capable
   Supabase connection or SQL Editor admin session. It has lock/statement timeouts.
   On an error, roll back and inspect the error rather than deleting objects or
   retrying old rollout files. Do not disable RLS.
4. Run 021 and verify all eight tables have RLS, all readiness booleans are true,
   anonymous account-RPC execution is false, and scope mismatch counts are zero.
5. Coordinate the frontend release with this upgrade, because authority semantics
   and the active shell are changing. Test existing owner/admin access first.
6. Verify Auth redirects accept both `?invite=...` and `?admin_invite=...` on the
   intended local/production origin and that sign-in email templates preserve the
   requested redirect. Auth delivery/provider rate limits may affect invitations.
7. Perform designated-account acceptance tests, then request explicit production
   deployment confirmation. No Git push or production deployment is authorized by
   the implementation directive.

## Testing performed

`npm test`: **47 passing tests**, including isolated PostgreSQL migration and
behavior checks, session/recovery tests, CSV validation, email-request failure
handling, and offline React component rendering. `npm run lint` and
`npm run build` pass. Dev entry HTML and App module both return HTTP 200.

The PostgreSQL suite reconstructs the inspected schema from metadata in
`tests/fixtures/platform-baseline.json`, creates only synthetic users/records in
PGlite memory, and applies 020 there. It does not connect to Supabase, read local
credentials, or send emails. PGlite is now a reproducible dev dependency; no
machine-specific `/tmp` fixture is needed by the automated suite.

Database coverage includes preservation/backfill, anonymous denial, owner/admin
isolation, cross-community references, invitation email binding/replay, atomic
imports, group messaging, inactive schedules, inbox replies, RSVP updates,
invalid poll options, duplicate votes, cancellation/closure, hidden voter identity,
portal disabling, safe archives, and administrator revocation. It is not a claim
about live concurrency or actual Supabase Auth email delivery.

Not executed: browser click-through/responsive visual verification, real sign-in
and confirmation emails, live migration application, production role acceptance,
concurrent multi-transaction race tests, external provider delivery or deployment.
The browser host and migration-capable connection are genuine external blockers.

## Source changes and readiness

The active entry is `src/App.jsx`, with reusable screens and data hooks under
`src/features/platform/`. Existing Auth, invitation, member-access, member manager,
group manager and conversation components are reused/adapted. Dependencies,
fixtures/tests, migration/audit SQL and this report are included in the local
implementation commit.

**Deployment readiness: blocked pending application/verification of 020 and live
acceptance tests.** Do not push the upgrade to the Vercel-connected production
branch until those steps are coordinated and production deployment is approved.
External message channels and automatic schedule delivery remain unavailable as
before; these do not affect the implemented member-inbox prototype.

Invitation email implementation follows [Supabase passwordless email documentation](https://supabase.com/docs/guides/auth/auth-email-passwordless).
