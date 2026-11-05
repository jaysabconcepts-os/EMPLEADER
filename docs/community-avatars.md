# Community avatars

Production release: `dpl_2a2PXbPg9VXq9gixN4BzymUvuPUf` at
https://empleader.vercel.app. Live read-only audit 091 passed all five checks
before deployment, confirming the logo table and APIs are installed with the
expected access restrictions. The agent did not apply the live migration.

Community settings → Community logo offers default initials or a PNG/JPG/WebP upload up to 1.5 MB (1,572,864 bytes). Logos fit inside
a circular avatar without cropping. Broken images fall back to initials.
Save logo persists branding for the community; Use initials plus Save logo resets it.
Only existing community managers can change branding. Raw table access and
anonymous RPC execution are denied. The read RPC returns only communities in the
caller's existing account context. The frontend falls back to initials if the
migration is unavailable; saving requires the migration.

Text keeps the existing font family with slightly larger supporting copy and
stronger muted-text contrast. No other layout changes are included.

103 tests, lint, production build and whitespace checks pass, including synthetic
PostgreSQL checks for persistence, reset, invalid logo URLs, preset-icon rejection, exact upload-size limits, outsider write denial,
raw-table denial and anonymous denial. Browser visual testing remains unavailable.

## Duplicate panel and upload regression fix

The logo editor and registration-link panel used the same sibling React key.
They now use distinct, namespaced keys so reconciliation cannot duplicate the
logo editor. The upload control opens a single hidden file input. Save is disabled
while the image is being read and when the preview reports an invalid image.
Stale reads cannot replace a newer selection. One rendered DOM test exercises
Strict Mode, file selection, immediate preview, saving the exact selected image,
re-rendering without duplicate panels, and image-error handling. All 106 tests,
lint and the production build pass. No live migration or deployment was performed.

## Live API diagnosis

Read-only inspection confirmed that production has migration 080 but no
`em_community_avatars` table, read RPC or save RPC. The connection reports
`transaction_read_only=on`, and no migration tool is available. This is the cause
of the missing-feature error; frontend deployment alone cannot enable logo saves.
Run 090 once through the Supabase SQL editor, then 091. Migration 090 also asks
PostgREST to refresh its schema cache. The editor now preserves the selected image
and displays a specific setup error if those APIs are missing. The rendered UI
test verifies a missing-API failure followed by successful retry using the same
image. All 106 tests, lint and build pass. Live logo writes remain unverified.

## Release verification

The coordinated logo, registration QR and dashboard arrangement frontend is live.
All 106 tests, lint and build passed before release. Live audit 091 passed before
publication. Production entry and lazy-loaded assets were compared with the local
build. No authenticated live logo upload was performed by the agent.
