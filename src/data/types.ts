export type DurationCategory = 'quick' | 'medium' | 'long';
export type GroupId = 'social' | 'word' | 'party' | 'strat' | 'coop';
export type KeywordId =
  | 'social'
  | 'bluffing'
  | 'deduction'
  | 'strategy'
  | 'negotiation'
  | 'abstract'
  | 'deck-building'
  | 'cooperative'
  | 'team'
  | 'party'
  | 'adult'
  | 'active'
  | 'creative'
  | 'card-game'
  | 'word'
  | 'family'
  | 'classic'
  | 'thematic'
  | 'hidden-roles'
  | 'quick-play';

/**
 * What a game inside another one is: an expansion adds rules or pieces, an
 * extension adds seats, a version is a complete game of its own in the same
 * line (Ticket to Ride - Europe), and a card game is one played with the
 * parent's deck.
 */
export type SubGameKind = 'expansion' | 'extension' | 'version' | 'card-game';

/** A piece or card a rulebook names that our box has another for. */
export interface RulebookChange {
  says: string;
  use: string;
}

/** A further rulebook for a game or a game inside one; its tab is `label`. */
export interface ExtraRulebook {
  slug: string;
  label: string;
  pdf: string;
  /** The PDF's size in bytes, where the games answer says. */
  bytes?: number;
  /** Where our box differs from it (#663). */
  changes?: RulebookChange[];
}

/** One of our table's changes to a game's printed rules. */
interface HouseRule {
  name: string;
  /** What to do, in plain text. */
  text: string;
}

/**
 * One section of a game's long write-up (`detail`), the part a card's More
 * and an open list row show: a heading over a paragraph of plain text.
 */
export interface DetailSection {
  heading: string;
  body: string;
}

/**
 * What a game and a game inside one both carry: who and how long it plays
 * for, its line and video, its rulebooks, awards and write-up.
 */
interface TableInfo extends Pick<Filterable, 'name' | 'min' | 'max' | 'dur' | 'mins' | 'bgg' | 'weight'> {
  /**
   * Names its rulebook in storage (#384): a game's is rules/<slug>.pdf, and a
   * game inside one, whose slug is unique within the game,
   * rules/<game>.<slug>.pdf.
   */
  slug: string;
  players: string;
  short: string;
  yt: string;
  /**
   * The address of its PDF. Absent on a game inside another when no rulebook
   * is bundled (the rules came in the box), and on one whose file the
   * indexing run hasn't seen.
   */
  rules?: string;
  /** The size of `rules` in bytes, where the games answer says. */
  rulesBytes?: number;
  /** Where our box differs from `rules` (#663); absent where it doesn't. */
  rulesChanges?: RulebookChange[];
  /**
   * The rules page's tab for `rules`; when absent, a game's says "Base
   * game" ("Overview" for a deck) and a game inside one's its name.
   */
  rulesLabel?: string;
  /**
   * Further rulebooks for the same game, each a tab after its own, such as
   * Hogwarts Battle's sheets for Games 2 to 7 or the Monster Box's for
   * Boxes 2 to 4. Their slugs share the game's namespace, at
   * /rules/<game>.<slug>.pdf. They build on its rules and on each other,
   * so the rules assistant reads the one on screen and those before it.
   */
  moreRules?: ExtraRulebook[];
  /** Its honours, BoardGameGeek's and the owner's, from the games query (utils/bggInfo.ts); none until it answers. */
  awards?: Award[];
  /** The long write-up, a section at a time (a game inside one shows it under `desc`). */
  detail?: DetailSection[];
}

/**
 * A game that lives under another one: Catan's add-ons, or the games a deck of
 * cards plays. Each has its own players, time, video and (usually) rulebook, so
 * the filters can find the parent through it. A deck's games and versions
 * have a weight; add-ons don't.
 */
export interface SubGame extends TableInfo {
  kind: SubGameKind;
  /** Its own box art in storage, and the colour of its outer edge; absent shows its game's. */
  img?: string;
  imgEdge?: string;
  /** The fuller description its row opens to, after `short`. */
  desc?: string;
  /** Its own keywords, in the vocabulary's order; none when it takes its game's. */
  kw?: KeywordId[];
}

/**
 * What the filter bar, search and sort need. Both owned games and wishlist
 * entries satisfy it, so one filter pipeline serves the Own and Want views.
 */
export interface Filterable {
  name: string;
  desc: string;
  min: number;
  max: number;
  dur: string;
  mins: number;
  kw: KeywordId[];
  /**
   * BoardGameGeek id. A game's difficulty, awards and (where it takes one)
   * summary are what BGG says about this id, from the games query's
   * `bgg_info` (utils/bggInfo.ts); its box art is fetched by it too
   * (`npm run box-art`).
   */
  bgg?: number;
  /** A role-playing game's BoardGameGeek item id: no `bgg`, so none of what that id brings; it only marks the match. */
  rpg?: number;
  /**
   * How heavy it is to learn: BoardGameGeek's community weight, 1 (light)
   * to 5 (heavy), set from `bgg` by the games query, never typed in; shown
   * as Light, Medium or Heavy with the number. Absent where BGG has no
   * rating, until the query answers, and on a deck, whose games each carry
   * their own.
   */
  weight?: number;
  /** Games inside this one; the filters match the item when it or any of these fits. */
  subgames?: SubGame[];
}

export interface Game extends Filterable, TableInfo {
  /**
   * Box art, the address of its file in storage (#384). Absent until the
   * indexing run has seen the file, so the art's place shows empty rather
   * than a broken image.
   */
  img?: string;
  /** The colour of the art's outer edge, `#rrggbb`, once the indexing run has read it. */
  imgEdge?: string;
  /**
   * Its own rulebook's PDF. A game the owner moved from the wishlist on the
   * site has none, on its way or on the shelf, and its Rules link searches
   * the web instead; so may a game on its way from the import, and one whose
   * file the indexing run hasn't seen (api/_db/collectionRules.ts holds every
   * other imported game on the shelf to a rulebook, and scripts/index-files.ts
   * each rulebook to its file).
   */
  rules?: string;
  /**
   * The ways we play it differently from the printed rules, listed above the
   * rulebook on every tab of its rules page (an add-on's tabs included, since
   * it is played on top of the game).
   */
  houseRules?: HouseRule[];
  group: GroupId;
  detail: DetailSection[];
  /**
   * Its card and row take BoardGameGeek's one-line summary in place of
   * `short`, the owner's pick (#290), where BGG has one; `short` stays
   * the fallback.
   */
  bggSummary?: true;
  /**
   * Set exactly when a game we've bought hasn't come yet: when it's due
   * ("December 2", "December 2027"), or empty when the owner gave no date.
   * Such a game is listed under Coming Soon, below the
   * collection, and stays out of the collection itself: its count, filters,
   * covers and the random pick (GamesProvider splits them by the game's
   * status). Cleared when it arrives.
   */
  arriving?: string;
}

/**
 * Where the collection stands, as the games query brings it: still out
 * (`loading`), in (`loaded`), or settled with none to show (`failed`: no
 * answer at all, or a saved answer from before the query carried it).
 */
export type CollectionStatus = 'loading' | 'loaded' | 'failed';

/** The collection as the games query's answer stands (GamesProvider's, in part). */
export interface CollectionAnswer {
  /** The games on the shelf; empty until it is `loaded`. */
  collection: readonly Game[];
  /** The games on their way. */
  comingSoon: readonly Game[];
  collectionStatus: CollectionStatus;
}

export type WishlistType = 'two-player' | 'coop' | 'strategy' | 'heavy' | 'party' | 'suggested';
/** The sections the owner can file a game under: every type but the friends' one. */
export type WishlistSection = Exclude<WishlistType, 'suggested'>;

/**
 * One of a game's honours: BoardGameGeek's (utils/bggInfo.ts), or a win the
 * owner confirmed that BGG doesn't list. `result` is "Winner" for a win,
 * otherwise how it placed ("Nominee", "Finalist", "Recommended", "2nd Place").
 */
export interface Award {
  name: string;
  year?: number;
  result: string;
  /** One the owner added by hand, which the edit sheet can change. */
  own?: boolean;
}

/** Every wishlist entry, from the games query (context/GamesContext.tsx), whichever way it got there. */
export interface WishlistItem extends Filterable {
  id: string;
  yt: string;
  players: string;
  type: WishlistType;
  awards: Award[];
  /** Its one line: BoardGameGeek's summary, else the description's first sentence. */
  short?: string;
  /** Box art: a file the site serves, or a BoardGameGeek thumbnail for a game added on the site. */
  img?: string;
  /** The colour of the art's outer edge, `#rrggbb`, once the indexing run has read it. */
  imgEdge?: string;
  /** Set on approved friend suggestions: the display name that suggested it. */
  suggestedBy?: string;
  /**
   * The game this one adds to, by name, when it is an expansion. A name in
   * the collection is marked as owned, so nobody votes for it thinking it
   * plays on its own.
   */
  expands?: string;
  /** `version` when it is another version of that game (Pandemic Legacy of Pandemic), else it is an expansion of it. */
  expandsKind?: 'version';
  /** Written into the site, a friend's approved suggestion, or a game the owner added. */
  source: 'curated' | 'friend' | 'owner';
  /** The description on its own, without a friend's quoted note, for the owner's edit form. */
  blurb: string;
  /** The year its BoardGameGeek entry says it came out, when it has one. */
  year?: number;
  /** Its write-up, a section at a time (#456); empty until one is published. */
  detail?: DetailSection[];
  /** Its own rulebook's PDF, once the owner approved one found for it (#456), with its size, tab label and further rulebooks. */
  rules?: string;
  rulesBytes?: number;
  rulesChanges?: RulebookChange[];
  rulesLabel?: string;
  moreRules?: ExtraRulebook[];
}

/** The most minutes a game may take to show under the duration filter. */
export type TimeBudget = 15 | 30 | 60;
export type DurationFilter = 'all' | TimeBudget;
/** The list view's sortable columns; `weight` (difficulty) is the collection's alone. */
export type SortColumn = 'name' | 'players' | 'dur' | 'weight';
/** A click on a column header sorts by it one way, a second click the other. */
export type ColumnSort = `${SortColumn}-${'asc' | 'desc'}`;
/**
 * The filter bar's sorts, the only ones a link carries. `votes` (most voted
 * first) is the wishlist's alone: the collection has no votes.
 */
export type BaseSort = 'az' | 'group' | 'quick' | 'long' | 'votes';
export type SortMode = BaseSort | ColumnSort;
export type ViewMode = 'grid' | 'list';
/** Which list the filter bar drives: the games we own or the ones we want. */
export type CollectionMode = 'own' | 'want';
export type KeywordMode = 'and' | 'or';

/**
 * The filter bar's state, mirrored to the URL (utils/filterUrl.ts) so a view
 * can be shared. `duration` is a time budget (d=15|30|60): a game fits by
 * its own `mins`, quick ones included; its Quick, Medium or Long bucket only
 * colours its time pill (utils/duration.ts). `collection` (c=want) picks the
 * list the section shows and the keyword counts tally; Clear all keeps it.
 */
export interface FilterState {
  duration: DurationFilter;
  players: number;
  keywords: Set<KeywordId>;
  keywordMode: KeywordMode;
  search: string;
  sort: SortMode;
  /** The filter bar's sort, which a column sort sits on and Clear all returns to. */
  baseSort: BaseSort;
  view: ViewMode;
  collection: CollectionMode;
}
