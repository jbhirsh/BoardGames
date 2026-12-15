/**
 * The campaign sheet's lists for Dungeon Crawler Carl: Unstoppable: the paper
 * sheet the rulebook has players keep in pencil (p. 4, 19 and 20), as data the
 * pad (components/CampaignSheetPad.tsx) picks from, so nothing is typed but
 * the party name. Read from the owner's photos of the cards, floor mats and
 * the sheet's second side; the pad's rules are utils/campaignSheet.ts.
 *
 * The box holds the first 3 floors (p. 20), so a campaign is 3 floors long.
 */
import type { CampaignGameId, RuleLine } from './scoreCalculators';

/** Floors in the box: more are coming, and then this grows. */
export const FLOORS = 3;

/** A thing worth XP when done: an achievement, a boss or a quest. */
export interface XpItem {
  name: string;
  xp: number;
}

export interface Race {
  name: string;
  /** What the race card sets as the crawler's starting health, mana and gold. */
  health: number;
  mana: number;
  gold: number;
  /** What the card changes at setup, in a line. */
  setup: string;
}

export interface CrawlerClass {
  name: string;
  /** What the card does, in a line. */
  note: string;
}

export interface CrawlerCard {
  name: string;
  /** The portrait card's starting cards. */
  startingCards: readonly string[];
}

export interface Difficulty {
  name: string;
  /** XP added to the final score when every floor is done (p. 20). */
  xp: number;
}

/** What a crawler starts with before a race card sets it (p. 4). */
export const DEFAULT_STATS = { health: 10, mana: 2, gold: 3 } as const;

export const DIFFICULTIES: readonly Difficulty[] = [
  { name: 'Normal', xp: 1 },
  { name: 'Hard', xp: 5 },
  { name: 'Expert', xp: 10 },
  { name: 'Unbeatable', xp: 20 },
];

/** Carl is player 1 and Princess Donut player 2; a solo party plays one of them. */
export const CRAWLERS: readonly CrawlerCard[] = [
  { name: 'Carl', startingCards: ['Smush', 'Protective Shell', 'Goddamnit Donut!'] },
  { name: 'Princess Donut', startingCards: ['Magic Missile', 'Loyal Family', 'Mongo Fledgling Menace'] },
];

export const RACES: readonly Race[] = [
  { name: 'Cat', health: 4, mana: 5, gold: 5, setup: 'Royal Tantrum replaces New Achievement!' },
  { name: 'Dromedarian', health: 7, mana: 1, gold: 5, setup: '2 extra upgrades in the market' },
  { name: 'Elf', health: 6, mana: 5, gold: 2, setup: 'Mana Potion on a Strike; mana up to 12' },
  { name: 'Hobgoblin', health: 9, mana: 1, gold: 3, setup: 'Explosives Handling replaces a Strike' },
  { name: 'Human', health: 10, mana: 2, gold: 3, setup: 'Eliminate one Strike' },
  { name: 'Igneous', health: 12, mana: 2, gold: 4, setup: 'Health up to 12' },
  { name: 'Primal', health: 8, mana: 2, gold: 3, setup: 'Draft from level 2 on turn one' },
  { name: 'Skyfowl', health: 6, mana: 3, gold: 2, setup: 'Craft Potions replaces Rest' },
];

export const CLASSES: readonly CrawlerClass[] = [
  { name: 'Artist Alley Mogul', note: 'Keep 1 extra card in the Draft Phase' },
  { name: 'Boring Ol’ Mage', note: '1 extra stat symbol; 1 extra mana each Upkeep' },
  { name: 'Bomb Squad Tech', note: 'Spend mana to deal damage, ignoring threat keywords' },
  { name: 'Compensated Anarchist', note: '1 extra stat symbol; gain gold when you eliminate a card' },
  { name: 'Former Child Actor', note: 'Draw 1 extra class card at setup' },
  { name: 'Legatus', note: 'Lose up to 3 health to deal that much damage, once a turn' },
  { name: 'NecroBard', note: 'Once-a-turn effect that spends mana' },
  { name: 'Prizefighter', note: 'Lose 2 health: Strikes hit harder this turn' },
];

/** The back of each floor mat: Floor 3 has no campaign side, so it takes arcade mode's five (p. 22). */
export const ACHIEVEMENTS: readonly (readonly XpItem[])[] = [
  [
    { name: 'You’re Lucky This is Just a Board Game', xp: 1 },
    { name: 'Do Things the Proper Way', xp: 1 },
    { name: 'HI ZEV!', xp: 1 },
    { name: 'Slam Down a Potion', xp: 1 },
    { name: 'Focus! FOCUS!', xp: 1 },
    { name: 'What Big Muscles You Have!', xp: 2 },
  ],
  [
    { name: 'You Can’t Fight City Hall…', xp: 1 },
    { name: 'Oooh, Magic!', xp: 1 },
    { name: 'Analysis Paralysis', xp: 1 },
    { name: 'You’re the Reason Why Daddy Drinks', xp: 1 },
    { name: 'Pest Exterminator', xp: 2 },
    { name: 'WARNING!', xp: 2 },
  ],
  [
    { name: 'Stranger Danger', xp: 1 },
    { name: 'Dungeonpreneur', xp: 1 },
    { name: 'Not My First Rodeo', xp: 2 },
    { name: 'Lazarus', xp: 2 },
    { name: 'Unstoppable', xp: 3 },
  ],
];

/** The boss cards (Floors 1 and 2) and quest cards (Floor 3) that give XP on a cleared floor, from their reward sides. */
export const BOSSES: readonly (readonly XpItem[])[] = [
  [
    { name: 'Juicer', xp: 1 },
    { name: 'Hoarder', xp: 1 },
    { name: 'Goblin War Chieftain', xp: 1 },
    { name: 'Prime Crystal', xp: 1 },
    { name: 'Ball of Swine', xp: 2 },
    { name: 'Medusadon', xp: 2 },
  ],
  [
    { name: 'Krakaren Clone', xp: 2 },
    { name: 'Ralph the Frenzied Gerbil', xp: 2 },
  ],
  [
    { name: 'Vile Blasphemy: Part 2', xp: 1 },
    { name: 'Vile Blasphemy: Dispenser', xp: 1 },
    { name: 'The Fools Who Broke the Glass: Part 2', xp: 1 },
    { name: 'The Sex Workers Who Fell From the Heavens: Part 3', xp: 1 },
    { name: 'The Sex Workers Who Fell From the Heavens: Krasue Nest', xp: 1 },
    { name: 'The Show Must Go On: Heather', xp: 1 },
    { name: 'The Show Must Go On: Part 4', xp: 1 },
    { name: 'There’s a Place You Can Go: Divider', xp: 1 },
    { name: 'There’s a Place You Can Go: Part 4', xp: 1 },
  ],
];

/** What a floor's third list is called: quests on Floor 3, bosses before it. */
export const BOSS_HEADING: readonly string[] = ['Bosses', 'Bosses', 'Quests'];

/** The benefits bought once each by each player, from the sheet's second side (the XP each costs). */
export const ONCE_BENEFITS: readonly { name: string; xp: number }[] = [
  { name: 'Remove a starting card', xp: 5 },
  { name: 'Master a level 1 card', xp: 4 },
  { name: 'Master a level 2 card', xp: 8 },
];

/** The benefits an upgrade's gold cost plus `extra` XP buys, as many as wanted. */
export const UPGRADE_BENEFITS: readonly { name: string; extra: number }[] = [
  { name: 'Upgrade on a Strike, Rest or New Achievement!', extra: 1 },
  { name: 'Upgrade on a character or mastered card', extra: 3 },
];

/** The most an upgrade's gold cost can be asked as. */
export const MAX_UPGRADE_GOLD = 9;

export interface CampaignGameRules {
  name: string;
  /** How the game is won or lost, in its own card above the scoring. */
  outcomes: readonly RuleLine[];
  rules: readonly RuleLine[];
}

export const CAMPAIGN_GAMES: Record<CampaignGameId, CampaignGameRules> = {
  'dungeon-crawler-carl-unstoppable': {
    name: 'Dungeon Crawler Carl: Unstoppable',
    outcomes: [
      { text: 'You win if every player goes down the stairs', page: 2 },
      { text: 'Going down needs 1 neighborhood boss and 1 borough boss defeated for each player', page: 17 },
      { text: 'You lose if your health or your teammate’s reaches zero', page: 16 },
      { text: 'You lose if the danger marker reaches the skull', page: 17 },
    ],
    rules: [
      { text: 'A floor’s score is the XP of its achievements and, once cleared, its bosses and quests', page: 19 },
      { text: 'Each defeat takes **3** off the campaign score, never off XP', page: 19 },
      { text: 'Achievements count even after a defeat; boss and quest XP only on a clear', page: 19 },
      { text: 'Buying a benefit lowers spendable XP, never a floor score', page: 19 },
      {
        text: 'When every floor is done, add **1** XP (Normal), **5** (Hard), **10** (Expert) or **20** (Unbeatable)',
        page: 20,
      },
    ],
  },
};
