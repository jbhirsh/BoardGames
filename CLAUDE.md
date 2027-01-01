# CLAUDE.md

**The Game Room**: a SPA for a personal board game collection. It is React 19 + TypeScript + Vite on
Vercel with one GraphQL function. The shared rules every repo here follows come from jbhirsh/ci
(`claude-rules/CLAUDE.md`). Setup, the required checks and one-time settings are in
`CONTRIBUTING.md`. Each module's header or JSDoc says what it does and why: read it before changing
the module.

## Commands that aren't obvious

- There is no `npm test`: use `npx vitest run` (add `--coverage` for the gate CI runs). CI uses Node
  24 (`.nvmrc`). When yours differs, run the tests under it
  (`npx -y node@24 node_modules/vitest/vitest.mjs run`), as some web APIs differ. A jsdom `Blob`
  test passed on 22 and failed on 24.
- Type-check with `npm run typecheck`, never bare `npx tsc` (below).
- Run `npm run codegen` after changing a GraphQL operation or the SDL. Run `npm run db:generate`
  after changing `api/_db/schema.ts`. Commit what each writes (`src/gql/`, `drizzle/`).
- `npm run test:e2e` runs in WebKit only. Install the one matching `@playwright/test` with
  `npx playwright install --with-deps webkit`. On Linux, `--with-deps` adds the system libraries
  WebKit needs. Claude's cloud sessions have only Chromium, which can't stand in.
- A plan's mockup is visual review's table on its issue, with no branch. Stage the throwaway change
  (`git add -N` for new files), then
  `gh workflow run visual-shots.yml --ref main -f mockup_patch="$(git diff --binary HEAD | base64 -w0)" -f mockup_issue=<n>`.
  Only `visual-review.mockupPaths` may change, never a lockfile, and the base64 holds at most 65,535
  characters.
- Rulebooks and box art are in Blob, not the repo: `npm run box-art`, `npm run upload-files`,
  `npm run index-files -- preview|production` (below, and `CONTRIBUTING.md`'s "Files").

## Where names don't tell

- `api/graphql.ts` is the one Vercel Function, a re-export of the API's bundle (`api/_bundle/`,
  vite.config.ts's `api` environment). The API is `api/_api.ts`: GraphQL Yoga over
  `api/_schema.graphql`. Its resolvers are in `api/_resolvers/`, each headed by its rules.
- `src/client/graphql.ts` is the browser's one way to the API. Its operations are in
  `src/client/operations/*.graphql`.
- The collection lives in the database (`games`, `sub_games`, `rulebooks`). It reaches the page only
  through the games query, which `GamesProvider` reads. The query is `Query.games`: its
  `collection`, with `bgg_info`'s difficulty, awards and summaries, and the wishlist.
- The word checker and the few score pads no card can draw stay code, by slug (`src/data/`).
- The score sheets' pictures are rows in `score_pictures`, sent with the games query. Code and cards
  name one, and a name with no row shows no picture. `test-fixtures/score-pictures.json` is what the
  tests draw from and what `npm run score-pictures` fills a database from. Other pictures are rows there
  too, each sent only by its own query:
  - Dominion's card pictures (`kingdom/…`, `kingdom-card/…`), by `kingdomPictures`;
  - the rules' pieces (`rules/…`), by `rulePictures`;
  - the campaign pickers' pictures (`campaign/<scene>/…`), by `campaignPictures`. The castle's
    visitors are `public/campaign/hogwarts.js`, with pictures under `campaign/cast/`. The dungeon is
    `public/campaign/dcc.js`, with pictures under `campaign/delve/`.

## Traps that cross files

- **A new outside host for pictures or requests goes in `vercel.json`'s content security policy.** The
  browser blocks it otherwise.

- **The collection was imported once, by hand** (a one-off script that was never on `main`). The old
  `data/seed.json` is now `test-fixtures/game-room.fixture.json`.
  - It is only the tests' fixture: unit tests, e2e, visual review, the GIFs, the evals' inputs. It
    is not production data, and editing it changes nothing on the site or in any database.
  - On the site the owner edits, moves and removes games (below).
  - A game's name, write-up, rulebooks and games inside it change by an edit to the live data. "Read
    and edit the live data directly", below, says how. Never use a migration for them.
  - `npm run dev` imports it into its own local database (`scripts/dev-data.ts`). No other
    development database has a collection.
- **Read and edit the live data directly; a migration is only for the database's shape** (#443). The
  generic rules are in jbhirsh/ci's shared `claude-rules/CLAUDE.md`, "Data (Turso)". They cover the
  `/v2/pipeline` request with no `Authorization` header, preview first, never reading `auth_*`, and
  the token's limits.
  - The exact hosts (a wildcard doesn't match):
    - production:
      `boardgames-production-vercel-icfg-fwnp4f4ps1mnl8jpl96tb57b.aws-us-east-1.turso.io`;
    - preview: `boardgames-preview-vercel-icfg-fwnp4f4ps1mnl8jpl96tb57b.aws-us-east-1.turso.io`.
  - This app's own traps: keep related columns in step (`players` text with its min and max, a
    sub-game's own). Never delete a game this way, as Remove (below) also removes its files.
- **The owner edits and moves games in one sheet** (`EditGameSheet`, #456; `editGame` and
  `moveGame`, `api/_resolvers/`).
  - Any game, on the wishlist, Coming Soon or in the collection, takes the pencil and bin
    (`removeGame`). Its Where switch moves it on, never back. That is wishlist to Coming Soon to the
    collection, or the wishlist straight to the collection.
  - Nobody picks a heading. The wishlist section and the collection group follow from players,
    minutes and keywords (`api/_lib/section.ts`).
  - Arrives is an ISO date in the `arriving` column (an older label still shows as written).
  - Any game can have a long description (Generate, `draftWriteUp`). Generate also writes a one-line
    `short` of 60 to 78 characters into the sheet's Short description field, unsaved until Save.
  - Any game can have a rulebook (Find, the fill-in run, then Approve).
  - Neither Generate nor Find runs unless the owner taps it. Both run on the site's own function
    (`api/_fillInServer.ts`, `fillInWork`), never a workflow.
  - A game moved from the wishlist has no score pad (its tool ideas are the collection's).
  - A game moved from the wishlist always has served box art. That is the one its row had in the
    store, or BoardGameGeek's full-size picture (never the `image` thumbnail). BoardGameGeek's is
    fetched and stored when the game moves, in the move's own UPDATE. It is cut as `npm run box-art`
    cuts an unpinned cover (`api/_lib/coverArt.ts`, sharp).
  - `scripts/index-files.ts` refuses a shelf game without art.
- **The fill-in run's server never opens a stranger's PDF before Approve** (#503).
  - Find fetches it through `api/_lib/safeFetch.ts` (https and port 443, no private addresses, a
    size cap). It stores it at `fill-in/<game>/<nonce>.pdf`, and the owner's browser draws the pages
    (`useRulebookPages`).
  - Approve then checks its hash and indexes it.
  - A new use of that PDF on the server needs its own decision.
- **Remove deletes a game** (`removeGame`, `api/_resolvers/removal.ts`). It deletes every row that
  is the game's own in one batch, then its files in Blob. The files go on production only, as the
  store is shared with the previews.
  - A new table keyed by a game's id goes into that removal too, as `write_up_drafts` does. So does
    a new kind of file named for a game. Both go under its conditional guard. Otherwise Remove
    leaves it behind, and `index files` refuses a file no row names.
  - Don't leave out a table that references `games`. Every Remove of a game with a row there would
    fail on the foreign key.
  - A table keyed by one of those rows goes too, before it (`play_players`, by `plays`).
- **Anyone reads the play log, and only the owner changes it** (#627, `api/_resolvers/plays.ts`).
  - History (`/plays`) and Play stats (`/stats`) show to everyone, players' names included, by the
    owner's decision. A visitor's `plays` answer has no chapter, house rules or save times
    (`publicPlays`). Both pages ask search engines to skip them.
  - Every other operation calls `requireAdmin`. These show only for her:
    - `/shelf`, and logging, editing and deleting a play;
    - Hogwarts Battle's campaign record, whose attempts are plays with a `chapter`. Its Rule Helper
      logs one and starts the campaign over at Game end;
    - a pop-up's line;
    - the switch and last played line of Pick for us.
  - None of it is in the games answer. That answer is the same for every caller, and the service
    worker keeps it.
  - Its names are her friends'. So they travel only as GraphQL variables (Sentry collects none), and
    no error message repeats one. On a page a name is text, never an `aria-label`, which Sentry's
    click trail would copy.
- **A game night poll's link is its capability** (#291, `/poll/<16 hex>`).
  - `vercel.json` sends it no referrer and asks search engines to skip it (`X-Robots-Tag`).
  - `vercel.json` also rewrites it to `poll.html`, a copy of `index.html`'s head that says "Game
    Room Poll" in a link preview. The preview reads the raw HTML. `pollHtml.test.ts` keeps the two
    in step.
  - `routes.ts` names its traces `/poll/:id`, and `utils/emailedLinks.ts` takes the id out of
    analytics, spans and logs.
  - The poll's tables (`polls`, `poll_ballots`, `poll_games`) name no `games` id, which is why
    Remove leaves them be. A poll holds its games as slugs, and the page drops one the collection no
    longer has.
  - Three things are the owner's decision. Nothing deletes a closed poll's rows (no sweep). The
    owner can remove nothing from a poll. Nothing in one is rate-limited or capped, the
    BoardGameGeek search included.
- **TypeScript 7 runs beside the TypeScript 6 API.** TS 7 (the native compiler) has no JavaScript
  API. typescript-eslint, type-coverage and dependency-cruiser load that API through
  `require('typescript')`. So `@typescript/native` aliases `typescript@7` and `typescript` aliases
  `@typescript/typescript6`. Which `tsc` wins can change on any `npm install`. Drop the aliases once
  all three support TS 7.
- **`patches/` holds a `patch-package` fix** (on `postinstall`). It marks as handled pdf.js's first
  request for a PDF, when that fails before the worker asks for its headers. One started during a
  navigation does. Delete the patch once upstream fixes it. A release it no longer fits fails to
  patch, which fails CI's install.
- **Owner mutations must be JSON.** CSRF protection is Better Auth's session cookie's SameSite=Lax,
  then the JSON media type (`api/_lib/json.ts`). A cross-site form can't send that type without a
  preflight.
  - Every POST to `/api/graphql` must be JSON, checked on the headers as they arrived
    (`api/_api.ts`).
  - Yoga's CSRF plugin refuses a GET without its header, only a query is served over GET, and CORS
    stays off.
  - `/api/auth/*` is Better Auth's (`api/_auth.ts`), ahead of that gate. It checks the Origin of
    every POST itself, and answers only the routes the app uses.
- **Previews sign in through production** (Better Auth's OAuth proxy). Only production holds
  `GOOGLE_CLIENT_SECRET`. `scripts/check-auth-env.ts` fails a deploy whose sign-in settings are
  missing or misplaced.
- **Emailed links never change state on a GET.** Mail scanners follow every URL. So approve and deny
  links open app pages that only read until their button sends the mutation.
- **The database's shape changes only through migrations** (its data changes by direct edit, above).
  Edit `api/_db/schema.ts`, then `npm run db:generate` and commit `drizzle/`.
  - Vercel's build applies them once the app has built (`vercel.json`'s `buildCommand`). It applies
    production's only from main's code, and preview's from every PR's preview. Those all share the
    preview database; `scripts/db-migrate.ts` says what that risks.
  - A migration has to work with the code already deployed. The exception is one whose PR says it
    accepts a minute or two of errors.
  - Each database records its environment, and a deploy refuses another's
    (`api/_db/environment.ts`). A deploy with no database configured fails.
- **The client's GraphQL documents are generated**, and go out as plain strings: no GraphQL library
  in the browser bundle.
- **Report errors through `src/client/sentry.ts`, never `@sentry/react`.** It queues what comes
  before the SDK loads, after the first paint. A static import of Sentry puts it back in every
  visit's bundle, and fails the build.
- **The chat's caps fail closed**, as it is the only paid API anyone can call. They are its count of
  questions a day and its spend in dollars (`api/_lib/spend.ts`, per month with a daily ceiling).
  Every other rate limiter fails open. The owner's write-up drafts (`api/_resolvers/writeUps.ts`)
  have no cap in the app, by the owner's decision. The Console's spend cap is theirs.
- **`api/_lib/rulesAssistant.ts` and `api/_lib/writeUp.ts` import our own modules only as types or
  by their `.ts` name.** The evals and scripts run them as TypeScript under Node, which doesn't map a
  `.js` import to its `.ts` file. So `writeUp.ts` takes the writing check (`writingCheck.ts`) by that
  name. It writes the section rules again, and a property test holds them to `collectionRules.ts`'s.
- **`eval.yml`'s one required job grades four evals**: the rules chat's, the write-up drafts', the
  tool suggestions' and the generated cards'. It grades each only when its own paths change, which
  its `eval-should-grade.mjs` step lists. A new input to any prompt goes on its list and on the
  workflow's `paths:`. Otherwise a change to it is never graded. Only a PR touching `paths:` starts the
  job. For any other, E2E's first job reports it passed (`.github/scripts/eval-skipped.mjs`).
- **The service worker is blocked in e2e** (`serviceWorkers: 'block'`), as requests it answers never
  reach `page.route`. Only `e2e/offline.spec.ts` lets it run. Its `goOffline` checks that
  `setOffline` cut the worker's own fetches too.
- **Tests that run git must not inherit the hooks' `GIT_*` variables**, or they act on this
  repository. Pre-push unsets them, and such a test strips them itself
  (`.github/scripts/eval-should-grade.integration.test.mjs`).
- **The function is a bundle the build command writes** (`npm run build`, `vite build --app`).
  Vercel then compiles `api/graphql.ts` against it and traces it. Vercel runs the build command
  before compiling functions, an order from its own code rather than its docs.
  - A package the bundle can't hold (a native addon) goes in `API_EXTERNALS` (vite.config.ts).
  - The build fails on:
    - an import left to Node, except a built-in or a package in `API_EXTERNALS`;
    - a free `__dirname` or `__filename` in the bundle's code;
    - a require there of a computed path, or of anything except a built-in or a package in
      `API_EXTERNALS`;
    - a package of `LAZY_PACKAGES` (the Anthropic SDK, Better Auth) in a chunk every start loads.
  - Each of `LAZY_PACKAGES` is reached only by an `import()`. So nothing a start loads may import
    one, or `api/_auth.ts`, statically.
  - `apiBundle.integration.test.ts` loads the bundle beside only `API_EXTERNALS` and checks its answers and
    spans.
- **The schema reaches the function only through `vercel.json`'s `includeFiles`.** It is read from
  the working directory, not beside the code, which runs from the bundle.
- **The files are in Vercel Blob, their text in the database** (#384).
  - Rulebooks are at `rules/<key>.pdf`, a stable path. The upload refuses to overwrite different
    bytes without `--replace`. One the site found itself (#391) is at `site/rules/<key>.pdf`, and
    its row's `in_site` is set. Box art is at `art/<id>-<hash>.webp`.
  - Run `npm run upload-files`, then Index files
    (`npm run index-files -- preview`, by hand). After the text-quality check, Index files records each
    rulebook's size, hash and text (`rulebook_text`). It also records each game's art path and hash.
  - The games answer carries addresses, sizes and hashes, never the text. The page and worker read
    the files from it.
  - A scan first gets `npm run rules-text-layer -- <folder>` (its OCR text layer).
  - The quality check's allowlists, in `scripts/rules-text-quality.ts`, stay short, with a reason
    for each.
  - The evals read the **preview** database (a read-only token), so re-run them by hand after
    indexing there.
  - Never put `BLOB_READ_WRITE_TOKEN` in client code or an answer. `api/_lib/blobFiles.ts` takes
    only the store's id from it. `scripts/check-blob-env.ts` fails a production or preview build
    whose token is missing or misshapen.
  - `upload-files --replace` changes what production serves at once: run Index files for production
    right after.
- **The service worker prunes only against an answer that carries hashes.** So an answer saved
  before the files moved, or before they were indexed, deletes nothing.
  - A PDF saved at `/rules/<key>.pdf` before the move still reads under its Blob address while its
    hash matches.
  - The worker answers for the store's host only for `rules/*.pdf`, `site/rules/*.pdf` and
    `art/*.webp`.
  - e2e serves stand-ins from `e2e/fixtures/` at the same paths on the preview's own origin
    (`e2e/fixtures/files.ts`).
- **`api` and `src` can't import each other, and `sw.ts` imports no module the app also imports.**
  The setup and score cards' limits and stored shapes are written once, in `shared/`, which both
  import (#780). `shared/` imports neither, and `api/` names its files with `.ts`. Other values both
  sides need are written twice, kept in step by tests. The API's answers reach `src` only through
  codegen reading `api/_schema.graphql`.
- **The games and cards queries (`Games`, `ApprovedCards`) are the only API requests the service
  worker answers.** In WebKit the e2e stubs can't reach the worker's fetch of them, so
  `offline.spec.ts` stubs both inside the worker.
- **Colours are tokens, never literals.** They are `--color-*` in `src/index.css`'s `@theme`,
  redefined for dark, and used as classes (`text-text2`, a tint by modifier: `bg-gold/12`).
  `e2e/theme.spec.ts` holds both themes to AA. Messages use `Notice`, not a one-off coloured box.
  Focus is handed over by `data-focus-target`, never a class (`src/client/focus.ts`).
- **Visual review compares each PR's screenshots with main's** (`visual-review.yml`, from
  jbhirsh/ci), not with committed images. A changed screen fails `Visual changes` until the owner
  ticks "Screens approved" in the PR's Checklist. A bot's PR has no box: it fails while auto-merge
  is on, and a person merges it.
- **Every field resolver is timed into `Server-Timing`** by `api/_resolvers/timed.ts`, wrapped round
  the schema `createSchema` builds in `api/_resolvers/index.ts`. A resolver added any other way (a
  second schema, a Yoga plugin) isn't timed.
- **Every outside call goes through `phase()` where `realDeps()` injects it** (`api/_api.ts`), so
  it's a span and a `Server-Timing` entry.
  - The services stay free of Sentry. **Nothing the build's scripts or the eval load may import it**
    (`connection.ts`, `rulesAssistant.ts`, `bggSite.ts`).
  - Database spans are added in `api/_db/client.ts`. Claude's are added by `instrumentClaude`, round
    the client `api/_api.ts` builds.
- **Don't mix a filter `dispatch` with `navigate()`** in one handler: the dispatch wins and the
  navigation's params are dropped.

## Conventions

- **Lint: the rules every repo holds are in `eslint.shared.config.js`**, synced from jbhirsh/ci, so
  change them there. `eslint.config.js` adds this app's own. No `eslint-disable`. A file holds at most
  600 code lines (1,000 for a test), and `!` is for tests only: use `shared/must.ts`.
- **Phone first.** Design a change for a phone (402px, the newest iPhone Pro) before widening it.
  Show a UI change at phone size in the PR first.
  - Touch targets are 44px. Put an invisible tap area around a smaller control rather than a bigger
    box (`tapTargetClass` in `sharedClasses.ts`).
  - Keep the main actions in reach of a thumb, and as much on a screen as reads well.
  - Unprefixed classes are the phone's, and wider screens add breakpoint variants (in
    `src/index.css`). `sm:` is from 769px, the phone-to-desktop switch, and they go up to `2xl:`
    from 1081px.
  - The `max-*` variants carried over from the old `max-width` blocks convert when next touched.
- **Every style is a Tailwind class** (v4), written on the element. The one other stylesheet is
  `public/campaign/scene.css`, for the campaign scenes copied from their design mock.
  - `src/index.css` holds the `@theme`, the dark theme's overrides, and only what no class can
    reach. Tailwind's own colours, fonts, type scale and the like are dropped, so a class reaches
    only the `@theme`'s. They are all in px, spacing a 4px step.
  - Text sizes are px in the class (`text-[13px]`). Shadows are `:root` variables the dark theme
    changes (`shadow-(--shadow-md)`).
  - Class strings components share live in a module beside them (`sharedClasses.ts`,
    `formClasses.ts`, …). Their variables are named `…Class` so lint reads them.
  - A child styled by where it sits takes a prop (`small`, `inRow`) or its parent's variant.
  - A class name a test or script finds an element by stays on it, unstyled, listed in
    `eslint.config.js`'s `HOOK_CLASSES`.
- **Unit tests live in `src/__tests__/`** (Vitest + React Testing Library, jsdom), all in one suite
  and gate. They are pure logic or RTL: no real network, no real browser.
  - A test that starts a program (git, Node) or a server's process is an integration test. It goes in
    `*.integration.test.*`, beside its unit tests.
  - A file that needs no DOM starts with `// @vitest-environment node`, which saves about 0.4 s of
    setup each.
    One that also mocks no module shares its worker with the others (`scripts/shared-workers.ts`).
    It must not rely on what a fresh process holds, or says `// @own-worker` with why.
  - A CI helper's or a script's test is beside it. It is here instead when it needs the DOM's types.
    The eval's is here too, with its other tests.
  - Shared fakes are in `src/__tests__/helpers/`:
    - `collection`: the seed's collection through the page's adapter;
    - `wishlist`: the seed's wishlist and the games query's answer;
    - `GamesFixture`: that answer already in. A component reading the collection needs it, as the
      context's default is empty;
    - `rows`;
    - `testDb`: a fresh migrated database per test;
    - `stubMatchMedia`;
    - `api`: the whole GraphQL API in process over fakes;
    - `graphqlFetch`: a fetch answering the client's operations by name.
- **End-to-end tests live in `e2e/`** (Playwright, the production build): a real browser, still no
  real network.
  - Import `test` and `expect` from `./fixtures`. It stubs every `/api/*` call (`stubOperation`, the
    rules chat as an event stream). It fails a test making an unstubbed one.
  - Wait with web-first assertions, never a timer. A spec may import `src/data`, nothing else from
    the app.
  - A new user-facing flow gets a test here, and a phone flow gets one in `e2e/phone.spec.ts` or
    `e2e/phone.tools.spec.ts`. A new
    page or state gets a visual scenario (`e2e/visual/index.ts` says how).
- **Pure utilities stay pure.** `src/utils/` and `src/context/filterReducer.ts` have no side effects
  (no network, storage or clock), so they test directly. Only what they import is checked, by
  dependency-cruiser.
- **A module only a command-line caller loads is an `entry` in `knip.jsonc`** (as the GIF scenarios
  are), never tagged `@public`.
