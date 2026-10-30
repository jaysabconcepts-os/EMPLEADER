# EMPLEADER — configured Vercel settings awaiting approval

Verified on 30 October 2026 (Africa/Accra). This supersedes the account/project
access blockers in the earlier deployment-readiness report.

## Account and project

| Setting | Verified value |
| --- | --- |
| Authenticated CLI account | `jaysabconcepts-os` |
| Workspace | James (`james-ce1c`, Hobby) |
| Project | Existing `empleader` project; no duplicate created |
| Project ID | `prj_9jMi1qiZgZZnbxvDcfRF0Sxz9EJV` |
| Production domain | https://empleader.vercel.app |
| Domain status | Verified in Vercel |
| Git provider/repository | GitHub: `jaysabconcepts-os/EMPLEADER` |
| Production branch | `main` |
| Local directory | Linked to this project; `.vercel/` remains ignored |

The repository connection already existed and was verified rather than recreated.
The production domain belonged to an earlier deployment. These local frontend
changes have not been published to it.

## Production build configuration

| Setting | Verified value |
| --- | --- |
| Framework | Vite |
| Node | `24.x` |
| Root directory | Repository root (`.`) |
| Install | `npm ci` |
| Build | `npm run lint && npm test && npm run build` |
| Output | `dist` |
| Local SPA fallback | `/(.*)` → `/index.html`, in the uncommitted `vercel.json` |

Framework/Node were already correct. Build, install, and output overrides were
updated on the existing Vercel project and read back successfully. The local
`vercel.json` will only become part of the Git-based release after approval to
commit and push it.

## Environment handling

The following Production variables were saved from `.env.local` and verified by
exact comparison with the values subsequently retrieved from Vercel:

- `VITE_SUPABASE_URL` — matches local.
- `VITE_SUPABASE_PUBLISHABLE_KEY` — matches local.

No environment values are included in this report or printed in command output.
CLI responses containing possible values were captured and suppressed. A private
temporary verification directory/file was removed immediately after comparison.

Vercel CLI requires public `VITE_` variables to use its Config type rather than
Secret type. The URL and publishable key are intentionally browser-visible; no
service-role key, database credential, or provider credential was uploaded.
Only Production variables were configured by this task.

The link command automatically added a temporary Vercel OIDC token to the local
environment file. Only that CLI-added token entry was removed afterward; both
application configuration entries remain present. `.env.local` remains ignored
and untracked. No environment values were staged or committed.

## Supabase Auth requirements — not changed

For this production domain, review the existing Auth URL Configuration so that:

- The intended production Site URL is `https://empleader.vercel.app/`.
- The redirect allowlist accepts the application's production confirmation and
  invitation URLs, including `https://empleader.vercel.app/?invite=<token>`.
- Recovery redirects to `https://empleader.vercel.app/?recovery=1` are accepted.
- Relevant email templates preserve the requested redirect instead of forcing an
  obsolete localhost address.
- Required development redirect entries remain available. Preview redirects, if
  later requested, are scoped to the correct account/project.

Site URL controls default confirmation redirects, while explicit redirect targets
must match the allowlist. See [Supabase redirect URL documentation](https://supabase.com/docs/guides/auth/redirect-urls).

The current admin Site URL, redirect allowlist, and email templates remain
unverified because the connected tools do not expose those Auth settings. This
report identifies requirements; it does not claim that they are already set.
No Supabase database or Auth settings were modified.

## Final checks

- Vercel authentication, project identity, existing Git link, build settings, and
  verified production domain: confirmed through CLI/API reads.
- Both Production application values: exact match with local configuration.
- `npm test`: 22 passing tests.
- `npm run lint`: no errors or warnings.
- `npm run build`: succeeds. The existing 578.33 kB minified main-chunk warning is
  nonblocking; component splitting remains a future performance improvement.
- `git diff --check`: passes.
- Staging area: unchanged and empty.
- `.env.local` and `.vercel/project.json`: ignored.

## Approval gate

No commit, push, deployment, migration, live record change, or Supabase settings
change was performed. Project/environment changes apply to future builds, not a
newly deployed version of the application.

Before release, confirm the Supabase redirect configuration and approve the
intended commit/push/deployment sequence. A push to the connected `main` branch
may trigger Vercel automatically, so approve it as a release action. No such push
will be made without approval.

## Release approval update — 30 October 2026

The user confirmed the Supabase Site URL is `https://empleader.vercel.app` and
the saved production redirect allowlist includes `https://empleader.vercel.app/**`.
This is user-verified dashboard configuration, rather than a direct API read.
The user authorized committing, pushing main, and production deployment. No
Supabase change is part of the release.
