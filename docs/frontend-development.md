# Frontend development against the existing backend

Implemented locally on 30 October 2026. No database objects, policies, Auth
settings, migrations, or live records were changed. No live modifying RPCs were
run. These changes have not been published or deployed.

## Implemented

- Password recovery handles the Auth recovery event and the explicit
  `?recovery=1` return route, validates confirmation, updates the signed-in user's
  password, and reports Auth errors. The application origin must already be an
  allowed Auth redirect destination; email delivery and recovery-session expiry
  still need designated-account verification.
- Workspace capabilities come from the existing admin-check RPC and the
  signed-in user's community assignments. Errors deny access. Capabilities
  refresh on window focus and once per minute. Backend RLS/RPC checks remain
  authoritative on every request.
- Owner/admin record controls are disabled for community leaders, with handler
  guards as well. Leaders retain scoped record reads, legacy community activity,
  invitation management, and community member-access settings.
- Member-only users are not offered a leadership-workspace switch unless RLS
  exposes a workspace to them. Administrator assignment remains owner-only.
- Member group and leadership labels now load Supabase relationships rather than
  browser local storage. Related panels refresh after local group, member, and
  appointment changes. Group membership controls explain the missing Group Leader
  role prerequisite before attempting changes. Group deletion/removal checks returned rows before
  reporting success.
- Table directories, community counts, and leadership analytics paginate with
  stable ID tie-breakers. A failed later page returns an error rather than a
  misleading partial total.
- Workspace member directory is connected to desktop/mobile navigation. Dashboard
  opens by default, shows actionable missing-email/join-date totals, and labels
  visible scope. Fabricated community leader/activity zeroes were removed; live
  analytics and activity remain below the community header. Unimplemented modules
  were removed from primary management navigation.
- Admin inbox and member portal refresh every 30 seconds. Thread refresh merges
  current content with loaded older history, deduplicates messages, and preserves
  pagination cursors. Disjoint polling windows restart pagination to avoid hiding
  an unseen history gap. Failed access refreshes clear displayed conversation data.
- Individual/community/workspace targeting uses the existing message RPC. The
  composer shows target record counts, explains eligibility, disables unavailable
  external-channel selection, and refuses external publication. Existing external
  drafts can be changed to Member inbox. Saved schedules remain explicitly inactive.
- Feature errors no longer instruct users to rerun migrations.
- Active lint issues were resolved; backup files are excluded from lint. No backup
  files were deleted.

## Existing backend limitations

Community leaders have no RPC to enumerate their authorized conversations. The
existing thread/reply RPCs accept a known conversation ID, but direct conversation
table reads are revoked and the messaging overview is administrator-only. The UI
therefore keeps workspace Messages with owners/admins. Implementing a discoverable
community-leader inbox needs a separately reviewed and approved backend extension.

External providers, webhook persistence, automatic dispatch, saved-template
management, channel-consent management, and account discovery by email remain
outside this frontend change. Administrator and leader assignments still require
an existing registered user's UUID. Leadership role permission arrays do not grant
record-write access under the existing backend.

## Validation

- `npm test`: 17 passing checks: pure role-boundary, pagination, recovery and thread-history checks,
  existing message-validation checks, and offline server-render checks. Render
  checks replace fetch with a failing stub and cannot contact the live database.
- `npm run lint`: passes with no warnings or errors; backups excluded.
- Production compilation checked with Vite `build({ build: { write: false } })`.
- `git diff --check`: whitespace validation.

Browser visual checks could not run because the browser access host is unavailable.
Server rendering and compilation do not replace interactive browser acceptance.

## Remaining acceptance work

Using explicitly designated test accounts/records, verify owner/admin/leader/member
login, recovery links and expiry, role revocation, workspace switching, invitation
acceptance, record changes, group/appointment synchronization, individual messages,
community messages, broadcasts, read markers, member replies, disabled replies,
revoked access, and more than 50 messages of history. Live acceptance operations
that change data require separate authorization; none were performed here.
