// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  agoWords,
  byMonth,
  countOf,
  daysBetween,
  lastPlayed,
  lostTogether,
  monthsBetween,
  playDay,
  playKey,
  playsCount,
  winnersFirst,
  withPending,
  type ShownPlay,
} from '../utils/playLog';
import { playGameOf, playGames } from '../utils/playGames';
import { isDeck } from '../utils/filterGames';
import type { Game } from '../data/types';
import type { QueueItem } from '../utils/playQueue';
import { SHELF } from './helpers/collection';

const P = (name: string, won = false, score: number | null = null) => ({ name, score, won });
const play = (id: string, playedOn: string, createdAt: number | null = 1, gameId = 'azul'): ShownPlay => ({
  id,
  gameId,
  part: '',
  playedOn,
  createdAt,
  players: [P('Jess', true), P('Sam')],
});

describe('withPending', () => {
  it('sorts the server’s plays newest first: by day, then by the later save', () => {
    const plays = [play('a', '2026-12-01', 5), play('b', '2026-12-03', 1), play('c', '2026-12-01', 9)];
    expect(withPending(plays, []).map((p) => p.id)).toEqual(['b', 'c', 'a']);
  });

  it('adds a save not sent yet, before any sent play of its day', () => {
    const fresh = play('n', '2026-12-01');
    const pending: QueueItem[] = [{ kind: 'log', play: fresh }];
    const shown = withPending([play('a', '2026-12-01', 5), play('b', '2026-12-02', 1)], pending);
    expect(shown.map((p) => p.id)).toEqual(['b', 'n', 'a']);
    expect(shown[1].createdAt).toBeNull();
  });

  it('keeps the first save of a play the server has, whose save is still waiting for its answer', () => {
    const sent = play('a', '2026-12-01', 7);
    const again = { ...sent, playedOn: '2026-12-02' };
    expect(withPending([sent], [{ kind: 'log', play: again }])).toEqual([{ ...again, createdAt: 7 }]);
  });

  it('lays an edit over its play, keeping its game and first save', () => {
    const sent = play('a', '2026-12-01', 7);
    const edited = { id: 'a', part: '', gameId: 'catan', playedOn: '2026-11-30', players: [P('Leo', true)] };
    expect(withPending([sent], [{ kind: 'edit', play: edited }])).toEqual([
      { ...edited, gameId: 'azul', createdAt: 7 },
    ]);
  });

  it('leaves out an edit of a play the server doesn’t list', () => {
    expect(withPending([], [{ kind: 'edit', play: play('a', '2026-12-01') }])).toEqual([]);
  });

  it('takes a deleted play away', () => {
    expect(withPending([play('a', '2026-12-01'), play('b', '2026-12-02')], [{ kind: 'delete', id: 'a' }])).toEqual([
      play('b', '2026-12-02'),
    ]);
  });

  it('sorts two plays not sent yet on one day as they were queued', () => {
    const shown = withPending(
      [],
      [
        { kind: 'log', play: play('x', '2026-12-01') },
        { kind: 'log', play: play('y', '2026-12-01') },
      ],
    );
    expect(shown.map((p) => p.id)).toEqual(['x', 'y']);
  });
});

describe('lostTogether', () => {
  it('is a play nobody won', () => {
    expect(lostTogether({ players: [{ name: 'Jess', score: null, won: false }] })).toBe(true);
    expect(lostTogether({ players: [{ name: 'Jess', score: null, won: true }] })).toBe(false);
  });
});

describe('winnersFirst', () => {
  it('puts the winners first, each side in the order played', () => {
    expect(winnersFirst([P('A'), P('B', true), P('C'), P('D', true)]).map((p) => p.name)).toEqual(['B', 'D', 'A', 'C']);
  });
});

describe('byMonth', () => {
  it('groups the plays by month, naming a month of another year with its year', () => {
    const months = byMonth(
      [play('a', '2026-12-14'), play('b', '2026-12-01'), play('c', '2026-11-30'), play('d', '2025-12-31')],
      '2026-12-21',
    );
    expect(months.map((m) => [m.key, m.label, m.plays.map((p) => p.id)])).toEqual([
      ['2026-12', 'December', ['a', 'b']],
      ['2026-11', 'November', ['c']],
      ['2025-12', 'December 2025', ['d']],
    ]);
  });

  it('gives no months for no plays', () => {
    expect(byMonth([], '2026-12-21')).toEqual([]);
  });

  it('names every month', () => {
    const labels = Array.from({ length: 12 }, (_, i) => {
      const day = `2026-${String(i + 1).padStart(2, '0')}-05`;
      return byMonth([play('a', day)], '2026-12-21')[0].label;
    });
    expect(labels).toEqual([
      'January',
      'February',
      'March',
      'April',
      'May',
      'June',
      'July',
      'August',
      'September',
      'October',
      'November',
      'December',
    ]);
  });
});

describe('playDay', () => {
  it('says Today for today, the month and day for this year’s, with the year for another’s', () => {
    expect(playDay('2026-12-21', '2026-12-21')).toBe('Today');
    expect(playDay('2026-12-20', '2026-12-21')).toBe('Dec 20');
    expect(playDay('2026-01-05', '2026-12-21')).toBe('Jan 5');
    expect(playDay('2025-12-31', '2026-01-02')).toBe('Dec 31, 2025');
  });
});

describe('withPending, a campaign play', () => {
  it('keeps the campaign game an unsent edit leaves out', () => {
    const tried: ShownPlay = {
      id: 'a',
      gameId: 'hogwarts-battle',
      part: '',
      playedOn: '2026-12-19',
      createdAt: 1,
      chapter: 'game-4',
      players: [],
    };
    const edit: QueueItem = {
      kind: 'edit',
      play: { id: 'a', gameId: 'hogwarts-battle', part: '', playedOn: '2026-12-18', players: [] },
    };
    expect(withPending([tried], [edit])).toEqual([{ ...tried, playedOn: '2026-12-18' }]);
  });
});

describe('playsCount and countOf', () => {
  it('count plays, and anything else', () => {
    expect([countOf(1, 'win'), countOf(0, 'win'), countOf(2, 'win')]).toEqual(['1 win', '0 wins', '2 wins']);
    expect(playsCount(1)).toBe('1 play');
    expect(playsCount(3)).toBe('3 plays');
  });
});

describe('playKey', () => {
  it('is the game, or the part of it played', () => {
    expect([playKey('azul', ''), playKey('card-deck', 'hearts')]).toEqual(['azul', 'card-deck/hearts']);
  });
});

describe('how long ago', () => {
  const TODAY = '2027-04-17';

  it('counts days and whole months between two', () => {
    expect(daysBetween('2027-04-16', TODAY)).toBe(1);
    expect(daysBetween('2026-04-17', TODAY)).toBe(365);
    expect(monthsBetween('2027-03-17', TODAY)).toBe(1);
    expect(monthsBetween('2027-03-18', TODAY)).toBe(0);
    expect(monthsBetween('2026-03-16', TODAY)).toBe(13);
    expect(monthsBetween('2027-06-01', TODAY)).toBe(0);
  });

  it.each([
    ['2027-04-18', 'today'],
    [TODAY, 'today'],
    ['2027-04-16', 'yesterday'],
    ['2027-04-15', '2 days ago'],
    ['2027-04-04', '13 days ago'],
    ['2027-04-03', '2 weeks ago'],
    ['2027-03-18', '4 weeks ago'],
    ['2027-03-17', '1 month ago'],
    ['2025-05-17', '23 months ago'],
    ['2025-04-17', '2 years ago'],
    ['2024-04-18', '2 years ago'],
  ])('says how long ago %s was: %s', (day, words) => {
    expect(agoWords(day, TODAY)).toBe(words);
  });

  it('says when a game was last played', () => {
    expect(lastPlayed('2027-04-12', TODAY)).toBe('Last played 5 days ago');
  });
});

describe('playGames', () => {
  const games = playGames(SHELF);

  it('lists a box of games by the games inside it, not the box', () => {
    expect(games.some((g) => g.gameId === 'card-deck' && g.part === '')).toBe(false);
    expect(games).toContainEqual(expect.objectContaining({ gameId: 'card-deck', part: 'hearts', name: 'Hearts' }));
  });

  it('lists any other game by itself, with its art, by name', () => {
    const azul = SHELF.find((g) => g.slug === 'azul')!;
    expect(games).toContainEqual({ gameId: 'azul', part: '', name: azul.name, img: azul.img });
    const names = games.map((g) => g.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'en')));
  });
});

describe('playGameOf', () => {
  it('names a part by its own name, and a game by its', () => {
    expect(playGameOf(SHELF, 'card-deck', 'hearts').name).toBe('Hearts');
    expect(playGameOf(SHELF, 'azul', '')).toMatchObject({ name: 'Azul', gameId: 'azul', part: '' });
  });

  it('falls back to the game for a part it doesn’t have, and to the id for a game it doesn’t hold', () => {
    expect(playGameOf(SHELF, 'azul', 'gone').name).toBe('Azul');
    expect(playGameOf(SHELF, 'gone', '')).toEqual({ gameId: 'gone', part: '', name: 'gone' });
  });

  it('says a co-op game is one', () => {
    const coop = SHELF.find((g) => g.group === 'coop')!;
    expect(playGameOf(SHELF, coop.slug, '')).toMatchObject({ coop: true });
    expect(playGames(SHELF).find((g) => g.gameId === coop.slug)).toMatchObject({ coop: true });
  });

  it('says the games inside a co-op box are co-op too', () => {
    const deck = SHELF.find((g) => isDeck(g.subgames))!;
    expect(playGames([{ ...deck, group: 'coop' }]).every((g) => g.coop)).toBe(true);
    expect(playGames([deck]).some((g) => g.coop)).toBe(false);
  });

  it('takes a game with no games inside it', () => {
    const lone = { ...SHELF.find((g) => g.slug === 'azul')!, subgames: undefined } as Game;
    expect(playGames([lone])).toEqual([{ gameId: 'azul', part: '', name: 'Azul', img: lone.img }]);
  });
});
