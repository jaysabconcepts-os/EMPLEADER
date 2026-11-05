# Community registration links

Production release authorized. The user applied migration 030;
the agent ran 031 read-only and confirmed all eight audit results are true.

## Flow

Owners and community administrators open Communities → Settings → Community
registration portal. Create a link and copy it immediately. The full token is
returned only once; only its SHA-256 hash is stored. Regenerating invalidates old
links. Disabling a link does not change existing members or their permissions.

The public portal reveals the community name only. New users enter their full
name, email and password. The confirmation redirect preserves `?join=<token>`.
After the verified session returns to the portal, the frontend automatically
calls the checked registration RPC. A user who does not return to the portal has
not completed community registration. Existing accounts can sign in through the
portal and supply their full name if needed.

Registration creates or reuses a member record and links the verified account.
New registrations receive all four permission flags set to false. The internal
access status is `granted`, meaning the identity is linked, but no community
content is accessible until a leader saves permissions. This lets existing
Members → Platform access permission controls grant access without another email
invitation. Global community mode and the Member Portal toggle still apply.

Existing linked permissions remain unchanged on repeat registration. Revoked or
archived memberships cannot be restored by a link. Ambiguous email matches and
records bound to another account require leader resolution. Pending individual
invitations are cancelled when a registration first links their member record,
so they cannot subsequently grant unintended access. No business records are
removed.

## Release steps

1. Apply only `supabase/review/030_community_registration.sql` once, after the
   already installed 020. Do not rerun 020 or previous migrations.
2. Run the read-only `031_community_registration_audit.sql`. Every result should
   be true. The raw link table has RLS and no client grants. Only the preview RPC
   is callable by anonymous visitors; registration requires a verified account.
3. Verify Supabase Auth allows `https://empleader.vercel.app/**` and the intended
   local origin. The signup confirmation must preserve the `join` query parameter.
4. With designated test accounts, check signup, confirmation return, restricted
   membership, leader permission grants, link rotation and disabling. Real email
   delivery and browser interaction have not been tested by the agent.
5. Coordinate the frontend release after live migration verification and explicit
   production deployment approval. The user has now approved the production release.

## Validation

The in-memory PGlite suite applies 030 after reconstructing the baseline and
applying 020. It checks verified/idempotent registration, default denial, explicit
permission grants, existing email matching, anonymous and non-manager denial,
raw token table denial, unverified identity denial, revoked/archived membership,
ambiguous duplicates, rotation and disabling. SSR checks cover signup name and
password fields and the leader link controls without contacting Supabase.

The agent connection remains read-only. The user applied the migration externally;
the agent only verified it. No live database records or Auth settings were changed
by the agent, and production frontend deployment is now authorized.

Shared links are public registration invitations; anyone holding an enabled link
can request membership with a verified account. Leaders should disable or rotate
widely circulated links when intake ends. No CAPTCHA or registration-specific
rate limiter is added here; Supabase Auth rate limits still apply. Live concurrent
transactions, provider delivery and abuse-volume testing remain outstanding.

## Frontend follow-up checks

54 automated tests, lint and production build passed. Local root, registration
query entry, App/Auth/registration modules and React optimized imports returned
HTTP 200. Account changes remount the registration portal, preventing a prior
identity’s success state from leaking into a different account. Recovery URLs
preserve invitation/registration context, and completion removes the recovery flag.
Automatic registration shows progress and disables duplicate manual submissions.
Whitespace-only signup names are rejected before requesting Auth registration.

Interactive browser access was unavailable, so real email confirmation, account
switching, recovery click-through, and desktop/mobile visual checks remain manual.
No live signup, registration mutation or email request was performed by the agent.

## Member dashboard release

The release includes a separate personal member dashboard, scoped delivered
messages and current audience-filtered activities/polls, omission of empty or
unauthorized sections, and an expanded account display-name editor. Leader
statistics and creation controls are hidden in member contexts. Backend-scoped
owner/administrator authority retains the leadership dashboard. Role labels alone
do not grant tools. Profile editing changes the account display name, not the
community member record or verified login email. No new schema change is required
for this dashboard. Final local validation: 58 tests, lint and production build
passed. Production browser sign-in and email delivery remain manual checks.

## Downloadable registration QR

The local frontend now generates a black-and-white PNG QR code when a registration
link is created or replaced. The Download QR code action saves a high-resolution
image named for the community. Generation happens inside the app; the link is not
sent to an external QR service. Scanning opens the same existing registration URL
and retains email verification and onboarding rules.

The full token is still not retrievable after leaving the screen: download the
code or copy the link while it is displayed. Replacing the link invalidates prior
QR codes, and disabling the link hides the current QR. Switching communities
resets the link panel. No database migration is required for QR generation.

Automated tests independently decode generated PNGs and compare their contents
with the complete signup URL, including replacement tokens.
