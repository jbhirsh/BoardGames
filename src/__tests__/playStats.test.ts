// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Game } from '../data/types';
import type { ShownPlay } from '../utils/playLog';
import {
  bestGame,
  championWords,
  coopResults,
  crownWords,
  dustNote,
  firstPlaysWords,
  gamesPlayed,
  listNames,
  missing,
  monthAfter,
  peopleInOrder,
  placeWords,
  plateWords,
  playsIn,
  rangeWords,
  resultWords,
  shelfGames,
  shelfSummary,
  sortShelf,
  standings,
  teamWords,
  tierHeight,
  towerTiers,
  unlocked,
  weeksAgo,
  type ShelfGame,
} from '../utils/playStats';

const TODAY = '2027-04-17';

const game = (slug: string, name: string, group: Game['group'] = 'strat') =>
  ({ slug, name, group, mins: 30, players: '2–4', dur: '30 min' }) as Game;
const AZUL = game('azul', 'Azul');
const CATAN = game('catan', 'Catan');
const PANDEMIC = game('pandemic', 'Pandemic', 'coop');
const DECK = {
  ...game('card-deck', 'Card Deck', 'party'),
  subgames: [{ slug: 'hearts', name: 'Hearts', kind: 'card-game' }],
} as Game;
const SHELF = [AZUL, CATAN, PANDEMIC, DECK];

/** A play as "day game players winners", players by their first letters. */
const NAMES: Record<string, string> = { J: 'Jess', S: 'Sam', P: 'Priya', T: 'Theo', j: ' jess ' };
let id = 0;
const play = (playedOn: string, gameId: string, who: string, won: string, part = ''): ShownPlay => ({
  id: `p${++id}`,
  gameId,
  part,
  playedOn,
  createdAt: null,
  players: [...who].map((c) => ({ name: NAMES[c], score: null, won: won.includes(c) })),
});

describe('which plays count', () => {
  const plays = [
    play('2027-04-02', 'azul', 'J', 'J'),
    play('2027-03-31', 'azul', 'J', 'J'),
    play('2026-04-09', 'azul', 'J', 'J'),
  ];

  it('takes this month, this year or all', () => {
    expect(playsIn(plays, 'month', TODAY)).toEqual([plays[0]]);
    expect(playsIn(plays, 'year', TODAY)).toEqual(plays.slice(0, 2));
    expect(playsIn(plays, 'all', TODAY)).toEqual(plays);
  });

  it('says which', () => {
    expect(rangeWords('month', '2026-04-09', TODAY)).toBe('in April');
    expect(rangeWords('year', '2026-04-09', TODAY)).toBe('in 2027');
    expect(rangeWords('all', '2027-04-02', TODAY)).toBe('since Apr 2');
    expect(rangeWords('all', '2026-04-09', TODAY)).toBe('since Apr 9, 2026');
    expect(rangeWords('all', TODAY, TODAY)).toBe('since today');
  });
});

describe('words', () => {
  it('lists', () => {
    expect(listNames([])).toBe('');
    expect(listNames(['Jess'])).toBe('Jess');
    expect(listNames(['Jess', 'Sam'])).toBe('Jess and Sam');
    expect(listNames(['Jess', 'Sam', 'Priya'])).toBe('Jess, Sam and Priya');
  });
});

describe('most played', () => {
  const plays = [
    play('2027-04-10', 'catan', 'JS', 'S'),
    play('2027-04-09', 'card-deck', 'JS', 'J', 'hearts'),
    play('2027-04-08', 'azul', 'JS', 'J'),
    play('2027-04-07', 'azul', 'JS', 'J'),
    play('2027-04-06', 'pandemic', 'JS', 'JS'),
  ];
  const games = gamesPlayed(plays, SHELF);

  it('puts the most played first, then the latest out, a game inside a box on its own', () => {
    expect(games.map((g) => [g.key, g.game.name, g.plays.length])).toEqual([
      ['azul', 'Azul', 2],
      ['catan', 'Catan', 1],
      ['card-deck/hearts', 'Hearts', 1],
      ['pandemic', 'Pandemic', 1],
    ]);
    expect(games[0].plays).toEqual([plays[2], plays[3]]);
  });

  it('says where each stands', () => {
    expect(games.map((g) => placeWords(games, g))).toEqual([
      'Most played',
      'Number 2 at our table',
      'Number 2 at our table',
      'Number 2 at our table',
    ]);
    expect(placeWords(games.slice(1), games[1])).toBe('Joint most played');
  });

  it('names who wins a game most, once someone stands out', () => {
    const words = (rows: [string, string][], slug = 'azul') =>
      championWords(
        gamesPlayed(
          rows.map(([who, won]) => play(TODAY, slug, who, won)),
          SHELF,
        )[0],
      );
    expect(words([['JS', 'J']])).toBe('');
    expect(
      words([
        ['JS', 'J'],
        ['JS', 'J'],
      ]),
    ).toBe('Jess wins it most, twice. ');
    expect(
      words([
        ['JS', 'J'],
        ['JS', 'J'],
        ['JS', 'J'],
        ['JS', 'S'],
      ]),
    ).toBe('Jess wins it most, 3 times. ');
    expect(
      words([
        ['JS', 'JS'],
        ['JS', 'JS'],
      ]),
    ).toBe('Jess and Sam have won 2 each. ');
    expect(
      words([
        ['JSP', 'JSP'],
        ['JSP', 'JSP'],
      ]),
    ).toBe('');
    expect(
      words(
        [
          ['JS', 'J'],
          ['JS', 'J'],
        ],
        'pandemic',
      ),
    ).toBe('');
    // A play with nobody in it has no champion.
    expect(words([['', '']])).toBe('');
  });

  it('scales the towers once the tallest would leave the page', () => {
    expect([towerTiers(10, 10), towerTiers(3, 40)]).toEqual([10, 3]);
    expect([towerTiers(40, 41), towerTiers(1, 41)]).toEqual([39, 1]);
    expect([towerTiers(80, 80), towerTiers(40, 80), towerTiers(1, 100)]).toEqual([40, 20, 1]);
    expect([tierHeight(0), tierHeight(10), tierHeight(13), tierHeight(14), tierHeight(40), tierHeight(400)]).toEqual([
      13, 13, 13, 12, 4, 4,
    ]);
  });
});

describe('who wins', () => {
  it('gives each winner of a team game the win, and ranks by wins', () => {
    const table = standings([
      play(TODAY, 'azul', 'JSPT', 'JS'),
      play(TODAY, 'azul', 'JP', 'J'),
      play(TODAY, 'azul', 'SP', 'P'),
    ]);
    expect(table).toEqual([
      { key: 'jess', name: 'Jess', wins: 2, played: 2, rank: 0 },
      { key: 'sam', name: 'Sam', wins: 1, played: 2, rank: 1 },
      { key: 'priya', name: 'Priya', wins: 1, played: 3, rank: 1 },
      { key: 'theo', name: 'Theo', wins: 0, played: 1, rank: 3 },
    ]);
  });

  it('takes names that differ in case or spaces as one person, as last written', () => {
    const table = standings([play(TODAY, 'azul', 'j', 'j'), play('2027-04-01', 'azul', 'J', 'J')]);
    expect(table).toEqual([{ key: 'jess', name: 'jess', wins: 2, played: 2, rank: 0 }]);
  });

  it('settles a level table by name', () => {
    expect(standings([play(TODAY, 'azul', 'TSJ', '')]).map((p) => p.name)).toEqual(['Jess', 'Sam', 'Theo']);
  });

  it('lists people by when they first played', () => {
    expect(peopleInOrder([play(TODAY, 'azul', 'TJ', 'T'), play('2027-04-01', 'azul', 'SJ', 'J')])).toEqual([
      'sam',
      'jess',
      'theo',
    ]);
  });

  it('says who has the crown', () => {
    const words = (who: string, won: string) => crownWords(standings([play(TODAY, 'azul', who, won)]));
    expect(words('JSP', 'S')).toBe('Sam wears the crown');
    expect(words('JSP', 'JS')).toBe('Jess and Sam share the crown');
    expect(words('JSP', 'JSP')).toBe('Too close to call');
    expect(words('JSP', '')).toBe('No crown yet');
  });

  it('finds the game a person wins most, by wins then by how often', () => {
    const games = gamesPlayed(
      [
        play(TODAY, 'azul', 'JS', 'J'),
        play(TODAY, 'azul', 'JS', 'S'),
        play(TODAY, 'azul', 'SP', 'S'),
        play(TODAY, 'catan', 'JS', 'J'),
        play(TODAY, 'card-deck', 'jT', 'j', 'hearts'),
        play(TODAY, 'card-deck', 'jT', 'j', 'hearts'),
      ],
      SHELF,
    );
    expect(bestGame('jess', games)).toMatchObject({ game: { name: 'Hearts' }, wins: 2, played: 2 });
    expect(
      bestGame(
        'jess',
        games.filter((g) => g.game.name !== 'Hearts'),
      ),
    ).toMatchObject({
      game: { name: 'Catan' },
      wins: 1,
      played: 1,
    });
    expect(bestGame('sam', games)).toMatchObject({ game: { name: 'Azul' }, wins: 2, played: 3 });
    expect(bestGame('theo', games)).toBeNull();
  });
});

describe('won together', () => {
  it('counts the co-op games won and lost, the rest left out', () => {
    const coop = [game('mysterium', 'Mysterium', 'coop'), ...SHELF];
    const games = gamesPlayed(
      [
        play(TODAY, 'pandemic', 'JS', ''),
        play(TODAY, 'pandemic', 'JS', 'JS'),
        play(TODAY, 'pandemic', 'JS', ''),
        play(TODAY, 'mysterium', 'JS', 'JS'),
        play(TODAY, 'mysterium', 'JS', 'JS'),
        play(TODAY, 'azul', 'JS', 'J'),
      ],
      coop,
    );
    expect(coopResults(games)).toMatchObject({
      games: [
        { key: 'mysterium', wins: 2, played: 2 },
        { key: 'pandemic', wins: 1, played: 3 },
      ],
      wins: 3,
      played: 5,
    });
    expect(coopResults([])).toEqual({ games: [], wins: 0, played: 0 });
    expect([teamWords(1, 1), teamWords(2, 2), teamWords(2, 3), teamWords(0, 1)]).toEqual([
      '1 team win',
      '2 team wins',
      'Won 2 of 3',
      'Won 0 of 1',
    ]);
  });
});

describe('the first plays', () => {
  it('says who won each', () => {
    expect(resultWords(play(TODAY, 'azul', 'JSP', 'JP'), false)).toBe('Jess and Priya won');
    expect(resultWords(play(TODAY, 'azul', 'JSP', ''), false)).toBe('Nobody won');
    expect(resultWords(play(TODAY, 'pandemic', 'JS', 'JS'), true)).toBe('Won together');
    expect(resultWords(play(TODAY, 'pandemic', 'JS', ''), true)).toBe('Lost together');
  });

  it('heads them by how many there are, and whether everyone has won', () => {
    const win = play(TODAY, 'azul', 'JS', 'J');
    const other = play(TODAY, 'azul', 'JS', 'S');
    expect(firstPlaysWords([])).toBe('Your first play starts the count');
    expect(firstPlaysWords([play(TODAY, 'pandemic', 'JS', 'JS')])).toBe('One play in');
    expect(firstPlaysWords([win, win])).toBe('Two plays in');
    expect(firstPlaysWords([win, other, win])).toBe("Three plays in, and everyone's won one");
    expect(firstPlaysWords([win, other, win, win])).toBe("Four plays in, and everyone's won one");
  });

  it('opens each view once the log is long enough', () => {
    const log = (n: number, first: string) => Array.from({ length: n }, () => play(first, 'azul', 'J', 'J'));
    expect(unlocked([], TODAY)).toEqual({ mostPlayed: false, podium: false, dusty: false, dustyOn: null });
    expect(unlocked(log(4, '2027-03-18'), TODAY)).toEqual({
      mostPlayed: false,
      podium: false,
      dusty: false,
      dustyOn: '2027-04-18',
    });
    expect(unlocked([...log(4, TODAY), ...log(1, '2027-03-17')], TODAY)).toEqual({
      mostPlayed: true,
      podium: false,
      dusty: true,
      dustyOn: TODAY,
    });
    expect(unlocked(log(9, TODAY), TODAY).podium).toBe(false);
    expect(unlocked(log(10, TODAY), TODAY).podium).toBe(true);
  });
});

describe('days', () => {
  it('adds a month, going to the first of the one after when it is too short', () => {
    expect(monthAfter('2026-12-20')).toBe('2027-01-20');
    expect(monthAfter('2027-01-28')).toBe('2027-02-28');
    expect(monthAfter('2027-01-31')).toBe('2027-03-01');
    expect(monthAfter('2028-01-30')).toBe('2028-03-01');
    expect(monthAfter('2027-03-31')).toBe('2027-05-01');
  });

  it('counts in weeks for a year off the table, then as any other', () => {
    expect(weeksAgo('2027-01-02', TODAY)).toBe('15 weeks ago');
    expect(weeksAgo('2026-04-18', TODAY)).toBe('52 weeks ago');
    expect(weeksAgo('2026-04-17', TODAY)).toBe('12 months ago');
  });
});

describe('the dusty shelf', () => {
  /** A game last played `months` ago, on the 17th; null for never. */
  const item = (name: string, months: number | null): ShelfGame => {
    const last = months === null ? null : new Date(Date.UTC(2027, 3 - months, 17)).toISOString().slice(0, 10);
    const plays = last === null ? [] : [play(last, name.toLowerCase(), 'J', 'J')];
    return shelfGames([game(name.toLowerCase(), name)], plays, TODAY)[0];
  };

  it('gives each game its last play, of any game in its box, and its dust', () => {
    const plays = [
      play('2027-04-16', 'card-deck', 'J', 'J', 'hearts'),
      play('2026-10-01', 'azul', 'J', 'J'),
      play('2026-01-01', 'azul', 'J', 'J'),
    ];
    expect(shelfGames(SHELF, plays, TODAY)).toEqual([
      { game: AZUL, last: '2026-10-01', months: 6, dust: 2 },
      { game: CATAN, last: null, months: null, dust: 4 },
      { game: PANDEMIC, last: null, months: null, dust: 4 },
      { game: DECK, last: '2027-04-16', months: 0, dust: 0 },
    ]);
  });

  it('gets dustier at one, four and nine months', () => {
    expect([0, 1, 3, 4, 8, 9, 30, null].map((m) => item('Azul', m).dust)).toEqual([0, 1, 1, 2, 2, 3, 3, 4]);
  });

  const mixed = [
    item('Risk', 2),
    item('Uno', null),
    item('Azul', 2),
    item('7 Wonders', 13),
    item('Catan', 0),
    item('Boggle', null),
  ];
  const names = (list: readonly ShelfGame[]) => list.map((g) => g.game.name);

  it('sorts dustiest first, just played first, or A to Z', () => {
    expect(names(sortShelf(mixed, 'dusty'))).toEqual(['Boggle', 'Uno', '7 Wonders', 'Azul', 'Risk', 'Catan']);
    expect(names(sortShelf(mixed, 'fresh'))).toEqual(['Catan', 'Azul', 'Risk', '7 Wonders', 'Boggle', 'Uno']);
    expect(names(sortShelf(mixed, 'az'))).toEqual(['7 Wonders', 'Azul', 'Boggle', 'Catan', 'Risk', 'Uno']);
    expect(names(sortShelf([item('10 Days', 1), item('7 Wonders', 1)], 'az'))).toEqual(['7 Wonders', '10 Days']);
  });

  it('misses the three games out longest ago, none of the last two weeks', () => {
    const plays = [
      play('2027-04-04', 'catan', 'J', 'J'),
      play('2027-04-03', 'azul', 'J', 'J'),
      play('2027-01-01', 'pandemic', 'J', 'J'),
    ];
    expect(missing(shelfGames(SHELF, plays, TODAY), TODAY)).toEqual([
      { game: PANDEMIC, last: '2027-01-01' },
      { game: AZUL, last: '2027-04-03' },
    ]);
    expect(
      missing(
        [1, 2, 3, 4].map((m) => item(`G${m}`, m)),
        TODAY,
      ).map((g) => g.game.name),
    ).toEqual(['G4', 'G3', 'G2']);
  });

  it('names a shelf by how long ago, or by its letters', () => {
    expect(plateWords([item('Azul', null)], 'dusty')).toBe('Never logged');
    expect(plateWords([item('Azul', 0)], 'fresh')).toBe('Played in the last month');
    expect(plateWords([item('Azul', 1), item('Uno', 1)], 'dusty')).toBe('1 month ago');
    expect(plateWords([item('Azul', 6), item('Uno', 4), item('Risk', 5)], 'dusty')).toBe('4 to 6 months ago');
    expect(plateWords([item('azul', null), item('Catan', 0), item('Risk', 5)], 'az')).toBe('A to R');
    expect(plateWords([item('Azul', null), item('Alhambra', 0)], 'az')).toBe('A');
  });

  it('says what keeps the dust off', () => {
    expect(dustNote(0, '2026-12-20')).toBe('No dust on this one. Keep it up.');
    expect(dustNote(1, '2026-12-20')).toBe('The dust settles again when you close this. Log a play and it stays off.');
    expect(dustNote(3, '2026-12-20')).toBe(dustNote(1, undefined));
    expect(dustNote(4, '2026-12-20')).toBe(
      'No play since the log began in December 2026. Log one and the cobwebs stay away.',
    );
    expect(dustNote(4, undefined)).toBe('Nothing is in the log yet. Log a play and the cobwebs stay away.');
  });

  it('sums the shelf up', () => {
    expect(shelfSummary(mixed)).toBe(
      '6 games: 1 played in the last month, 2 never logged. Only you can see this page.',
    );
  });
});
