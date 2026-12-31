// Which rulebook part is which of Hogwarts Battle's campaign games: Game 1 is the game's own. Pure.
import { GAME_COUNT } from './campaignPicker';

export function gameOfPart(part: string | undefined): number | null {
  if (part === undefined) return 1;
  const n = Number(/^game-(\d)$/.exec(part)?.[1]);
  return n >= 2 && n <= GAME_COUNT ? n : null;
}

export const partOfGame = (n: number): string | undefined => (n === 1 ? undefined : `game-${n}`);
