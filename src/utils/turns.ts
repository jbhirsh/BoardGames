/**
 * Whose turn it is, for the table timer: teams numbered from 1, taking turns
 * in order. Pure.
 */

/** The team after this one, wrapping to the first. */
export const nextTeam = (team: number, teams: number): number => (team % teams) + 1;

/** Each team's place in the order: played this round, playing now, or up later. */
export type TurnState = 'played' | 'now' | 'next';

export function turnOrder(team: number, teams: number): TurnState[] {
  return Array.from({ length: teams }, (_, i) => (i + 1 < team ? 'played' : i + 1 === team ? 'now' : 'next'));
}

/** A team count kept to 2 to 6, and the current team to one of them. */
export const MIN_TEAMS = 2;
export const MAX_TEAMS = 6;
export const clampTeams = (n: number): number => Math.min(MAX_TEAMS, Math.max(MIN_TEAMS, Math.round(n)));
export const clampTeam = (team: number, teams: number): number => Math.min(teams, Math.max(1, Math.round(team)));
