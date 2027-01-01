import { useParams, useSearchParams } from 'react-router';
import { useGames } from '../context/useGames';
import { tableFactsOf, timerNameOf, type TableFacts } from '../data/gameCards';
import { useFillHeight } from '../hooks/useFillHeight';
import { useTimerTeams } from '../hooks/useTimerTeams';
import { findGame } from '../utils/subPages';
import { must } from '../../shared/must.ts';
import NotFoundPage from './NotFoundPage';
import Notice from './Notice';
import ScorePadFrame from './ScorePadFrame';
import TableTimer from './TableTimer';

/**
 * /timer/:slug (#422): a table timer for a game whose setup card has a turn length, else
 * not-found. `?game=` names a tab with its own length (timerPathOf). It waits for the games
 * query and the cards'.
 */
export default function TimerPage() {
  const { slug = '' } = useParams<{ slug: string }>();
  const [search] = useSearchParams();
  const part = search.get('game') ?? undefined;
  const games = useGames();
  const { turnSeconds, ...facts } = tableFactsOf(games.cards, slug, part);
  if (turnSeconds !== undefined) {
    // A tab with a length of its own keeps its own saved timer.
    const saved = must(timerNameOf(games.cards, slug, part));
    return <GameTimer key={saved} slug={slug} saved={saved} seconds={turnSeconds} facts={facts} />;
  }
  const statuses = [games.collectionStatus, games.cardsStatus];
  if (games.stale || statuses.includes('loading')) {
    return (
      <ScorePadFrame name={slug} title="Table Timer" loading>
        {null}
      </ScorePadFrame>
    );
  }
  if (statuses.includes('failed')) {
    return (
      <ScorePadFrame name={slug} title="Table Timer">
        <Notice tone="error" action={{ label: 'Try again', onClick: games.reload }}>
          The timer didn't load. Check your connection and try again.
        </Notice>
      </ScorePadFrame>
    );
  }
  return (
    <NotFoundPage
      title="No timer"
      message="There's no timer for that game. Pick a game from the collection to see what it has."
    />
  );
}

// Its own component so a slug with no timer saves nothing to localStorage.
function GameTimer({
  slug,
  saved,
  seconds,
  facts,
}: {
  slug: string;
  /** What this timer's saved settings are kept under. */
  saved: string;
  seconds: number;
  facts: TableFacts;
}) {
  const games = useGames();
  const teams = useTimerTeams(saved, facts);
  const { ref, height } = useFillHeight();
  const game = findGame(games, slug);
  return (
    <ScorePadFrame
      name={game?.name ?? slug}
      art={game}
      loading={!game && (games.stale || games.collectionStatus === 'loading')}
      title="Table Timer"
    >
      <div ref={ref} className="flex flex-col gap-4" style={{ minHeight: height }}>
        <TableTimer
          seconds={seconds}
          storageKey={`timer:${saved}`}
          team={teams.team}
          teams={teams.count}
          teamNames={teams.names}
          onTeams={teams.onTeams}
          onNextTeam={teams.next}
        />
      </div>
    </ScorePadFrame>
  );
}
