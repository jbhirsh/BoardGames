import { sql } from 'drizzle-orm';
import {
  blob,
  check,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  type AnySQLiteColumn,
} from 'drizzle-orm/sqlite-core';

// The API's Turso tables, for Drizzle. `npm run db:generate` writes migrations into drizzle/,
// applied at deploy; CI fails on drift. A migration must work with deployed code (rollbacks
// run old code) unless its PR says otherwise. validation.ts checks rows.
//
// Imports nothing of the app's own: plain Node scripts load it.

/** A CHECK holding `column` to `values`, so a status or source no code knows can't be written. */
const oneOf = (name: string, column: AnySQLiteColumn, values: readonly string[]) =>
  check(name, sql`${column} IN (${sql.raw(values.map((v) => `'${v}'`).join(', '))})`);

/**
 * Settings the database keeps about itself. `environment` (production or preview) is written
 * once at first claim; a mismatch is refused (environment.ts).
 */
export const meta = sqliteTable('meta', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

/** One of a game's honours as BoardGameGeek lists it (api/_lib/bgg.ts's Honour). */
interface StoredHonour {
  name: string;
  year: number | null;
  result: string;
}

/** One section of a game's long write-up: a heading over its body, plain text with `LineText`'s marks. */
interface StoredSection {
  heading: string;
  body: string;
}

/** One of our table's changes to a game's printed rules. */
interface StoredHouseRule {
  name: string;
  text: string;
}

/**
 * A game's place: wishlist, coming, or shelf. `removed` is no longer written (Remove deletes),
 * but stays for old rows, until the owner asks to clean them up.
 */
export const GAME_STATUSES = ['wanted', 'arriving', 'owned', 'removed'] as const;
/** Where a game came from: the hand-written list (test-fixtures/game-room.fixture.json, once src/data/wishlist.ts), a friend, or the owner on the site. */
export const GAME_SOURCES = ['curated', 'friend', 'owner'] as const;

/**
 * Every game (#290). `id` is the site's and votes' slug (`sug-…` for old suggestions).
 * `players`/`dur` are card words; `minPlayers`, `maxPlayers`, `minutes` feed filters (1, 99, 0
 * when unknown, passing every filter). BGG data is in `bgg_info`.
 */
export const games = sqliteTable(
  'games',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    status: text('status', { enum: GAME_STATUSES }).notNull(),
    source: text('source', { enum: GAME_SOURCES }).notNull(),
    /** The friend whose suggestion it was, for the card's credit. */
    suggestedBy: text('suggested_by'),
    players: text('players'),
    minPlayers: integer('min_players').notNull(),
    maxPlayers: integer('max_players').notNull(),
    dur: text('dur'),
    /** Playing time in minutes, the long end of `dur`; 0 when unknown. */
    minutes: integer('minutes').notNull(),
    description: text('description').notNull(),
    keywords: text('keywords', { mode: 'json' }).$type<string[]>().notNull(),
    /** The wishlist section it's filed under; none means "Suggested by friends". */
    section: text('section'),
    /** The game it expands, by name. */
    expands: text('expands'),
    /** How it relates to that game: an `expansion` (the default) or another `version` of it. No CHECK, as the group's: validation.ts holds it. */
    expandsKind: text('expands_kind'),
    /** What the video link searches YouTube for. */
    video: text('video'),
    /**
     * Box art from before the Blob move (#384). Never rewritten, so older deployed code keeps
     * working. `artPath` is now served.
     */
    image: text('image'),
    /** Box art in Blob, `art/<id>-<hash>.webp` (blobFiles.ts's contentHash); none until index-files.ts sees it. */
    artPath: text('art_path'),
    artHash: text('art_hash'),
    /** The art's outer edge color, `#rrggbb`, for a pop-up's cover band; set by the indexing run. */
    artEdge: text('art_edge'),
    bggId: integer('bgg_id'),
    /** A role-playing game's BoardGameGeek item id: numbered apart from board games, so never in `bggId`. */
    rpgId: integer('rpg_id'),
    year: integer('year'),
    /** When it was added on the site, in ms; none for a hand-written entry. */
    createdAt: integer('created_at'),
    // Collection columns (`short` to `houseRules`) have no CHECK: on a new column drizzle-kit
    // rebuilds the table and fails. collectionRules.ts holds them.
    /** A collection game's hand-written one line, which its card shows. */
    short: text('short'),
    /** The owner's difficulty, 1 to 5, where BGG has no weight; `bgg_info`'s wins. */
    weight: real('weight'),
    /** Its card takes BoardGameGeek's summary in place of `short` (the owner's pick). */
    bggSummary: integer('bgg_summary', { mode: 'boolean' }).default(false).notNull(),
    /** A collection game's group (social, word, party, strat, coop), which the group sort reads. */
    collectionGroup: text('collection_group'),
    /** When a game on its way is due ("December 2"); none once it's here. */
    arriving: text('arriving'),
    /** A collection game's place in the owner's order, which the carousel and group sort keep. */
    position: integer('position'),
    /** A collection game's write-up, a section at a time. */
    detail: text('detail', { mode: 'json' }).$type<StoredSection[]>().default([]).notNull(),
    /** The ways our table plays it differently from the printed rules. */
    houseRules: text('house_rules', { mode: 'json' }).$type<StoredHouseRule[]>().default([]).notNull(),
  },
  (t) => [
    index('games_status').on(t.status),
    oneOf('games_status_known', t.status, GAME_STATUSES),
    oneOf('games_source_known', t.source, GAME_SOURCES),
  ],
);

/**
 * A game inside another. An expansion adds rules or pieces; an extension, seats. A version is
 * complete; a card game uses the parent's deck.
 */
export const SUB_GAME_KINDS = ['expansion', 'extension', 'version', 'card-game'] as const;

/**
 * A game inside a collection game, in parent's order. Its slug is unique within the parent; its
 * rulebooks name it as `sub_slug`.
 */
export const subGames = sqliteTable(
  'sub_games',
  {
    gameId: text('game_id')
      .notNull()
      .references(() => games.id),
    slug: text('slug').notNull(),
    position: integer('position').notNull(),
    kind: text('kind', { enum: SUB_GAME_KINDS }).notNull(),
    name: text('name').notNull(),
    players: text('players').notNull(),
    minPlayers: integer('min_players').notNull(),
    maxPlayers: integer('max_players').notNull(),
    dur: text('dur').notNull(),
    minutes: integer('minutes').notNull(),
    short: text('short').notNull(),
    /** The fuller description its row opens to, after `short`; none for most. */
    description: text('description'),
    video: text('video').notNull(),
    /** A deck's game or a version has one; an add-on, learned on top of its game, doesn't. */
    bggId: integer('bgg_id'),
    /** The owner's researched difficulty where BGG has none, as `games.weight`. */
    weight: real('weight'),
    /** Its own keywords where it has them, as `games.keywords`; none shows the parent's. */
    keywords: text('keywords', { mode: 'json' }).$type<string[]>().default([]).notNull(),
    detail: text('detail', { mode: 'json' }).$type<StoredSection[]>().default([]).notNull(),
    /** Its own box art in Blob, as `games.art_path`; none shows its game's (a deck's games draw theirs in code). */
    artPath: text('art_path'),
    artHash: text('art_hash'),
    artEdge: text('art_edge'),
  },
  (t) => [primaryKey({ columns: [t.gameId, t.slug] }), oneOf('sub_games_kind_known', t.kind, SUB_GAME_KINDS)],
);

/**
 * A rulebook tab: one PDF in Blob, text in `rulebook_text`. `key` is the game id, or
 * <game>.<slug or sub_slug>. `size` and `hash` are set by scripts/index-files.ts; the service
 * worker keeps copies only while hashes match.
 */
export const rulebooks = sqliteTable(
  'rulebooks',
  {
    key: text('key').primaryKey(),
    gameId: text('game_id')
      .notNull()
      .references(() => games.id),
    subSlug: text('sub_slug'),
    slug: text('slug'),
    label: text('label'),
    position: integer('position').notNull(),
    size: integer('size'),
    hash: text('hash'),
    // The PDF is at site/rules/<key>.pdf if set (the site found it, #391), else rules/<key>.pdf.
    // Previews share the store, but the game may be only in production.
    inSite: integer('in_site', { mode: 'boolean' }).default(false).notNull(),
    // Where the owner's box differs from this rulebook (#663), for the site's list; the PDF's own labels say the same. Written by hand, none for most.
    changes: text('changes'),
  },
  (t) => [index('rulebooks_game_id').on(t.gameId), check('rulebooks_position_counted', sql`${t.position} >= 0`)],
);

/**
 * A rulebook's quality-checked text, pages headed `[Page N]`, read by the assistant and eval.
 * Apart so the games answer never carries it (114 KB).
 */
export const rulebookText = sqliteTable('rulebook_text', {
  key: text('key')
    .primaryKey()
    .references(() => rulebooks.key),
  text: text('text').notNull(),
});

/**
 * Claude's write-up draft (#391), one per game, for the owner to publish or discard.
 * `unsourced` lists numbers and names found in no source. Apart from `games` so the cached
 * answer never carries it.
 */
export const writeUpDrafts = sqliteTable('write_up_drafts', {
  gameId: text('game_id')
    .primaryKey()
    .references(() => games.id),
  sections: text('sections', { mode: 'json' }).$type<StoredSection[]>().notNull(),
  unsourced: text('unsourced', { mode: 'json' }).$type<string[][]>().notNull(),
  /** When it was drafted, in ms. */
  createdAt: integer('created_at').notNull(),
});

/** The parts of a game's card the owner approves one by one (#517). */
export const CARD_KINDS = ['setup', 'scoring', 'calculator', 'howto'] as const;

/** Where a card is: drafted by Generate and waiting for the owner, or approved and shown. */
export const CARD_STATUSES = ['draft', 'approved'] as const;

/**
 * A game's card drafted from its rulebook (#517), one row per kind, approved separately.
 * `body` is JSON; only `approved` reaches visitors, through `approvedCards` (#575). Remove deletes cards.
 */
export const gameCards = sqliteTable(
  'game_cards',
  {
    gameId: text('game_id')
      .notNull()
      .references(() => games.id),
    /** The sub-game or rulebook tab the card is for (`hearts`, `cities-and-knights`); '' for the game itself. */
    part: text('part').notNull().default(''),
    kind: text('kind', { enum: CARD_KINDS }).notNull(),
    status: text('status', { enum: CARD_STATUSES }).notNull(),
    body: text('body', { mode: 'json' }).$type<unknown>().notNull(),
    /** When it was drafted or last edited, in ms. */
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.gameId, t.part, t.kind] }),
    oneOf('game_cards_kind_ok', t.kind, CARD_KINDS),
    oneOf('game_cards_status_ok', t.status, CARD_STATUSES),
  ],
);

/**
 * The pictures the score sheets show, by the name a row gives. Dominion's cards ("kingdom/<card>"),
 * the rules' pieces ("rules/<set>/<piece>") and the campaign scenes ("campaign/<scene>/<name>")
 * are here too. api/_lib/scorePicture.ts checks each before it is answered.
 */
export const scorePictures = sqliteTable('score_pictures', {
  name: text('name').primaryKey(),
  /** A drawing's SVG, or a painting as a WebP data address. */
  image: text('image').notNull(),
  /** The one for a dark page, where the plain one is hard to see. */
  dark: text('dark'),
  /** A square of painted art, which takes a border. */
  framed: integer('framed', { mode: 'boolean' }).notNull().default(false),
});

/**
 * A tool Claude suggests for a game (#391), to open as a GitHub issue or dismiss. The site
 * never writes to GitHub. Dismissed ideas stay, so aren't suggested again. Apart like
 * `write_up_drafts`.
 */
export const toolIdeas = sqliteTable(
  'tool_ideas',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    gameId: text('game_id')
      .notNull()
      .references(() => games.id),
    name: text('name').notNull(),
    does: text('does').notNull(),
    how: text('how').notNull(),
    why: text('why').notNull(),
    dismissed: integer('dismissed', { mode: 'boolean' }).notNull().default(false),
    /** When it was suggested, in ms. */
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('tool_ideas_game_idx').on(t.gameId)],
);

/**
 * A game's latest fill-in run (#391, #503). `startedAt` blocks a second tap; a search waits
 * in `review`, its PDF at `pdfPath`, until decided. Remove deletes both.
 */
export const fillInRuns = sqliteTable('fill_in_runs', {
  gameId: text('game_id')
    .primaryKey()
    .references(() => games.id),
  /** No longer set: the run was GitHub's (#503); old rows keep theirs, which nothing reads. */
  runId: integer('run_id'),
  startedAt: integer('started_at').notNull(),
  /** Where the server's own run stands: `running`, `succeeded` or `failed`; null on a row from GitHub's time. */
  status: text('status', { enum: ['running', 'succeeded', 'failed'] }),
  /** The result line of each job the run did, as JSON (api/_resolvers/fillIn.ts). */
  jobs: text('jobs'),
  /** The rulebook review a search left, as JSON (api/_lib/rulebookFind.ts's `Review`). */
  review: text('review'),
  /** Where the previewed PDF waits in Blob until the owner decides. */
  pdfPath: text('pdf_path'),
});

/**
 * A game night poll (#291). `id` (random) is the capability. Games are slugs with no foreign
 * key, so Remove needn't touch polls. Closed polls are refused on read, never swept (owner's
 * decision).
 */
export const polls = sqliteTable('polls', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  games: text('games', { mode: 'json' }).$type<string[]>().notNull(),
  /** In ms, 7 days after it was made. */
  closesAt: integer('closes_at').notNull(),
  /** The filters it was made from, shown locked on its page; null when nothing narrowed. */
  filters: text('filters', { mode: 'json' }).$type<{
    players: number;
    maxMins: number;
    exactMins: number;
    keywords: string[];
    search: string;
  }>(),
});

/** A poll's link preview, drawn by the owner's browser. Apart, so no read of a poll carries it. */
export const pollImages = sqliteTable('poll_images', {
  pollId: text('poll_id')
    .primaryKey()
    .references(() => polls.id),
  jpeg: blob('jpeg', { mode: 'buffer' }).notNull(),
});

/** One browser's ballot: a first name and ticked games (slugs or added keys), replaced whole on each tick. */
export const pollBallots = sqliteTable(
  'poll_ballots',
  {
    pollId: text('poll_id')
      .notNull()
      .references(() => polls.id),
    /** The anonymous id the browser keeps (the wishlist votes' too); never answered. */
    anonId: text('anon_id').notNull(),
    name: text('name').notNull(),
    picks: text('picks', { mode: 'json' }).$type<string[]>().notNull(),
    /**
     * Which Clue character stands in for this voter when names are masked, dealt at random on the first tick. Null on
     * a ballot older than the column.
     */
    seat: integer('seat'),
  },
  (t) => [primaryKey({ columns: [t.pollId, t.anonId] })],
);

/**
 * A game a friend added from BGG search. `key` is `bgg:<id>`, or the shelf slug; details are
 * the server's, never the browser's.
 */
export const pollGames = sqliteTable(
  'poll_games',
  {
    pollId: text('poll_id')
      .notNull()
      .references(() => polls.id),
    key: text('key').notNull(),
    name: text('name').notNull(),
    players: text('players').notNull(),
    dur: text('dur').notNull(),
    img: text('img'),
    awards: text('awards', { mode: 'json' }).$type<StoredHonour[]>().notNull(),
    /** The first name the friend gave, kept as written; "" when anonymous. */
    addedBy: text('added_by').notNull(),
  },
  (t) => [primaryKey({ columns: [t.pollId, t.key] })],
);

/** A suggestion's state: waiting, decided, email failed, or game removed after approval (`gameId` none). */
export const SUGGESTION_STATUSES = ['pending', 'approved', 'denied', 'unsent', 'removed'] as const;
/** Who put a suggestion on the list: a friend, or the owner directly. */
export const SUGGESTION_SOURCES = ['friend', 'owner'] as const;

/**
 * Every suggestion, kept so old emailed links can say what happened. `gameId` is the wishlist
 * game an approval made or duplicated; none before, or after Remove. No email token: the
 * owner's session decides.
 */
export const suggestions = sqliteTable(
  'suggestions',
  {
    id: text('id').primaryKey(),
    /** The game's name as the suggester typed it; the game itself is `gameId`'s row. */
    gameName: text('game_name').notNull(),
    /** The display name of whoever suggested it, or the owner's for an owner's add. */
    name: text('name').notNull(),
    note: text('note').notNull(),
    status: text('status', { enum: SUGGESTION_STATUSES }).notNull(),
    source: text('source', { enum: SUGGESTION_SOURCES }).notNull(),
    gameId: text('game_id').references(() => games.id),
    /** In ms, as are the others. */
    createdAt: integer('created_at').notNull(),
    decidedAt: integer('decided_at'),
  },
  (t) => [
    index('suggestions_status').on(t.status),
    oneOf('suggestions_status_known', t.status, SUGGESTION_STATUSES),
    oneOf('suggestions_source_known', t.source, SUGGESTION_SOURCES),
  ],
);

/** One browser's vote for one game: a browser votes for a game once, and can take it back. */
export const votes = sqliteTable(
  'votes',
  {
    gameId: text('game_id')
      .notNull()
      .references(() => games.id),
    /** The anonymous id the browser keeps for itself. */
    anonId: text('anon_id').notNull(),
  },
  (t) => [primaryKey({ columns: [t.gameId, t.anonId] })],
);

/**
 * A logged play (#627), owner only, apart from `games`. `id` is made on her phone, so retries
 * save once. `played_on` is the phone's date, never UTC. No note, by her decision.
 */
export const plays = sqliteTable(
  'plays',
  {
    id: text('id').primaryKey(),
    gameId: text('game_id')
      .notNull()
      .references(() => games.id),
    /** The game inside the box that was played (`hearts` in the card deck); '' for the game itself. */
    part: text('part').notNull().default(''),
    playedOn: text('played_on').notNull(),
    /** When it was first saved, in ms. */
    createdAt: integer('created_at').notNull(),
    /** Which campaign game was tried (`game-4`, or `game-4-monster-2` with a box added); '' for no campaign. */
    chapter: text('chapter').notNull().default(''),
    /** The house rules used, by name. */
    houseRules: text('house_rules', { mode: 'json' }).$type<string[]>().default([]).notNull(),
  },
  (t) => [index('plays_game_played_on').on(t.gameId, t.playedOn)],
);

/**
 * When the owner last started a game's campaign over. The plays from before stay in `plays`; the Campaign tab counts
 * only those saved since.
 */
export const campaignStarts = sqliteTable('campaign_starts', {
  gameId: text('game_id')
    .primaryKey()
    .references(() => games.id),
  startedAt: integer('started_at').notNull(),
});

/**
 * One player of a play: name, total (none without scores), whether they won. At least one did,
 * except in a co-op game, which the players can lose.
 * Cascade-deleted with its play.
 */
export const playPlayers = sqliteTable(
  'play_players',
  {
    playId: text('play_id')
      .notNull()
      .references(() => plays.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    name: text('name').notNull(),
    score: real('score'),
    won: integer('won', { mode: 'boolean' }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.playId, t.position] }),
    check('play_players_position_counted', sql`${t.position} >= 0`),
  ],
);

/**
 * BGG's data by BGG id, for wishlist and collection (#290). Filled on approval and each
 * production build's refresh, oldest first. None is in code.
 */
export const bggInfo = sqliteTable('bgg_info', {
  bggId: integer('bgg_id').primaryKey(),
  /** BGG's primary name. */
  name: text('name').notNull(),
  /** BGG's one-line summary (`short_description`), none when it has none. */
  summary: text('summary'),
  honours: text('honours', { mode: 'json' }).$type<StoredHonour[]>().notNull(),
  /** The community's weight, 1 (light) to 5 (heavy); none when nobody has rated it. */
  weight: real('weight'),
  /** Another BGG id whose honors this game shows: a later edition with none of its own. */
  honoursFrom: integer('honours_from'),
  /** When BGG was last asked, in ms; zero for a row made without an answer. */
  fetchedAt: integer('fetched_at').notNull(),
});

/**
 * Honors the owner confirmed that BGG doesn't list, by BGG id so games keep them before
 * having rows. A result-less old row is a win.
 */
export const ownerAwards = sqliteTable(
  'owner_awards',
  {
    bggId: integer('bgg_id').notNull(),
    name: text('name').notNull(),
    year: integer('year').notNull(),
    /** How it went, as BoardGameGeek words it: Winner, Nominee, Finalist, Inductee. */
    result: text('result').notNull().default('Winner'),
  },
  (t) => [primaryKey({ columns: [t.bggId, t.name, t.year] })],
);

/**
 * Rate limit counters (api/_lib/rateLimit.ts), per key and fixed window from `windowStart`
 * (ms). Swept after `expiresAt`.
 */
export const rateLimits = sqliteTable(
  'rate_limits',
  {
    key: text('key').notNull(),
    windowStart: integer('window_start').notNull(),
    count: integer('count').notNull(),
    expiresAt: integer('expires_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.key, t.windowStart] }), index('rate_limits_expires_at').on(t.expiresAt)],
);

// Better Auth's tables (#296): keys are its field names, which the adapter looks up; columns
// are snake_case. Dates are ms, from the database clock. A user's sessions, accounts and
// passkeys go with it.

/** When a row was made, in ms, from the database's clock: what Better Auth's `new Date()` defaults become. */
const createdNow = (name: string) =>
  integer(name, { mode: 'timestamp_ms' }).default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`);

/**
 * Everyone who has signed in, as Google says they are. Only the one whose
 * verified email is the owner's (SUGGESTIONS_TO) gets anything for it.
 */
export const authUser = sqliteTable('auth_user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: integer('email_verified', { mode: 'boolean' }).default(false).notNull(),
  image: text('image'),
  createdAt: createdNow('created_at').notNull(),
  updatedAt: createdNow('updated_at')
    .$onUpdate(() => new Date())
    .notNull(),
});

/**
 * A browser's sign-in: its token is the session cookie's, which Better Auth
 * signs. It lasts 30 days from when it was last used.
 */
export const authSession = sqliteTable(
  'auth_session',
  {
    id: text('id').primaryKey(),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
    token: text('token').notNull().unique(),
    createdAt: createdNow('created_at').notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .$onUpdate(() => new Date())
      .notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: text('user_id')
      .notNull()
      .references(() => authUser.id, { onDelete: 'cascade' }),
  },
  (t) => [index('auth_session_user_id').on(t.userId)],
);

/**
 * A user's Google account. Google's tokens are kept encrypted, and never
 * read: the app asks Google nothing once someone is signed in.
 */
export const authAccount = sqliteTable(
  'auth_account',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => authUser.id, { onDelete: 'cascade' }),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: integer('access_token_expires_at', { mode: 'timestamp_ms' }),
    refreshTokenExpiresAt: integer('refresh_token_expires_at', { mode: 'timestamp_ms' }),
    scope: text('scope'),
    password: text('password'),
    createdAt: createdNow('created_at').notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [index('auth_account_user_id').on(t.userId)],
);

/** Short-lived values a sign-in needs between two requests: a Google sign-in's state, a passkey's challenge. */
export const authVerification = sqliteTable(
  'auth_verification',
  {
    id: text('id').primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
    createdAt: createdNow('created_at').notNull(),
    updatedAt: createdNow('updated_at')
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [index('auth_verification_identifier').on(t.identifier)],
);

/** A passkey (Face ID, Touch ID, a security key) a signed-in user added on a device. */
export const authPasskey = sqliteTable(
  'auth_passkey',
  {
    id: text('id').primaryKey(),
    name: text('name'),
    publicKey: text('public_key').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => authUser.id, { onDelete: 'cascade' }),
    credentialID: text('credential_id').notNull(),
    counter: integer('counter').notNull(),
    deviceType: text('device_type').notNull(),
    backedUp: integer('backed_up', { mode: 'boolean' }).notNull(),
    transports: text('transports'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }),
    aaguid: text('aaguid'),
  },
  (t) => [index('auth_passkey_user_id').on(t.userId), index('auth_passkey_credential_id').on(t.credentialID)],
);
