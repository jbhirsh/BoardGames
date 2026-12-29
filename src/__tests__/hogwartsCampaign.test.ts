// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { ShownPlay } from '../utils/playLog';
import {
  GAMES,
  MONSTER_BOXES,
  attemptsOf,
  chapterLog,
  freshAttempt,
  gameStanding,
  isBoxRule,
  isWon,
  nextGame,
  nextToPlay,
  savedNote,
  sinceStart,
  triesAt,
  triesCount,
  type Attempt,
} from '../utils/hogwartsCampaign';

// The campaign as the play log tells it: attempts in order, what's won, and what the page says.

const play = (id: string, chapter: string | undefined, won: boolean, over: Partial<ShownPlay> = {}): ShownPlay => ({
  id,
  gameId: 'hogwarts-battle',
  part: '',
  playedOn: '2026-12-20',
  createdAt: 1,
  players: [
    { name: 'Ana', score: null, won },
    { name: 'Ben', score: null, won },
  ],
  ...(chapter === undefined ? {} : { chapter }),
  ...over,
});
/** Attempts from "game-1 won" lines, oldest first. */
const tried = (...lines: string[]): Attempt[] =>
  attemptsOf(
    lines.map((line, i) => {
      const [chapter, end] = line.split(' ');
      return play(String(i), chapter, end === 'won', { createdAt: i });
    }),
  );
const ids = (attempts: Attempt[]) => attempts.map((a) => a.id);

describe('the chapters', () => {
  it('are seven games, by the ids the log keeps, and a box can be added to any', () => {
    expect(GAMES.map((g) => g.id)).toEqual(['game-1', 'game-2', 'game-3', 'game-4', 'game-5', 'game-6', 'game-7']);
    expect(GAMES[3]).toEqual({ id: 'game-4', n: 4, name: 'Game 4' });
    expect(MONSTER_BOXES).toEqual([1, 2, 3, 4]);
    expect(chapterLog(GAMES[2], 0)).toBe('game-3');
    expect(MONSTER_BOXES.map((n) => chapterLog(GAMES[2], n))[1]).toBe('game-3-monster-2');
  });
});

describe('attemptsOf', () => {
  it('reads a play as an attempt, with the box added to it', () => {
    expect(attemptsOf([play('a', 'game-2-monster-3', true, { houseRules: ['Epic mode'] })])).toEqual([
      {
        id: 'a',
        chapter: GAMES[1],
        box: 3,
        won: true,
        playedOn: '2026-12-20',
        players: ['Ana', 'Ben'],
        rules: ['Epic mode'],
      },
    ]);
    expect(attemptsOf([play('a', 'game-1', false)])[0]).toMatchObject({ box: 0, won: false, rules: [] });
  });

  it('leaves out plays with no chapter, one it doesn’t know, and other games’', () => {
    expect(
      attemptsOf([
        play('a', undefined, true),
        play('b', '', true),
        play('c', 'game-8', true),
        play('e', 'game-1-monster-5', true),
        play('f', 'monster-1', true),
        play('d', 'game-1', true, { gameId: 'azul' }),
      ]),
    ).toEqual([]);
  });

  it('puts the oldest first: by day, then save, those not sent last and in the order they were saved', () => {
    const plays = [
      play('unsent-1', 'game-2', false, { playedOn: '2026-12-21', createdAt: null }),
      play('unsent-2', 'game-2', true, { playedOn: '2026-12-21', createdAt: null }),
      play('sent-late', 'game-1', true, { playedOn: '2026-12-21', createdAt: 9 }),
      play('sent-early', 'game-1', false, { playedOn: '2026-12-21', createdAt: 8 }),
      play('before', 'game-1', false, { playedOn: '2026-12-19', createdAt: 10 }),
    ];
    expect(ids(attemptsOf(plays))).toEqual(['before', 'sent-early', 'sent-late', 'unsent-1', 'unsent-2']);
    // The log's own list isn't reordered.
    expect(plays[0].id).toBe('unsent-1');
  });
});

describe('what is won', () => {
  const attempts = tried('game-1 won', 'game-2 lost', 'game-4-monster-1 lost', 'game-2 won', 'game-3 lost');

  it('knows a won game, its tries and the next to win', () => {
    expect(isWon(attempts, GAMES[1])).toBe(true);
    expect(isWon(attempts, GAMES[2])).toBe(false);
    expect(ids(triesAt(attempts, GAMES[1]))).toEqual(['1', '3']);
    expect(triesCount(0)).toBe('0 tries');
    expect(nextGame(attempts)).toBe(GAMES[2]);
    expect(nextGame(tried(...GAMES.map((g) => `${g.id} won`)))).toBeUndefined();
  });

  it.each([
    ['the first try', ['game-1 won'], 0, 'Won on the first try'],
    ['a later try, and lost since', ['game-1 lost', 'game-1 won', 'game-1 lost'], 0, 'Won on try 2'],
    ['tries and no win', ['game-1 won', 'game-2 lost'], 1, '1 try so far'],
    ['no tries', ['game-1 won'], 1, 'Up next'],
    ['further on', ['game-1 won'], 2, 'Not tried yet'],
    ['won out of order', ['game-5 won'], 4, 'Won on the first try'],
  ])('says how a game stands: %s', (_, lines, game, text) => {
    expect(gameStanding(tried(...lines), GAMES[game])).toBe(text);
  });
});

describe('savedNote', () => {
  const six = tried(...GAMES.slice(0, 6).map((g) => `${g.id} won`));
  const allBut6 = tried(...GAMES.filter((g) => g.n !== 6).map((g) => `${g.id} won`));
  it.each([
    ['a loss', [], GAMES[3], false, 'Game 4 lost. The path will wait for you.'],
    ['a first win', tried('game-1 won'), GAMES[1], true, 'Game 2 won.'],
    ['a win again', tried('game-6 won'), GAMES[5], true, 'Game 6 won.'],
    ['Game 6 won', [], GAMES[5], true, 'Game 6 won.'],
    ['the last game', six, GAMES[6], true, 'Game 7 won. Every candle is lit.'],
    ['the last one being Game 6', allBut6, GAMES[5], true, 'Game 6 won. Every candle is lit.'],
    ['Game 7 before the rest', [], GAMES[6], true, 'Game 7 won.'],
  ])('tells of %s', (_, before, chapter, won, text) => {
    expect(savedNote(before, chapter, won)).toBe(text);
  });
});

describe('a new attempt', () => {
  it('starts with the last attempt’s players, rules and added box', () => {
    const attempts = attemptsOf([
      play('a', 'game-1', true, { createdAt: 1 }),
      play('b', 'game-2-monster-4', false, {
        createdAt: 2,
        houseRules: ['Epic mode'],
        players: [{ name: 'Cy', score: null, won: false }],
      }),
    ]);
    expect(freshAttempt(attempts)).toEqual({ players: ['Cy'], rules: ['Epic mode'], box: 4 });
    expect(freshAttempt([])).toEqual({ players: [], rules: [], box: 0 });
    expect(nextToPlay(attempts)).toBe(GAMES[1]);
    expect(nextToPlay([])).toBe(GAMES[0]);
  });

  it('is at the game last tried once all seven are won', () => {
    const all = GAMES.map((g) => `${g.id} won`);
    expect(nextToPlay(tried(...all, 'game-3 lost'))).toBe(GAMES[2]);
  });
});

describe('the house rules', () => {
  it('knows the Monster Box’s by how its text starts', () => {
    const rules = [
      { name: 'A', text: 'One' },
      { name: 'C', text: 'Monster Box: three' },
      { name: 'D', text: 'For the Monster Box: four' },
    ];
    expect(rules.map(isBoxRule)).toEqual([false, true, false]);
  });
});

describe('sinceStart', () => {
  it('leaves out the plays saved before the campaign was started over, never one not sent yet', () => {
    const plays = [
      play('before', 'game-1', true, { createdAt: 4 }),
      play('then', 'game-2', true, { createdAt: 5 }),
      play('after', 'game-3', true, { createdAt: 6 }),
      play('unsent', 'game-4', true, { createdAt: null }),
    ];
    expect(sinceStart(plays, null)).toBe(plays);
    expect(sinceStart(plays, 5).map((p) => p.id)).toEqual(['after', 'unsent']);
  });
});
