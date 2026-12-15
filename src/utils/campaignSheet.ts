// The campaign sheet's rules for Dungeon Crawler Carl: Unstoppable
// (components/CampaignSheetPad.tsx draws it; the lists are data/campaignSheet.ts).
// A floor's score is the XP of what was ticked on it, a defeat takes 3 off the
// campaign score, benefits spend XP (rulebook p. 19 and 20). Pure: no storage.
import {
  ACHIEVEMENTS,
  BOSSES,
  CLASSES,
  DEFAULT_STATS,
  DIFFICULTIES,
  FLOORS,
  MAX_UPGRADE_GOLD,
  ONCE_BENEFITS,
  RACES,
  UPGRADE_BENEFITS,
} from '../data/campaignSheet';

/** What the sheet keeps of one floor. */
export interface FloorRecord {
  /** Cleared: the next floor opens. */
  done: boolean;
  /** Times the floor defeated the party. */
  defeats: number;
  /** The achievements done (indexes into ACHIEVEMENTS[floor]), whether or not the floor was cleared. */
  ticks: number[];
  /** The bosses or quests done (BOSSES[floor]); they count only on a cleared floor. */
  bosses: number[];
}

/** A crawler's chosen race and class (an index, or -1 for none yet). */
export interface Crawler {
  race: number;
  cls: number;
}

/** An upgrade kept with a benefit: whose, which benefit and the upgrade's gold cost. */
export interface Upgrade {
  who: number;
  benefit: number;
  gold: number;
}

export interface Campaign {
  /** Saved shape, for a later change to load this one. */
  v: 1;
  name: string;
  difficulty: number;
  /** Two crawlers (Carl and Princess Donut), or one. */
  two: boolean;
  /** The crawler a solo party plays. */
  solo: number;
  crawlers: Crawler[];
  floors: FloorRecord[];
  /** A flag a once-only benefit, a row a crawler. */
  once: boolean[][];
  upgrades: Upgrade[];
}

const noChoice = (): Crawler => ({ race: -1, cls: -1 });

export const freshCampaign = (): Campaign => ({
  v: 1,
  name: '',
  difficulty: 1,
  two: true,
  solo: 0,
  crawlers: [noChoice(), noChoice()],
  floors: Array.from({ length: FLOORS }, () => ({ done: false, defeats: 0, ticks: [], bosses: [] })),
  once: [0, 1].map(() => ONCE_BENEFITS.map(() => false)),
  upgrades: [],
});

const sum = (items: readonly { xp: number }[], picked: readonly number[]) =>
  picked.reduce((total, i) => total + items[i].xp, 0);

/** A floor's score: its achievements, plus its bosses and quests once cleared. */
export const floorScore = (f: FloorRecord, floor: number): number =>
  sum(ACHIEVEMENTS[floor], f.ticks) + (f.done ? sum(BOSSES[floor], f.bosses) : 0);

/** The first floor not yet cleared, or -1 when every floor is. */
export const nextFloor = (c: Campaign): number => c.floors.findIndex((f) => !f.done);

export const isComplete = (c: Campaign): boolean => nextFloor(c) < 0;

/** Race and class come with the Floor 2 reward, so open once Floor 2 is cleared. */
export const racesOpen = (c: Campaign): boolean => c.floors[1].done;

/** The crawlers in play: both, or the one a solo party plays. */
export const playing = (c: Campaign): number[] => (c.two ? [0, 1] : [c.solo]);

/** A crawler's starting health, mana and gold: the race card's, or the default before one is chosen. */
export function startingStats(crawler: Crawler): { health: number; mana: number; gold: number } {
  const race = RACES[crawler.race] as (typeof RACES)[number] | undefined;
  return race ? { health: race.health, mana: race.mana, gold: race.gold } : DEFAULT_STATS;
}

/** The XP a benefit upgrade costs: its gold cost plus the benefit's extra. */
export const upgradeCost = (u: Upgrade): number => u.gold + UPGRADE_BENEFITS[u.benefit].extra;

/** XP spent on benefits by the crawlers playing (a crawler sitting out has no rows to see or undo). */
export function spentXp(c: Campaign): number {
  const who = playing(c);
  const once = who.reduce(
    (total, w) => total + c.once[w].reduce((t, bought, i) => t + (bought ? ONCE_BENEFITS[i].xp : 0), 0),
    0,
  );
  return once + c.upgrades.filter((u) => who.includes(u.who)).reduce((total, u) => total + upgradeCost(u), 0);
}

/** XP earned on every floor. */
export const earnedXp = (c: Campaign): number => c.floors.reduce((total, f, i) => total + floorScore(f, i), 0);

export const spendableXp = (c: Campaign): number => earnedXp(c) - spentXp(c);

export const defeatsTotal = (c: Campaign): number => c.floors.reduce((total, f) => total + f.defeats, 0);

/** The campaign score so far: floor scores, minus 3 a defeat (p. 20), plus the difficulty's XP once every floor is done. */
export function campaignScore(c: Campaign): number {
  const bonus = isComplete(c) ? DIFFICULTIES[c.difficulty].xp : 0;
  return earnedXp(c) - 3 * defeatsTotal(c) + bonus;
}

/** A floor tried: cleared (its ticks and bosses kept), or a defeat added and its ticks kept. */
export function recordFloor(
  c: Campaign,
  floor: number,
  result: { cleared: boolean; ticks: number[]; bosses: number[] },
): Campaign {
  const floors = c.floors.map((f, i) =>
    i !== floor
      ? f
      : result.cleared
        ? { ...f, done: true, ticks: result.ticks, bosses: result.bosses }
        : { ...f, defeats: f.defeats + 1, ticks: result.ticks },
  );
  return { ...c, floors };
}

/** A cleared floor edited: its ticks and bosses replaced, its defeats kept. */
export const editFloor = (c: Campaign, floor: number, ticks: number[], bosses: number[]): Campaign => ({
  ...c,
  floors: c.floors.map((f, i) => (i === floor ? { ...f, ticks, bosses } : f)),
});

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const isPicks = (v: unknown, size: number): v is number[] =>
  Array.isArray(v) && v.every((i: unknown) => isInt(i, 0, size - 1)) && new Set(v).size === v.length;

const isCrawler = (v: unknown): v is Crawler =>
  isObject(v) && isInt(v.race, -1, RACES.length - 1) && isInt(v.cls, -1, CLASSES.length - 1);

const isFloor = (v: unknown, floor: number): v is FloorRecord =>
  isObject(v) &&
  typeof v.done === 'boolean' &&
  isInt(v.defeats, 0, 9999) &&
  isPicks(v.ticks, ACHIEVEMENTS[floor].length) &&
  isPicks(v.bosses, BOSSES[floor].length);

const isUpgrade = (v: unknown): v is Upgrade =>
  isObject(v) &&
  isInt(v.who, 0, 1) &&
  isInt(v.benefit, 0, UPGRADE_BENEFITS.length - 1) &&
  isInt(v.gold, 0, MAX_UPGRADE_GOLD);

/** What a saved campaign could have been written as, or a fresh one: anything else (a changed shape, hand-edited text) is dropped. */
export function loadCampaign(saved: unknown): Campaign {
  if (!isObject(saved) || saved.v !== 1) return freshCampaign();
  const { name, difficulty, two, solo, crawlers, floors, once, upgrades } = saved;
  const valid =
    typeof name === 'string' &&
    isInt(difficulty, 0, DIFFICULTIES.length - 1) &&
    typeof two === 'boolean' &&
    isInt(solo, 0, 1) &&
    Array.isArray(crawlers) &&
    crawlers.length === 2 &&
    crawlers.every(isCrawler) &&
    Array.isArray(floors) &&
    floors.length === FLOORS &&
    floors.every((f: unknown, i) => isFloor(f, i)) &&
    Array.isArray(once) &&
    once.length === 2 &&
    once.every(
      (row: unknown) =>
        Array.isArray(row) && row.length === ONCE_BENEFITS.length && row.every((b: unknown) => typeof b === 'boolean'),
    ) &&
    Array.isArray(upgrades) &&
    upgrades.every(isUpgrade);
  return valid ? { v: 1, name, difficulty, two, solo, crawlers, floors, once, upgrades } : freshCampaign();
}
