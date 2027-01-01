import { clampTeam, clampTeams, nextTeam } from '../utils/turns';
import type { TableFacts } from '../data/gameCards';
import { useSavedState } from './useSavedState';

const readCount = (stored: unknown) => (Number.isFinite(stored) ? (stored as number) : null);

/**
 * A table timer's teams, kept under `saved` (the timer's own name); nothing is kept when it is
 * null. A team game always has two teams, which its rulebook names: no Teams setting.
 */
export function useTimerTeams(saved: string | null, facts: TableFacts) {
  const [teams, setTeams] = useSavedState(saved && `timer:${saved}:teams`, 2, readCount);
  const [team, setTeam] = useSavedState(saved && `timer:${saved}:team`, 1, readCount);
  const count = facts.teamTimer ? 2 : clampTeams(teams);
  const current = clampTeam(team, count);
  return {
    team: current,
    count,
    names: facts.teamNames,
    onTeams: facts.teamTimer
      ? undefined
      : (n: number) => {
          setTeams(clampTeams(n));
          setTeam(clampTeam(current, clampTeams(n)));
        },
    next: () => setTeam(nextTeam(current, count)),
  };
}
