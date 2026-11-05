# Account profile pictures

Deployed to https://empleader.vercel.app as
`dpl_9maEEs7FUt4Jzbx4dhXxQjtKA5qN`. Live audit 101 passed all four checks
before publication, confirming the installed profile-picture table and API.
The agent did not apply the live migration or upload a real account picture.

Profile & settings → Your profile → Profile picture accepts PNG, JPG or WebP
up to 1.5 MB. Save picture uploads the current selection; Use initials followed
by Save picture removes it. Initials are the default. Upload previews are circular,
and unreadable images fall back to initials. Users are told their picture appears
with their messages. The account menu and dashboard use the same picture.

Private and shared message history include sender pictures inside the existing
permission-checked RPCs. Conversation lists show the linked member's picture to
managers, and community branding to member inboxes. Existing community-sender
labels are retained. There is no user-directory picture lookup or raw image-table
client access; a user can write or delete only their own image. Removal updates
older messages on the next thread refresh. Existing pagination and authorization
checks are retained.

108 tests, lint, production build and whitespace checks pass. Tests cover own
picture updates, independent accounts, raw-table/anonymous denial, rejected image
URLs, permitted thread rendering, denied outsider access, removal, and upload UI
preview/save/error handling. Browser visual acceptance and real live uploads have
not been performed.
