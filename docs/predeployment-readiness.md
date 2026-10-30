# EMPLEADER predeployment readiness

Inspection date: 30 October 2026 (Africa/Accra).

**Result: automated validation passes; interactive acceptance remains required
before deployment.** No migrations, live record changes, data-changing RPCs,
password changes, invitations, outbound messages, or deployments were performed.

## Development server

Started Vite at **http://127.0.0.1:5174/** and left it running. Port 5173 was already
occupied, so the existing service was left alone.

Read-only HTTP checks returned 200 for the entry HTML, App module, and all 32
active source modules/stylesheets. These checks establish successful delivery and
transformation, not browser execution or click-through navigation.

## Verified checks

| Check | Result | Limits |
| --- | --- | --- |
| `npm run lint` | Pass, no errors or warnings | Backup source files excluded by existing configuration |
| `npm test` | 22 tests pass | Synthetic/offline tests; no live authenticated role sessions |
| `npm run build` | Pass; production files generated in `dist/` | Nonblocking large-chunk warning |
| Production HTML references | Both generated asset references exist | No production hosting or deployment tested |
| `git diff --check` | Pass | Whitespace check only |
| Source component rendering | Pass | React server rendering; effects and event handlers are not exercised |
| Supabase client configuration | Expected EMPLEADER URL and publishable key configured | Key value was not printed or copied into this report |
| Auth settings endpoint | HTTP 200 with configured publishable key | Does not prove sign-in, refresh, logout, or email-link behavior |

Live Auth settings observed: email authentication enabled, anonymous sign-in
disabled, signup enabled, and email auto-confirm disabled. The configured project
is `pkawrrhcnexejemrwgwr.supabase.co`.

Offline rendering covers member/group/leadership management, owner/admin message
composition, the community-leader messaging restriction, login, workspace picker,
dashboard overview, member directory, community access settings, member access,
invitation screen, member portal, session/access loading states, password recovery,
and conversation loading. This is initial-state rendering, not a claim that every
authenticated page or interaction was tested.

Automated behavior coverage includes owner/admin/leader/member capability
boundaries, paginated directory completion and failure, recovery validation and
Auth errors, messaging validation, thread-history merging, stored-session startup,
late-read/sign-out races, recovery/token-refresh events, and subscription cleanup.

## Frontend fixes during this inspection

1. Mobile navigation used a four-column override for five owner/admin items.
   It now allocates an equal column for each visible item, including the shorter
   community-leader navigation. Visual appearance still needs browser inspection.
2. An in-flight initial `getSession()` could overwrite a newer Auth event.
   Session observation now ignores that stale result; regression tests cover
   sign-out, recovery, refresh, and unmount behavior.
3. Sign-out failures were hidden in member, invitation, password-recovery, and
   workspace-picker screens. These screens now display returned errors.
4. A selected community disappearing or becoming inaccessible could leave the
   details view blank. It now shows a recovery message and Back to communities.
5. Member replies now guard against duplicate submission while busy and reject
   an empty/missing-conversation submission before calling the RPC.

No database behavior was changed by these fixes.

## Navigation and responsive assessment

The application currently uses React state for navigation, not a URL router.
Dashboard, Members, Communities, Messages, Activities, Reports, Settings, community
details, and mobile More have implemented render branches. Reloading does not
preserve a page-specific URL; the application restores workspace selection and
starts at Dashboard. Arbitrary URL fallback responses would not prove deep linking.

Styles contain desktop/tablet/mobile breakpoints for the sidebar, top bar,
dashboard cards, directory, composer, conversations, and member portal. The mobile
navigation rule mismatch was established from source and fixed. No viewport was
rendered interactively, so responsive layouts are **not marked passed**.

## Manual acceptance required

Interactive browser access was attempted but the browser access host was
unavailable. The following remain **not executed**:

| Area | Required checks |
| --- | --- |
| Authentication | Owner/admin/leader/member sign-in; incorrect and unconfirmed credentials; reload with persisted session; token expiry/refresh; logout and failed logout |
| Recovery | Allowed redirect URL; received recovery link; expired/reused link; password confirmation; success and cancellation. Actual password changes require separate authorization. |
| Navigation | Desktop sidebar and collapse; mobile More; workspace switching; reload; owner/admin/leader/member visibility; unavailable community fallback |
| Dashboard and records | Compare displayed totals to accessible records; filtering and directory selection; loading/error/empty states; more than 1,000 records |
| Desktop/mobile layout | 1440px desktop, 768px tablet, 390px and 320px mobile; overflow; five-item/four-item bottom bar; keyboard focus; modal scrolling; long names/emails |
| Messaging | Individual/community/broadcast targeting; draft reopening; eligibility notices; read markers; reply errors; new-message refresh; older history beyond 50 messages |
| Authorization | Unrelated workspaces; removed assignments; revoked member access; disabled announcements/replies; safe error states after refresh |

Read-only browsing can be performed against existing permitted accounts. Tests
that create/edit/delete records, accept invitations, send replies/messages, or
change credentials must use separately authorized test operations; none were
executed against production here.

## Outstanding integrations and performance

- Community leaders cannot enumerate conversations using the existing backend.
  Their workspace Messages entry remains unavailable. A leader inbox needs a
  separately approved backend addition.
- External email/SMS/WhatsApp delivery, automatic schedule dispatch, persisted
  template management, channel-consent management, and account discovery by email
  remain unimplemented. The UI discloses unavailable delivery and scheduling.
- The main production JavaScript chunk is approximately **578.33 kB minified**
  (about **156.71 kB gzip**). Vite warns above 500 kB. Route/component lazy loading
  is a performance improvement to consider; the warning does not fail compilation.

Do not treat these results as authenticated end-to-end or visual sign-off.
Deployment should remain pending until the manual acceptance matrix is completed
and any release-blocking failures are resolved.
