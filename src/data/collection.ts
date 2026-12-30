import { KW } from './keywords';
import { deckIconEdge, deckIconUrl } from './deckIcons';
import type { DetailSection, ExtraRulebook, Game, GroupId, KeywordId, SubGame, SubGameKind } from './types';
import { must } from '../../shared/must.ts';

// Turns the games query's collection (#290, shaped like test-fixtures/game-room.fixture.json) into
// `Game`s (utils/collectionAnswer.ts). Pure, for e2e too. Unindexed art and PDFs (#384) are null or
// absent. Unknown keywords are dropped; groups and kinds match api/_db/collectionRules.ts.

/** A rulebook tab as the answer lists it: a game's own has `sub` and `slug` null. */
export interface AnsweredRulebook {
  key: string;
  /** The game inside it the rulebook is for. */
  sub: string | null;
  /** A further rulebook's name. */
  slug: string | null;
  label: string | null;
  /** PDF address, size and hash; null before indexing, absent in pre-move answers. */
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
 * A game's (`sub` null) or inner game's rulebooks, only those with PDFs, as fileless tabs open
 * nothing.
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
      ? { img: must(deckIconUrl('card-deck')), imgEdge: must(deckIconEdge('card-deck')) }
      : {
          ...(g.art ? { img: g.art.url } : {}),
          ...(g.art?.edge ? { imgEdge: g.art.edge } : {}),
        }),
    group: g.group,
    detail: g.detail,
    ...(g.bggSummary ? { bggSummary: true } : {}),
    // A coming game has the field, empty without a due label.
    ...(g.status === 'ARRIVING' ? { arriving: g.arriving ?? '' } : {}),
    ...(g.houseRules.length > 0 ? { houseRules: g.houseRules } : {}),
    ...rulesOf(g.rulebooks, null),
    ...(g.subgames.length > 0 ? { subgames: g.subgames.map((s) => subGame(s, g.rulebooks)) } : {}),
  };
}
