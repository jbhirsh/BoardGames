This is "The Game Room", a React 19 + TypeScript SPA (Vite, Vitest, React
Router) for a personal board game collection. It has one Vercel Function in
`api/` (GraphQL Yoga).

### Focus

- Logic errors and edge cases in filtering and sorting.
- The `FilterContext` reducer pattern.
- The collection lives in the database and reaches the page only through the
  games query. Some of what the app knows about a game is still code, keyed by
  slug (`src/data/`). Examples are the word checker and a few score pads.
  Who starts, teams and timers come from each game's setup card.
- Pure utilities: `src/utils/` and `src/context/filterReducer.ts` have no
  side effects. That is yours to check, as dependency-cruiser sees only what
  they import. A `Date.now()` or a `localStorage` read gets past it.

### Server API (`api/`)

The GraphQL resolvers (`api/_resolvers/`, served by `api/graphql.ts`) are
the trust boundary. Flag:

- An owner-only operation that doesn't go through `requireAdmin` in
  `_resolvers/context.ts`. Examples are listing the queue, previewing,
  reading an emailed suggestion with `emailedSuggestion`, deciding with
  `decideSuggestion`, adding, editing and removing.
  - `requireAdmin` is the owner check, plus a JSON POST for mutations. The
    owner is a Better Auth session whose verified email is
    `SUGGESTIONS_TO` (`api/_auth.ts`).
  - Requiring JSON is the CSRF protection, with the `jsonOnly` guard and
    Yoga's CSRF plugin in `_resolvers/index.ts`. A cross-site form can post
    urlencoded data with the cookie attached, but can't send JSON without a
    preflight.
  - Mutations must never be served over GET, and CORS stays off.
- An emailed link (approve/deny) whose opening changes state, since mail
  scanners follow every link. The page only reads, owner-only, until its
  button sends the decision.
- A Better Auth route answering under `/api/auth/*` that the app doesn't
  use (`allowedRoute` in `api/_auth.ts`).
- Production answering the OAuth proxy's completion route, or Google's
  client secret reaching a preview.
- An ID-token sign-in turned back on (`disableIdTokenSignIn`).
- A new endpoint or parameter that takes untrusted input without validating
  it (slug format, lengths, counts, allowed values).
- A new public (unauthenticated) path that writes data, sends mail or calls
  a paid API without a per-IP limit. That limit is `rateLimitRefusal` in
  `_lib/rateLimit.ts`. Resolvers reach it through `limit` in
  `_resolvers/context.ts`, as voting and suggesting do. The chat calls it
  directly. Sign-in (#296) and the game night polls (#291) have none, by the
  owner's decision.
- A caught error in a handler that isn't reported to Sentry.
- The session cookie losing `HttpOnly`, `Secure` or `SameSite=Lax`, or
  Better Auth's origin check being turned off (`disableOriginCheck`).
- An external call (Claude, Resend, BoardGameGeek) whose failure breaks a
  path that must keep working. A BoardGameGeek miss still approves the
  suggestion. Missing Resend configuration returns 503 rather than storing
  a suggestion.

### Where the data lives

Turso holds live production data that outlives every deploy:

- the collection and the wishlist (`games`, `sub_games`, `rulebooks`), the
  `suggestions` and the `votes`;
- each game's cards (`game_cards`), both Generate's drafts and the ones the
  owner approved. Only approved rows may reach visitors;
- the owner's play log (`plays`, `play_players`), her campaign starts
  (`campaign_starts`) and the game night polls;
- BoardGameGeek's `bgg_info` and the owner's own `owner_awards`;
- the `rate_limits` counters;
- the `meta` markers (the old one-time copy's `redis-copied`);
- the owner's sign-in (Better Auth's `auth_*` tables).

Its shape changes only through migrations (`drizzle/`), which must work with
the code already deployed.

Each browser also keeps localStorage:

- the anonymous voter id (`wishlist:anonId`), which dedupes votes;
- the remembered display name (`gameroom:name`);
- what a game's pads, setup cards and timers saved (`gameroom:score:*`,
  `gameroom:setup:*`, `gameroom:players:*`, `gameroom:timer:*`, `timer:*`);
- for the owner's play log (#627), which signing out clears:
  - the flag that this browser was hers (`gameroom:owner`);
  - the plays still to send (`gameroom:plays:queue`);
  - each pad's play in progress (`gameroom:plays:current:<game>/<part>`).

A renamed key or changed shape orphans existing records or makes them
unreadable. A renamed voter id lets every browser vote again.
