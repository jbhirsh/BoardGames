import { useParams } from 'react-router';
import { useGames } from '../context/useGames';
import { timerPreset } from '../data/timers';
import { useFillHeight } from '../hooks/useFillHeight';
import { useSavedState } from '../hooks/useSavedState';
import { findGame } from '../utils/subPages';
import { clampTeam, clampTeams, nextTeam } from '../utils/turns';
import NotFoundPage from './NotFoundPage';
import ScorePadFrame from './ScorePadFrame';
import TableTimer from './TableTimer';

const readCount = (stored: unknown) => (typeof stored === 'number' && Number.isFinite(stored) ? stored : null);

/**
 * /timer/:slug (#422): a game's table timer, for a game whose rulebook states
 * a turn length (data/timers.ts), in the score pads' frame with the box art
 * and "Table Timer" as the heading; any other slug gets the not-found page.
 * The timer is preset to the rulebook's length and keeps turns for teams
 * (their count and whose turn it is are saved with the game). It fills the
 * screen, so on a phone the buttons sit in thumb's reach. Who goes first is
 * its own page (FirstPlayerPage).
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
  return <GameTimer slug={slug} seconds={preset.seconds} />;
}

// Its own component so a slug with no timer saves nothing to localStorage.
function GameTimer({ slug, seconds }: { slug: string; seconds: number }) {
  const games = useGames();
  const [teams, setTeams] = useSavedState(`timer:${slug}:teams`, 2, readCount);
  const [team, setTeam] = useSavedState(`timer:${slug}:team`, 1, readCount);
  const { ref, height } = useFillHeight();
  const game = findGame(games, slug);
  const count = clampTeams(teams);
  const current = clampTeam(team, count);
  return (
    <ScorePadFrame
      name={game?.name ?? slug}
      art={game}
      loading={!game && games.collectionStatus === 'loading'}
      title="Table Timer"
    >
      <div ref={ref} className="flex flex-col gap-4" style={{ height }}>
        <TableTimer
          seconds={seconds}
          storageKey={`timer:${slug}`}
          team={current}
          teams={count}
          onTeams={(n) => {
            setTeams(clampTeams(n));
            setTeam(clampTeam(current, clampTeams(n)));
          }}
          onNextTeam={() => setTeam(nextTeam(current, count))}
        />
      </div>
    </ScorePadFrame>
  );
}
