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
 * An inner game: expansion (adds), extension (adds seats), version (complete, same line), or card
 * game (parent's deck).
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

/** A long write-up (`detail`) section: heading and body, shown by More and open rows. `LineText` draws the body's marks. */
export interface DetailSection {
  heading: string;
  body: string;
}

/** Shared by games and inner games: players, time, line, video, rulebooks, awards, write-up. */
interface TableInfo extends Pick<Filterable, 'name' | 'min' | 'max' | 'dur' | 'mins' | 'bgg' | 'weight'> {
  /**
   * Names its stored rulebook (#384): rules/<slug>.pdf, or rules/<game>.<slug>.pdf for inner games.
   */
  slug: string;
  players: string;
  short: string;
  yt: string;
  /** PDF address. Absent for inner games without a bundled rulebook, or unindexed. */
  rules?: string;
  /** The size of `rules` in bytes, where the games answer says. */
  rulesBytes?: number;
  /** Where our box differs from `rules` (#663); absent where it doesn't. */
  rulesChanges?: RulebookChange[];
  /** The `rules` tab name; default "Base game" ("Overview" for decks), inner games their name. */
  rulesLabel?: string;
  /**
   * More rulebooks, each a tab (Hogwarts Battle's Games 2–7, Monster Box 2–4), at
   * /rules/<game>.<slug>.pdf in the game's namespace. They build cumulatively; the assistant reads
   * up to the one shown.
   */
  moreRules?: ExtraRulebook[];
  /** Its honours, BoardGameGeek's and the owner's, from the games query (utils/bggInfo.ts); none until it answers. */
  awards?: Award[];
  /** The long write-up, a section at a time (a game inside one shows it under `desc`). */
  detail?: DetailSection[];
}

/**
 * A game under another (add-ons, a deck's games), with its own players, time and rulebook, so
 * filters find the parent. Deck games and versions have weights; add-ons don't.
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
   * BGG id: difficulty, awards and summary come from `bgg_info` (utils/bggInfo.ts); box art too
   * (`npm run box-art`).
   */
  bgg?: number;
  /** A role-playing game's BoardGameGeek item id: no `bgg`, so none of what that id brings; it only marks the match. */
  rpg?: number;
  /**
   * BGG weight 1–5 from `bgg`, never typed, shown Light/Medium/Heavy with number. Absent without
   * rating, before the answer, and on decks (games carry their own).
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
   * Its rulebook PDF. Site-moved games have none (Rules searches the web); coming or unindexed imports
   * may lack it. api/_db/collectionRules.ts holds other imported shelf games to one.
   */
  rules?: string;
  /** Our house variations, above the rulebook on every tab, add-on tabs included. */
  houseRules?: HouseRule[];
  group: GroupId;
  detail: DetailSection[];
  /**
   * Card and row use BGG's one-line summary instead of `short` (owner's pick, #290), falling back
   * to `short`.
   */
  bggSummary?: true;
  /**
   * Set exactly for bought, unarrived games: due date text, or empty. Listed under Coming Soon,
   * outside the collection's count, filters, covers and random pick (GamesProvider splits by
   * status). Cleared on arrival.
   */
  arriving?: string;
}

/**
 * The collection's query state: `loading`, `loaded`, or `failed` (no answer, or a saved answer
 * predating it).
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
  /** Its rulebook PDF once the owner approved a found one (#456), with size, tab label and further books. */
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
export type SortColumn = 'name' | 'players' | 'dur' | 'weight' | 'votes';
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
 * Filter state, mirrored to the URL (utils/filterUrl.ts) for sharing. `duration` budgets
 * (d=15|30|60) fit by `mins`; Quick/Medium/Long only colors pills (utils/duration.ts). `collection`
 * (c=want) picks the list and keyword counts; Clear all keeps it.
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
