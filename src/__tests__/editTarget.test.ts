// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  PLACES,
  arrivesText,
  fromGame,
  fromWishlist,
  isIsoDate,
  minutesChip,
  minutesFrom,
  playersChip,
} from '../utils/editTarget';
import type { Game, WishlistItem } from '../data/types';
import { COLLECTION } from './helpers/collection';
import { WISHLIST } from './helpers/wishlist';

/** A game with every optional field removed, so each test adds only what it checks. */
const bareGame = (over: Partial<Game> = {}): Game => {
  const game: Game = { ...COLLECTION[0], slug: 'g', name: 'G', detail: [], ...over };
  for (const key of ['img', 'rules', 'rulesBytes', 'bgg', 'arriving'] as const) {
    if (!(key in over)) Reflect.deleteProperty(game, key);
  }
  return game;
};

const bareItem = (over: Partial<WishlistItem> = {}): WishlistItem => {
  const item: WishlistItem = { ...WISHLIST[0], id: 'w', name: 'W', ...over };
  for (const key of ['img', 'rules', 'rulesBytes', 'bgg', 'year', 'short', 'detail'] as const) {
    if (!(key in over)) Reflect.deleteProperty(item, key);
  }
  return item;
};

describe('minutesFrom', () => {
  it('takes the short end of a minutes range', () => {
    expect(minutesFrom('30–45 min', 45)).toBe(30);
    expect(minutesFrom('30-45 min', 45)).toBe(30);
    expect(minutesFrom('30 – 45 min', 45)).toBe(30);
    expect(minutesFrom('30 – 45min', 45)).toBe(30);
  });

  it('falls back to the long end for anything else', () => {
    expect(minutesFrom('45 min', 45)).toBe(45);
    expect(minutesFrom('1–8 hrs', 480)).toBe(60);
    expect(minutesFrom('1.5–2 hrs', 120)).toBe(90);
    expect(minutesFrom('about 30–45 min', 45)).toBe(45);
    // A number with more than one decimal place is one number, and "hr" is hours too.
    expect(minutesFrom('1.55–2 hrs', 120)).toBe(93);
    expect(minutesFrom('1–2.55 hrs', 150)).toBe(60);
    expect(minutesFrom('1–2.5 hrs', 150)).toBe(60);
    expect(minutesFrom('1–2 hr', 120)).toBe(60);
    expect(minutesFrom('30–45 min or so', 99)).toBe(30);
    expect(minutesFrom('30x–45 min', 45)).toBe(45);
    expect(minutesFrom('30–x45 min', 45)).toBe(45);
  });
});

describe('fromWishlist', () => {
  it('reads a wishlist item as a wanted target with its optional facts', () => {
    const item = bareItem({
      bgg: 7,
      year: 2019,
      img: '/art/w.webp',
      short: 'One line',
      blurb: 'The blurb',
      dur: '20–40 min',
      mins: 40,
      detail: [{ heading: 'H', body: 'B' }],
      rules: '/rules/w.pdf',
      rulesBytes: 1234,
    });
    expect(fromWishlist(item)).toStrictEqual({
      id: 'w',
      name: 'W',
      place: 'wanted',
      min: item.min,
      max: item.max,
      from: 20,
      mins: 40,
      short: 'One line',
      desc: 'The blurb',
      kw: item.kw,
      bgg: 7,
      year: 2019,
      img: '/art/w.webp',
      arriving: '',
      awards: [],
      hasWriteUp: true,
      writeUp: [{ heading: 'H', body: 'B' }],
      rules: '/rules/w.pdf',
      rulesBytes: 1234,
    });
  });

  it('leaves out what the item lacks', () => {
    const target = fromWishlist(bareItem());
    expect(Object.keys(target).sort()).toEqual(
      [
        'arriving',
        'awards',
        'desc',
        'from',
        'hasWriteUp',
        'id',
        'kw',
        'max',
        'mins',
        'min',
        'name',
        'place',
        'short',
        'writeUp',
      ].sort(),
    );
    expect(target.short).toBe('');
    expect(target.hasWriteUp).toBe(false);
  });

  it('carries a role-playing item, from a wishlist game and from a game, and only when it has one', () => {
    expect(fromWishlist(bareItem({ rpg: 118267 })).rpg).toBe(118267);
    expect('rpg' in fromWishlist(bareItem())).toBe(false);
    expect(fromGame(bareGame({ rpg: 118267 })).rpg).toBe(118267);
    expect('rpg' in fromGame(bareGame())).toBe(false);
  });

  it('keeps a bgg id, year or size of zero, and skips empty art and rules', () => {
    const target = fromWishlist(bareItem({ bgg: 0, year: 0, rulesBytes: 0, img: '', rules: '', detail: [] }));
    expect(target.bgg).toBe(0);
    expect(target.year).toBe(0);
    expect(target.rulesBytes).toBe(0);
    expect('img' in target).toBe(false);
    expect('rules' in target).toBe(false);
    expect(target.hasWriteUp).toBe(false);
  });
});

describe('fromGame', () => {
  it('reads a game on the shelf as owned with its optional facts', () => {
    const game = bareGame({
      bgg: 9,
      img: '/art/g.webp',
      dur: '10–20 min',
      mins: 20,
      short: 'Shelf line',
      desc: 'Shelf desc',
      detail: [{ heading: 'H', body: 'B' }],
      rules: '/rules/g.pdf',
      rulesBytes: 55,
    });
    expect(fromGame(game)).toStrictEqual({
      id: 'g',
      name: 'G',
      place: 'owned',
      min: game.min,
      max: game.max,
      from: 10,
      mins: 20,
      short: 'Shelf line',
      desc: 'Shelf desc',
      kw: game.kw,
      bgg: 9,
      img: '/art/g.webp',
      arriving: '',
      awards: [],
      hasWriteUp: true,
      writeUp: [{ heading: 'H', body: 'B' }],
      rules: '/rules/g.pdf',
      rulesBytes: 55,
    });
  });

  it('puts a game with an Arrives value, even an empty one, in Coming soon', () => {
    expect(fromGame(bareGame({ arriving: '2027-01-05' }))).toMatchObject({
      place: 'arriving',
      arriving: '2027-01-05',
    });
    expect(fromGame(bareGame({ arriving: '' }))).toMatchObject({ place: 'arriving', arriving: '' });
  });

  it('leaves out what the game lacks', () => {
    const target = fromGame(bareGame());
    expect(Object.keys(target).sort()).toEqual(
      [
        'arriving',
        'awards',
        'desc',
        'from',
        'hasWriteUp',
        'id',
        'kw',
        'max',
        'mins',
        'min',
        'name',
        'place',
        'short',
        'writeUp',
      ].sort(),
    );
    expect(target.hasWriteUp).toBe(false);
  });

  it('keeps a bgg id or size of zero, and skips empty art and rules', () => {
    const target = fromGame(bareGame({ bgg: 0, rulesBytes: 0, img: '', rules: '' }));
    expect(target.bgg).toBe(0);
    expect(target.rulesBytes).toBe(0);
    expect('img' in target).toBe(false);
    expect('rules' in target).toBe(false);
  });
});

describe('chips', () => {
  it('names the places forward only', () => {
    expect(PLACES.map((p) => p.label)).toEqual(['Wishlist', 'Coming soon', 'Collection']);
  });

  it('says how many players', () => {
    expect(playersChip(2, 2)).toBe('2 players');
    expect(playersChip(2, 4)).toBe('2–4 players');
    expect(playersChip(1, 1)).toBe('1 player');
    expect(playersChip(1, 98)).toBe('1–98 players');
    expect(playersChip(2, 99)).toBe('2+ players');
    expect(playersChip(2, 120)).toBe('2+ players');
  });

  it('says how long', () => {
    expect(minutesChip(0, 0)).toBe('Time');
    expect(minutesChip(30, -1)).toBe('Time');
    expect(minutesChip(0, 45)).toBe('45 min');
    expect(minutesChip(30, 45)).toBe('30–45 min');
    expect(minutesChip(45, 45)).toBe('45 min');
    expect(minutesChip(60, 45)).toBe('45 min');
    expect(minutesChip(0, 1)).toBe('1 min');
  });
});

describe('Arrives', () => {
  it('knows an ISO date only when it is the whole value', () => {
    expect(isIsoDate('2026-12-24')).toBe(true);
    expect(isIsoDate('x2026-12-24')).toBe(false);
    expect(isIsoDate('2026-12-24x')).toBe(false);
    expect(isIsoDate('December 2')).toBe(false);
    expect(isIsoDate('')).toBe(false);
  });

  it('writes a date as a card does and an old label as written', () => {
    expect(arrivesText('2026-12-24')).toBe('Dec 24');
    expect(arrivesText('2026-01-05')).toBe('Jan 5');
    expect(arrivesText('2026-02-28')).toBe('Feb 28');
    expect(arrivesText('December 2027')).toBe('December 2027');
    expect(arrivesText('')).toBe('');
  });
});

describe('fromGame’s part', () => {
  it('names the game inside it that was showing, for its own cards', () => {
    expect(fromGame(bareGame(), { slug: 'hearts', name: 'Hearts', kind: 'card-game' } as never).part).toEqual({
      slug: 'hearts',
      name: 'Hearts',
    });
  });

  it('has none for the game itself or a game on the wishlist', () => {
    expect(fromGame(bareGame())).not.toHaveProperty('part');
    expect(fromWishlist(bareItem())).not.toHaveProperty('part');
  });
});
