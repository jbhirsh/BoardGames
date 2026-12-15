// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS, BOSSES, CRAWLERS, DEFAULT_STATS, FLOORS, RACES } from '../data/campaignSheet';
import {
  campaignScore,
  earnedXp,
  editFloor,
  floorScore,
  freshCampaign,
  isComplete,
  loadCampaign,
  nextFloor,
  playing,
  racesOpen,
  recordFloor,
  spendableXp,
  spentXp,
  startingStats,
  upgradeCost,
  type Campaign,
} from '../utils/campaignSheet';

const cleared = (c: Campaign, floor: number, ticks: number[] = [], bosses: number[] = []) =>
  recordFloor(c, floor, { cleared: true, ticks, bosses });
const allCleared = (c = freshCampaign()) => [0, 1, 2].reduce((acc, f) => cleared(acc, f), c);

describe('the lists', () => {
  it('give every floor its own achievements and bosses or quests, each worth 1 to 3 XP', () => {
    expect(ACHIEVEMENTS).toHaveLength(FLOORS);
    expect(BOSSES).toHaveLength(FLOORS);
    for (const item of [...ACHIEVEMENTS.flat(), ...BOSSES.flat()]) expect([1, 2, 3]).toContain(item.xp);
  });

  it('have 8 races and 2 crawlers, each with 3 starting cards', () => {
    expect(RACES).toHaveLength(8);
    expect(CRAWLERS.map((c) => c.startingCards.length)).toEqual([3, 3]);
  });
});

describe('a floor’s score', () => {
  it('is its achievements, plus its bosses and quests once cleared', () => {
    const f = { done: false, defeats: 0, ticks: [0, 5], bosses: [4] };
    expect(floorScore(f, 0)).toBe(1 + 2);
    expect(floorScore({ ...f, done: true }, 0)).toBe(1 + 2 + 2);
  });

  it('counts achievements after a defeat but never bosses or quests', () => {
    const c = recordFloor(freshCampaign(), 0, { cleared: false, ticks: [5], bosses: [0, 1] });
    expect(c.floors[0]).toEqual({ done: false, defeats: 1, ticks: [5], bosses: [] });
    expect(floorScore(c.floors[0], 0)).toBe(2);
  });
});

describe('the campaign', () => {
  it('starts with Floor 1 next, nothing earned and two crawlers', () => {
    const c = freshCampaign();
    expect(nextFloor(c)).toBe(0);
    expect(campaignScore(c)).toBe(0);
    expect(playing(c)).toEqual([0, 1]);
  });

  it('opens the next floor as one is cleared, and is complete after the last', () => {
    expect(nextFloor(cleared(freshCampaign(), 0))).toBe(1);
    expect(isComplete(cleared(freshCampaign(), 0))).toBe(false);
    expect(nextFloor(allCleared())).toBe(-1);
    expect(isComplete(allCleared())).toBe(true);
  });

  it('keeps a defeated floor as the next to try, and adds a defeat each time', () => {
    const lost = recordFloor(freshCampaign(), 0, { cleared: false, ticks: [], bosses: [] });
    expect(nextFloor(lost)).toBe(0);
    expect(recordFloor(lost, 0, { cleared: false, ticks: [], bosses: [] }).floors[0].defeats).toBe(2);
  });

  it('takes 3 off the score for each defeat, never off the XP', () => {
    const lost = recordFloor(freshCampaign(), 0, { cleared: false, ticks: [5], bosses: [] });
    const c = recordFloor(lost, 0, { cleared: false, ticks: [5], bosses: [] });
    expect(campaignScore(c)).toBe(2 - 6);
    expect(earnedXp(c)).toBe(2);
  });

  it('adds the difficulty’s XP only once every floor is done', () => {
    const hard = { ...freshCampaign(), difficulty: 1 };
    expect(campaignScore(cleared(hard, 0, [0]))).toBe(1);
    expect(campaignScore(allCleared(hard))).toBe(5);
    expect(campaignScore(allCleared({ ...hard, difficulty: 3 }))).toBe(20);
  });

  it('edits a cleared floor’s ticks and keeps its defeats', () => {
    const c = editFloor(
      recordFloor(cleared(freshCampaign(), 0, [0]), 1, { cleared: false, ticks: [], bosses: [] }),
      0,
      [1, 2],
      [3],
    );
    expect(c.floors[0]).toEqual({ done: true, defeats: 0, ticks: [1, 2], bosses: [3] });
    expect(c.floors[1].defeats).toBe(1);
  });
});

describe('race and class', () => {
  it('open once Floor 2 is cleared', () => {
    expect(racesOpen(freshCampaign())).toBe(false);
    expect(racesOpen(cleared(freshCampaign(), 0))).toBe(false);
    expect(racesOpen(cleared(cleared(freshCampaign(), 0), 1))).toBe(true);
  });

  it('start a crawler on the race card’s health, mana and gold, or the defaults before one', () => {
    expect(startingStats({ race: -1, cls: -1 })).toEqual(DEFAULT_STATS);
    expect(startingStats({ race: 0, cls: -1 })).toEqual({ health: 4, mana: 5, gold: 5 });
    expect(startingStats({ race: 5, cls: 2 })).toEqual({ health: 12, mana: 2, gold: 4 });
  });
});

describe('benefits', () => {
  const earned = cleared(freshCampaign(), 0, [0, 1, 2, 3, 4, 5], [0, 1, 2, 3, 4, 5]);

  it('spend XP and never touch a floor’s score', () => {
    expect(earnedXp(earned)).toBe(7 + 8);
    const bought = {
      ...earned,
      once: [
        [true, false, true],
        [false, false, false],
      ],
    };
    expect(spentXp(bought)).toBe(5 + 8);
    expect(spendableXp(bought)).toBe(earnedXp(earned) - 13);
    expect(floorScore(bought.floors[0], 0)).toBe(floorScore(earned.floors[0], 0));
  });

  it('charge an upgrade its gold cost plus the benefit’s extra', () => {
    expect(upgradeCost({ who: 0, benefit: 0, gold: 4 })).toBe(5);
    expect(upgradeCost({ who: 1, benefit: 1, gold: 0 })).toBe(3);
    const c = {
      ...earned,
      upgrades: [
        { who: 0, benefit: 0, gold: 2 },
        { who: 1, benefit: 1, gold: 1 },
      ],
    };
    expect(spentXp(c)).toBe(3 + 4);
  });
});

describe('a saved campaign', () => {
  it('is picked up as it was written', () => {
    const c = cleared({ ...freshCampaign(), name: 'Donut & Carl', difficulty: 2 }, 0, [1], [0]);
    expect(loadCampaign(JSON.parse(JSON.stringify(c)))).toEqual(c);
  });

  it.each([
    ['nothing', undefined],
    ['null', null],
    ['a number', 7],
    ['a list', []],
    ['another version', { ...freshCampaign(), v: 2 }],
    ['a name that is not text', { ...freshCampaign(), name: 7 }],
    ['a difficulty out of range', { ...freshCampaign(), difficulty: 4 }],
    [
      'a race out of range',
      {
        ...freshCampaign(),
        crawlers: [
          { race: 8, cls: -1 },
          { race: -1, cls: -1 },
        ],
      },
    ],
    ['floors of another count', { ...freshCampaign(), floors: freshCampaign().floors.slice(1) }],
    ['a tick out of range', { ...freshCampaign(), floors: freshCampaign().floors.map((f) => ({ ...f, ticks: [9] })) }],
    ['a tick twice', { ...freshCampaign(), floors: freshCampaign().floors.map((f) => ({ ...f, ticks: [1, 1] })) }],
    ['benefit flags of the wrong size', { ...freshCampaign(), once: [[true], [false]] }],
    ['an upgrade with a gold cost out of range', { ...freshCampaign(), upgrades: [{ who: 0, benefit: 0, gold: 10 }] }],
  ])('starts fresh from %s', (_what, saved) => {
    expect(loadCampaign(saved)).toEqual(freshCampaign());
  });
});

describe('spent XP follows the crawlers playing', () => {
  it('leaves out a crawler that sits out, so nothing hidden is held against the XP', () => {
    const c = {
      ...freshCampaign(),
      two: true,
      once: [
        [false, false, false],
        [false, false, true],
      ],
    };
    expect(spentXp(c)).toBe(8);
    expect(spentXp({ ...c, two: false, solo: 0 })).toBe(0);
  });
});
