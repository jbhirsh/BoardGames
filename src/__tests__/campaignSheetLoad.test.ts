// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  ACHIEVEMENTS,
  BOSSES,
  CLASSES,
  DIFFICULTIES,
  FLOORS,
  MAX_UPGRADE_GOLD,
  ONCE_BENEFITS,
  RACES,
  UPGRADE_BENEFITS,
} from '../data/campaignSheet';
import { editFloor, freshCampaign, loadCampaign, recordFloor, spentXp, type Campaign } from '../utils/campaignSheet';

/** A campaign with every field at the far end of what it may hold. */
const edge = (): Campaign => ({
  v: 1,
  name: 'Wrecking Crew',
  difficulty: DIFFICULTIES.length - 1,
  two: false,
  solo: 1,
  crawlers: [
    { race: RACES.length - 1, cls: CLASSES.length - 1 },
    { race: -1, cls: -1 },
  ],
  floors: Array.from({ length: FLOORS }, (_, i) => ({
    done: true,
    defeats: 9999,
    ticks: [ACHIEVEMENTS[i].length - 1],
    bosses: [BOSSES[i].length - 1],
  })),
  once: [
    [true, false, true],
    [false, true, false],
  ],
  upgrades: [{ who: 1, benefit: UPGRADE_BENEFITS.length - 1, gold: MAX_UPGRADE_GOLD }],
});

const fresh = freshCampaign();
const bad = (change: (c: Record<string, unknown> & Campaign) => unknown): unknown => {
  const c = structuredClone(edge()) as Record<string, unknown> & Campaign;
  change(c);
  return c;
};

describe('loading a saved campaign', () => {
  it('keeps one written at the far end of every range', () => {
    expect(loadCampaign(edge())).toEqual(edge());
    expect(loadCampaign(structuredClone(edge()))).toEqual(edge());
  });

  it('has a once-only row for every benefit', () => {
    expect(ONCE_BENEFITS).toHaveLength(3);
  });

  it.each<[string, unknown]>([
    ['nothing', undefined],
    ['null', null],
    ['text', 'campaign'],
    ['a list', []],
    ['another shape version', bad((c) => ((c as Record<string, unknown>).v = 2))],
    ['no shape version', bad((c) => delete (c as Record<string, unknown>).v)],
    ['a name that is not text', bad((c) => ((c as Record<string, unknown>).name = 5))],
    ['a fractional difficulty', bad((c) => (c.difficulty = 1.5))],
    ['a difficulty below the list', bad((c) => (c.difficulty = -1))],
    ['a difficulty past the list', bad((c) => (c.difficulty = DIFFICULTIES.length))],
    ['a difficulty that is text', bad((c) => ((c as Record<string, unknown>).difficulty = '1'))],
    ['two crawlers as text', bad((c) => ((c as Record<string, unknown>).two = 'yes'))],
    ['a solo crawler past the second', bad((c) => (c.solo = 2))],
    ['a solo crawler below the first', bad((c) => (c.solo = -1))],
    ['crawlers that are not a list', bad((c) => ((c as Record<string, unknown>).crawlers = {}))],
    ['one crawler', bad((c) => c.crawlers.pop())],
    ['three crawlers', bad((c) => c.crawlers.push({ race: -1, cls: -1 }))],
    ['a crawler that is not an object', bad((c) => ((c.crawlers as unknown[])[0] = null))],
    ['a race below none', bad((c) => (c.crawlers[0].race = -2))],
    ['a race past the list', bad((c) => (c.crawlers[0].race = RACES.length))],
    ['a class below none', bad((c) => (c.crawlers[0].cls = -2))],
    ['a class past the list', bad((c) => (c.crawlers[0].cls = CLASSES.length))],
    ['floors that are not a list', bad((c) => ((c as Record<string, unknown>).floors = {}))],
    ['a floor too few', bad((c) => c.floors.pop())],
    ['a floor too many', bad((c) => c.floors.push(c.floors[0]))],
    ['a floor that is not an object', bad((c) => ((c.floors as unknown[])[0] = 1))],
    ['a floor done as text', bad((c) => ((c.floors[0] as unknown as Record<string, unknown>).done = 1))],
    ['negative defeats', bad((c) => (c.floors[0].defeats = -1))],
    ['fractional defeats', bad((c) => (c.floors[0].defeats = 0.5))],
    ['defeats past the cap', bad((c) => (c.floors[0].defeats = 10000))],
    ['ticks that are not a list', bad((c) => ((c.floors[0] as unknown as Record<string, unknown>).ticks = 1))],
    ['a tick past its floor', bad((c) => (c.floors[0].ticks = [ACHIEVEMENTS[0].length]))],
    ['a tick below zero', bad((c) => (c.floors[0].ticks = [-1]))],
    ['a tick twice', bad((c) => (c.floors[0].ticks = [0, 0]))],
    ['one good tick and one bad', bad((c) => (c.floors[0].ticks = [0, ACHIEVEMENTS[0].length]))],
    ['bosses that are not a list', bad((c) => ((c.floors[0] as unknown as Record<string, unknown>).bosses = 1))],
    ['a boss past its floor', bad((c) => (c.floors[0].bosses = [BOSSES[0].length]))],
    ['a boss twice', bad((c) => (c.floors[0].bosses = [0, 0]))],
    ['a bad second floor', bad((c) => (c.floors[1].ticks = [ACHIEVEMENTS[1].length]))],
    ['a bad last floor', bad((c) => (c.floors[FLOORS - 1].defeats = -1))],
    ['once that is not a list', bad((c) => ((c as Record<string, unknown>).once = {}))],
    ['one once row', bad((c) => c.once.pop())],
    ['three once rows', bad((c) => c.once.push([false, false, false]))],
    ['a once row that is not a list', bad((c) => ((c.once as unknown[])[0] = {}))],
    ['a short once row', bad((c) => c.once[0].pop())],
    ['a long once row', bad((c) => c.once[0].push(false))],
    ['a once flag that is not a boolean', bad((c) => ((c.once[1] as unknown[])[0] = 0))],
    ['a second once row with a bad flag', bad((c) => ((c.once[1] as unknown[])[2] = 'x'))],
    ['upgrades that are not a list', bad((c) => ((c as Record<string, unknown>).upgrades = {}))],
    ['an upgrade that is not an object', bad((c) => ((c.upgrades as unknown[])[0] = 1))],
    ['an upgrade for a third crawler', bad((c) => (c.upgrades[0].who = 2))],
    ['an upgrade for crawler minus one', bad((c) => (c.upgrades[0].who = -1))],
    ['an upgrade past the benefits', bad((c) => (c.upgrades[0].benefit = UPGRADE_BENEFITS.length))],
    ['an upgrade below the benefits', bad((c) => (c.upgrades[0].benefit = -1))],
    ['an upgrade costing too much gold', bad((c) => (c.upgrades[0].gold = MAX_UPGRADE_GOLD + 1))],
    ['an upgrade costing negative gold', bad((c) => (c.upgrades[0].gold = -1))],
    ['an upgrade with fractional gold', bad((c) => (c.upgrades[0].gold = 1.5))],
    ['a good upgrade and a bad one', bad((c) => c.upgrades.push({ who: 0, benefit: 0, gold: 99 }))],
  ])('starts fresh for %s', (_, saved) => {
    expect(loadCampaign(saved)).toEqual(fresh);
  });

  it('keeps several good upgrades and floors with no picks', () => {
    const c = {
      ...edge(),
      floors: edge().floors.map((f) => ({ ...f, ticks: [], bosses: [] })),
      upgrades: [
        { who: 0, benefit: 0, gold: 0 },
        { who: 1, benefit: 1, gold: 2 },
      ],
    };
    expect(loadCampaign(c)).toEqual(c);
  });
});

describe('recording and editing leave the other floors alone', () => {
  it('edits only the floor named, keeping its defeats', () => {
    const c = recordFloor(fresh, 0, { cleared: false, ticks: [], bosses: [] });
    const edited = editFloor(c, 1, [1], [0]);
    expect(edited.floors[0]).toEqual(c.floors[0]);
    expect(edited.floors[1]).toEqual({ done: false, defeats: 0, ticks: [1], bosses: [0] });
    expect(edited.floors[2]).toEqual(c.floors[2]);
  });

  it('counts only the playing crawler’s upgrades in spent XP', () => {
    const c: Campaign = { ...fresh, two: false, solo: 0, upgrades: [{ who: 1, benefit: 0, gold: 4 }] };
    expect(spentXp(c)).toBe(0);
    expect(spentXp({ ...c, solo: 1 })).toBe(5);
    expect(spentXp({ ...c, two: true })).toBe(5);
  });
});
