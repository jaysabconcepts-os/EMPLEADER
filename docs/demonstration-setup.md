# ICGC New Breed demonstration preparation

Date/reference: 5 November 2026, Africa/Accra. The user authorized production preparation, actual functional verification, GitHub commit/push, and deployment.

## Preserved records and requirement conflicts

Existing community ID: 987157a8-89e0-4070-ab5a-0894282c5e49. Before preparation it had 16 active member records, one Media Team group, and no events or polls in this community. A private affected-record snapshot was exported before any writes to:

`/Users/endsvillefoundationhub/Documents/EMPLEADER-rollout-backups/2026-11-05/before-demonstration.json`

The snapshot includes members, group relationships, access, birthday settings, and existing shared messages/notifications. It stays outside the repository and deployment upload. It is an affected-record backup, not a full project/database backup.

Exactly 30 active members is achievable by adding 14 synthetic profiles, preserving the original 16. The other whole-roster targets conflict with existing data and cannot be honestly satisfied without editing genuine profiles:

- Three genuine members have recorded ages 16, 17, and 18; three have no recorded birth date. Known genuine ages range from 16 to 25.
- Existing records have no gender field. No gender was inferred from names or assigned to genuine members. The 14 generated profiles have 7 male and 7 female records; a verified whole-roster 15/15 distribution is unavailable.
- Only 5 existing phone strings match the requested allowed-prefix format; existing contact values remain unchanged. Generated numbers are balanced toward the prefix deficits, but a 10/10/10 whole-roster split is impossible without changing original contacts.
- Genuine email addresses remain unchanged. Only generated addresses use reserved example.com domains.
- Existing group assignments remain intact. Generated profiles are distributed across all six requested groups; no genuine member's group affiliation was invented.

## Synthetic profiles and repeatability

Canonical generated manifest: scripts/demo/members.json. Generator: scripts/demo/prepare.mjs, accepting the private snapshot path. Existing manifests are reused rather than regenerating random identities on each execution.

All 14 additions have realistic Ghanaian-style first/last/full names, genders, valid dates aged 19–25 on the reference date, unique 10-digit phone strings beginning 055/024/053, unique reserved example emails, and group membership. Birthdays on November 6, 8, and 11 provide three upcoming synthetic birthdays within seven days of November 5. The other dates span the remaining months. No phone ownership verification, call, invitation, email, SMS, or WhatsApp send is performed.

Synthetic profile metadata is stored in em_demo_members; member details remain in the original members table. The member manager displays synthetic badges. Normal member counts include the records, while labelled scenario analytics remain separate from genuine engagement. Birthday greetings default to opted out.

Migrations:

- 120_demonstration_support.sql: four RLS-protected, RPC-only provenance/test tables, scoped scenario APIs, dashboard health, announcement notifications, controlled live verification, and external-job suppression where the external integration is installed.
- 121_demonstration_seed_api.sql: service/database-owner-only atomic seed function. Validates dates/contact format; locks member writes briefly; preserves existing profiles; aborts if the reviewed manifest cannot produce exactly 30 active members.
- 122_new_breed_demo_seed.sql: reviewed, stable manifest for the existing community. Stable per-community seed keys prevent duplicate profiles, groups, events, polls, and announcements on repeat execution.

The seed does not create Auth users. One synthetic test profile is linked to the existing owner's own account, solely to exercise actual member participation APIs under that signed-in identity. Existing genuine access rows are preserved; the owner already has community management authority. No other person's account is impersonated.

## Activities and dashboard

The existing Activities interface, events, polls, messaging, Auth, and permissions are reused. Member Engagement gains a clearly labelled synthetic-scenario panel, with database-derived scores, interaction counts, insertion timestamps, provenance, and three scenario classifications:

- Highly active: at least 10 scenario records.
- Moderately active: 1–9 scenario records.
- Inactive: zero scenario records.

Each scenario record counts once. Fixture interactions are explicitly marked fixture and timestamped at insertion, never backdated. Manual scenario interactions and real API verification runs are recorded separately. The original five genuine engagement classifications remain, including Untracked. Demo event/poll/announcement sources are excluded from genuine engagement aggregation, so fixtures do not manufacture real usage history.

The dashboard loads membership, active/inactive/untracked counts, verified interaction totals, upcoming birthdays, unread notifications, and recent event/poll participation through the guarded em_community_health RPC. No statistics are hardcoded. The dashboard explains that the roster contains synthetic profiles and that scenario scores are excluded from genuine participation.

## Content

Six labelled demonstration events: Sunday Celebration Service, Youth Fellowship, Midweek Teaching Service, Prayer Meeting, Youth Leadership Meeting, and Community Outreach. Dates are future relative to insertion, with Africa/Accra times, descriptions, community audiences, and no historical attendance claims.

Three labelled polls: Preferred Youth Fellowship Time, Next Outreach Activity, and Youth Ministry Volunteer Interests, with validated options and seven-day deadlines.

Five labelled in-app community announcements: Sunday service reminder, Youth fellowship announcement, Prayer meeting notification, Outreach announcement, and General community update. Birthday reminders are calculated from stored dates. Event, announcement, and explicitly synthetic follow-up notifications share the existing deduplicated infrastructure. Four synthetic no-scenario-activity cases have clearly labelled private follow-up notes; no genuine member is called inactive solely for lacking tracking data.

## Actual functional verification

Local npm ci, lint, all 117 tests, and build passed. The PostgreSQL harness actually executes the seed twice and verifies genuine preservation, exact totals, ages, phones, groups, classification calculations, real RSVP/vote/private-message APIs, duplicate voting, scope denial, anonymity denial, run idempotence, and external-job suppression. These are executed tests in an isolated database; seeded scenario records are not presented as test executions or longitudinal usage evidence.

The actual read-only anonymous production checks are recorded in docs/rollout/demonstration-public-verification.json. They verify that unauthenticated callers cannot invoke scoped demo/health RPCs or directly read the four new tables, and that production assets are available.

The live account check button calls em_demo_verify using the current authenticated owner session. It invokes the existing RSVP and vote functions, verifies repeat RSVP behavior and duplicate-vote prevention, publishes a private in-app message and a labelled community announcement, checks deduplication, and records results/execution time in em_demo_test_runs. It uses only controlled content and the owner's own synthetic test persona. Reusing a run key returns its existing results without duplicating messages. Buttons that record a simulation are explicitly separate from this live verification action.

Production execution evidence, final Git references, deployment URL, preservation checks, and mobile acceptance will be recorded in the final demonstration report after completion. Any unexecuted acceptance scenario must stay labelled pending.

## External delivery and removal

No new environment variables or provider setup are required. Generated contacts have email/SMS/WhatsApp consent explicitly disabled. A database trigger also changes pending/processing external jobs for these profiles to skipped, regardless of later consent changes. No external contacts are verified or messaged during testing.

Generated records are identifiable through em_demo_members/em_demo_objects and their seed keys. Demo content titles include [Demo]. For reversible cleanup, archive only members referenced by em_demo_members and cancel/close only events/polls referenced by em_demo_objects; preserve genuine records and real test execution logs. Permanent removal requires a reviewed dependency-aware cleanup, not a blanket members/events/messages delete. Do not delete successful birthday-delivery uniqueness records.
