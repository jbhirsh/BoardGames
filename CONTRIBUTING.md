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

`npm run dev` answers `/api` itself, from a local database. The first request fills it with the
tests' sample games (`test-fixtures/`), and your edits stay in it. Delete
`node_modules/.cache/dev-data.db` to start over. Box art and rulebooks don't load, as they are in
Blob. The dev server never opens Turso, whatever `.env.local` holds.

The score pads written in code run with no configuration. Those are:

- 7 Wonders and 7 Wonders Duel
- Ticket to Ride, Dominion and Dungeon Crawler Carl
- Azul, Arkham Horror and Taco vs Burrito
- the three Catan pads

The rest needs `vercel dev` (after `npm run build`) or a deployment,
with the variables below. Keep them in `.env.local` (gitignored; no secret belongs in tracked
source):

- the collection, with the other score pads, its filters and random picker, and the word checker on
  Bananagrams' rules page;
- the rules assistant, wishlist and suggestions;
- sign-in and monitoring.

- `VITE_SENTRY_DSN` (client): Sentry browser DSN (`VITE_`-prefixed to reach the browser).
- `SENTRY_DSN` (serverless): Sentry Node DSN.
- `ANTHROPIC_API_KEY` (serverless): the Claude API key for the rules assistant, Sensitive, in
  Production and Preview (its spend: One-time setup).
- `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` (build and serverless): the deployment's Turso database
  and its token, set in Vercel per environment.
- `BLOB_READ_WRITE_TOKEN` (serverless; the scripts; checked at build): the Blob store's token, set
  in Vercel for production and preview. `scripts/check-blob-env.ts` fails a build whose token is
  missing or misshapen. The API reads only the store's id from it, to name the files' public
  address.
- `ANTHROPIC_FIND_API_KEY` (serverless, Production only): the key the Fill in button's rulebook
  Find, Approve and Suggest more run on (One-time setup). It is its own key (`boardgames-find`) in
  the boardgames workspace, apart from the chat's `ANTHROPIC_API_KEY`. Without it, or in a preview,
  the box says the run is only on the live site.
- `TURSO_URL`, `TURSO_TOKEN` (local scripts, `.env.local`): the database `index-files` and
  `box-art` write or read, whichever environment you name.
- `DEV_DB_PATH` (local, optional): a SQLite file used in place of Turso for development.
  `npm run dev` has its own if unset.
- `SENTRY_AUTH_TOKEN` (build, optional): Sentry source-map upload during `vite build`.
- `BETTER_AUTH_SECRET` (serverless; checked at build): signs the session cookie; production's and
  preview's each their own.
- `GOOGLE_CLIENT_ID` (serverless; checked at build): the Google OAuth client (Web application).
- `GOOGLE_CLIENT_SECRET` (serverless, production only; checked at build): its secret. Only
  production exchanges a code, for itself and for previews. A preview build that has it fails.
- `OAUTH_PROXY_SECRET` (serverless; checked at build): the same value in production and every
  preview: previews sign in through production.
- `RESEND_API_KEY` (serverless): Resend key for the suggestion emails; suggestions are refused until
  set.
- `SUGGESTIONS_TO` (serverless; production's checked at build): address that gets approve and deny emails.
  It is also the Google account that signs in as the owner.
- `SUGGESTIONS_FROM` (serverless, optional): sender; defaults to
  `The Game Room <onboarding@resend.dev>`.
- `APP_URL` (serverless, optional): origin for the emailed links; defaults to the production URL.
- `BGG_API_TOKEN` (serverless): BoardGameGeek token. Without it suggestions still go through, with
  no details or art, and the owner is told why.

## Commands

- `npm run dev` / `npm run preview`: the dev server / the production build, served locally.
- `npm run build`: type-check, then build the app to `dist/` and the API to `api/_bundle/`.
- `npm run typecheck` / `npm run typecov`: TypeScript 7 over every project / type coverage at 100%.
- `npm run lint` / `npm run lint:fix`: ESLint (accessibility and Tailwind rules included) / its
  fixes.
- `npm run format`: Prettier.
- `npm run depcruise`: the import layering rules (`.dependency-cruiser.cjs`).
- `npm run codegen`: typed GraphQL documents into `src/gql/`.
- `npm run db:generate` / `npm run db:migrate`: a migration in `drizzle/` / apply them to the
  development database.
- `npx vitest run`: unit tests (`--coverage` for the per-file 80% gate).
- `npm run test:e2e`: build, serve on port 4174 and run the Playwright suite
  (`npx playwright test --project=phone` for one project).
- `npm run test:mutation`: StrykerJS over the whole scope; `npx stryker run --mutate <file>` while
  iterating, report in `reports/mutation/`.
- `ANTHROPIC_API_KEY=... TURSO_DATABASE_URL=... TURSO_READ_TOKEN=... npm run eval`: the rules
  assistant against `eval/golden-set.json`, each entry once. These are real Claude calls: Sonnet
  answers, Sonnet judges. It reads the rules text from the preview database, and first checks the
  golden set's quotes are in it.
- `ANTHROPIC_API_KEY=... TURSO_DATABASE_URL=... TURSO_READ_TOKEN=... npm run eval:write-up`: the
  write-up drafts (`api/_lib/writeUp.ts`) for five collection games. Sonnet judges each against the
  collection's own write-up, for grounding, house style and being a summary rather than the rules.
  It fails on any error. It also fails unless 4 of the 5 pass each check. Those are:
  no unsupported claim; a short line; no player count, time or award; nothing repeated. It
  reports the drafts' latency.
- `ANTHROPIC_API_KEY=... TURSO_DATABASE_URL=... TURSO_READ_TOKEN=... npm run eval:tools`: the tools
  Claude suggests (`api/_lib/toolIdeas.ts`) for four collection games, one with a score pad the site
  already has. Sonnet judges each for being useful to that game, buildable by the site and not
  already there. It fails on any error, or when fewer than 80% of its items are sound. An item is
  each tool suggested, and each game that got none. It reports the latency.
- `npm run eval:cards`: the generated cards (`api/_lib/cardDraft.ts`). It drafts Scoring Rules and a
  Score Calculator for a few made-up games (`eval/cards/rulebooks.ts`). It drafts Setup for one
  game, with a sentence cut by a page break. It fails unless every game comes out as its rulebook
  says.
- `npm run bench:cold`: the API's cold start: the cold phases' medians and the slowest imports. Run
  it under Node 24 as CI does (`npx -y node@24 scripts/bench-cold.ts` when yours differs). It runs
  `vercel build` offline, then jbhirsh/ci's `probe/node` from a clone of it beside this one,
  `../ci`. `CI_TOOLING_DIR` names another clone. Make the clone once with
  `git clone https://github.com/jbhirsh/ci ../ci`, and follow main with `git -C ../ci pull`. It
  refuses a `.vercel/` holding a real project link or an `.env.*` file; `bench.yml` runs it in CI.
- `npm run pr-gif -- <scenario.ts>`: a scenario's before/after GIFs, into `pr-gif/`, to try one
  before pushing it. In Actions, `pr-gif.yml` (`PR GIFs / Record and Attach GIFs`) records each scenario
  a PR changes, and `pr-gif-attach.yml` attaches them to the PR. By hand, `pr-gif-manual.yml`
  records any scenario.

The evals run on the Claude plan first, through Claude Code, so sign that in before a run. Once the
plan is at its usage limit, they use the API and the key you gave. There, a run of the write-up or
tools eval costs under a dollar. In CI, `eval.yml`'s required job runs each eval when its own
code changes. It signs in with the `CLAUDE_CODE_OAUTH_TOKEN` secret, then by workload identity past
the limit.

The git hooks:

- on commit: lint, Prettier, the layering rules and the type-check;
- on push: the tests a push can affect, type coverage and the build.

Both do nothing when `$CI` is set. Where the Claude rules link to a jbhirsh/ci clone, a check
isn't repeated on content it already passed on. That covers the type-check, layering rules and
tests.

## Required checks

- Lint, Test, Build and Audit (`ci.yml`, job `ci`): commit messages,
  pins, writing and fixed waits. Lint, Prettier, layering, type-check and type coverage. Also drift in
  the GraphQL codegen and database migrations.
  Then unit tests with coverage (the axe suite included), unmeasured source files, build and
  `npm audit --omit=dev` (critical only). jbhirsh/ci's `test-limits/` fails a test over 500 ms.
- Claude Review (`claude-review.yml`): jbhirsh/ci's AI review. It is skipped (and passes) on a draft
  at first. It reviews the draft once the other checks pass (`review-when-green.yml`), or with the
  `claude-review` label. It then runs on every push of a ready PR. This repo's guide is
  `.github/claude-review.md`.
- StrykerJS (`mutation.yml`): mutation testing of the lines a PR changed; the weekly full sweep
  (`mutation-sweep.yml`) isn't a PR check.
- E2E Tests (Playwright) (`e2e.yml`): the e2e suite in WebKit, on a desktop and an iPhone.
- `PR / Visual changes`: the screenshots and visual review, on one row. It is a commit status,
  not a check run.
  - `visual-shots.yml` takes the screenshots, in a run that E2E's first job starts. They cover every
    page on a desktop and an iPhone, in both themes. So the eight jobs that search the app and take
    them show no rows on the PR. While they run, the row counts each part's progress. The run also
    fails on a layout lint finding on a screen `e2e/visual.spec.ts` or
    `e2e/coverage/coverage.spec.ts` shoots. A desktop screen is held to every rule, but to none of
    the harder conditions (`e2e/layout-check.ts`).
  - `visual-review.yml` then compares this PR's screenshots with main's, with the before/after table
    in its description. It runs after `visual-shots.yml`, `pr-description.yml` and the GIF run.
  - When no changed file can change a screenshot, the row passes at once, as "No screens taken".
  - A push that changes no screen keeps the PR's earlier screenshots. A run still taking them
    finishes (jbhirsh/ci's `visual-shots/earlier.ts`).
- Answer-Quality Eval (`eval.yml`): four evals, each when its own code changes.
  - A PR that changes none of them starts no job: E2E's first job reports the check as passed.
  - A fork's PR gets no report. Read its whole diff first, as the next step runs its code with the
    repo's secrets. Then push its head to a branch here and run `eval.yml` there by hand.
  - One is the rules assistant against the golden set. One is the write-up drafts against five games'
    sources (at least 4 of 5 must pass each check). One is the tool suggestions for four games (at
    least 80% of the tools sound). One is the generated cards for a few made-up games (every one
    right).
- `Description Check` (`pr-description.yml`, the row `PR description / Description Check`): the PR's description
  held to the shared shape (jbhirsh/ci's `pr-template`).
- `Gitleaks` and `Semgrep` (`code-security.yml`, the rows `Code Security / Gitleaks` and
  `Code Security / Semgrep`), Vercel, API smoke test.
  They check secrets and static analysis (Semgrep's free CLI, no account). Then the deploy and its
  live API, with one rulebook file's headers (`smoke.yml`).

E2E and Visual Shots skip, and so pass, on a PR whose every changed file is one no browser loads.
Those are the API, migrations, scripts, unit tests and documents. jbhirsh/ci's `ui-scope/scope.ts`
lists them, for every app. Any other file, a push to main or a run by hand runs them. Visual review
then reads the skipped PR as "No screens taken".

The CI tooling is shared with fog-and-frontier and sift from
[jbhirsh/ci](https://github.com/jbhirsh/ci). This repo's settings for each tool are its key in
`.github/ci.json`.

## One-time setup

- **The rules chat's Claude key and spend:** `ANTHROPIC_API_KEY` in Vercel (Sensitive, Production
  and Preview) is the chat's key. It sits under the spend cap set for the site in the Claude
  Console. The app caps its own spend under that, failing closed:
  - $15 a month on production (a constant in `api/_lib/spend.ts`);
  - no more than a quarter of that in one UTC day;
  - $1 a month on previews.

  Read the spend in the Claude Console's Usage and Cost pages, filtered by the key. Each answer's
  tokens are also on its `gen_ai` span in Sentry. The owner's write-up drafts (Draft now) use the
  same key, with no cap of the app's, by the owner's decision. Only the Console's spend cap limits
  them.
- **The evals' Claude API sign-in**, past the plan's limit, needs no secret. For each eval it
  grades, `eval.yml` trades the job's GitHub OIDC token once for a short-lived Claude token. It does
  so through the Claude Console's workload identity rule `boardgames-eval`. The rule names the
  issuer `github-actions`, this repository, and the `pull_request` and `workflow_dispatch` events.
  It bills a workspace with a spend cap of its own, so a run of evals can't spend the chat's. The
  rule's IDs are in `eval.yml`.
- **The evals run on the Claude plan first**, through Claude Code (`eval/plan.ts`). They sign in
  with the `CLAUDE_CODE_OAUTH_TOKEN` secret, and use the API only once the plan is at its usage
  limit. A run on the plan doesn't show that the API accepts a request as built (strict tools,
  `max_tokens`, refusal fallbacks). The latency it prints is Claude Code's, not the site's.
- **The Fill in button's key** (#503). The Fill in run (Find, Approve, Suggest more) runs on the
  site's own function, not a workflow. It signs in with `ANTHROPIC_FIND_API_KEY` in Vercel,
  Production only.
  - Create it in the Claude Console as its own key (`boardgames-find`) in the boardgames workspace.
    Its spend then shows apart from the chat's. The workspace's cap is shared with the chat.
  - Fill in writes production's database and the Blob store with the function's own settings, and
    needs no GitHub token. The tools job reads this repository's public issues, unsigned, so it
    doesn't suggest a tool already filed.
  - The function itself reads a scanned rulebook on Approve (`api/_lib/ocrPdf.ts`). It uses
    tesseract.js, with up to three workers, at about 4 s a page for each. Its language data
    downloads to the temp folder on first use.
  - A scan past 40 pages for each worker is refused. Index a longer one with
    `npm run rules-text-layer` and `upload-files`, as before.
  - `vercel.json` gives the function 300 s.
- **Actions secrets for the eval:** `TURSO_DATABASE_URL` and `TURSO_READ_TOKEN`, the preview
  database's address and a read-only token (`turso db tokens create <preview-db> --read-only`).
  Index files and uploads run on your own computer, not in Actions.
- **Previews skip pushes that can't change the site.** Vercel's free plan allows 100 deployments a
  day, production's included. There is nothing to set up.
  - `vercel.json`'s `ignoreCommand` (`scripts/vercel-ignore.ts`) skips a preview when nothing the
    site is built from changed since the branch's last deployment. That is tests and their helpers,
    GIF scenarios, CI files, docs and evals. On a first push, the comparison is with its PR's base,
    or main. It builds whenever it can't tell.
  - A skipped push has no preview, so no performance probe. `smoke-skipped.yml` reports the required
    `API smoke test` as passed on it, reading Vercel's "Canceled by Ignored Build Step" status. That
    workflow runs from `main`, so a change to it takes effect once merged.
  - A change to a smoke workflow is never skipped.
- **Actions secrets:** `VERCEL_AUTOMATION_BYPASS_SECRET` and `BOT_PR_TOKEN`. The first lets the
  smoke test through Vercel Authentication on previews.
- **`BOT_PR_TOKEN`** is a fine-grained token for this repository. It has Contents, Pull requests and
  Issues read and write and Actions read, and no Workflows permission. It is for:
  - visual review, which uploads its pictures with it, in the PR's description or a mockup's issue. GitHub attaches files only for a person's token;
  - Claude autofix, which pushes its fixes and runs `gh` with it, so its pushes start the PR's
    workflows. Actions read is for the failed runs' logs;
  - the README screenshot bot, which opens its PR with it. A PR the default Actions token opens
    starts no workflows, so its required checks would never report. Without `BOT_PR_TOKEN`, this bot
    uses the default token. That also needs Settings, Actions, General: "Allow GitHub Actions to
    create and approve pull requests";
  - PR GIFs, to attach GIFs, from `pr-gif-attach.yml` and from a run by hand. GitHub refuses the
    Actions token for attachments.
- **The CI app** is a GitHub App on the owner's account, installed here. It has Actions, Pull
  requests, Issues and Commit statuses read and write. It writes the PR's description, starts the
  screenshot run, and posts the screenshot row when the branch rule names it. It needs the variable `CI_APP_CLIENT_ID`, and the secret `CI_APP_PRIVATE_KEY` in both the Actions
  and the Dependabot secrets.
- **Claude Review, the autofix workflows and the weekly Semgrep autofix** run on the Agent SDK. They
  sign in to the API by workload identity federation. They pass the IDs of a rule in the Anthropic
  Console (Workload identity). The IDs aren't secret. Claude Review uses the API only as a backup,
  after the subscription token (next bullet).
- **`CLAUDE_CODE_OAUTH_TOKEN`** is the owner's Claude subscription token, from `claude setup-token`.
  Keep it as an Actions secret and as a Dependabot secret. Dependabot's PRs see only Dependabot
  secrets. The evals and each Claude Review pass sign in with it first. A pass stopped at its limit,
  or whose token is refused, runs once more on the API. Without it, every pass runs on the API alone
  (jbhirsh/ci#57).
- **The branch rule** (Settings, Rules) requires each check above by name. `PR / Visual changes` is
  a commit status, not a check run. Its source is the CI app, as the screenshot jobs run the PR's
  code with `statuses: write`. `Vercel`'s source is Vercel.
  GitHub's source menu doesn't list the CI app, so set it through the rulesets REST API, with the
  app's ID.
- **Pages:** Settings, Pages: Deploy from a branch, `job-reports`, `/ (root)`, for each job's
  report. `job-reports.yml` publishes them when CI, E2E, the smoke test, the screenshot run or the
  cold-start bench finishes. So a PR's checks
  list shows no row for it.
- **The shared Claude rules:** sessions read them from jbhirsh/ci. On your own computer, link them
  once as its `CONTRIBUTING.md` says ("The shared Claude rules").
- **Sentry monitors and alerts** (#568). They live in Sentry, not the repo, and Vercel's Hobby plan
  has none of its own:
  - An uptime monitor on `https://board-games-silk.vercel.app/api/auth/ok` (the function and the
    database), every minute, production only.
  - A metric monitor on production's 5xx rate. It alerts when the share of failed API requests
    passes a stated threshold.
  - A cron monitor with the slug `bgg-refresh`. Every build of `main` checks in
    (`scripts/bgg-refresh.ts`). It has a margin of a week, and opens an issue after 3 failed
    check-ins in a row.
  - An alert on the log line `rate limit refused` (count by `limiter`).
  - An alert on a day's chat spend passing a share of its daily cap.
  - Browser failures, the service worker's and React's recoverable errors arrive as issues in the
    `game_room` project (tags `kind`, `operation`, `status`).
- **Blame:** `git config blame.ignoreRevsFile .git-blame-ignore-revs`, so local blame skips the
  one-time reformat (GitHub's blame already does).

## Deployment

The site runs on Vercel (`vercel.json`). The build is served from `dist/`, with SPA routes falling
back to `index.html`. `/api/graphql` is the one function. It holds the API's bundle (`api/_bundle/`,
which the build writes), the native packages it leaves out, and the schema. The build applies the
database's migrations once the app has built.

`vercel dev` serves the function from that bundle, so run `npm run build` before it. `npm run dev`
doesn't need it.

## Files: rulebooks and box art

The rulebook PDFs and the box art are in a public Vercel Blob store (`board-games-files`), not in
the repository:

- `rules/<key>.pdf`, the same path for good;
- `site/rules/<key>.pdf` for a rulebook the site found itself (its row's `in_site` is set);
- `art/<game id>-<hash>.webp`.

The page links straight to them, at the address the games query gives. That is the store's public
address, derived from the id in `BLOB_READ_WRITE_TOKEN` (`api/_lib/blobFiles.ts`).

The database holds what the page and the rules assistant need:

- each rulebook's size and hash;
- each game's art path and hash;
- each rulebook's extracted text (`rulebook_text`, never in the games answer).

To add or change a file, see "Adding or replacing a rulebook or box art" below.

**`index files`** is `npm run index-files -- preview` or `-- production`, started by hand. Run it once
for each, with that database's `TURSO_URL` and `TURSO_TOKEN`. It is safe to run again, and is how a
changed file is picked up.

- It lists the store and reads only what the database doesn't already record. A run reads at most
  250 MB. It leaves alone a rulebook whose size is the recorded one, and a picture at the path its
  game records. So a run with nothing new downloads nothing.
- Every read from the store counts against the free plan's 10 GB of transfer a month. The store was
  paused on Dec 19 after runs that read every file. `--game <id>` reads that game's rulebooks, and
  is how to index in smaller steps.
- It checks every file, and refuses:
  - a rulebook with no PDF, or a PDF under `rules/` with no rulebook;
  - a picture no game owns;
  - text of poor quality. Good text has its pages marked in order, real words and no OCR noise;
  - two books sharing most of their text.
- Only then does it write each rulebook's size, hash and text and each game's art. A run that finds
  a problem writes nothing and says what.
- A run on `production` refuses a PDF under `site/rules/` that no rulebook in that database names.
  Every site run writes that database. In `preview` the run lists it and leaves it alone, as it is
  production's. The store is shared, and a game moved on the site is in production's database alone.
- `npm run index-files -- production --game <id>` indexes one game's rulebooks only. It checks their
  text against every other rulebook's stored text.

`npm run rules-text -- <pdf folder> <text folder>` shows a PDF's text before it is uploaded.
`npm run rules-text-layer -- <folder>` gives a scan an OCR text layer. Download the PDF from Blob,
run it, then upload with `--replace` (see the warning below).

The eval grades the text in the **preview** database: run it by hand after indexing new text there.

### Adding or replacing a score sheet picture

The pictures are in the database, not the store (`score_pictures`). Put the picture in
`test-fixtures/score-pictures.json`, then run `npm run score-pictures -- preview`, and the same with
`production`. Each run needs that database's `TURSO_URL` and `TURSO_TOKEN`. It adds what is missing
and names a picture that differs. `--replace` takes the file's. It takes only plain SVG shapes or a
WebP (`api/_lib/scorePicture.ts`), and refuses all of them if one is anything else.

Dominion's card pictures are in the same table:

- `kingdom/<card>` ("kingdom/Village") is the small one, a WebP of 192 by 135, three times the size
  shown.
- `kingdom-card/<card>` is the whole card the Kingdom picker shows, 600 by 936 and at most 80,000
  characters.

The games answer leaves both out, and `kingdomPictures` gives them once a page shows one. They are
based on the publisher's art, so they stay out of this public repository. Every place that shows them
shows the credit line (`src/components/CardPictures.tsx`). The owner's rows go in by a direct edit of
the database, preview first. Deleting them takes the pictures off the site.

So are the pictures of the pieces a game's rules name, as `rules/<set>/<piece>`
("rules/catan/robber"). They are the owner's icons, kept out of this repository too.
`rulePictures` gives a game's when its rules open. `src/data/rulePieces.ts` lists them with their
sizes, and `src/data/ruleWords.ts` says which words open each.

### Adding or replacing a rulebook or box art

Put a folder of files together:

- PDFs named `<key>.pdf`. The key is the rulebook's: its game's id, or `<game>.<part>` for a further
  one. Its row must already be in the database.
- Pictures named `<game id>.webp`.

Then work from your own computer, with these in `.env.local` (gitignored; the scripts read it):

```sh
BLOB_READ_WRITE_TOKEN=vercel_blob_rw_...   # the store's token (Vercel, Storage)
TURSO_URL=libsql://...                      # the database to record in, preview or production
TURSO_TOKEN=...                             # its write token
```

```sh
npm run upload-files -- --rules ./rules --art ./art --db production  # to Blob; compares with the database's hashes, never downloads; stops, writing nothing, if a rulebook differs
npm run index-files -- preview                          # records sizes, hashes, text, art; checks the database records "preview"
```

`npm run box-art -- preview <game id>` cuts a cover from BoardGameGeek into `./box-art` to upload.
Run `index files` again for each environment after any upload. It is safe to run again, and a run
that finds a problem writes nothing.

- A game the owner **moves off the wishlist** needs none of this. The move fetches BoardGameGeek's
  full-size picture, cuts it as `npm run box-art` does, stores it and records it. A move whose
  picture can't be fetched or stored is refused, and the game stays where it was.
  - Move games on production only. The store is shared. So a move on a preview writes a picture
    production's database doesn't know, and the other way round. That environment's `index files`
    then refuses it as no game's, or takes it as the game's newer art.
- A game the owner **removes** is deleted with its files. Its pictures and its rulebooks' PDFs go
  from the store once its rows are gone. That happens on production only, as the previews' databases
  name the same imported files.
  - Remove games on production only. A removal on a preview leaves the files, as production's
    database still names them. That preview's `index files` then refuses them as no game's or no
    rulebook's.
  - The other way round, a preview's database still names a game removed on production, whose files
    are gone. So its `index files` refuses that game until it is removed there too.
  - A delete that fails on production is reported to Sentry, naming the files. Delete those by hand
    in Vercel's dashboard (Storage, the `board-games-files` store), as `index files`' refusal says.
- A **new** rulebook or picture changes nothing the site shows until `index files` records it. Do
  the upload first, then index `preview` and look, then `production`.
- **`--replace` is live at once.** The store is shared by production, previews and every
  environment, and a rulebook's path is stable. So production serves a replaced PDF as soon as it is
  uploaded. The games answer keeps its old size and hash until `index files` runs for production
  (and preview).
  - The script prints that warning. Run `index files` for production straight away, and only replace
    a file you mean to change.
  - A new picture is a new path and never has this problem.
