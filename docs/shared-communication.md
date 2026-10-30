# Shared community, group and private communication

The user applied migration 070 and authorized production deployment. The live
read-only 071 audit passed: all nine booleans true and all three mismatch/backfill
counts zero. The agent made no database writes and sent no live messages.
Production frontend release verification is pending as this release is prepared.

## Dashboards and audience boundaries

The leader and member message dashboards now have three separate spaces:

- **Community:** persistent posts and shared replies for authorized members of
  this community. Members joining later can read earlier posts.
- **Groups:** persistent posts and shared replies for current members of each
  group. Members added later can read that group's earlier posts. Removing group
  membership immediately denies subsequent API reads. Archived groups are hidden.
- **Private messages:** existing member inboxes and private replies remain intact.
  New private messages select individual members; selecting several recipients
  produces separate inbox messages, not a shared conversation among recipients.
  Historical inbox broadcasts and the private replies made to them remain here.

Community owners and administrators can start shared posts. Member replies require
both the community reply setting and individual reply permission. Ordinary members
cannot initiate shared posts. Role labels alone do not grant posting authority.
Verified, granted community membership, active member records, portal access,
announcements settings, and current group membership remain enforced server-side.
Private messages are visible to their recipient and authorized leaders; shared
replies are visible to everyone with access to their channel. The composer explains
that distinction before sending.

Group channels use the existing groups and memberships. There is no duplicate
group system. Dashboard previews now open the correct shared channel or private
conversation. Shared channels have account-specific unread counts and cursor-based
history pagination. Updates poll every 30 seconds and on window focus; this is not
an instant push/realtime implementation. A visible open channel acknowledges the
loaded history. A failed read acknowledgement leaves unread counts unchanged.

## Migration and existing history

`070_shared_communication.sql` adds only:

- `em_shared_messages`: community/group posts and replies, scope validation,
  history indexes and unique legacy-message backfill keys.
- `em_shared_reads`: per-account/channel read timestamps.

Both tables have RLS enabled and no direct client grants. Four public checked
RPCs list authorized channels, paginate history, post/reply and mark history read.
Private helper permissions are revoked from client roles. Functions use empty
search paths, authorize the current account, and prevent cross-channel replies.
Member reply paths lock member/access rows against revocation and archive changes.

Only previously **published**, explicitly scoped community/group broadcasts with
valid message bodies are copied into shared history. Group broadcasts are copied
only to their selected groups in the same community. Private member audiences,
legacy private replies, drafts, failed sends and ambiguous historical scopes are
never converted. Original records are retained. No old message status is falsified.
Existing late-joiner visibility is intentionally expanded for these shared
broadcasts, as requested. Failed old messages can be reviewed/copied manually.

The existing activity-announcement RPC now posts community/group announcements to
their matching shared channels. Activities scoped to individual members continue
to use private inbox delivery. Existing events and polls are not changed.

External email, WhatsApp and SMS remain inactive. This upgrade does not depend on
migration 040 or require provider credentials.

## Safe release sequence

1. Retain an available database backup/export using an authorized administrator.
2. Confirm the previously installed 020, 030, 050 and 060 baseline. Do not rerun them.
3. Apply **only 070 once**, as one transaction, through an authorized admin session.
   The agent's connected SQL role is read-only and has no migration capability.
4. Run `071_shared_communication_audit.sql`. Every boolean should be true and all
   three mismatch/backfill counts zero. The audit returns no message content.
5. Test designated leader/member accounts: public community history, two separate
   groups, a late joiner, private conversations, permission-controlled replies,
   group removal and portal disabling. Old private replies must never appear in a
   shared channel. Test actual multi-transaction races separately.
6. Coordinate production frontend deployment only after successful live audit and
   deployment authorization. Old frontend activity announcements will use the new
   shared destinations once 070 is applied, so coordinate the frontend promptly.

Until 070 exists, shared spaces report unavailable; the Private messages tab keeps
existing inbox functionality available. The UI never substitutes mock messages.

## Validation and remaining limits

95 local automated tests, lint and production build passed after all changes.
The local root and both new message modules returned HTTP 200.
Synthetic PGlite tests apply the full migration to reconstructed schema metadata.
They verify community and group history for later joiners, published-broadcast
backfill, exclusion of private messages, permission-based posting/replies, privacy
between groups and communities, independent unread state, pagination without
duplicates, raw-table denial, revocation, group removal, archival, unverified
identity denial, disabled portals and activity-announcement routing. Offline SSR
checks cover all three tabs and the private composer. Pure navigation tests check
shared versus private dashboard destinations.

Interactive browser access is unavailable. Browser
click-through, responsive visual verification, production role acceptance and
concurrent multi-transaction tests have not been executed by the agent. Shared
message editing, deletion/moderation, attachments, push notifications, email and
WhatsApp are not added. Existing inbox drafts/saved inactive schedules remain; new
shared posts are sent immediately rather than scheduled.
