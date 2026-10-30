# Inbox access by default

Requested behavior: registered community members can read messages without a
leader enabling individual announcement access. Replies remain off until granted.

## Local implementation

`050_member_message_defaults.sql` follows installed 030 and does not depend on
external-delivery migration 040. It replaces the registration function to set
`view_info=true`, `view_announcements=true`, `can_reply=false`, and leaves activity permission false.
Existing registered members with granted status receive the corrected read default
only if no permissions/revocation decision was recorded after self-registration.
Archived, revoked, unverified and explicitly restricted identities are preserved.
Existing reply grants are not changed. Repeat registration does not reset flags.

New community forms start with the Member Portal enabled. Existing disabled
portals and community-wide permission switches are preserved. Members still need
a verified, linked community identity; merely registering an unrelated account
does not grant access to another community. Replies require both community-wide
reply permission and the individual member's reply flag.

The frontend describes default inbox reading and leader-controlled replies. It
checks current access before publishing. Successful messages show Delivered to
inbox, meaning inbox availability rather than proof of reading. Failed messages
remain Not delivered; they can be copied and resent after access is corrected.
No old messages are republished and no historical statuses are falsified.

## Activation

Apply only `supabase/review/050_member_message_defaults.sql` once using an
administrator connection, then run `051_member_message_defaults_audit.sql` (all
four checks should be true). Do not rerun 020/030; 040 is deferred and unnecessary
for inbox-only messaging. The agent connection remains read-only. Live verification confirmed the updated
registration defaults and all four audit checks passed. The user has authorized
the inbox-only frontend production release. No database writes were made by the
agent. Deferred external provider API code is excluded from this release.

74 automated tests, lint and build passed, including synthetic verified signup,
inbox receipt with default reading, reply denial until permission, and preservation
of revoked membership. No live member records were modified or messages sent.
Real browser acceptance testing remains outstanding.

The member Messages dashboard remains available even when its inbox is empty.
It lists only permitted conversations and exposes replies when authorized.
