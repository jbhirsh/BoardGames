# Contributing

## Setup

Node 24, as CI uses (`.nvmrc`); the scripts need at least 22.18, for `import.meta.main`. Vercel's
build keeps the Node version set in the project's settings.

```bash
git clone https://github.com/jbhirsh/BoardGames.git
cd BoardGames
npm install                  # also points core.hooksPath at .githooks/
cp .env.example .env.local   # fill in values for the features you want to run
npm run dev                  # http://localhost:5173
```

The score pads and word checker run with no configuration. The collection (and its filters
and random picker), the rules assistant, wishlist, suggestions, sign-in and monitoring need the
variables below, in
`.env.local` (gitignored; no secret belongs in tracked source).

| Variable | Where | Purpose |
| --- | --- | --- |
| `VITE_SENTRY_DSN` | client | Sentry browser DSN (`VITE_`-prefixed to reach the browser) |
| `SENTRY_DSN` | serverless | Sentry Node DSN |
| `ANTHROPIC_API_KEY` | serverless | the Claude API key for the rules assistant, Sensitive, in Production and Preview (its spend: One-time setup) |
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | build and serverless | the deployment's Turso database and its token, set in Vercel per environment |
| `DEV_DB_PATH` | local (optional) | a SQLite file used in place of Turso for development |
| `SENTRY_AUTH_TOKEN` | build (optional) | Sentry source-map upload during `vite build` |
| `BETTER_AUTH_SECRET` | serverless; checked at build | signs the session cookie; production's and preview's each their own |
| `GOOGLE_CLIENT_ID` | serverless; checked at build | the Google OAuth client (Web application) |
| `GOOGLE_CLIENT_SECRET` | serverless, production only; checked at build | its secret: only production exchanges a code, for itself and for previews; a preview build that has it fails |
| `OAUTH_PROXY_SECRET` | serverless; checked at build | the same value in production and every preview: previews sign in through production |
| `RESEND_API_KEY` | serverless | Resend key for the suggestion emails; suggestions are refused until set |
| `SUGGESTIONS_TO` | serverless; production's checked at build | address that gets approve and deny emails; the Google account that signs in as the owner |
| `SUGGESTIONS_FROM` | serverless (optional) | sender; defaults to `The Game Room <onboarding@resend.dev>` |
| `APP_URL` | serverless (optional) | origin for the emailed links; defaults to the production URL |
| `BGG_API_TOKEN` | serverless | BoardGameGeek token; without it suggestions still go through, with no details or art, and the owner is told why |

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` / `npm run preview` | the dev server / the production build, served locally |
| `npm run build` | type-check, then build the app to `dist/` and the API to `api/_bundle/` |
| `npm run typecheck` / `npm run typecov` | TypeScript 7 over every project / type coverage at 100% |
| `npm run lint` / `npm run lint:fix` | ESLint (accessibility and Tailwind rules included) / its fixes |
| `npm run format` | Prettier |
| `npm run depcruise` | the import layering rules (`.dependency-cruiser.cjs`) |
| `npm run codegen` | typed GraphQL documents into `src/gql/` |
| `npm run db:generate` / `npm run db:migrate` | a migration in `drizzle/` / apply them to the development database |
| `npx vitest run` | unit tests (`--coverage` for the per-file 80% gate) |
| `npm run test:e2e` | build, serve on port 4174 and run the Playwright suite (`npx playwright test --project=phone` for one project) |
| `npm run test:mutation` | StrykerJS over the whole scope; `npx stryker run --mutate <file>` while iterating, report in `reports/mutation/` |
| `ANTHROPIC_API_KEY=... npm run eval` | the rules assistant against `eval/golden-set.json`, each entry three times (real Claude calls: Haiku answers, Sonnet judges), on the eval's own key; CI signs in by workload identity instead of a key (`eval.yml`) |
| `npm run bench:cold` | the API's cold start, run under Node 24 as CI does (`npx -y node@24 scripts/bench-cold.ts` when yours differs): `vercel build` offline, then jbhirsh/ci's `probe/node` from a clone of it beside this one, `../ci` (`CI_TOOLING_DIR` names another; `git clone https://github.com/jbhirsh/ci ../ci` once, `git -C ../ci pull` to follow main): the cold phases' medians and the slowest imports. It refuses a `.vercel/` holding a real project link or an `.env.*` file; `bench.yml` runs it in CI |
| `npm run pr-gif -- <scenario.ts>` | a scenario's before/after GIFs, into `pr-gif/`, to try one before pushing it: PR GIFs (`pr-gif.yml`) records each scenario a PR changes in Actions, and `pr-gif-attach.yml` attaches them to the PR (by hand, PR GIFs records any scenario) |

The git hooks run lint, Prettier, the layering rules and the type-check on commit, and the
tests a push can affect plus the build on push; both do nothing when `$CI` is set.

## Required checks

| Check (workflow) | What it runs |
| --- | --- |
| `ci` (`ci.yml`) | commit messages, pins, lint, Prettier, layering, type-check, GraphQL codegen and database migrations drift, type coverage, unit tests with coverage (the axe suite included), unmeasured source files, build, `npm audit --omit=dev` (critical only) |
| Claude Review (`claude-review.yml`) | jbhirsh/ci's AI review; this repo's guide is `.github/claude-review.md` |
| StrykerJS (`mutation.yml`) | mutation testing of the lines a PR changed; the monthly full sweep (`mutation-sweep.yml`) isn't a PR check |
| E2E Tests (Playwright) (`e2e.yml`) | the e2e suite in WebKit, on a desktop and an iPhone, and the screenshots visual review compares |
| Answer-Quality Eval (`eval.yml`) | the rules assistant against the golden set, when its code changes |
| PR description (`pr-description.yml`) | the PR's description held to the shared shape (jbhirsh/ci's `PR description`) |
| `Visual changes` (`visual-review.yml`) | visual review: this PR's screenshots against main's, with the before/after table in its description; a commit status from GitHub Actions, not a check run |
| Secret scan, `semgrep-cloud-platform/scan`, Vercel, API smoke test | secrets, static analysis, the deploy, and its live API (`smoke.yml`) |

The CI tooling is shared with fog-and-frontier and sift from
[jbhirsh/ci](https://github.com/jbhirsh/ci); this repo's settings for each tool are its key in
`.github/ci.json`.

## One-time setup

- **The rules chat's Claude key and spend:** `ANTHROPIC_API_KEY` in Vercel (Sensitive, Production
  and Preview) is the chat's key, under the spend cap set for the site in the Claude Console. The
  app caps its own spend under that, failing closed: $15 a month on production (a constant in
  `api/_lib/spend.ts`), no more than a quarter of it in one UTC day, and $1 a month on previews. Read
  the spend in the Claude Console's Usage and Cost pages, filtered by the key; each answer's tokens
  are also on its `gen_ai` span in Sentry.
- **The eval's Claude sign-in** needs no secret: `eval.yml` trades the job's GitHub OIDC token for a
  short-lived Claude token through the Claude Console's workload identity rule `boardgames-eval`
  (issuer `github-actions`, this repository, the `pull_request` and `workflow_dispatch` events),
  which bills a workspace with a spend cap of its own, so a run of evals can't spend the chat's.
  The rule's IDs are in `eval.yml`.
- **Actions secrets:** `VERCEL_AUTOMATION_BYPASS_SECRET` (lets the
  smoke test through Vercel Authentication on previews) and `BOT_PR_TOKEN`, a fine-grained token
  for this repository with Contents, Pull requests and Issues read and write and Actions read,
  and no Workflows permission. Visual review uploads its pictures with it, in a comment on the
  PR or on a mockup's issue (GitHub attaches files only for a person's token). Claude autofix
  pushes its fixes and runs `gh` with it, so its pushes start the PR's workflows (Actions read
  is for the failed runs' logs). The README screenshot bot
  opens its PR with it: a PR the default Actions token opens starts no workflows, so its required
  checks would never report. Without it the default token is used, which also needs Settings,
  Actions, General: "Allow GitHub Actions to create and approve pull requests". PR GIFs uses
  it to attach GIFs, from `pr-gif-attach.yml` and from a run by hand, since GitHub refuses the Actions
  token for attachments.
- **Claude Review, the autofix workflows and the weekly Semgrep autofix** sign in by workload
  identity federation: they pass the IDs of a rule in the Anthropic Console (Workload identity).
  The IDs aren't secret. Review and autofix run on the Agent SDK (`"engine": "sdk"` in
  `.github/ci.json`), which the Max plan's API credit pays for (jbhirsh/ci#68); the Semgrep
  autofix still runs claude-code-action, which it doesn't.
- **`CLAUDE_CODE_OAUTH_TOKEN`**, as an Actions secret and as a Dependabot secret (Dependabot's
  PRs see only Dependabot secrets): the owner's Claude subscription token, from
  `claude setup-token`. Claude Review retries a pass the API refuses for credit or a limit on it,
  once; without it, such a stop fails the check (jbhirsh/ci#57).
- **The branch rule** (Settings, Rules) requires each check above by name. `Visual changes` is a
  commit status, not a check run: add it by that name, with its integration on any source (or
  GitHub Actions).
- **Pages:** Settings, Pages: Deploy from a branch, `job-reports`, `/ (root)`, for each job's
  report.
- **The shared Claude rules:** sessions read them from jbhirsh/ci; on your own computer, link
  them once as its `CONTRIBUTING.md` says ("The shared Claude rules").
- **Blame:** `git config blame.ignoreRevsFile .git-blame-ignore-revs`, so local blame skips the
  one-time reformat (GitHub's blame already does).

## Deployment

Vercel (`vercel.json`): the build served from `dist/`, SPA routes falling back to
`index.html`, and `/api/graphql` the one function: the API's bundle (`api/_bundle/`, which the
build writes), the native packages it leaves out, the schema and `rules-text/**` for the rules
assistant. The build applies the database's migrations once the app has built. `vercel dev`
serves the function from that bundle, so run `npm run build` before it; `npm run dev` doesn't
need it.
