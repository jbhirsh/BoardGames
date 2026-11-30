import { KW } from './keywords';
import type { DetailSection, ExtraRulebook, Game, GroupId, KeywordId, SubGame, SubGameKind } from './types';

// The collection as the games query answers it (Query.games's `collection`,
// #290's part 4, in data/seed.json's shape), turned into the `Game`s the
// page reads (GamesProvider, through utils/collectionAnswer.ts, which also
// leaves out what this build lacks). Pure, and in src/data so e2e may use it
// too. A game's box art and rulebooks are named by their keys: each
// rulebook's PDF is /rules/<key>.pdf. A keyword this build doesn't know (one added since it was
// built) is left off, as the wishlist's are. The group and kind are the
// API's, held to the same lists as the app's (api/_db/collectionRules.ts).

/** A rulebook tab as the answer lists it: a game's own has `sub` and `slug` null. */
export interface AnsweredRulebook {
  key: string;
  /** The game inside it the rulebook is for. */
  sub: string | null;
  /** A further rulebook's name. */
  slug: string | null;
  label: string | null;
}

/** What a game and a game inside one both carry, as the answer gives it. */
interface AnsweredTable {
  name: string;
  players: string;
  minPlayers: number;
  maxPlayers: number;
  dur: string;
  minutes: number;
  short: string;
  video: string;
  bggId: number | null;
  detail: DetailSection[];
}

export interface AnsweredSubGame extends AnsweredTable {
  slug: string;
  kind: SubGameKind;
  description: string | null;
}

/** A collection game as the games query answers it. */
export interface AnsweredGame extends AnsweredTable {
  id: string;
  status: 'OWNED' | 'ARRIVING';
  arriving: string | null;
  group: GroupId;
  description: string;
  keywords: readonly string[];
  image: string;
  bggSummary: boolean;
  houseRules: NonNullable<Game['houseRules']>;
  rulebooks: AnsweredRulebook[];
  subgames: AnsweredSubGame[];
}

const pdf = (key: string) => `/rules/${key}.pdf`;

/** A game's or a game inside one's rulebooks (`sub` null for the game's own), as `Game` holds them. */
function rulesOf(books: AnsweredRulebook[], sub: string | null): Pick<SubGame, 'rules' | 'rulesLabel' | 'moreRules'> {
  const own = books.find((r) => r.sub === sub && r.slug === null);
  const more = books.flatMap((r): ExtraRulebook[] =>
    r.sub === sub && r.slug !== null ? [{ slug: r.slug, label: r.label ?? r.slug, pdf: pdf(r.key) }] : [],
  );
  return {
    ...(own ? { rules: pdf(own.key) } : {}),
    ...(own?.label ? { rulesLabel: own.label } : {}),
    ...(more.length > 0 ? { moreRules: more } : {}),
  };
}

/** The fields a game and a game inside one share, in `Game`'s names. */
const table = (t: AnsweredTable) => ({
  name: t.name,
  players: t.players,
  min: t.minPlayers,
  max: t.maxPlayers,
  dur: t.dur,
  mins: t.minutes,
  short: t.short,
  yt: t.video,
  ...(t.bggId === null ? {} : { bgg: t.bggId }),
});

function subGame(s: AnsweredSubGame, books: AnsweredRulebook[]): SubGame {
  return {
    ...table(s),
    slug: s.slug,
    kind: s.kind,
    ...(s.description === null ? {} : { desc: s.description }),
    ...(s.detail.length > 0 ? { detail: s.detail } : {}),
    ...rulesOf(books, s.slug),
  };
}

/** One answered game as the page reads it. */
export function collectionGame(g: AnsweredGame): Game {
  return {
    ...table(g),
    slug: g.id,
    desc: g.description,
    kw: g.keywords.filter((k): k is KeywordId => Object.hasOwn(KW, k)),
    img: g.image,
    group: g.group,
    detail: g.detail,
    ...(g.bggSummary ? { bggSummary: true } : {}),
    // A game on its way has the field, empty when it has no due label (the owner may leave it out).
    ...(g.status === 'ARRIVING' ? { arriving: g.arriving ?? '' } : {}),
    ...(g.houseRules.length > 0 ? { houseRules: g.houseRules } : {}),
    ...rulesOf(g.rulebooks, null),
    ...(g.subgames.length > 0 ? { subgames: g.subgames.map((s) => subGame(s, g.rulebooks)) } : {}),
  };
}
