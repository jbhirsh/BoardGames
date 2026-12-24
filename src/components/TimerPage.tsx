import { useParams } from 'react-router';
import { useGames } from '../context/useGames';
import { timerPreset, type TimerPreset } from '../data/timers';
import { useFillHeight } from '../hooks/useFillHeight';
import { useSavedState } from '../hooks/useSavedState';
import { findGame } from '../utils/subPages';
import { clampTeam, clampTeams, nextTeam } from '../utils/turns';
import NotFoundPage from './NotFoundPage';
import ScorePadFrame from './ScorePadFrame';
import TableTimer from './TableTimer';

const readCount = (stored: unknown) => (Number.isFinite(stored) ? (stored as number) : null);

/**
 * /timer/:slug (#422): a table timer for games whose rulebook states turn length (data/timers.ts),
 * else not-found. Preset to it, keeping team turns, filling the screen for thumb reach. Who goes
 * first is FirstPlayerPage.
 */
export default function TimerPage() {
  const { slug = '' } = useParams<{ slug: string }>();
  const preset = timerPreset(slug);
  if (!preset) {
    return (
      <NotFoundPage
        title="No timer"
        message="There's no timer for that game. Pick a game from the collection to see what it has."
      />
    );
  }
  return <GameTimer slug={slug} preset={preset} />;
}

// Its own component so a slug with no timer saves nothing to localStorage.
function GameTimer({ slug, preset }: { slug: string; preset: TimerPreset }) {
  const games = useGames();
  const [teams, setTeams] = useSavedState(`timer:${slug}:teams`, 2, readCount);
  const [team, setTeam] = useSavedState(`timer:${slug}:team`, 1, readCount);
  const { ref, height } = useFillHeight();
  const game = findGame(games, slug);
  // A team game always has two teams, which its rulebook names: no Teams setting.
  const teamGame = preset.teams;
  const count = teamGame ? 2 : clampTeams(teams);
  const current = clampTeam(team, count);
  return (
    <ScorePadFrame
      name={game?.name ?? slug}
      art={game}
      loading={!game && games.collectionStatus === 'loading'}
      title="Table Timer"
    >
      <div ref={ref} className="flex flex-col gap-4" style={{ minHeight: height }}>
        <TableTimer
          seconds={preset.seconds}
          storageKey={`timer:${slug}`}
          team={current}
          teams={count}
          teamNames={preset.teamNames}
          onTeams={
            teamGame
              ? undefined
              : (n) => {
                  setTeams(clampTeams(n));
                  setTeam(clampTeam(current, clampTeams(n)));
                }
          }
          onNextTeam={() => setTeam(nextTeam(current, count))}
        />
      </div>
    </ScorePadFrame>
  );
}
