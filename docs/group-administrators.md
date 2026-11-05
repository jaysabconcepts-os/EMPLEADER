# Scoped group administrators

The user applied migration 080 and authorized production deployment. The live
read-only audit passed all six boolean checks, with zero scope mismatches and
zero initial assignments. The agent made no live assignments or database writes.
Production frontend verification completed on 30 October 2026 (Africa/Accra).
Vercel reports deployment `dpl_6PRNm7469mgYSPifC8xbbNdBpyXH` Ready, created at
19:20 UTC and aliased to https://empleader.vercel.app. The live group-management
asset includes the administrator controls and both management RPC calls. The
home page and SPA fallback routes `/communities` and `/messages` return HTTP 200.
These checks verify published assets and routing, not authenticated role behavior.

## Assignment and authority

Community owners and administrators open Communities → select community → Groups
→ select group → Group administrators. Make group admin grants explicit messaging
authority to a current group member with a verified, linked account and granted
portal identity. Revoke group admin removes that authority without deleting posts.
A member without a verified linked account is not eligible for assignment.

Group admins can start posts and reply within their assigned group channels. This
is an explicit administrative reply grant in that group, even if ordinary-member
reply switches are off. It does not grant community-channel posting/reply authority,
community management, member administration, access to another group, or access to
other people's private inboxes. Community owners/admins retain their existing rights.

Group-admin authority still requires an active member record, active group, current
group membership, granted verified identity, enabled portal and announcement access.
An assignment can be dormant when message access is disabled; the management UI
labels that condition. Removing group membership deletes only its associated new
administrator assignment. Re-adding membership does not restore the old role.
Archival, account revocation, or message-access disabling prevents subsequent use.

The historical Group Leader/is_leader labels and appointments remain unchanged.
They are not automatically elevated to messaging administrators. The UI makes
that distinction explicit. New assignments are recorded in the access audit with
the group ID and granting/revoking actor.

## Migration

Apply only `080_group_administrators.sql` once, after installed 070. It adds one
RLS-protected authority table with no raw client grants and two checked management
RPCs. Group membership deletion cascades to the authority row only; content stays.
It adapts shared-channel metadata/history/posting checks to recognize group scope.
Private helper functions remain inaccessible directly to client roles. Functions
have fixed empty search paths and check the current caller on the server.

Run `081_group_administrators_audit.sql`: all booleans should be true, scope mismatch
count zero. Assignment count starts at zero because no legacy labels are promoted.
Do not rerun 070 or older migrations. Verify the live audit before coordinating a
frontend deployment. The user has authorized the coordinated frontend release.

## Verification

102 local automated tests, lint and production build passed. Synthetic PGlite tests
cover baseline preservation, explicit assignment, group-only posting and replying,
no community/global escalation, management denial for group admins, unverified and
out-of-group assignment rejection, anonymous/raw-table denial, revocation without
history loss, removal/re-addition, portal disabling and announcement restrictions.
Offline rendering covers the administration controls. Existing shared-message
privacy, pagination and activity-announcement tests continue to pass.

Migration 080 and its live read-only audit were previously confirmed as described
above. Live assignment acceptance, multi-transaction concurrency, real authenticated
browser acceptance and mobile visual checks remain outstanding. Group admins do
not gain event/poll creation, membership editing, group settings, or moderation.
