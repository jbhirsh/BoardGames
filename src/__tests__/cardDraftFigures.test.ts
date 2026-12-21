// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { parseCards, verifyCards, type DraftKind } from '../../api/_lib/cardDraft';
import type { WriteUpSource } from '../../api/_lib/writeUp';

// Every figure of a card line or calculator is in the quote cited for it (api/_lib/cardDraft.ts, cardNumbers.ts).

const BOOK = [
  '[Page 1]',
  'Each player takes a board and five tiles.',
  'With 3 players each takes 7 cards; the youngest goes first.',
  'The game is played to 30 points over 4 rounds, and scores start at 2.',
  'Each team turn lasts 60 seconds and a card guessed is worth a point.',
  'Each category scores 2 points for every 3 cards, and a box holds 5 tokens.',
  'Rated 50 is Great.',
].join('\n');
const SRC: WriteUpSource = { name: 'T', players: '2–6', dur: null, description: 'A game.', rulebooks: [BOOK] };
const at = (quote: string) => ({ book: 1, page: 1, quote });
const Q_TILES = 'Each player takes a board and five tiles.';
const Q_DEAL = 'With 3 players each takes 7 cards; the youngest goes first.';
const Q_PLAY = 'The game is played to 30 points over 4 rounds, and scores start at 2.';
const Q_TEAM = 'Each team turn lasts 60 seconds and a card guessed is worth a point.';
const Q_RATE = 'Each category scores 2 points for every 3 cards, and a box holds 5 tokens.';

const run = (answer: Record<string, unknown>, kinds: DraftKind[]) => {
  const parsed = parseCards(JSON.stringify(answer), kinds);
  if ('refused' in parsed) throw new Error(parsed.refused);
  return verifyCards(parsed, SRC, kinds);
};
const reasons = (out: ReturnType<typeof run>) => out.unsourced.map((u) => u.reason);

describe('the figures of a setup line, a scoring rule and a how-to line', () => {
  const setup = (lines: Record<string, unknown>[]) =>
    run(
      { setup: { counts: [2, 3, 4], lines: lines.map((l) => ({ counts: null, level: null, starts: false, ...l })) } },
      ['setup'],
    );
  it('keeps a line whose figures the quote states, in digits or in words', () => {
    expect(reasons(setup([{ text: 'Give each player {5} tiles.', sources: [at(Q_TILES)] }]))).toEqual([]);
  });
  it('leaves out a line with a figure its quote never states, naming it', () => {
    const out = setup([{ text: 'Give each player {6} tiles.', sources: [at(Q_TILES)] }]);
    expect(reasons(out)).toEqual(['its 6 is not in its quote']);
    expect(out.missing).toEqual(['setup']);
  });
  it('takes a line’s figure from any of its quotes, and names it missing from all of them', () => {
    const two = { text: 'Give each player {5} tiles, and 7 cards.', sources: [at(Q_TILES), at(Q_DEAL)] };
    expect(reasons(setup([two]))).toEqual([]);
    const three = { text: 'Give each player {5} tiles, and 9 cards.', sources: [at(Q_TILES), at(Q_DEAL)] };
    expect(reasons(setup([three]))).toEqual(['its 9 is not in its quotes']);
  });
  it('lets a line’s own player counts, and a 1, through', () => {
    expect(reasons(setup([{ text: 'With 4 players, take 1 card.', counts: [4], sources: [at(Q_DEAL)] }]))).toEqual([]);
    expect(reasons(setup([{ text: 'With 4 players, take 2 cards.', counts: [4], sources: [at(Q_DEAL)] }]))).toEqual([
      'its 2 is not in its quote',
    ]);
  });
  it('holds a scoring rule and a how-to line to the same', () => {
    const rule = (text: string) => ({ text, counts: null, outcome: 'win', sources: [at(Q_PLAY)] });
    expect(reasons(run({ scoring: { rules: [rule('The game ends at 30 points.')] } }, ['scoring']))).toEqual([]);
    expect(reasons(run({ scoring: { rules: [rule('The game ends at 25 points.')] } }, ['scoring']))).toEqual([
      'its 25 is not in its quote',
    ]);
    const line = (text: string) => ({ section: 'goal', text, counts: null, level: null, sources: [at(Q_PLAY)] });
    expect(reasons(run({ howto: { lines: [line('Play 4 rounds.')] } }, ['howto']))).toEqual([]);
    expect(reasons(run({ howto: { lines: [line('Play 5 rounds.')] } }, ['howto']))).toEqual([
      'its 5 is not in its quote',
    ]);
  });
});

describe('the figures of a calculator', () => {
  const BASE = {
    type: 'scoreboard',
    why: '',
    reason: '',
    target: 30,
    rounds: 4,
    turnSeconds: null,
    direction: 'high',
    start: 2,
    negatives: false,
    categories: [],
    sources: [at(Q_PLAY)],
  };
  const calc = (over: Record<string, unknown>) => run({ calculator: { ...BASE, ...over } }, ['calculator']);

  it('keeps a scoreboard whose quote states its target, rounds and start', () => {
    expect(calc({}).cards.calculator).toMatchObject({ target: 30, rounds: 4, start: 2 });
  });
  it('drops it, naming the figure, when the start is not in the quote (SETI’s start of 1)', () => {
    const out = calc({ start: 1, sources: [at(Q_DEAL)], target: null, rounds: null });
    expect(out.cards.calculator).toBeUndefined();
    expect(out.unsourced).toEqual([
      { kind: 'calculator', text: 'Score Calculator: scoreboard', reason: 'its 1 is not in its quote' },
    ]);
  });
  it('lets a start of zero, the rulebook’s silence, through', () => {
    expect(calc({ start: 0 }).cards.calculator).toMatchObject({ start: 0 });
  });
  it('drops it when the target or the rounds are not stated', () => {
    expect(reasons(calc({ target: 40 }))).toEqual(['its 40 is not in its quote']);
    expect(reasons(calc({ rounds: 9 }))).toEqual(['its 9 is not in its quote']);
  });
  it('holds a count’s target, not its players, to the quote', () => {
    expect(
      calc({ targetByCount: [{ players: 3, target: 31 }], sources: [at(Q_PLAY)] }).unsourced.map((u) => u.reason),
    ).toEqual(['its 31 is not in its quote']);
    expect(calc({ targetByCount: [{ players: 5, target: 30 }], sources: [at(Q_PLAY)] }).cards.calculator).toMatchObject(
      {
        targetByCount: [{ players: 5, target: 30 }],
      },
    );
    expect(
      calc({ target: 7, rounds: null, start: 0, targetByCount: [{ players: 3, target: 7 }], sources: [at(Q_DEAL)] })
        .cards.calculator,
    ).toMatchObject({ targetByCount: [{ players: 3, target: 7 }] });
  });
  it('holds a team game’s target, turn and turns to the quote, the usual three turns excepted', () => {
    const teams = (over: Record<string, unknown>) =>
      calc({ type: 'teams', target: null, rounds: null, turnSeconds: 60, sources: [at(Q_TEAM)], ...over });
    expect(teams({}).cards.calculator).toMatchObject({ type: 'teams', turnSeconds: 60, turns: 3 });
    expect(reasons(teams({ turnSeconds: 90 }))).toEqual(['its 90 is not in its quote']);
    expect(reasons(teams({ extraJson: JSON.stringify({ turns: 5 }) }))).toEqual(['its 5 is not in its quote']);
  });
  it('drops a rating whose score is not in the quote, naming it, and keeps the others', () => {
    const out = calc({
      type: 'teams',
      target: null,
      rounds: null,
      turnSeconds: 60,
      sources: [at(Q_TEAM)],
      extraJson: JSON.stringify({
        bands: [
          { from: 0, name: 'Fair' },
          { from: 50, name: 'Great' },
        ],
      }),
    });
    expect(out.cards.calculator).toMatchObject({ bands: [{ from: 0, name: 'Fair' }] });
    expect(out.unsourced).toEqual([{ kind: 'calculator', text: 'Great', reason: 'its 50 is not in its quote' }]);
  });
  it('does not hold the categories calculator’s player counts to its quote', () => {
    const cats = calc({
      type: 'categories',
      target: null,
      rounds: null,
      categoryNames: ['A', 'B'],
      minPlayers: 3,
      maxPlayers: 9,
      sources: [at(Q_DEAL)],
    });
    expect(cats.cards.calculator).toMatchObject({ minPlayers: 3, maxPlayers: 9 });
  });
  it('holds a score sheet’s rate and held box, and a team kind’s points, to their own quotes', () => {
    const sheet = (category: Record<string, unknown>) =>
      calc({
        type: 'sheet',
        source: null,
        categories: [{ label: 'Cards', count: 3, points: 2, held: null, sources: [at(Q_RATE)], ...category }],
      });
    expect(sheet({}).cards.calculator).toMatchObject({ categories: [{ rate: { count: 3, points: 2 } }] });
    expect(reasons(sheet({ count: 4 }))[0]).toBe('its 4 is not in its quote');
    expect(sheet({ count: null, points: null, held: 5 }).cards.calculator).toBeDefined();
    expect(reasons(sheet({ count: null, points: null, held: 6 }))[0]).toBe('its 6 is not in its quote');
    expect(sheet({ count: 1, points: 1 }).cards.calculator).toBeDefined();
    const kind = (points: number) => ({ label: 'Guessed', note: 'a point', points, to: 'self', sources: [at(Q_TEAM)] });
    const teams = (points: number) =>
      calc({
        type: 'teams',
        target: null,
        rounds: null,
        turnSeconds: 60,
        sources: [at(Q_TEAM)],
        extraJson: JSON.stringify({ pointKinds: [kind(points)] }),
      });
    expect(teams(1).cards.calculator).toMatchObject({ kinds: [{ id: 'k1', label: 'Guessed', points: 1 }] });
    expect(reasons(teams(4))).toEqual(['its 4 is not in its quote']);
  });
  it('holds a hands calculator’s target and rounds to its source', () => {
    const hands = (over: Record<string, unknown>) =>
      calc({
        type: 'hands',
        direction: 'high',
        start: 0,
        rounds: null,
        extraJson: JSON.stringify({
          handSides: ['N', 'S'],
          handRules: [
            { id: 'a', for: 'hand', whenJson: '[]', giveJson: '[]', countersJson: '[]', sources: [at(Q_PLAY)] },
          ],
        }),
        ...over,
      });
    expect(hands({}).cards.calculator).toMatchObject({ type: 'hands', target: 30 });
    expect(reasons(hands({ target: 31 }))).toEqual(['its 31 is not in its quote']);
  });
  it('leaves a none or needs-custom calculator alone', () => {
    expect(calc({ type: 'none', why: 'A party game.', target: 99, source: null }).cards.calculator).toMatchObject({
      type: 'none',
    });
  });
});
