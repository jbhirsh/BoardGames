import { KW } from './keywords';
import { deckIconEdge, deckIconUrl } from './deckIcons';
import type { DetailSection, ExtraRulebook, Game, GroupId, KeywordId, SubGame, SubGameKind } from './types';

// The collection as the games query answers it (Query.games's `collection`,
// #290's part 4, in test-fixtures/game-room.fixture.json's shape), turned into the `Game`s the
// page reads (GamesProvider, through utils/collectionAnswer.ts). Pure, and in
// src/data so e2e may use it too. A game's box art and each rulebook's PDF
// are in storage (#384), at the addresses the answer gives: a game or a
// rulebook the indexing run hasn't seen yet has none (null, or absent from
// an answer saved before the files moved), and the page shows it with no art
// or no PDF, as a game on its way is. A keyword this build doesn't know (one
// added since it was built) is left off, as the wishlist's are. The group and
// kind are the API's, held to the same lists as the app's
// (api/_db/collectionRules.ts).

/** A rulebook tab as the answer lists it: a game's own has `sub` and `slug` null. */
export interface AnsweredRulebook {
  key: string;
  /** The game inside it the rulebook is for. */
  sub: string | null;
  /** A further rulebook's name. */
  slug: string | null;
  label: string | null;
  /** Where its PDF is, its size in bytes and its hash; null before the indexing run, absent from an answer saved before the files moved. */
  url?: string | null;
  size?: number | null;
  hash?: string | null;
  /** Where our box differs from it; null or absent where it doesn't. */
  changes?: ReadonlyArray<{ says: string; use: string }> | null;
}

/** A game's box art in storage. */
interface AnsweredArt {
  url: string;
  hash: string;
  edge?: string | null;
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
  /** The owner's researched difficulty where BGG has none; absent from an answer saved before it. */
  weight?: number | null;
  detail: DetailSection[];
}

export interface AnsweredSubGame extends AnsweredTable {
  slug: string;
  kind: SubGameKind;
  description: string | null;
  keywords: string[];
  /** Its own box art in storage; null or absent shows its game's. */
  art?: AnsweredArt | null;
}

/** A collection game as the games query answers it. */
export interface AnsweredGame extends AnsweredTable {
  id: string;
  /** A role-playing game's BoardGameGeek item, matched with no board-game id. */
  rpgId?: number | null;
  status: 'OWNED' | 'ARRIVING';
  arriving: string | null;
  group: GroupId;
  description: string;
  keywords: readonly string[];
  /** The art as it was before the files moved: a path no longer served, which the page ignores. */
  image: string;
  /** Its box art in storage; null before the indexing run, absent from an answer saved before the files moved. */
  art?: AnsweredArt | null;
  bggSummary: boolean;
  houseRules: NonNullable<Game['houseRules']>;
  rulebooks: AnsweredRulebook[];
  subgames: AnsweredSubGame[];
}

const changesOf = (book: AnsweredRulebook) =>
  book.changes ? { changes: book.changes.map(({ says, use }) => ({ says, use })) } : {};

/**
 * A game's or a game inside one's rulebooks (`sub` null for the game's own),
 * as `Game` holds them: only those the answer gives a PDF for, as a tab with
 * no file would open nothing.
 */
export function rulesOf(
  books: AnsweredRulebook[],
  sub: string | null,
): Pick<SubGame, 'rules' | 'rulesBytes' | 'rulesChanges' | 'rulesLabel' | 'moreRules'> {
  const own = books.find((r) => r.sub === sub && r.slug === null && r.url);
  const more = books.flatMap((r): ExtraRulebook[] =>
    r.sub === sub && r.slug !== null && r.url
      ? [
          {
            slug: r.slug,
            label: r.label ?? r.slug,
            pdf: r.url,
            ...(r.size == null ? {} : { bytes: r.size }),
            ...changesOf(r),
          },
        ]
      : [],
  );
  return {
    ...(own?.url ? { rules: own.url, ...(own.size == null ? {} : { rulesBytes: own.size }) } : {}),
    ...(own?.url && own.changes ? { rulesChanges: own.changes.map(({ says, use }) => ({ says, use })) } : {}),
    ...(own?.url && own.label ? { rulesLabel: own.label } : {}),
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
  // BGG's weight, where it has one, replaces this (utils/bggInfo.ts).
  ...(t.weight == null ? {} : { weight: t.weight }),
});

function subGame(s: AnsweredSubGame, books: AnsweredRulebook[]): SubGame {
  return {
    ...table(s),
    slug: s.slug,
    kind: s.kind,
    ...(s.description === null ? {} : { desc: s.description }),
    ...(s.art ? { img: s.art.url } : {}),
    ...(s.art?.edge ? { imgEdge: s.art.edge } : {}),
    ...(s.keywords.some((k) => Object.hasOwn(KW, k))
      ? { kw: s.keywords.filter((k): k is KeywordId => Object.hasOwn(KW, k)) }
      : {}),
    ...(s.detail.length > 0 ? { detail: s.detail } : {}),
    ...rulesOf(books, s.slug),
  };
}

/** One answered game as the page reads it. */
export function collectionGame(g: AnsweredGame): Game {
  return {
    ...table(g),
    ...(g.rpgId == null ? {} : { rpg: g.rpgId }),
    slug: g.id,
    desc: g.description,
    kw: g.keywords.filter((k): k is KeywordId => Object.hasOwn(KW, k)),
    ...(g.id === 'card-deck'
      ? { img: deckIconUrl('card-deck')!, imgEdge: deckIconEdge('card-deck')! }
      : {
          ...(g.art ? { img: g.art.url } : {}),
          ...(g.art?.edge ? { imgEdge: g.art.edge } : {}),
        }),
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
