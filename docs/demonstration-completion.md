# ICGC New Breed production demonstration — completion report

Verified 5 November 2026, Africa/Accra. Production: https://empleader.vercel.app

## Final data and preservation

| Item | Actual result |
|---|---|
| Existing community | Reused 987157a8-89e0-4070-ab5a-0894282c5e49 |
| Membership | **30 active records**, originally 16; **14 synthetic additions** |
| Genuine preservation | Exact JSON comparison passed for all original members, groups, group memberships, access, birthdays and birthday settings |
| Repeat seed | Added 0 on the production repeat; total stayed 30 |
| Generated ages | All 14 are 19–25 on 5 November 2026 |
| Generated genders | 7 male, 7 female; no genuine gender inferred |
| Generated phones | 14 unique 10-digit strings, leading zero preserved; 6 × 055, 6 × 024, 2 × 053 |
| Generated emails | 14 unique reserved example.com addresses |
| Upcoming generated birthdays | Exactly 3, November 6, 8, 11; birthday reminder exists |
| Groups | Reused Media Team; created Youth Ministry, Choir, Ushers, Prayer Team, Outreach Team |
| Content | 6 labelled events, 3 labelled polls, 5 sample announcements plus 1 actual verification announcement |
| Actual test direct message | 1, confirmed available in the synthetic test persona's own in-app inbox |
| Auth users created | 0; owner reused their existing signed-in account with one explicit synthetic test profile |
| External deliveries | 0; generated contact consent disabled; no calls, verification, invitations, email, SMS or WhatsApp sends |

The target of thirty total records was reached. Whole-roster age/gender/contact targets conflict with the preserved genuine records: three existing ages are 16–18, three birth dates are missing, genuine genders are not recorded, genuine emails are not reserved examples, and eleven existing phone strings do not match the requested prefix format. Those facts were preserved and reported, not overwritten. Known ages across the resulting roster are 16–25, with three unknown. The generated subset meets ages 19–25; the full roster cannot honestly be described that way. A verified 15/15 whole-roster gender split and 10/10/10 phone-prefix split remain unavailable. Only generated profiles received new group assignments; existing affiliations were preserved.

Private pre-change backup and screenshots: /Users/endsvillefoundationhub/Documents/EMPLEADER-rollout-backups/2026-11-05/. No genuine member records or private backup files were committed or uploaded with source.

## Engagement, notifications and dashboards

The existing authenticated, community-scoped Activities/messaging architecture remains. Real engagement retains the original five classifications, including Untracked. Its table now displays the database-derived interaction total/score alongside source counts and last activity.

A labelled synthetic scenario panel displays Highly active (5 profiles), Moderately active (5), and Inactive (4), using one point per scenario record. Fixture counts, manual interactions and actual API checks are distinct. Fixture timestamps record insertion now; no historical test execution or longitudinal usage was backdated or invented. Demo event/poll/announcement sources are excluded from genuine engagement aggregation. Zero genuine interactions is not converted into an inactivity claim without sufficient coverage.

The dashboard actually displayed membership 30, groups 6, and active polls 3, using database results. Additional cards use guarded community-health aggregation for active/inactive/untracked members, interactions, birthdays, unread notifications, RSVP and poll participation. Demo profiles are disclosed in the dashboard and member manager.

Notifications use the existing shared store: birthday reminders from stored dates, upcoming demo events, grouped announcements and labelled synthetic follow-up scenarios. Production verification found zero duplicate notification keys. Four synthetic follow-up records are marked as scenarios; no outreach was automatically sent. Birthday greetings for generated profiles remain opted out.

## Actual executed functional tests

The live owner-account run executed **5 November 2026 at 04:30:45.596 GMT**, with server-recorded run key 79277a15-f786-403b-b813-f3ebfec7104b. It called the existing participation/messaging APIs through the deployed application, not seed fixtures.

| Test | Executed result |
|---|---|
| Member creation / total | Production seed created exactly 14; total 30 |
| Genuine preservation | Production exact-record comparison passed |
| Age / phone / email validation | All generated records passed production queries |
| Group creation / reuse | Six groups; no duplicate seed-created group |
| Seed repeatability | Production rerun added 0 |
| Engagement calculations | PostgreSQL tests passed thresholds, counts, timestamps and exclusion of demo sources from genuine activity |
| Birthday reminder | Production verified 3 upcoming synthetic birthdays and a generated reminder |
| Notification deduplication | Live API check passed; production query found 0 duplicate keys |
| Event / poll creation | Production verified six event and three poll objects |
| Actual RSVP | Passed; repeat submission updated one current response; production has one controlled RSVP |
| Actual vote / results | Passed; production poll results contain one controlled vote |
| Duplicate vote | Second native vote rejected by existing application RPC; passed |
| Actual direct message | Confirmed in-app publication; does not claim reading or external delivery |
| Actual community message | Labelled announcement published in the selected community; passed |
| Access control | Ten real anonymous production API/asset checks passed; local PostgreSQL tests also denied unrelated authenticated callers and direct table reads |
| Authentication | Existing owner's real authenticated production session loaded scoped pages and executed guarded APIs; no new user or impersonated identity |
| Dashboard accuracy | Live UI showed 30 members / 6 groups / 3 active polls, matching production queries |
| Responsive interface | Production dashboard and live-check result inspected at the active 720px mobile breakpoint. A 375×812 emulation was configured; its final visual acceptance was interrupted by concurrent browser use and is not recorded as passed |
| Install / lint / automated tests / build | npm ci passed; lint passed; **117 tests passed, 0 failed**; build passed locally and on Vercel |

Evidence files:

- [Preserved records and roster validation](rollout/demonstration-production-preservation.json)
- [Actual live functional run, native counts and repeat seed](rollout/demonstration-production-functional-tests.json)
- [Actual anonymous API boundaries and production assets](rollout/demonstration-public-verification.json)

Screenshots remain in the private local backup directory. Native-browser activity was shared with another user task; unrelated dialogs/drafts were not dismissed. Interrupted captures were discarded instead of being presented as evidence.

## Supabase, GitHub and Vercel

Applied to the authorized production Supabase project pkawrrhcnexejemrwgwr:

1. 120_demonstration_support.sql
2. 121_demonstration_seed_api.sql
3. 122_new_breed_demo_seed.sql

Four new tables have RLS and no direct anonymous/authenticated read privileges. RPCs use existing scoped management checks and an empty search_path. The operational seed function is unavailable to anonymous/authenticated clients. Original member permissions stayed unchanged; only the owner's own synthetic test-persona link was added. No privileged key was placed in frontend code.

Both production VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY were fetched privately and compared with the verified local configuration; both matched, and the temporary environment file was removed. No new environment variables are needed.

Validated source commit: [5652719](https://github.com/jaysabconcepts-os/EMPLEADER/commit/5652719209316bf498b25d6676e8b4bb7c5fd684) on community-platform-upgrade. The full exact SHA is recorded by git; this short-reference link identifies the source commit. This commit also captures previously deployed local Activities/UI dependencies that had not yet been pushed. The branch was pushed successfully; main was not force-pushed or merged.

Production deployment ID: dpl_Ciq7L6yTt3DUi8DfuxMr6MQvor85.

Deployment URL: https://empleader-3qj1flw5v-james-ce1c.vercel.app

Production alias: https://empleader.vercel.app

Vercel reported READY and the live app/entry assets were checked after deployment. A follow-up documentation/evidence commit records the final production results without changing deployed application code. The repository reports four pre-existing moderate development-toolchain audit findings; runtime-only audit previously reported zero. No breaking dependency upgrade was mixed into this feature.

## Remaining limits

Whole-roster demographic/contact constraints cannot be met while preserving the conflicting genuine data. Complete 375px phone/tablet/keyboard acceptance and production checks using an unrelated authenticated member account remain separate acceptance work. Existing local tests cover negative scope behavior, but they do not substitute for every live user journey. Historical RSVP edits are not an attendance ledger; attendance is unsupported. External birthday delivery remains unsupported, and random synthetic phone numbers must never be contacted. No claim of real member usage over previous weeks/months is established by these records.

The generated data is identifiable in em_demo_members/em_demo_objects and marked in the UI/content. Reversible cleanup should archive only tagged synthetic members and close/cancel only tagged demo content. Do not delete genuine records or use a blanket table cleanup. See [setup and operational details](demonstration-setup.md).
