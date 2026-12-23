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

The score pads written in code (7 Wonders, Ticket to Ride, Dominion, Dungeon Crawler Carl) run with no configuration. The collection (with the other score pads, its filters and random
picker, and the word checker on Bananagrams' rules page), the rules assistant, wishlist, suggestions, sign-in and monitoring need the
variables below, in
`.env.local` (gitignored; no secret belongs in tracked source).

| Variable | Where | Purpose |
| --- | --- | --- |
| `VITE_SENTRY_DSN` | client | Sentry browser DSN (`VITE_`-prefixed to reach the browser) |
| `SENTRY_DSN` | serverless | Sentry Node DSN |
| `ANTHROPIC_API_KEY` | serverless | the Claude API key for the rules assistant, Sensitive, in Production and Preview (its spend: One-time setup) |
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | build and serverless | the deployment's Turso database and its token, set in Vercel per environment |
| `BLOB_READ_WRITE_TOKEN` | serverless; the scripts; checked at build | the Blob store's token, set in Vercel for production and preview (`scripts/check-blob-env.ts` fails a build whose token is missing or misshapen): the API reads only the store's id from it, to name the files' public address |
| `ANTHROPIC_FIND_API_KEY` | serverless, Production only | the key the Fill in button's rulebook Find, Approve and Suggest more run on (One-time setup): its own key (`boardgames-find`) in the boardgames workspace, apart from the chat's `ANTHROPIC_API_KEY`; without it, or in a preview, the box says the run is only on the live site |
| `TURSO_URL`, `TURSO_TOKEN` | local scripts (`.env.local`) | the database `index-files` and `box-art` write or read, whichever environment you name |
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
| `ANTHROPIC_API_KEY=... TURSO_DATABASE_URL=... TURSO_READ_TOKEN=... npm run eval` | the rules assistant against `eval/golden-set.json`, each entry once (real Claude calls, on the Claude plan first through Claude Code, signed in first: Sonnet answers, Sonnet judges), with the eval's own key behind it, reading the rules text from the preview database and first checking the golden set's quotes are in it; CI runs it in `eval.yml`'s required job, on the plan by the `CLAUDE_CODE_OAUTH_TOKEN` secret, and past its limit on the API by workload identity instead of a key |
| `ANTHROPIC_API_KEY=... TURSO_DATABASE_URL=... TURSO_READ_TOKEN=... npm run eval:write-up` | the write-up drafts (`api/_lib/writeUp.ts`) for ten collection games, each judged by Sonnet for grounding, house style and being a summary rather than the rules, against the collection's own write-up; fails when fewer than 8 of the 10 are free of claims their sources don't support, or on any error, and reports the drafts' latency (on the Claude plan first through Claude Code, signed in first; about a dollar or two a run on the API). CI runs it in `eval.yml`'s required job when that code changes, on the plan by the `CLAUDE_CODE_OAUTH_TOKEN` secret, and past its limit on the API by workload identity |
| `ANTHROPIC_API_KEY=... TURSO_DATABASE_URL=... TURSO_READ_TOKEN=... npm run eval:tools` | the tools Claude suggests (`api/_lib/toolIdeas.ts`) for ten collection games (three with a score pad the site already has), each judged by Sonnet for being useful to that game, buildable by the site and not already there; fails when fewer than 80% of its items (each tool suggested, and each game that got none) are sound, or on any error, and reports the latency (on the Claude plan first through Claude Code, signed in first; about a dollar or two a run on the API). CI runs it in `eval.yml`'s required job when that code changes, on the plan by the `CLAUDE_CODE_OAUTH_TOKEN` secret, and past its limit on the API by workload identity |
| `npm run eval:cards` | the generated cards (`api/_lib/cardDraft.ts`): Scoring Rules and Score Calculator for a few made-up games (`eval/cards/rulebooks.ts`), and one game's Setup with a sentence cut by a page break; fails unless every game comes out as its rulebook says (on the Claude plan through Claude Code: sign Claude Code in first; API credits only once the plan is at its usage limit). CI runs it in `eval.yml`'s required job when that code changes, with the `CLAUDE_CODE_OAUTH_TOKEN` secret |
| `npm run bench:cold` | the API's cold start, run under Node 24 as CI does (`npx -y node@24 scripts/bench-cold.ts` when yours differs): `vercel build` offline, then jbhirsh/ci's `probe/node` from a clone of it beside this one, `../ci` (`CI_TOOLING_DIR` names another; `git clone https://github.com/jbhirsh/ci ../ci` once, `git -C ../ci pull` to follow main): the cold phases' medians and the slowest imports. It refuses a `.vercel/` holding a real project link or an `.env.*` file; `bench.yml` runs it in CI |
| `npm run pr-gif -- <scenario.ts>` | a scenario's before/after GIFs, into `pr-gif/`, to try one before pushing it: `pr-gif.yml` (`PR / Record and Attach GIFs`) records each scenario a PR changes in Actions, and `pr-gif-attach.yml` attaches them to the PR (by hand, `pr-gif-manual.yml` records any scenario) |

The git hooks run lint, Prettier, the layering rules and the type-check on commit, and the
tests a push can affect plus the build on push; both do nothing when `$CI` is set.

## Required checks

| Check (workflow) | What it runs |
| --- | --- |
| Lint, Test, Build and Audit (`ci.yml`, job `ci`) | commit messages, pins, lint, Prettier, layering, type-check, GraphQL codegen and database migrations drift, type coverage, unit tests with coverage (the axe suite included), unmeasured source files, build, `npm audit --omit=dev` (critical only) |
| Claude Review (`claude-review.yml`) | jbhirsh/ci's AI review, skipped (and passing) on a draft until the `claude-review` label is added, then on every push of a ready PR; this repo's guide is `.github/claude-review.md` |
| StrykerJS (`mutation.yml`) | mutation testing of the lines a PR changed; the monthly full sweep (`mutation-sweep.yml`) isn't a PR check |
| E2E Tests (Playwright) (`e2e.yml`) | the e2e suite in WebKit, on a desktop and an iPhone |
| Visual Shots (Playwright) (`visual-shots.yml`) | the screenshots visual review compares, of every page on a desktop and an iPhone in both themes; a commit status, set by a run that E2E's first job starts, so the six machines that take them show no rows on the PR. It also fails on a layout lint finding on a screen `e2e/visual.spec.ts` shoots, a desktop's held to early wraps only (`e2e/layout-check.ts`) |
| Answer-Quality Eval (`eval.yml`) | the rules assistant against the golden set, the write-up drafts against ten games' sources (at least 8 of 10 grounded), the tool suggestions for ten games (at least 80% of the tools sound) and the generated cards for a few made-up games (every one right), each when its own code changes |
| `Description Check` (`pr-description.yml`, the row `PR / Description Check`) | the PR's description held to the shared shape (jbhirsh/ci's `pr-template`) |
| `Visual changes` (`pr-screens.yml`'s `PR / Screens Check` and `visual-review.yml`) | visual review: this PR's screenshots against main's, with the before/after table in its description; a commit status from GitHub Actions, not a check run |
| `Gitleaks` and `Semgrep` (`code-security.yml`, the rows `Code Security / Gitleaks` and `Code Security / Semgrep`), Vercel, API smoke test | secrets, static analysis (Semgrep's free CLI, no account), the deploy, and its live API (`smoke.yml`) |

E2E and Visual Shots skip, and so pass, on a PR whose every changed file is one no browser loads
(the API, migrations, scripts, unit tests, documents: jbhirsh/ci's `ui-scope/scope.ts` lists them,
for every app); any other file, a push to main or a run by hand runs them. Visual review then reads
the PR as "No screens taken".

The CI tooling is shared with fog-and-frontier and sift from
[jbhirsh/ci](https://github.com/jbhirsh/ci); this repo's settings for each tool are its key in
`.github/ci.json`.

## One-time setup

- **The rules chat's Claude key and spend:** `ANTHROPIC_API_KEY` in Vercel (Sensitive, Production
  and Preview) is the chat's key, under the spend cap set for the site in the Claude Console. The
  app caps its own spend under that, failing closed: $15 a month on production (a constant in
  `api/_lib/spend.ts`), no more than a quarter of it in one UTC day, and $1 a month on previews. Read
  the spend in the Claude Console's Usage and Cost pages, filtered by the key; each answer's tokens
  are also on its `gen_ai` span in Sentry. The owner's write-up drafts (Draft now) use the same key,
  with no cap of the app's (the owner's decision): only the Console's spend cap limits them.
- **The evals' Claude API sign-in** (past the plan's limit, below) needs no secret: `eval.yml` trades the job's GitHub OIDC token,
  once for each eval it grades, for a short-lived Claude token through the Claude Console's
  workload identity rule `boardgames-eval` (issuer `github-actions`, this repository, the
  `pull_request` and `workflow_dispatch` events), which bills a workspace with a spend cap of its
  own, so a run of evals can't spend the chat's. The rule's IDs are in `eval.yml`. The evals run on the
  Claude plan first, through Claude Code (`eval/plan.ts`), by the `CLAUDE_CODE_OAUTH_TOKEN` secret
  (`claude setup-token`), and on the API only once the plan is at its usage limit. A run on the plan
  doesn't show that the API accepts a request as built (strict tools, `max_tokens`, refusal fallbacks),
  and the latency a run prints is Claude Code's, not the site's.
- **The Fill in button's key** (#503): the Fill in run (Find, Approve, Suggest more) runs on the site's
  own function, not a workflow, signing in with `ANTHROPIC_FIND_API_KEY` in Vercel, Production only. Create
  it in the Claude Console as its own key (`boardgames-find`) in the boardgames workspace, so its spend
  shows apart from the chat's; the workspace's cap is shared with the chat. Fill in writes production's
  database and the Blob store with the function's own settings, and needs no GitHub token (the tools job
  reads this repository's public issues, unsigned, so it doesn't suggest a tool already filed). A scanned
  rulebook is read on Approve by the function itself (`api/_lib/ocrPdf.ts`: tesseract.js, up to three
  workers, about 4 s a page for each; its language data downloads to the temp folder on first use), and
  refused past 40 pages for each worker, so a longer one is indexed with `npm run rules-text-layer` and
  `upload-files`, as before. `vercel.json` gives the function 300 s.
- **Actions secrets for the files:** `BLOB_READ_WRITE_TOKEN` (the store's token, from Vercel's
  Storage tab), `TURSO_PREVIEW_URL` and `TURSO_PREVIEW_TOKEN`, `TURSO_PRODUCTION_URL` and
  `TURSO_PRODUCTION_TOKEN` (write tokens, used only by Index files, which hands the script only
  the chosen environment's pair, as `TURSO_URL` and `TURSO_TOKEN`), and `TURSO_DATABASE_URL` with
  `TURSO_READ_TOKEN` for the eval (the preview database's address and a read-only token:
  `turso db tokens create <preview-db> --read-only`). Index files for `production` runs from `main` only.
  A preview run falls back to `PREVIEW_TURSO_DATABASE_URL` and `PREVIEW_TURSO_AUTH_TOKEN` when the
  `TURSO_PREVIEW_*` pair is missing, so the preview pair isn't needed if that token can write.
- **Previews skip pushes that can't change the site** (Vercel's free plan allows 100
  deployments a day, production's included): `vercel.json`'s `ignoreCommand`
  (`scripts/vercel-ignore.ts`) skips a preview when only tests, CI files, docs or evals changed
  since the branch's last deployment (a first push: since its PR's base, or main), and builds
  whenever it can't tell. Nothing to set up. A skipped push has no preview, so no performance
  probe; `smoke-skipped.yml` reports the required `API smoke test` as passed on it, reading
  Vercel's "Canceled by Ignored Build Step" status (it runs from `main`, so a change to it takes
  effect once merged). A change to a smoke workflow is never skipped.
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
- **The CI app** (a GitHub App on the owner's account, installed here, with Actions, Pull
  requests and Issues read and write): the variable `CI_APP_CLIENT_ID`, and the secret
  `CI_APP_PRIVATE_KEY` in both the Actions and the Dependabot secrets. It writes the PR's
  description, and starts the screenshot run.
- **Claude Review, the autofix workflows and the weekly Semgrep autofix** sign in by workload
  identity federation: they pass the IDs of a rule in the Anthropic Console (Workload identity).
  The IDs aren't secret. Review and autofix run on the Agent SDK (`"engine": "sdk"` in
  `.github/ci.json`), which the Max plan's API credit pays for (jbhirsh/ci#68); the Semgrep
  autofix still runs claude-code-action, which it doesn't.
- **`CLAUDE_CODE_OAUTH_TOKEN`**, as an Actions secret and as a Dependabot secret (Dependabot's
  PRs see only Dependabot secrets): the owner's Claude subscription token, from
  `claude setup-token`. The evals run on it first (`eval.yml`). Claude Review retries a pass the API refuses for credit or a limit on it,
  once; without it, such a stop fails the check (jbhirsh/ci#57).
- **The branch rule** (Settings, Rules) requires each check above by name. `Visual changes` is a
  commit status, not a check run: add it by that name, with its integration on any source (or
  GitHub Actions).
- **Pages:** Settings, Pages: Deploy from a branch, `job-reports`, `/ (root)`, for each job's
  report. `job-reports.yml` publishes them when CI, E2E or the smoke test finishes, so a PR's
  checks list shows no row for it.
- **The shared Claude rules:** sessions read them from jbhirsh/ci; on your own computer, link
  them once as its `CONTRIBUTING.md` says ("The shared Claude rules").
- **Sentry monitors and alerts** (#568; they live in Sentry, not the repo, and Vercel's Hobby plan has
  none of its own):
  - Uptime monitor on `https://board-games-silk.vercel.app/api/auth/ok` (the function and the
    database), every minute, production only.
  - A metric monitor on production's 5xx rate (an alert when the share of failed API requests passes
    a stated threshold).
  - A cron monitor with the slug `bgg-refresh` (every build of `main` checks in, `scripts/bgg-refresh.ts`):
    a margin of a week, an issue after 3 failed check-ins in a row.
  - An alert on the log line `rate limit refused` (count by `limiter`) and on a day's chat spend passing
    a share of its daily cap.
  - Browser failures, the service worker's and React's recoverable errors arrive as issues in the
    `game_room` project (tags `kind`, `operation`, `status`).
- **Blame:** `git config blame.ignoreRevsFile .git-blame-ignore-revs`, so local blame skips the
  one-time reformat (GitHub's blame already does).

## Deployment

Vercel (`vercel.json`): the build served from `dist/`, SPA routes falling back to
`index.html`, and `/api/graphql` the one function: the API's bundle (`api/_bundle/`, which the
build writes), the native packages it leaves out, and the schema. The build applies the
database's migrations once the app has built. `vercel dev` serves the function from that bundle,
so run `npm run build` before it; `npm run dev` doesn't need it.

## Files: rulebooks and box art

The rulebook PDFs and the box art are in a public Vercel Blob store (`board-games-files`), not in
the repository: `rules/<key>.pdf` (the same path for good), `site/rules/<key>.pdf` for a rulebook
the site found itself (its row's `in_site` is set), and `art/<game id>-<hash>.webp`. The
page links straight to them, at the address the games query gives (the store's public address
is derived from the id in `BLOB_READ_WRITE_TOKEN`, `api/_lib/blobFiles.ts`). The database holds
what the page and the rules assistant need: each rulebook's size and hash, each game's art path
and hash, and each rulebook's extracted text (`rulebook_text`, never in the games answer).

To add or change a file, see "Adding or replacing a rulebook or box art" below.

`index files` (`npm run index-files -- preview production`, started by hand; naming both reads each
file once for both) lists the store and reads only what the database doesn't already record (a
rulebook whose size is the recorded one, and a picture at the path its game records, are left
alone, so a run with nothing new downloads nothing), up to 250 MB of reads a run. Every read from
the store counts against the free plan's 10 GB of transfer a month (it was paused on Dec 19 after
runs that read every file); `--game <id>` reads that game's rulebooks and is how to index in
smaller steps. It checks every file (a rulebook with no PDF or a PDF under `rules/` with no rulebook, a picture no
game owns, and the text quality: pages
marked in order, real words, no OCR noise, no two books sharing most of their text), and only then
writes each rulebook's size, hash and text and each game's art. A run that finds a problem writes
nothing and says what. A PDF under `site/rules/` that no rulebook in that database names is
refused in `production`, whose database every site run writes; in `preview` it is production's
(the store is shared, and a game moved on the site is in production's database alone), so the
run lists it and leaves it alone. `npm run index-files -- production --game
<id>` indexes one game's rulebooks only, checking their text against every other rulebook's stored
text. It is safe to run again, and is how a changed file is picked up. `npm run
rules-text -- <pdf folder> <text folder>` shows a PDF's text before it is uploaded, and
`npm run rules-text-layer -- <folder>` gives a scan an OCR text layer (download the PDF from
Blob, run it, upload with `--replace`: see the warning below).

The eval grades the text in the **preview** database: run it by hand after indexing new text there.

### Adding or replacing a rulebook or box art

Put a folder of files together: PDFs named `<key>.pdf` (the rulebook's key: its game's id, or
`<game>.<part>` for a further one; its row must already be in the database), and pictures named
`<game id>.webp`. Then, from your own computer, with these in `.env.local` (gitignored; the
scripts read it):

```sh
BLOB_READ_WRITE_TOKEN=vercel_blob_rw_...   # the store's token (Vercel, Storage)
TURSO_URL=libsql://...                      # the database to record in, preview or production
TURSO_TOKEN=...                             # its write token
```

```sh
npm run upload-files -- --rules ./rules --art ./art --db production  # to Blob; compares with the database's hashes, never downloads; stops, writing nothing, if a rulebook differs
npm run index-files -- preview                          # records sizes, hashes, text, art; checks the database records "preview"
```

`npm run box-art -- preview
<game id>` cuts a cover from BoardGameGeek into `./box-art` to upload. Run `index files` again
for each environment after any upload; it is safe to run again, and a run that finds a problem
writes nothing.

- A game the owner **moves off the wishlist** needs none of this: the move fetches
  BoardGameGeek's full-size picture, cuts it as `npm run box-art` does, stores it and records it.
  A move whose picture can't be fetched or stored is refused, and the game stays where it was.
  The store is shared, so a move on a preview writes a picture production's database doesn't
  know (and the other way round): that environment's `index files` then refuses it as no
  game's, or takes it as the game's newer art. Move games on production only.
- A game the owner **removes** is deleted with its files: its pictures and its rulebooks' PDFs go
  from the store once its rows are gone, on production only, as the previews' databases name the
  same imported files. A removal on a preview leaves them, and that preview's `index files` then
  refuses them as no game's or no rulebook's (production's database still names them): remove
  games on production only. The other way round, a preview's database still names a game removed
  on production, whose files are gone, so its `index files` refuses that game until it is removed
  there too. A delete that fails on production is reported to Sentry, naming the
  files; delete those by hand in Vercel's dashboard (Storage, the `board-games-files` store), as
  `index files`' refusal says.
- A **new** rulebook or picture changes nothing the site shows until `index files` records it.
  Do the upload first, then index `preview` and look, then `production`.
- **`--replace` is live at once.** The store is shared by production, previews and every
  environment, and a rulebook's path is stable, so a replaced PDF is what production serves as
  soon as it is uploaded, with its old size and hash in the games answer until `index files` runs
  for production (and preview). The script prints that warning; run `index files` for production
  straight away, and only replace a file you mean to change. A new picture is a new path and
  never has this problem.
- The first upload, before this PR merges, is these same commands run on a checkout of `main`'s
  `public/rules` and `public/images` (`--rules public/rules --art public/images`; the art folder's
  `wishlist/` folder is taken too), indexing `preview` first. Once the PR merges those folders
  are gone from `main` (they stay in git history).
