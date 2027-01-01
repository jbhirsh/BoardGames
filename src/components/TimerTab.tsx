import { present } from '../../shared/must.ts';
import { useHelperTimer } from '../context/helperTimerValue';
import TableTimer from './TableTimer';

/** The Rule Helper's Timer tab (#912): the table timer, on the helper's countdown. */
export default function TimerTab() {
  // Only drawn as a tab of a helper that has a countdown.
  const { timer, seconds, teams } = present(useHelperTimer());
  return (
    <TableTimer
      shared={timer}
      seconds={seconds}
      storageKey=""
      team={teams.team}
      teams={teams.count}
      teamNames={teams.names}
      onTeams={teams.onTeams}
      onNextTeam={teams.next}
    />
  );
}
