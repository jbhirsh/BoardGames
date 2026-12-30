/**
 * The owner's Hogwarts Battle campaign, read from the play log. An attempt is a play that names the campaign game tried
 * (`chapter`). The whole table won or lost it. Pure.
 */

import { CAMPAIGN_GAME } from '../data/hogwartsCampaign';
import { lostTogether, type ShownPlay } from './playLog';
import { must } from '../../shared/must.ts';

/** One campaign game: its id in the log and its number. */
export interface Chapter {
  id: string;
  n: number;
  name: string;
}

/** Game 1 to Game 7, played in any order. */
export const GAMES: readonly Chapter[] = Array.from({ length: 7 }, (_, i) => ({
  id: `game-${i + 1}`,
  n: i + 1,
  name: `Game ${i + 1}`,
}));

/** The Monster Box of Monsters' four boxes. Any one of them can be added to any game. */
export const MONSTER_BOXES: readonly number[] = [1, 2, 3, 4];

/** What the log calls an attempt's game, with the Monster Box added to it, if any: `game-3-monster-2`. */
export const chapterLog = (chapter: Chapter, box: number): string =>
  box ? `${chapter.id}-monster-${box}` : chapter.id;

/** The campaign game a logged chapter names, and its added box (0 for none). Nothing for any other chapter. */
function chapterOf(logged: string | undefined): { chapter: Chapter; box: number } | undefined {
  const [, id, added] = /^(game-\d)(?:-monster-([1-4]))?$/.exec(logged ?? '') ?? [];
  const chapter = GAMES.find((c) => c.id === id);
  return chapter && { chapter, box: Number(added ?? 0) };
}

/** One try at a campaign game. */
export interface Attempt {
  id: string;
  chapter: Chapter;
  /** The Monster Box added to the game, or 0. */
  box: number;
  won: boolean;
  playedOn: string;
  players: string[];
  rules: string[];
}

/** Earlier day first, then the earlier save; one not sent yet after those sent. A tie keeps its order. */
const oldestFirst = (a: ShownPlay, b: ShownPlay): number =>
  a.playedOn.localeCompare(b.playedOn) || (a.createdAt ?? Number.MAX_VALUE) - (b.createdAt ?? Number.MAX_VALUE);

/**
 * The campaign's attempts, oldest first. A play that names no campaign game isn't one. Two not sent yet keep the order
 * they were saved in, as the log lists them.
 */
export function attemptsOf(plays: readonly ShownPlay[]): Attempt[] {
  return [...plays].sort(oldestFirst).flatMap((play) => {
    const named = chapterOf(play.chapter);
    if (play.gameId !== CAMPAIGN_GAME || !named) return [];
    return [
      {
        id: play.id,
        ...named,
        won: !lostTogether(play),
        playedOn: play.playedOn,
        players: play.players.map((p) => p.name),
        rules: play.houseRules ?? [],
      },
    ];
  });
}

/** The plays the campaign counts: those saved since it was last started over, and any not sent yet. */
export const sinceStart = (plays: readonly ShownPlay[], startedAt: number | null): readonly ShownPlay[] =>
  startedAt === null ? plays : plays.filter((play) => (play.createdAt ?? Number.MAX_VALUE) > startedAt);

/** The attempts at one campaign game, oldest first. */
export const triesAt = (attempts: readonly Attempt[], chapter: Chapter): Attempt[] =>
  attempts.filter((a) => a.chapter.id === chapter.id);

/** Whether a campaign game has been won. */
export const isWon = (attempts: readonly Attempt[], chapter: Chapter): boolean =>
  triesAt(attempts, chapter).some((a) => a.won);

/** The first of the seven games not won yet, or undefined once all are. */
export const nextGame = (attempts: readonly Attempt[]): Chapter | undefined => GAMES.find((g) => !isWon(attempts, g));

/** "1 try", "3 tries". */
export const triesCount = (n: number): string => `${n} ${n === 1 ? 'try' : 'tries'}`;

/** Where a game on the map stands, in a line. */
export function gameStanding(attempts: readonly Attempt[], chapter: Chapter): string {
  const tries = triesAt(attempts, chapter);
  const at = tries.findIndex((a) => a.won) + 1;
  if (at > 0) return at === 1 ? 'Won on the first try' : `Won on try ${at}`;
  if (tries.length) return `${triesCount(tries.length)} so far`;
  return nextGame(attempts)?.id === chapter.id ? 'Up next' : 'Not tried yet';
}

/** What the page says once an attempt is saved; `before` is the attempts without it. */
export function savedNote(before: readonly Attempt[], chapter: Chapter, won: boolean): string {
  if (!won) return `${chapter.name} lost. The path will wait for you.`;
  const note = `${chapter.name} won.`;
  const all = !isWon(before, chapter) && GAMES.every((g) => g.id === chapter.id || isWon(before, g));
  return all ? `${note} Every candle is lit.` : note;
}

/** One of the table's changes to the rules, as the games data has it. */
interface HouseRule {
  name: string;
  text: string;
}

/** Whether a house rule needs a Monster Box added, as its text says first. */
export const isBoxRule = (rule: HouseRule): boolean => rule.text.startsWith('Monster Box:');

/** What to log with no row open: the next game. With all seven won, the one last tried. */
export const nextToPlay = (attempts: readonly Attempt[]): Chapter =>
  nextGame(attempts) ?? must(attempts.at(-1)).chapter;

/** What a new attempt starts from: the last attempt's players, house rules and added box. */
export function freshAttempt(attempts: readonly Attempt[]): { players: string[]; rules: string[]; box: number } {
  const last = attempts.at(-1);
  return { players: last?.players ?? [], rules: last?.rules ?? [], box: last?.box ?? 0 };
}
