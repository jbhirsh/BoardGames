// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { DOMINION } from '../data/pads';
import { dealKingdom, KINGDOM_LIST, pickedIn, setsFor, sortCards } from '../utils/kingdomCards';

const named = (name: string) => KINGDOM_LIST.find((c) => c.name === name)!;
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

  it('cost 2 to 6 coins', () => {
    for (const c of KINGDOM_LIST) expect([2, 3, 4, 5, 6]).toContain(c.cost);
  });

  it('mark the cards that score as exactly the pad scores', () => {
    const scoring = KINGDOM_LIST.flatMap((c) => (c.scores ? [c.scores] : [])).sort();
    const rows = DOMINION.fields.filter((f) => f.when && !f.counted);
    expect(scoring).toEqual(rows.map((f) => f.when).sort());
    for (const c of KINGDOM_LIST.filter((c) => c.scores)) {
      expect(rows.find((f) => f.when === c.scores)!.label).toBe(c.name);
    }
  });

  it('say so on the eight Attacks of the two sets', () => {
    const attacks = KINGDOM_LIST.filter((c) => c.does.some((line) => line.startsWith('Attack: ')));
    expect(attacks.map((c) => c.name).sort()).toEqual([
      'Bandit',
      'Bureaucrat',
      'Militia',
      'Minion',
      'Replace',
      'Swindler',
      'Torturer',
      'Witch',
    ]);
  });

  it('add up as bonuses the cards, actions, buys and coins they say they give', () => {
    const given = (does: readonly string[]) =>
      [...does.join('; ').matchAll(/\+(\d) (?:card|action|buy|coin)/g)].reduce((sum, m) => sum + Number(m[1]), 0);
    for (const c of KINGDOM_LIST) expect([c.name, c.bonus]).toEqual([c.name, given(c.does)]);
  });

  it.each(KINGDOM_LIST.map((c) => [c.name, c] as const))('say what they do: %s', (_name, card) => {
    expect(card).toMatchSnapshot();
  });
});

describe('sortCards', () => {
  it('lists by name, by bonuses (most first), by game, and by cost, ties by name', () => {
    expect(sortCards(KINGDOM_LIST, 'name').map((c) => c.name)[0]).toBe('Artisan');
    const bonus = sortCards(KINGDOM_LIST, 'bonus');
    expect(bonus[0]!.name).toBe('Council Room');
    for (let i = 1; i < bonus.length; i++) expect(bonus[i - 1]!.bonus).toBeGreaterThanOrEqual(bonus[i]!.bonus);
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

describe('sortCards on a few cards', () => {
  const some = ['Upgrade', 'Cellar', 'Mill', 'Courtyard', 'Village', 'Duke'];
  const cards = some.map((name) => KINGDOM_LIST.find((c) => c.name === name)!).reverse();
  const sorted = (sort: Parameters<typeof sortCards>[1]) => sortCards(cards, sort).map((c) => c.name);

  it('lists the base game before Intrigue, each A to Z, whatever order it was given', () => {
    expect(sorted('set')).toEqual(['Cellar', 'Village', 'Courtyard', 'Duke', 'Mill', 'Upgrade']);
  });
  it('lists by name even from a reversed list', () => {
    expect(sorted('name')).toEqual(['Cellar', 'Courtyard', 'Duke', 'Mill', 'Upgrade', 'Village']);
  });
  it('lists the most bonuses first, and the lowest cost first', () => {
    expect(sorted('bonus')).toEqual(['Courtyard', 'Village', 'Mill', 'Upgrade', 'Cellar', 'Duke']);
    expect(sorted('cost')).toEqual(['Cellar', 'Courtyard', 'Village', 'Mill', 'Duke', 'Upgrade']);
  });
  it('lists Harem as Farm, the name its card has now', () => {
    const names = sortCards(KINGDOM_LIST, 'name').map((c) => c.name);
    expect(names.indexOf('Harem (Farm)')).toBe(names.indexOf('Festival') - 1);
  });
});

describe('dealKingdom with a fixed luck', () => {
  const pool = KINGDOM_LIST.slice(0, 14);
  const names = pool.map((c) => c.name);
  it('keeps the pool order when luck is always the top of the range', () => {
    expect(dealKingdom(pool, false, () => 0.999)).toEqual(names.slice(0, 10));
  });
  it('swaps each place with the first when luck is always the bottom', () => {
    // i=3: swap 3 and 0, i=2: swap 2 and 0, i=1: swap 1 and 0.
    expect(dealKingdom(pool.slice(0, 4), false, () => 0)).toEqual([names[1], names[2], names[3], names[0]]);
  });
  it('spreads over the cost bands when asked, and not otherwise', () => {
    const even = dealKingdom(pool, true, () => 0.999);
    expect(even).not.toEqual(dealKingdom(pool, false, () => 0.999));
    expect(new Set(even).size).toBe(10);
  });
  it('picks every card of a pool smaller than ten', () => {
    expect(dealKingdom(pool.slice(0, 3), true, () => 0.5).sort()).toEqual(names.slice(0, 3).sort());
  });
});
