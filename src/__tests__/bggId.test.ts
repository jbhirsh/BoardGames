// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { parseBggId, parseBggRef } from '../../api/_lib/bggId';

// What the owner may paste into the edit form's "Paste a BGG link or id" (api/_lib/bggId.ts).

describe('parseBggId', () => {
  it.each([
    ['453740', 453740],
    ['2147483647', 2147483647],
    ['1', 1],
    ['  453740  ', 453740],
    ['https://boardgamegeek.com/boardgame/453740/container', 453740],
    ['https://www.boardgamegeek.com/boardgame/453740', 453740],
    ['http://boardgamegeek.com/boardgame/453740/container?foo=1#x', 453740],
    ['boardgamegeek.com/boardgame/26990/container', 26990],
    ['BoardGameGeek.com/BoardGame/26990', 26990],
    ['https://boardgamegeek.com/boardgameexpansion/12345/more-containers', 12345],
  ])('reads %j as %d', (text, id) => {
    expect(parseBggId(text)).toBe(id);
  });

  it.each([
    '',
    '0',
    '-5',
    '12.5',
    '1e3',
    '2147483648',
    '99999999999999999999',
    'container',
    'https://boardgamegeek.com/boardgameversion/772438/english-edition',
    'https://boardgamegeek.com/geeklist/123',
    'https://example.com/boardgame/453740',
    'https://boardgamegeek.com.evil.example/boardgame/453740',
    'https://boardgamegeek.com/boardgame/',
    'see https://boardgamegeek.com/boardgame/453740',
    'xboardgamegeek.com/boardgame/453740',
    'https://boardgamegeek.com/boardgame/453740x',
    'https://boardgamegeek.com/boardgame/453740.5',
  ])('refuses %j', (text) => {
    expect(parseBggId(text)).toBeNull();
  });

  it('refuses anything that is not text', () => {
    for (const v of [undefined, null, 453740, {}, [], true]) expect(parseBggId(v)).toBeNull();
  });
});

describe('parseBggRef', () => {
  it.each([
    ['453740', { id: 453740, rpg: false, family: false }],
    ['https://boardgamegeek.com/boardgame/453740/container', { id: 453740, rpg: false, family: false }],
    [
      'https://boardgamegeek.com/rpg/118267/dungeon-crawler-carl-role-playing-game',
      { id: 118267, rpg: true, family: true },
    ],
    [
      'https://boardgamegeek.com/rpgitem/472442/dungeon-crawler-carl-role-playing-game-starter-set',
      { id: 472442, rpg: true, family: false },
    ],
    ['boardgamegeek.com/RPGItem/472442', { id: 472442, rpg: true, family: false }],
    ['  https://boardgamegeek.com/rpg/118267/x  ', { id: 118267, rpg: true, family: true }],
    ['http://www.boardgamegeek.com/rpg/118267?x=1#y', { id: 118267, rpg: true, family: true }],
    ['https://boardgamegeek.com/rpg/2147483647', { id: 2147483647, rpg: true, family: true }],
  ])('reads %j', (text, ref) => {
    expect(parseBggRef(text)).toEqual(ref);
  });

  it.each([
    '',
    'https://boardgamegeek.com/rpg/',
    'https://boardgamegeek.com/rpg/0/x',
    'https://boardgamegeek.com/rpg/2147483648',
    'https://boardgamegeek.com.evil.example/rpg/118267',
    'https://boardgamegeek.com/rpgissue/118267',
    'https://boardgamegeek.com/rpg/118267x',
    'https://boardgamegeek.com/rpg/abc',
    'see https://boardgamegeek.com/rpg/118267',
    5,
  ])('refuses %j', (text) => {
    expect(parseBggRef(text)).toBeNull();
  });
});
