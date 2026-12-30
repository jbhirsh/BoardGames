# The Game Room

A web app for a personal board game collection. With it you can:

- filter and sort the games by length, player count and vibe;
- get a "pick for us" suggestion;
- read the bundled rulebooks, or ask an **AI rules assistant**;
- keep score for **7 Wonders**, **Ticket to Ride**, **Dominion** and the card games;
- check whether a word is playable in **Bananagrams**;
- vote on a shared wishlist.

It installs on a phone and works offline.

![The Game Room — collection grid with filters and stats](docs/screenshots/collection-grid.png)

## Highlights

- **Shareable filtering.** Time budget, player count, keywords, full-text search and several sorts.
  They are kept in the URL, so any filtered view can be copied and shared.
- **AI rules assistant.** Each game's rulebook PDF is extracted to text, kept in the database, and
  given to Claude (Sonnet). Claude answers from that game's rules only, and streams the reply as it
  writes.
- **Score pads:**
  - 7 Wonders with its full scoring model, the quadratic science formula included;
  - Ticket to Ride (US and Europe);
  - Dominion with Intrigue's Victory cards;
  - round-by-round scores for Uno, Rummy, Hearts, Golf, Spades and Euchre;
  - one tap for who won the round, in the party games.
- **Bananagrams word checker**, backed by a bundled word list with a public dictionary for meanings
  and newer words.
- **A wishlist friends can vote on and add to.** Anyone can suggest a game. The owner gets an email
  with Approve and Deny links. An approved game joins the wishlist with its details and box art
  from BoardGameGeek.
- **Phone first, offline and accessible.** Designed for a phone before a desktop, installable, and
  checked for accessibility on every change.

## Screenshots

| AI rules assistant | Word checker | 7 Wonders score calculator |
| --- | --- | --- |
| ![AI rules assistant answering a Catan question](docs/screenshots/rules-assistant.png) | ![Word checker validating a word](docs/screenshots/word-checker.png) | ![7 Wonders score calculator](docs/screenshots/score-calculator.png) |

A sortable list view is also available:

![Collection list view](docs/screenshots/home.png)

> The rules-assistant and word-checker screenshots use stubbed API responses for capture; the
> app calls the real services.

## Technologies, and what each gives us

- **React 19, TypeScript 7 (strict) and Vite:** a fast single-page app. Every value is typed (type
  coverage at 100%), and the TypeScript 7 native compiler makes checks quick.
- **Tailwind CSS 4:** every style is a class from one set of design tokens. The light and dark
  themes stay consistent and linted.
- **A service worker:** the app installs, opens offline, and keeps rulebooks under 3 MB for
  offline reading, once opened.
- **GraphQL (GraphQL Yoga) on one Vercel Function:** one typed API for the rules assistant, votes,
  suggestions and the owner's session. The browser's documents are generated from the schema, so
  the two sides can't drift apart.
- **The Claude API (Anthropic's SDK):** the rules assistant's answers, streamed over server-sent
  events. The rulebook text is cached between a conversation's questions.
- **Turso, through Drizzle:** the collection, rulebook text, wishlist, suggestions, votes, play log,
  polls, rate limits and the owner's sessions. It also holds what BoardGameGeek says about every game. Every schema change is a
  reviewed migration.
- **Better Auth:** the owner's sign-in, with Google or a passkey.
- **Resend:** the approval emails.
- **Sentry and Vercel Analytics:** errors from the browser and the API, and usage.
- **Vitest, React Testing Library and axe:** unit and component tests with accessibility
  assertions. Every file is held to 80% line coverage.
- **StrykerJS:** mutation testing, which checks that the tests would fail if the code changed, not
  just that it ran.
- **Playwright:** end-to-end tests against the production build, and visual regression, in WebKit
  (Safari's engine) on an iPhone and a desktop.

## Architecture

- **`src/`, the app:**
  - the collection, read from the games query, and the filter store with its URL sync
    (`src/context/`);
  - the types and what stays code: a few score pads and the keywords (`src/data/`);
  - pure helpers (`src/utils/`);
  - the pages and components (`src/components/`);
  - the service worker (`src/sw/`).
- **`api/`, the one function:** a GraphQL API over the rules assistant, wishlist votes and
  suggestions with email approval. It also holds the owner's edits and sign-in (Better Auth, at
  `/api/auth/*`). Vite bundles it with its packages into about 20 chunks. A cold start loads those
  rather than some 2,300 modules.
- **`shared/`:** the card limits and shapes that the app and the API both read.
- **`scripts/`, the files pipeline:** the rulebook PDFs and box art live in Vercel Blob. The
  scripts:
  - upload them;
  - record their sizes, hashes and the PDFs' extracted text in the database, with OCR for scanned
    rulebooks;
  - fetch box art and game weights from BoardGameGeek.

## Built to be trusted

- **Answer quality is measured.** A golden set of rules questions (`eval/golden-set.json`), with
  verified answers and source quotes, grades the assistant. It runs whenever the assistant's code
  changes, and the assistant must pass 90%. The set includes questions the rulebooks don't answer,
  where the right answer is to say so.
- **The deployed API is probed.** Production gets a real rules question, on each deployment and twice
  a day. A preview only shows its chat endpoint answers. Both get a votes query. A function that fails at load, a missing file or a revoked key then
  shows as a red check. This came from an incident in July 2026: the chat function crashed at load
  while passing every check before merge.
- **Mutation testing guards the tests.** Each PR mutates the lines it changed, and a weekly sweep
  covers everything, so a test weakened anywhere shows up.

Working on it: [`CONTRIBUTING.md`](CONTRIBUTING.md).
