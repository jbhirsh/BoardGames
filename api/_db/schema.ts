import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  type AnySQLiteColumn,
} from 'drizzle-orm/sqlite-core';

// The API's tables in Turso (libSQL), defined once here for Drizzle: the row
// types come from these definitions, and `npm run db:generate` writes each
// change to them as a migration in drizzle/, committed beside them and
// applied by scripts/db-migrate.ts at deploy, never at a cold start. CI fails
// when this file and drizzle/ disagree. A migration has to work with the code
// already deployed (Vercel builds before promoting a deploy, and a rollback
// runs old code on the new schema) unless its PR says otherwise. What a
// row may hold beyond its column types (lengths, ranges, the known keyword
// ids) is validation.ts's, checked before a row is written.
//
// Imports nothing of the app's own: the scripts load it with Node, which
// doesn't resolve the API's `./x.js` imports to their `.ts` files.

/** A CHECK holding `column` to `values`, so a status or source no code knows can't be written. */
const oneOf = (name: string, column: AnySQLiteColumn, values: readonly string[]) =>
  check(name, sql`${column} IN (${sql.raw(values.map((v) => `'${v}'`).join(', '))})`);

/**
 * Settings the database keeps about itself. `environment` names the
 * deployment it belongs to (production or preview), written once when a
 * deploy first claims it (scripts/db-migrate.ts); the migrate script and the
 * API refuse a database whose record doesn't match where they run
 * (environment.ts).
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

/** One section of a collection game's long write-up: a heading over a paragraph of plain text. */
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
 * A game's place: on the wishlist, bought and on its way, or on the shelf.
 * `removed` is no longer written, as Remove deletes a game
 * (api/_resolvers/removal.ts); it stays for the rows an earlier Remove left,
 * which nothing shows, until the owner asks for them to be cleaned up.
 */
export const GAME_STATUSES = ['wanted', 'arriving', 'owned', 'removed'] as const;
/** Where a game came from: the hand-written list (test-fixtures/game-room.fixture.json, once src/data/wishlist.ts), a friend, or the owner on the site. */
export const GAME_SOURCES = ['curated', 'friend', 'owner'] as const;

/**
 * Every game, one row each (#290): today the wishlist's, the hand-written
 * entries and the approved suggestions alike. `id` is the entry's id as the
 * site and the votes know it: a slug (a hand-written entry's, or a name's readable one), `sug-…` for an older
 * suggestion. `players` and `dur` are the words a card shows ("2–4",
 * "30–45 min"), none where they aren't known; `minPlayers`, `maxPlayers`
 * and `minutes` are what the filters read (1, 99 and 0 when unknown, which
 * every filter lets through). Its weight, summary and awards are BoardGameGeek's,
 * kept by BGG id in `bgg_info` (with `owner_awards`), as the collection's are.
 *
 * A collection game (`owned` or `arriving`, #290's part 4) also fills
 * `short`, `bggSummary`, `collectionGroup`, `position`, `detail` and
 * `houseRules`, imported once from test-fixtures/game-room.fixture.json, by a script run by hand; its
 * games inside it are `sub_games` and its rulebooks `rulebooks`. None of
 * these columns has a CHECK: with one on a new column drizzle-kit rebuilds
 * the whole table, and that migration fails. collectionRules.ts holds them
 * to their values instead, as the seed they came from.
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
     * Box art as it was before the files moved to Vercel Blob (#384): a path
     * the app served, or a BoardGameGeek image link. Never rewritten, so the
     * code deployed before the move keeps working until it is replaced; the
     * art now served is `artPath`.
     */
    image: text('image'),
    /**
     * Where its box art is in Vercel Blob, `art/<id>-<hash>.webp`, and the
     * hash that names it (blobFiles.ts's contentHash); none until the indexing
     * run (scripts/index-files.ts) has seen the file. The art's address is
     * the store's base (blobUrl.ts) and this path.
     */
    artPath: text('art_path'),
    artHash: text('art_hash'),
    /** The colour of the art's outer edge, `#rrggbb`, which a pop-up's cover band takes; set with the hash by the indexing run. */
    artEdge: text('art_edge'),
    bggId: integer('bgg_id'),
    /** A role-playing game's BoardGameGeek item id: numbered apart from board games, so never in `bggId`. */
    rpgId: integer('rpg_id'),
    year: integer('year'),
    /** When it was added on the site, in ms; none for a hand-written entry. */
    createdAt: integer('created_at'),
    /** A collection game's hand-written one line, which its card shows. */
    short: text('short'),
    /**
     * The owner's researched difficulty, 1 (light) to 5 (heavy), for a game
     * BoardGameGeek has no weight for (no entry, or no votes). A weight in
     * `bgg_info` wins over it; none for every game BGG rates.
     */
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
 * What a game inside another one is: an expansion adds rules or pieces, an
 * extension adds seats, a version is a complete game in the same line, and
 * a card game is one played with the parent's deck.
 */
export const SUB_GAME_KINDS = ['expansion', 'extension', 'version', 'card-game'] as const;

/**
 * A game inside a collection game (Catan's add-ons, the games a deck of
 * cards plays), in its parent's order. Its slug is unique within the
 * parent, and its rulebooks are `rulebooks` rows naming it as `sub_slug`.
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
 * One rulebook tab, one PDF in Vercel Blob and its text in `rulebook_text`: a game's own (`key` its id), a further one of the
 * game's (`slug` set), a game inside it's own (`sub_slug` set) or a further
 * one of that game's (both set). The key of any but the game's own is
 * <game>.<slug or sub_slug>. `label` is the tab's name where it isn't the
 * default ("Base game", or the game inside's name). `position` orders the
 * game's tabs. A game or a game inside with no bundled rulebook has no row.
 * `size` (bytes) and `hash` describe the PDF as the indexing run
 * (scripts/index-files.ts) last read it, none before then: the page shows
 * the size before it opens the file, and the service worker keeps a saved
 * copy only while its hash is the one the games answer names. The PDF is at
 * rules/<key>.pdf, the imported rulebooks' place, or, where `in_site`, at
 * site/rules/<key>.pdf: one the site found itself (#391), whose game may be
 * in this database alone though the store is shared (api/_lib/blobFiles.ts).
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
    inSite: integer('in_site', { mode: 'boolean' }).default(false).notNull(),
    // Where the owner's box differs from this rulebook (#663), for the site's list; the PDF's own labels say the same. Written by hand, none for most.
    changes: text('changes'),
  },
  (t) => [index('rulebooks_game_id').on(t.gameId), check('rulebooks_position_counted', sql`${t.position} >= 0`)],
);

/**
 * A rulebook's text, what the rules assistant reads (api/_lib/rulesAssistant.ts)
 * and the eval grades against: each page headed `[Page N]`, written by the
 * indexing run once it has checked the text's quality. Apart from `rulebooks`
 * so the games answer, which every visit reads, never carries it (the largest
 * is 114 KB).
 */
export const rulebookText = sqliteTable('rulebook_text', {
  key: text('key')
    .primaryKey()
    .references(() => rulebooks.key),
  text: text('text').notNull(),
});

/**
 * A collection game's write-up as Claude drafted it (api/_lib/writeUp.ts,
 * #391), waiting for the owner to edit and publish (into `games.detail`) or
 * discard it: one a game, a new draft replacing the last. `unsourced` holds,
 * for each section, the numbers and names found in none of the sources,
 * which the owner is asked to check. Apart from `games` so the games answer,
 * which the service worker keeps and every visit reads, never carries a
 * draft; only the owner's query reads it. Removing a game deletes its
 * draft with its other rows (api/_resolvers/removal.ts).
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
 * A game's setup card, scoring rules or Score Calculator drafted from its
 * rulebook (#517): one row for each kind, so the owner approves each part on
 * its own. `body` is the card as JSON (its lines with their pages and quotes,
 * or the calculator's type and categories); only an `approved` row reaches
 * the games answer, where it replaces one written in code for the same game
 * (#575). Removing a game deletes its cards (api/_resolvers/removal.ts).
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
 * A tool Claude suggests for a collection game (api/_lib/toolIdeas.ts,
 * #391): what would help at the table (a score pad, a setup checklist, a
 * round tracker), saved by the fill-in run's tools job for the owner to read
 * in the write-up sheet, where each is opened as a GitHub issue by the
 * owner's own hand or dismissed. The site never writes to GitHub. `does` is
 * what the tool does at the table, `how` how it might be built. A dismissed idea stays, hidden, so a later run doesn't suggest it
 * again. Apart from `games` for the same reason as `write_up_drafts`: the
 * games answer never carries it. Removing a game deletes its ideas
 * (api/_resolvers/removal.ts).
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
 * A game's fill-in run (#391, #503): the latest one the owner's Find, Approve
 * or Suggest more started for it, so one row a game. The server does the work
 * itself, after its answer (api/_resolvers/fillIn.ts): `startedAt` is when it
 * was claimed (so a second tap can't start another), `status` where it stands,
 * `jobs` what each job came to, and a search's review waits in `review` and
 * its PDF in Blob at `pdfPath` until the owner decides. Removing a game
 * deletes its row and the PDF (api/_resolvers/removal.ts).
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
 * A game night poll (#291): a title, the games the owner picked from the
 * shelf as slugs (a JSON list, with no foreign key and no row keyed by a
 * `games` id, so Remove (api/_resolvers/removal.ts) has nothing to delete
 * here: a game removed afterwards is dropped by the page), and when it
 * closes. `id` is the link, 16 hex characters of randomness, so the link is
 * the capability. A closed poll is refused on read (polls.ts); nothing
 * deletes its rows (no sweep: the owner's decision), so they stay, unreachable.
 */
export const polls = sqliteTable('polls', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  games: text('games', { mode: 'json' }).$type<string[]>().notNull(),
  /** In ms, 7 days after it was made. */
  closesAt: integer('closes_at').notNull(),
});

/** One browser's ballot in a poll: its first name and every game it ticked (a slug, or an added game's key). Replaced whole on each tick. */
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
  },
  (t) => [primaryKey({ columns: [t.pollId, t.anonId] })],
);

/**
 * A game a friend added to a poll from BoardGameGeek's search. `key` is
 * `bgg:<id>`, or, for a game that is already on the shelf, its slug; the
 * details are what the server fetched, never what the browser sent.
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
    /** The first name the friend gave, kept as written. */
    addedBy: text('added_by').notNull(),
  },
  (t) => [primaryKey({ columns: [t.pollId, t.key] })],
);

/** Where a friend's suggestion is: waiting, decided, its email failed, or its game removed after approval (the game deleted, `gameId` none). */
export const SUGGESTION_STATUSES = ['pending', 'approved', 'denied', 'unsent', 'removed'] as const;
/** Who put a suggestion on the list: a friend, or the owner directly. */
export const SUGGESTION_SOURCES = ['friend', 'owner'] as const;

/**
 * Every suggestion, kept after it's decided so an old emailed link can
 * still say what became of it. `gameId` is the game an approval put on the
 * wishlist: a row with a readable id from its name (`spirit-island`; older ones kept a `sug-…` id), or the game it duplicates; none before an
 * approval, and none again once Remove has deleted that game. What the game
 * is like (players, time, description, art) lives on that row alone. The
 * emailed links' token isn't kept: from #290's part 2b, the owner's session
 * is what decides a suggestion, from the site or an emailed link.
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
 * A play of a collection game the owner logged (#627): a pad's result,
 * saved the moment its win shows, or one she logged by hand. Only the owner
 * reads or writes it (api/_resolvers/plays.ts): apart from `games` for the
 * same reason as `write_up_drafts`, as the games answer is the same for every
 * caller. `id` is made on her phone, so a play sent twice (a retry, the
 * offline queue) is saved once. `played_on` is the phone's own date, as
 * `YYYY-MM-DD`, never a UTC day. No note, by the owner's decision. Removing a
 * game deletes its plays (api/_resolvers/removal.ts).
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
  },
  (t) => [index('plays_game_played_on').on(t.gameId, t.playedOn)],
);

/**
 * One player of a logged play, in the pad's order: a name, a total (none
 * when the play was logged without scores) and whether they won, of whom a
 * play has at least one. Deleted with its play (the cascade), which keeps an
 * edit or a delete one statement.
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
 * What BoardGameGeek says about a game, by its BGG id, for the wishlist's
 * games and the collection's alike (#290's part 2b): its name, its one-line
 * summary, its honours and its weight. Filled when a game is approved or
 * added, and by each production build's refresh (scripts/bgg-refresh.ts),
 * oldest first. None of BGG's data is in the code.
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
  /**
   * Another BGG id whose honours this game shows: a later edition with none
   * of its own (Dominion's second edition shows the first's).
   */
  honoursFrom: integer('honours_from'),
  /** When BGG was last asked, in ms; zero for a row made without an answer. */
  fetchedAt: integer('fetched_at').notNull(),
});

/**
 * Honours the owner confirmed by hand that BoardGameGeek doesn't list (the Dice
 * Tower Awards, most Origins Awards), by BGG id so the collection's games keep
 * theirs before they have rows. Each has a result (a row from before the column is a win); the owner edits them in the edit sheet.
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
 * The rate limits' counters (api/_lib/rateLimit.ts): how many requests a key
 * (`votes:<ip>`, `chat-global`) made in the fixed window starting at
 * `windowStart` (ms). A row is swept once `expiresAt` has passed.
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

// Sign-in (#296): Better Auth's tables (api/_auth.ts), in the shapes its
// Drizzle adapter reads and its schema check holds them to. Each column's
// key is Better Auth's field name, which the adapter looks a column up by;
// the column itself is snake_case, as the app's are. Dates are milliseconds,
// a new row's taken from the database's clock. A user's sessions, Google
// account and passkeys go with it.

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
