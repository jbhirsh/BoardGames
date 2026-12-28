// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { DOMINION } from '../data/pads';
import {
  bonusOf,
  dealKingdom,
  KINGDOM_LIST,
  pickedIn,
  setsFor,
  sortCards,
  type KingdomCardInfo,
  type Pill,
} from '../utils/kingdomCards';

const named = (name: string) => KINGDOM_LIST.find((c) => c.name === name)!;
const pills = (c: KingdomCardInfo) => c.rows.flat().filter((p): p is Pill => typeof p !== 'string');
/** A fixed run of "random" numbers. */
const counter = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};

describe('the Kingdom cards', () => {
  it('are the 26 of the base game and the 26 of Intrigue, each once', () => {
    expect(KINGDOM_LIST.filter((c) => c.set === 'base')).toHaveLength(26);
    expect(KINGDOM_LIST.filter((c) => c.set === 'intrigue')).toHaveLength(26);
    expect(new Set(KINGDOM_LIST.map((c) => c.name)).size).toBe(52);
  });

  it('cost 2 to 6 coins, which a cost coin is drawn for', () => {
    for (const c of KINGDOM_LIST) expect([2, 3, 4, 5, 6]).toContain(c.cost);
  });

  it('give every pill a name to read aloud, and the sentences differ within a card', () => {
    for (const c of KINGDOM_LIST) {
      const labels = pills(c).map((p) => p.label);
      expect(labels.every((l) => l.length > 2)).toBe(true);
      expect(new Set(labels).size).toBe(labels.length);
    }
  });

  it('mark the cards that score as exactly the pad scores', () => {
    const scoring = KINGDOM_LIST.flatMap((c) => (c.scores ? [c.scores] : [])).sort();
    const rows = DOMINION.fields.filter((f) => f.when && !f.counted);
    expect(scoring).toEqual(rows.map((f) => f.when).sort());
    for (const c of KINGDOM_LIST.filter((c) => c.scores)) {
      expect(rows.find((f) => f.when === c.scores)!.label).toBe(c.name);
    }
  });

  it('mark the eight Attacks of the two sets', () => {
    expect(
      KINGDOM_LIST.filter((c) => c.attack)
        .map((c) => c.name)
        .sort(),
    ).toEqual(['Bandit', 'Bureaucrat', 'Militia', 'Minion', 'Replace', 'Swindler', 'Torturer', 'Witch']);
  });

  it('say what the other players do with the people icon first', () => {
    for (const c of KINGDOM_LIST) {
      for (const p of pills(c).filter((p) => p.label.startsWith('Other players:'))) {
        expect(p.tokens[0]).toEqual({ icon: 'people' });
      }
    }
  });
});

describe('bonusOf', () => {
  it('adds the cards, actions, buys and coins a card gives, and nothing for points or other players', () => {
    expect(bonusOf(named('Smithy'))).toBe(3);
    expect(bonusOf(named('Market'))).toBe(4);
    expect(bonusOf(named('Council Room'))).toBe(5);
    expect(bonusOf(named('Gardens'))).toBe(0);
    expect(bonusOf(named('Mill'))).toBe(2);
  });
});

describe('sortCards', () => {
  it('lists by name, by bonuses (most first), by game, and by cost, ties by name', () => {
    expect(sortCards(KINGDOM_LIST, 'name').map((c) => c.name)[0]).toBe('Artisan');
    const bonus = sortCards(KINGDOM_LIST, 'bonus');
    expect(bonus[0]!.name).toBe('Council Room');
    for (let i = 1; i < bonus.length; i++) expect(bonusOf(bonus[i - 1]!)).toBeGreaterThanOrEqual(bonusOf(bonus[i]!));
    const sets = sortCards(KINGDOM_LIST, 'set').map((c) => c.set);
    expect(sets.indexOf('intrigue')).toBe(26);
    expect(sets.lastIndexOf('base')).toBe(25);
    const cost = sortCards(KINGDOM_LIST, 'cost');
    expect(cost[0]!.cost).toBe(2);
    expect(cost.at(-1)!.cost).toBe(6);
  });

  it('leaves the list it was given as it was', () => {
    const before = KINGDOM_LIST.map((c) => c.name);
    sortCards(KINGDOM_LIST, 'cost');
    expect(KINGDOM_LIST.map((c) => c.name)).toEqual(before);
  });
});

describe('dealKingdom', () => {
  it('picks ten different cards, or all of a smaller pool', () => {
    const ten = dealKingdom(KINGDOM_LIST, false, counter(7));
    expect(ten).toHaveLength(10);
    expect(new Set(ten).size).toBe(10);
    expect(dealKingdom(KINGDOM_LIST.slice(0, 4), false, counter(7))).toHaveLength(4);
    expect(dealKingdom([], true, counter(7))).toEqual([]);
  });

  it('spreads even costs over the bands first: no band twice before every band once', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const names = dealKingdom(KINGDOM_LIST, true, counter(seed));
      const bands = names.map((n) => Math.min(Math.max(named(n).cost, 2), 6));
      expect(names).toHaveLength(10);
      expect(new Set(bands.slice(0, 5)).size).toBe(5);
      expect(new Set(bands.slice(5)).size).toBe(5);
    }
  });

  it('takes the whole pool when the bands run out, as one band alone', () => {
    const fives = KINGDOM_LIST.filter((c) => c.cost === 5);
    const names = dealKingdom(fives, true, counter(3));
    expect(names).toHaveLength(10);
    expect(new Set(names).size).toBe(10);
  });
});

describe('the sets a picker draws from', () => {
  it('are the base game alone, or with Intrigue on its own page', () => {
    expect(setsFor(false)).toEqual(['base']);
    expect(setsFor(true)).toEqual(['base', 'intrigue']);
  });

  it('count only the picked cards in them', () => {
    const picked = ['Cellar', 'Mill', 'Smithy'];
    expect(pickedIn(picked, setsFor(false))).toBe(2);
    expect(pickedIn(picked, setsFor(true))).toBe(3);
    expect(pickedIn([], setsFor(true))).toBe(0);
  });
});
