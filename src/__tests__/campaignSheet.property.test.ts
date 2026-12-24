// @vitest-environment node
import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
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
import { campaignScore, earnedXp, loadCampaign, spendableXp, spentXp, type Campaign } from '../utils/campaignSheet';

const picks = (size: number) => fc.uniqueArray(fc.nat({ max: size - 1 }), { maxLength: size });
const floor = (i: number) =>
  fc.record({
    done: fc.boolean(),
    defeats: fc.nat({ max: 99 }),
    ticks: picks(ACHIEVEMENTS[i].length),
    bosses: picks(BOSSES[i].length),
  });
const campaign: fc.Arbitrary<Campaign> = fc.record({
  v: fc.constant(1 as const),
  name: fc.string({ maxLength: 40 }),
  difficulty: fc.nat({ max: DIFFICULTIES.length - 1 }),
  two: fc.boolean(),
  solo: fc.nat({ max: 1 }),
  crawlers: fc
    .tuple(
      fc.record({
        race: fc.integer({ min: -1, max: RACES.length - 1 }),
        cls: fc.integer({ min: -1, max: CLASSES.length - 1 }),
      }),
      fc.record({
        race: fc.integer({ min: -1, max: RACES.length - 1 }),
        cls: fc.integer({ min: -1, max: CLASSES.length - 1 }),
      }),
    )
    .map((t) => [...t]),
  floors: fc.tuple(...Array.from({ length: FLOORS }, (_, i) => floor(i))).map((t) => [...t]),
  once: fc
    .tuple(
      fc.array(fc.boolean(), { minLength: ONCE_BENEFITS.length, maxLength: ONCE_BENEFITS.length }),
      fc.array(fc.boolean(), { minLength: ONCE_BENEFITS.length, maxLength: ONCE_BENEFITS.length }),
    )
    .map((t) => [...t]),
  upgrades: fc.array(
    fc.record({
      who: fc.nat({ max: 1 }),
      benefit: fc.nat({ max: UPGRADE_BENEFITS.length - 1 }),
      gold: fc.nat({ max: MAX_UPGRADE_GOLD }),
    }),
    { maxLength: 8 },
  ),
});

describe('the campaign sheet, for any campaign', () => {
  it('reads back what it wrote', async () => {
    await fc.assert(
      fc.property(campaign, (c) => {
        expect(loadCampaign(JSON.parse(JSON.stringify(c)))).toEqual(c);
      }),
    );
  });

  it('never throws on any saved value, and always answers a campaign it could have written', async () => {
    await fc.assert(
      fc.property(fc.anything(), (saved) => {
        const c = loadCampaign(saved);
        expect(c.v).toBe(1);
        expect(c.floors).toHaveLength(FLOORS);
        expect(loadCampaign(JSON.parse(JSON.stringify(c)))).toEqual(c);
      }),
    );
  });

  it('keeps spendable XP the XP earned less the XP spent, and the score within the XP and the defeats', async () => {
    await fc.assert(
      fc.property(campaign, (c) => {
        expect(spendableXp(c)).toBe(earnedXp(c) - spentXp(c));
        expect(earnedXp(c)).toBeGreaterThanOrEqual(0);
        const defeats = c.floors.reduce((total, f) => total + f.defeats, 0);
        expect(campaignScore(c)).toBeLessThanOrEqual(earnedXp(c) + 20);
        expect(campaignScore(c)).toBeGreaterThanOrEqual(earnedXp(c) - 3 * defeats);
      }),
    );
  });
});
