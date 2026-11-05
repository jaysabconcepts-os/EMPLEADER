# Community workspace visual design

Updated locally on 30 October 2026. The user's single finance-dashboard reference
supersedes the earlier combined finance/smart-home direction.

The layout uses one white sidebar with icons and labels (a matching dark surface in dark mode), a gray
canvas, compact rectangular panels, purple accents, a central membership summary
and analytics panel, and a right column with profile, messages and activity.
Community analytics shows actual current member totals by community; it does not
invent financial figures or historical membership trends. The duplicate secondary menu, promotional panel, slogans, repeated panel captions
and metric helper text were removed at the user’s request. Navigation
opens existing authorized screens. Shared forms, directories, messaging, dialogs,
account entry, light/dark themes and mobile styles use the same visual tokens.

All 102 automated tests, lint, production build and whitespace checks passed for
the layout change. Browser visual comparison remains unavailable because the
browser access host is unavailable. Deployed to https://empleader.vercel.app on 30 October 2026.
Deployment: `dpl_HLXTJRm4ZVpd2VJg7z18NSG3twXP`. The release contains the tested
static frontend only; deferred external-delivery functions were not published.

The Messages page starts directly with Community, Groups and Private messages.
The redundant communication title and description were removed.

## Mobile layout update

Deployed as `dpl_AVaN8oNN7XyCcb5NMgZfH3h5D8T1` to the existing production URL.
Mobile now has explicit single-column card placement, two balanced metric columns,
consistent 16px gutters, a 44px community selector and create button, equal-width
bottom navigation, and safe-area clearance. Message tabs scroll within their
container; forms and group panels stack. Dashboard source order matches the
mobile visual order. All 102 tests, lint and production build pass. Production
HTML and entry assets match the local build. Browser visual acceptance remains
unverified because the browser access host is unavailable.

## Container spacing release

Deployed as `dpl_ESxKYv4CNyLWiHvtgpPHieyRw7za`. This release includes the flush
white desktop shell and shared content insets across cards, settings fieldsets,
profile panels, message lists, administrator rows and activity lists. Comfortable
cards use 28px padding on desktop and 22px on mobile; rows retain at least 16px
horizontal padding. Compact cards retain 20px. All 102 tests, lint and build pass.
Production HTML and entry assets match the tested build.

## Community selector alignment

Deployed as `dpl_7NFntWRcCS6g7o8nJcPdU9C9hjQf`. Removed the visible Community
caption on desktop and mobile while retaining the selector's accessible name.
The selector and create action share a 44px height and centered alignment.
Users with no communities have no selector. All 102 tests, lint and build pass;
production HTML and entry assets match the release build.
