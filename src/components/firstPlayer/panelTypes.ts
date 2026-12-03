import type { Random } from '../../utils/firstPlayer';
import { TEAM_COLOURS } from '../timerClasses';

/** What each way of picking who goes first (#422) is given. */
export interface PanelProps {
  /** How many people play. */
  players: number;
  /** How many teams they split into; 0 for individuals. */
  teams: number;
  /** Whether the sounds play. */
  sound: boolean;
  /** Where chance comes from: Math.random, or a test's own. */
  random: Random;
  /** The game's timer page, when it has one: after a pick, the panel offers "Start the timer" there. */
  timerHref?: string;
}

/** The result line: who goes first, with their team in a team game. */
export function resultWords(player: number, team: number | null): string {
  return team === null ? `Player ${player + 1} goes first` : `Player ${player + 1} (Team ${'ABCDEF'[team]}) goes first`;
}

/** The background class of a team's colour. */
export const teamClass = (team: number): string => TEAM_COLOURS[team % TEAM_COLOURS.length];

/** The colour of a number drawn on a team's fill: white on the first team's light violet, black elsewhere. Written out in full, so Tailwind finds each class. */
export const teamInkClass = (team: number, kind: 'fill' | 'text'): string => {
  const first = team % TEAM_COLOURS.length === 0;
  if (kind === 'fill') return first ? 'fill-team-1-ink' : 'fill-black';
  return first ? 'text-team-1-ink' : 'text-black';
};
