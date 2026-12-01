// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  bggInfoRow,
  checked,
  gameRow,
  ownerAwardRow,
  pollBallotRow,
  pollGameRow,
  pollRow,
  rateLimitRow,
  suggestionRow,
  voteRow,
} from '../../api/_db/validation';

const game = {
  id: 'azul',
  name: 'Azul',
  status: 'wanted',
  source: 'curated',
  minPlayers: 2,
  maxPlayers: 4,
  minutes: 45,
  description: 'Tiles.',
  keywords: ['abstract'],
};
const suggestion = {
  id: 'sug-1a2b',
  gameName: 'Azul',
  name: 'Sam',
  note: '',
  status: 'approved',
  source: 'friend',
  createdAt: 2_000,
};

/** The messages `checked` gives for `value`, one per broken rule. */
function problems(schema: Parameters<typeof checked>[0], value: unknown): string[] {
  try {
    checked(schema, value, 'it');
    return [];
  } catch (e) {
    return (e as Error).message.split('\n').slice(1);
  }
}

describe('the rows the database takes', () => {
  it('pass as they are when they keep every rule', () => {
    expect(checked(gameRow, game, 'it')).toEqual(game);
    expect(checked(suggestionRow, suggestion, 'it')).toEqual(suggestion);
    expect(checked(voteRow, { gameId: 'azul', anonId: 'anon-aaaaaaaa' }, 'it')).toEqual({
      gameId: 'azul',
      anonId: 'anon-aaaaaaaa',
    });
  });

  it("name each rule a game breaks, in the site's words", () => {
    expect(
      problems(gameRow, {
        ...game,
        id: 'Azul!',
        name: 'A',
        minutes: 601,
        keywords: ['abstract', 'abstract'],
        section: 'suggested',
        image: 'http://example.com/a.jpg',
      }),
    ).toEqual([
      "  id: A game's id is lowercase letters, digits and dashes",
      "  name: A game's name needs at least 2 characters",
      '  minutes: Minutes are at most 600',
      '  keywords: A keyword is listed once',
      '  section: A section has to be one of the wishlist’s',
      '  image: Box art is a file the site serves or an https link',
    ]);
  });

  it("hold a collection game's group and place, which their columns don't", () => {
    const owned = { ...game, status: 'owned', collectionGroup: 'strat', position: 0 };
    expect(checked(gameRow, owned, 'it')).toEqual(owned);
    expect(problems(gameRow, { ...owned, collectionGroup: 'heavy', position: -1 })).toEqual([
      '  collectionGroup: A group has to be one of the collection’s',
      '  position: A place in the order is 0 or more',
    ]);
  });

  it("hold a game's box art in Blob to a path and the hash that names it", () => {
    const art = { ...game, artPath: 'art/azul-0123456789ab.webp', artHash: '0123456789ab' };
    expect(checked(gameRow, art, 'it')).toEqual(art);
    expect(problems(gameRow, { ...game, artPath: 'art/azul-0123456789ab.webp' })).toEqual([
      '  artHash: Box art has both its path and its hash, or neither',
    ]);
    expect(problems(gameRow, { ...art, artHash: 'ffffffffffff' })).toEqual([
      "  artPath: Box art's path names its hash",
    ]);
    expect(problems(gameRow, { ...game, artPath: '/images/azul.webp', artHash: 'xyz' })).toEqual([
      '  artPath: Box art is a file under art/ named by its game and hash',
      '  artHash: A hash is 12 hex digits',
      "  artPath: Box art's path names its hash",
    ]);
  });

  it("hold BoardGameGeek's data, the owner's awards and the counters to their shapes", () => {
    const info = {
      bggId: 13,
      name: 'Catan',
      summary: 'Trade, build and settle.',
      honours: [{ name: 'Spiel des Jahres', year: 1995, result: 'Winner' }],
      weight: 2.28,
      fetchedAt: 1,
    };
    expect(checked(bggInfoRow, info, 'it')).toEqual(info);
    expect(
      problems(bggInfoRow, { ...info, bggId: 0, weight: 0.5, honours: [{ name: '', year: 1.5, result: '' }] }),
    ).toEqual([
      '  bggId: A BoardGameGeek id is above 0',
      '  honours.0.name: An honour has a name',
      '  honours.0.year: An honour’s year is a whole number',
      '  honours.0.result: An honour has a result',
      '  weight: A weight is from 1 (light)',
    ]);
    expect(problems(ownerAwardRow, { bggId: 13, name: 'Dice Tower Best Game', year: 1800 })).toEqual([
      '  year: An award’s year is 1900 or later',
    ]);
    expect(problems(rateLimitRow, { key: '', windowStart: 0, count: -1, expiresAt: 0 })).toEqual([
      '  key: A counter has a key',
      "  count: A count can't be negative",
    ]);
  });

  it("hold a suggestion's decision after it was made", () => {
    expect(problems(suggestionRow, { ...suggestion, decidedAt: 1_000 })).toEqual([
      "  decidedAt: A suggestion can't be decided before it was made",
    ]);
  });

  it('say so when what arrives is no row at all', () => {
    const [only, ...more] = problems(voteRow, null);
    expect(only).toMatch(/^ {2}\(row\): /);
    expect(more).toEqual([]);
  });
});

describe('the poll rows', () => {
  const poll = { id: '0123456789abcdef', title: 'Game night', games: ['azul'], closesAt: 1_000 };
  const ballot = { pollId: poll.id, anonId: 'anon-aaaaaaaa', name: 'Sam', picks: ['azul', 'bgg:266192'] };
  const added = {
    pollId: poll.id,
    key: 'bgg:266192',
    name: 'Wingspan',
    players: '1–5',
    dur: '1 hr 10 min',
    img: null,
    awards: [],
    addedBy: 'Dana',
  };

  it('pass as they are when they keep every rule', () => {
    expect(checked(pollRow, poll, 'it')).toEqual(poll);
    expect(checked(pollBallotRow, ballot, 'it')).toEqual(ballot);
    expect(checked(pollGameRow, added, 'it')).toEqual(added);
  });

  it('name each rule they break', () => {
    expect(problems(pollRow, { ...poll, id: 'XYZ', games: [], title: '' })).toEqual(
      expect.arrayContaining([
        expect.stringContaining('16 hex'),
        expect.stringContaining('at least one game'),
        expect.stringContaining('has a title'),
      ]),
    );
    expect(problems(pollBallotRow, { ...ballot, name: '<b>', picks: ['azul', 'azul'] }).length).toBe(2);
    expect(problems(pollGameRow, { ...added, key: 'Bad Key', img: 'ftp://x' }).length).toBe(2);
  });
});
