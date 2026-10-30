# EMPLEADER — Vercel deployment readiness

Reviewed 30 October 2026. The user has confirmed that the application loads and
its main features work in their local browser.

Subsequent authorized setup is recorded in [vercel-final-settings.md](vercel-final-settings.md).
That report supersedes the account/project/environment blockers described below.

**Status: local source is prepared for commit review. Remote deployment setup is
not yet verified. No commit, staging, push, deployment, migration, live record
change, or Supabase settings change was performed.**

## Git and GitHub

- Branch: `main`.
- Origin: https://github.com/jaysabconcepts-os/EMPLEADER.git.
- Local HEAD and a fresh read of GitHub `main` both resolve to
  `84d4bd575e66fbb3e29c651475db2e0ebc4b1d3d` (`Prepare EMPLEADER for deployment`).
- GitHub read connectivity succeeds. Push permission was not tested.
- Nothing is staged. Current frontend, tests, documentation, and deployment
  preparation are modified/untracked working-tree files and are not on GitHub yet.
- Include the new `src/data`, `src/features`, dashboard, and test files in the
  eventual commit; committing tracked modifications alone would omit required code.
- Three backup JSX files are already tracked. They are not imported into the app
  and are excluded from lint. No backup files were deleted.

## Local deployment preparation

Added `vercel.json` with:

| Setting | Value |
| --- | --- |
| Framework | Vite |
| Repository root | Repository root directory (`.`) |
| Install command | `npm ci` |
| Build command | `npm run lint && npm test && npm run build` |
| Output directory | `dist` |
| SPA fallback | `/(.*)` → `/index.html` |
| Node.js | `24.x`, pinned in `package.json` and lockfile root metadata |

The fallback lets application entry URLs load; it does not add page-specific
React routing to this state-navigation application. The build command contains
no database or rollout step. Supabase SQL and webhook scaffolding remain source
files; they are not executed by this deployment configuration.

Node 24 matches the local tested major version and is supported by Vercel. See
[Vercel Node versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions)
and [Vite SPA configuration](https://vercel.com/docs/frameworks/frontend/vite#using-vite-to-make-spas).

Vercel CLI is installed but **logged out**. The project listing returned no
credentials, and `.vercel/project.json` does not exist. Therefore the Vercel team,
project, GitHub integration, production branch, domain, environment values, and
dashboard build overrides could not be inspected. No login or project linking
was attempted.

## Production environment

Set these exact variables in the selected Vercel project's **Production**
environment before its build:

| Name | Required value |
| --- | --- |
| `VITE_SUPABASE_URL` | `https://pkawrrhcnexejemrwgwr.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | The existing project's publishable key, supplied directly in Vercel settings |

`.env.example` contains the public URL and a placeholder only. No real key was
added to the repository. The local key type was checked as `sb_publishable_…`.

These are browser-visible Vite build variables. Do not put service-role keys,
Supabase access tokens, database credentials, or provider secrets in `VITE_`
variables. No such privileged values are required by this frontend.

Preview variables must be configured separately if preview deployments are
wanted. Connecting previews to the production backend gives those previews access
to the same backend subject to its existing authorization rules; the intended
preview setup remains to be confirmed. Changing Vercel environment values requires
a new build to affect bundled configuration. See
[Vercel environment variables](https://vercel.com/docs/environment-variables).

## Supabase Auth redirect review

Source behavior reviewed:

- Ordinary signup relies on the configured Supabase **Site URL**.
- Invitation signup specifies the current origin/path with `?invite=<token>`.
- Password recovery specifies the current origin/path with `?recovery=1`.
- Invitation links use the current application URL with an invitation fragment.

The admin Site URL, redirect allowlist, and email templates could not be read
with the connected Supabase tools. The public Auth settings endpoint does not
establish these values. They are **unverified**, not reported as correct or wrong.

Before release, choose the canonical HTTPS production domain, review Site URL,
and verify that confirmation/invitation and recovery redirects for that host
(including their query parameters) are permitted. Preserve required localhost
entries. If previews are needed, use a narrowly scoped project/team preview
pattern, not a wildcard accepting every Vercel domain. Check email templates
preserve the requested redirect. Changes require approval and were not made.

Reference: [Supabase redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls).

## Secret and commit hygiene

- `.env.local` and other real `.env*` files are ignored and untracked.
- `.env.example` is the only environment-file exception to the ignore rules.
- `.vercel/` is now ignored; `.vercelignore` excludes environment files from CLI
  upload candidates as an additional precaution.
- `node_modules` and `dist` remain ignored.
- A pattern scan of current tracked and nonignored untracked text files found no
  credential matches. Rules covered Supabase secret/access tokens, service-role
  JWTs, private keys, GitHub tokens, selected provider keys, AWS access IDs, and
  database URLs containing passwords. Values were not printed.
- This is a current-file pattern scan, not a guarantee about all possible secret
  formats or every historical Git object. Review the exact staged diff before
  the eventual commit. Nothing was staged during preparation.

## Final validation

| Check | Result |
| --- | --- |
| `npm test` | 22 passing tests |
| `npm run lint` | Pass, no errors or warnings |
| `npm run build` | Pass; static output generated in `dist/` |
| Production compilation with dotenv loading disabled | Pass with the two required variables injected |
| Package dependency declarations vs lockfile | Match |
| `git diff --check` | Pass |
| User local-browser acceptance | Main application/features confirmed by user |

The production JavaScript chunk is 578.33 kB minified / 156.71 kB gzip. Vite's
over-500-kB warning is a nonblocking performance concern. Component lazy loading
can be considered separately. A clean install on Vercel and its actual build
environment have not yet been exercised; no Vercel deployment was run.

## Remaining release blockers

1. Approve and review the complete source commit, including untracked required
   files. Commit and push have not been performed.
2. Establish authorized Vercel account/team/project access and verify the GitHub
   integration, repository root, production branch, and deployment behavior.
   Pushing a connected production branch may automatically deploy; inspect this
   behavior before any later push.
3. Choose/confirm the production URL and verify/set the two Production variables.
4. Read and confirm Supabase Site URL, redirect allowlist, and relevant email
   templates against that URL; request approval for any needed changes.
5. After a separately approved deployment, verify production login, confirmation,
   recovery, asset loading, refresh, and role-specific views on the deployed host.

External delivery, automatic dispatch, a community-leader conversation-list API,
and other previously documented integrations remain unavailable. They need not
block a release explicitly scoped to the current supported features.

Preparation is complete. Await approval before committing, pushing, deploying,
or modifying Supabase settings.
