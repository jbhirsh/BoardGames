// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { offeredIn, resolvePick } from '../utils/resolvePick';
import { initialFilterState } from '../data/initialFilterState';
import { mediumGame, deckGame, addonGame, speedSub, presidentSub } from './testData';
import type { FilterState } from '../data/types';

const at = (patch: Partial<FilterState>): FilterState => ({ ...initialFilterState, ...patch });
const first = () => 0;
const last = () => 0.999;

describe('resolvePick', () => {
  it('leaves a game with nothing inside as it is', () => {
    expect(resolvePick(mediumGame, at({ players: 4 }))).toEqual({ game: mediumGame });
  });

  it('always lands a deck on one of its games, even with no filters', () => {
    expect(resolvePick(deckGame, initialFilterState, first)).toEqual({ game: deckGame, sub: speedSub });
    expect(resolvePick(deckGame, initialFilterState, last)).toEqual({ game: deckGame, sub: presidentSub });
  });

  it("picks only among a deck's games that fit", () => {
    // Speed is two players only; President seats four to eight.
    expect(resolvePick(deckGame, at({ players: 6 }), first)).toEqual({ game: deckGame, sub: presidentSub });
  });

  it('names the add-on when the game fits only through it', () => {
    // A base game for three or four whose Big Box seats up to six.
    const smallBase = { ...addonGame, max: 4 };
    const sub = addonGame.subgames![0];
    expect(resolvePick(smallBase, at({ players: 6 }), first)).toEqual({ game: smallBase, sub });
  });

  it('never names an extension: it is part of the game', () => {
    const smallBase = { ...addonGame, max: 4, subgames: [{ ...addonGame.subgames![0], kind: 'extension' as const }] };
    expect(resolvePick(smallBase, at({ players: 6 }), first)).toEqual({ game: smallBase });
  });

  it('leaves a game that fits on its own without an add-on', () => {
    expect(resolvePick(addonGame, at({ players: 4 }), first)).toEqual({ game: addonGame });
    expect(resolvePick(addonGame, initialFilterState, first)).toEqual({ game: addonGame });
  });

  it('picks the games inside that a search named', () => {
    expect(resolvePick(deckGame, at({ search: 'presid' }), first)).toEqual({ game: deckGame, sub: presidentSub });
    const sub = addonGame.subgames![0];
    expect(resolvePick(addonGame, at({ search: 'big box' }), first)).toEqual({ game: addonGame, sub });
  });

  it('falls back to the game when none of its games fit', () => {
    expect(resolvePick(deckGame, at({ players: 3, duration: 15 }), first)).toStrictEqual({ game: deckGame });
  });

  it('leaves a game with nothing inside as it is under any filter or search', () => {
    expect(resolvePick(mediumGame, at({ players: 9, duration: 15, search: 'zzz' }), last)).toStrictEqual({
      game: mediumGame,
    });
  });

  it('ignores spaces round a search, and draws among the games it names', () => {
    expect(resolvePick(deckGame, at({ search: ' presid ' }), first)).toEqual({ game: deckGame, sub: presidentSub });
    // "e" is in both Speed and President.
    expect(resolvePick(deckGame, at({ search: 'e' }), first)).toEqual({ game: deckGame, sub: speedSub });
    expect(resolvePick(deckGame, at({ search: 'e' }), last)).toEqual({ game: deckGame, sub: presidentSub });
  });
});

describe('resolvePick with several named phrases', () => {
  it('needs a game to carry every phrase the search named', () => {
    // "party" splits the search into two phrases; "e" is in both games, "president" in one.
    expect(resolvePick(deckGame, at({ search: 'president party e' }), first)).toEqual({
      game: deckGame,
      sub: presidentSub,
    });
  });
});

describe('offeredIn', () => {
  const pool = [mediumGame, deckGame, addonGame];
  const [a, b, c] = pool.map((g) => g.slug);

  it('keeps what was offered while the pool holds a game that was not', () => {
    const offered = new Set([a!, b!]);
    expect(offeredIn(pool, offered, b!)).toBe(offered);
  });

  it('starts over once every game has come up, without the last one', () => {
    expect([...offeredIn(pool, new Set([a!, b!, c!]), b!)]).toEqual([b]);
    expect([...offeredIn(pool, new Set([a!, b!, c!]), null)]).toEqual([]);
  });

  it('keeps everything while nothing fits', () => {
    const offered = new Set([a!, b!]);
    expect(offeredIn([], offered, b!)).toBe(offered);
  });

  it('starts over for the pool alone, so games it leaves out stay offered', () => {
    const offered = new Set([a!, b!, 'elsewhere']);
    expect([...offeredIn(pool.slice(0, 2), offered, b!)]).toEqual(['elsewhere', b]);
    expect([...offeredIn(pool.slice(0, 2), offered, 'elsewhere')]).toEqual(['elsewhere']);
  });

  it('offers the only game again', () => {
    expect([...offeredIn(pool.slice(0, 1), new Set([a!]), a!)]).toEqual([]);
  });
});

describe('resolvePick for a game with nothing inside it', () => {
  it('is the game itself, whatever the search names', () => {
    const plain = { ...mediumGame, subgames: undefined };
    expect(resolvePick(plain, { ...initialFilterState, search: '"anything"' })).toEqual({ game: plain });
  });
});

describe('offering again', () => {
  it('keeps back only a last pick that is among the games', () => {
    const pool = [mediumGame, deckGame];
    const offered = new Set(pool.map((g) => g.slug));
    expect([...offeredIn(pool, offered, 'gone')]).toEqual([]);
  });
});
