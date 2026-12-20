// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  bggInfoRow,
  checked,
  gameRow,
  isIsoDay,
  ownerAwardRow,
  playPlayerRow,
  playRow,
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
      '  honours.0.name: An honor has a name',
      '  honours.0.year: An honor’s year is a whole number',
      '  honours.0.result: An honor has a result',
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

  it('hold box art to a served file or an https link, all of it', () => {
    const ok = (image: string) => problems(gameRow, { ...game, image });
    for (const image of ['/images/wishlist/azul.jpg', 'https://x', 'https://example.com/a.jpg?w=1']) {
      expect(ok(image), image).toEqual([]);
    }
    const refused = '  image: Box art is a file the site serves or an https link';
    for (const image of [
      '/images/wishlist/azul.jpg extra',
      'see https://example.com/a.jpg',
      'x/images/wishlist/azul.jpg',
      'https://',
      'https:// ',
      'https://a b',
    ]) {
      expect(ok(image), image).toEqual([refused]);
    }
  });

  it('hold the fewest and most players to whole numbers from 1 to 99, the fewest not above the most', () => {
    expect(problems(gameRow, { ...game, minPlayers: 1, maxPlayers: 99 })).toEqual([]);
    expect(problems(gameRow, { ...game, minPlayers: 3, maxPlayers: 3 })).toEqual([]);
    expect(problems(gameRow, { ...game, minPlayers: 0, maxPlayers: 100 })).toEqual([
      '  minPlayers: The fewest players is at least 1',
      '  maxPlayers: The most players is at most 99',
    ]);
    // Only that each is refused: the message for a fraction is zod's own (the
    // `.int(...)` text here is never the one shown, as the column is already an integer).
    expect(problems(gameRow, { ...game, minPlayers: 1.5, maxPlayers: 2.5 })).toHaveLength(2);
    expect(problems(gameRow, { ...game, minPlayers: 5, maxPlayers: 4 })).toEqual([
      "  maxPlayers: The fewest players can't be more than the most",
    ]);
  });

  it('hold a due label to 1 to 40 characters', () => {
    const due = (arriving: string) => problems(gameRow, { ...game, arriving });
    expect(due('Soon')).toEqual([]);
    expect(due('x'.repeat(40))).toEqual([]);
    expect(due('')).toEqual(['  arriving: Say when it is due, or leave it out']);
    expect(due('x'.repeat(41))).toEqual(['  arriving: A due label can be at most 40 characters']);
  });

  it('say which part of a game’s box art is missing when only its hash is given, without throwing', () => {
    expect(problems(gameRow, { ...game, artHash: '0123456789ab' })).toEqual([
      '  artHash: Box art has both its path and its hash, or neither',
    ]);
  });

  it('let a suggestion be decided at or after the moment it was made, or not at all', () => {
    expect(problems(suggestionRow, { ...suggestion, decidedAt: 2_000 })).toEqual([]);
    expect(problems(suggestionRow, { ...suggestion, decidedAt: 3_000 })).toEqual([]);
    expect(problems(suggestionRow, { ...suggestion, decidedAt: null })).toEqual([]);
  });

  it('hold a suggestion’s id to sug- and up to 60 lowercase letters, digits and dashes, all of it', () => {
    const id = (value: string) => problems(suggestionRow, { ...suggestion, id: value });
    const refused = ["  id: A suggestion's id is sug- then lowercase letters, digits and dashes"];
    expect(id(`sug-${'a'.repeat(60)}`)).toEqual([]);
    for (const bad of ['xsug-1a2b', 'sug-1a2b!', `sug-${'a'.repeat(61)}`, 'sug-', 'sug-A']) {
      expect(id(bad), bad).toEqual(refused);
    }
  });

  it('hold a vote to a game id and a browser id', () => {
    expect(problems(voteRow, { gameId: 'Azul!', anonId: 'x' })).toEqual([
      "  gameId: A game's id is lowercase letters, digits and dashes",
      "  anonId: A browser's id is 8 to 64 letters, digits and dashes",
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

  it('refuse a poll that lists a game twice', () => {
    expect(problems(pollRow, { ...poll, games: ['azul', 'azul'] })).toEqual(['  games: A game is listed once']);
  });

  it('hold a logged play to a UUID, a game, a part that is empty or a slug, and a real day', () => {
    const uuid = '0b7f4c1e-6a1d-4c3a-9a55-1f2e3d4c5b6a';
    const play = { id: uuid, gameId: 'azul', playedOn: '2026-12-19', createdAt: 1 };
    expect(problems(playRow, play)).toEqual([]);
    for (const part of ['', 'hearts', null, undefined]) expect(problems(playRow, { ...play, part })).toEqual([]);
    for (const part of ['Hearts', '-hearts', 'hearts!', 'a b', 'x'.repeat(65)])
      expect(problems(playRow, { ...play, part }), part).toEqual(["  part: A game's part is empty or a slug"]);
    for (const id of [`x${uuid}`, `${uuid}x`, uuid.toUpperCase()])
      expect(problems(playRow, { ...play, id }), id).toEqual(["  id: A play's id is a UUID"]);
    expect(problems(playRow, { ...play, playedOn: '2026-02-30' })).toEqual([
      '  playedOn: A date is a real day, written YYYY-MM-DD',
    ]);
  });

  it('take a played-on date only as a real day, written YYYY-MM-DD', () => {
    expect(['2026-12-19', '2024-02-29'].map(isIsoDay)).toEqual([true, true]);
    expect(['2026-02-29', '2026-13-01', 'x2026-12-19', '2026-12-19x', '2026-12-1', '19/12/2026'].map(isIsoDay)).toEqual(
      [false, false, false, false, false, false],
    );
  });

  it("hold a play's player to a trimmed plain name of 1 to 24, a score within a million and a place below 20", () => {
    const player = { playId: 'p', position: 19, name: 'Jess', score: -12.5, won: true };
    expect(problems(playPlayerRow, player)).toEqual([]);
    expect(problems(playPlayerRow, { ...player, score: null })).toEqual([]);
    expect(problems(playPlayerRow, { ...player, position: 20 })).toEqual(['  position: A play has at most 20 players']);
    expect(problems(playPlayerRow, { ...player, name: ' Jess' })).toEqual([
      "  name: A name doesn't start or end with a space",
    ]);
    expect(problems(playPlayerRow, { ...player, name: 'Je\u0000ss' })).toEqual(['  name: A name is plain text']);
    expect(problems(playPlayerRow, { ...player, score: -1_000_001 })).toEqual([
      '  score: A score is at least -1,000,000',
    ]);
  });
});
