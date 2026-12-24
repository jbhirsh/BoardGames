// @vitest-environment node
import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import {
  KEPT_NAMES,
  NAME_MAX,
  mergeNames,
  nameKey,
  namesToOffer,
  namesToRemember,
  readNames,
  isDefaultName,
  sameName,
  withoutName,
} from '../utils/playerNames';
import { PLAYERS_KEY, forgetAllNames, forgetName, rememberNames, rememberedNames } from '../client/playerNames';
import { createMemoryStorage, createSafeStorage } from '../client/safeStorage';

// utils/playerNames.ts and client/playerNames.ts: the names a phone remembers (#626).

const seat = (i: number) => `Player ${i + 1}`;

describe('player names', () => {
  it('puts new names in front, newest spelling winning, and keeps the newest 24', () => {
    expect(mergeNames(['Leo', 'Maya'], ['  maya ', 'Sam'])).toEqual(['maya', 'Sam', 'Leo']);
    expect(mergeNames(['Leo'], ['', '   '])).toEqual(['Leo']);
    expect(mergeNames([], ['Ann', 'ann'])).toEqual(['Ann']);
    const many = Array.from({ length: 30 }, (_, i) => `P${i}`);
    expect(mergeNames(many.slice(0, 24), ['New'])).toEqual(['New', ...many.slice(0, 23)]);
    expect(mergeNames([], ['x'.repeat(NAME_MAX + 1)])).toEqual([]);
    expect(mergeNames([], ['x'.repeat(NAME_MAX)])).toEqual(['x'.repeat(NAME_MAX)]);
  });

  it('treats names as the same person whatever their case or form', () => {
    expect(sameName('Priya', ' priya')).toBe(true);
    // é composed and decomposed.
    expect(sameName('Ren\u00e9', 'Rene\u0301')).toBe(true);
    expect(sameName('Ann', 'Anna')).toBe(false);
    // Lower case, not upper: ß and SS are other letters.
    expect(sameName('Straße', 'STRASSE')).toBe(false);
    expect(withoutName(['Ann', 'Bo'], 'ANN')).toEqual(['Bo']);
  });

  it('reads back only what it would keep, dropping rather than cutting', () => {
    expect(readNames(null)).toEqual([]);
    expect(readNames({ 0: 'Ann' })).toEqual([]);
    expect(readNames(['Ann', 3, '', ' Bo ', 'ann', 'x'.repeat(25), null])).toEqual(['Ann', 'Bo']);
    expect(readNames(Array.from({ length: 40 }, (_, i) => `P${i}`))).toHaveLength(KEPT_NAMES);
    expect(readNames(['y'.repeat(NAME_MAX)])).toEqual(['y'.repeat(NAME_MAX)]);
  });

  it('offers the names not in another seat, narrowed by what is typed', () => {
    const list = ['Priya', 'Leo', 'Maya', 'Max'];
    // An empty box, or one still holding its default name, offers all but the seated.
    expect(namesToOffer(list, ['Leo', ''], 1, seat)).toEqual(['Priya', 'Maya', 'Max']);
    expect(namesToOffer(list, ['Leo', 'Player 2'], 1, seat)).toEqual(['Priya', 'Maya', 'Max']);
    // Typed text narrows to names starting with it, case aside, and leaves out the exact name.
    expect(namesToOffer(list, ['Leo', 'ma'], 1, seat)).toEqual(['Maya', 'Max']);
    expect(namesToOffer(list, ['Leo', 'Maya'], 1, seat)).toEqual([]);
    expect(namesToOffer(list, ['Leo', 'Zed'], 1, seat)).toEqual([]);
    // A box holding a whole name offers the longer names that start with it, never itself.
    expect(namesToOffer([...list, 'Leona'], ['Leo', ''], 0, seat)).toEqual(['Leona']);
  });

  it('remembers the typed names, leaving out blanks and default names', () => {
    expect(namesToRemember(['Sam', 'Player 2', '', '   ', ' Priya '], seat)).toEqual(['Sam', ' Priya ']);
    // A seat taken out moves the rest up: box 1 then holds "Player 3", still a default name.
    expect(namesToRemember(['Player 2', 'Player 3'], seat)).toEqual([]);
    expect(namesToRemember(['player 40'], seat)).toEqual([]);
    expect(namesToRemember(['Player 2b'], seat)).toEqual(['Player 2b']);
  });

  it("offers every name under a box holding any seat's default name", () => {
    expect(namesToOffer(['Priya', 'Leo'], ['Player 2', 'Player 3'], 0, seat)).toEqual(['Priya', 'Leo']);
    expect(isDefaultName('Team 3', (i) => `Team ${i + 1}`)).toBe(true);
    expect(isDefaultName('Team 3', seat)).toBe(false);
  });

  it('keeps the list in storage under its key, and forgets one or all', () => {
    const store = createMemoryStorage();
    rememberNames(['Sam', 'Priya'], store);
    rememberNames(['Leo'], store);
    expect(rememberedNames(store)).toEqual(['Leo', 'Sam', 'Priya']);
    expect(JSON.parse(store.get(PLAYERS_KEY)!)).toEqual(['Leo', 'Sam', 'Priya']);
    forgetName('sam', store);
    expect(rememberedNames(store)).toEqual(['Leo', 'Priya']);
    forgetName('Leo', store);
    forgetName('Priya', store);
    expect(store.get(PLAYERS_KEY)).toBeNull();
    // Nothing to remember writes nothing.
    rememberNames(['', ' '], store);
    expect(store.get(PLAYERS_KEY)).toBeNull();
    rememberNames(['Ann'], store);
    forgetAllNames(store);
    expect(rememberedNames(store)).toEqual([]);
  });

  it('reads nothing from unreadable text or blocked storage, and never throws', () => {
    const store = createMemoryStorage();
    store.set(PLAYERS_KEY, '{not json');
    expect(rememberedNames(store)).toEqual([]);
    const blocked = createSafeStorage(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    expect(() => rememberNames(['Ann'], blocked)).not.toThrow();
    expect(rememberedNames(blocked)).toEqual([]);
    expect(() => forgetAllNames(blocked)).not.toThrow();
  });

  it('reads back any name a person can type, as it was kept', async () => {
    // Anything a box takes: up to 24 UTF-16 code units, quotes, emoji and right-to-left text included.
    const typed = fc.string({ unit: 'grapheme', maxLength: 12 }).filter((s) => s.length <= NAME_MAX);
    await fc.assert(
      fc.property(fc.array(typed, { maxLength: 30 }), (names) => {
        const store = createMemoryStorage();
        rememberNames(names, store);
        const kept = mergeNames([], names);
        expect(rememberedNames(store)).toEqual(kept);
        // Each kept name is one person once.
        expect(new Set(kept.map(nameKey)).size).toBe(kept.length);
      }),
    );
  });
});
