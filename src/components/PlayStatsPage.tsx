import { useMemo, useState } from 'react';
import { useAuth } from '../context/useAuth';
import { useGames } from '../context/useGames';
import { usePlays } from '../hooks/usePlays';
import { playGames } from '../utils/playGames';
import { countOf, playsCount } from '../utils/playLog';
import {
  gamesPlayed,
  missing,
  peopleInOrder,
  playsIn,
  rangeWords,
  shelfGames,
  type StatsRange,
} from '../utils/playStats';
import { localDay } from '../utils/playQueue';
import LogPlayFlow from './LogPlayFlow';
import NotFoundPage from './NotFoundPage';
import Notice from './Notice';
import RouteFallback from './RouteFallback';
import WideSwitch from './WideSwitch';
import NoPlaysYet from './playStats/NoPlaysYet';
import LogPlayButton from './playStats/LogPlayButton';
import MissingTable from './playStats/MissingTable';
import MostPlayed from './playStats/MostPlayed';
import Podium from './playStats/Podium';
import WonTogether from './playStats/WonTogether';
import { panelClass } from './playStats/statsParts';

const RANGES = [
  ['month', 'This month'],
  ['year', 'This year'],
  ['all', 'All'],
] as const;

/**
 * The owner's play stats, /stats, over a month, a year or the whole log. Every view shows from the
 * first play. Others get not-found.
 */
export default function PlayStatsPage() {
  const { admin, loaded } = useAuth();
  const { collection, comingSoon, collectionStatus, reload } = useGames();
  const { plays, answered, error, retry } = usePlays(admin);
  const [range, setRange] = useState<StatsRange>('all');
  const [logging, setLogging] = useState(false);
  const [today] = useState(() => localDay(new Date()));
  const known = useMemo(() => [...collection, ...comingSoon], [collection, comingSoon]);

  if (!loaded) return <RouteFallback title="Play stats" desc="" art={false} />;
  if (!admin) return <NotFoundPage />;

  const people = peopleInOrder(plays);
  const counted = playsIn(plays, range, today);
  const games = gamesPlayed(counted, known);
  const first = plays.at(-1)?.playedOn;
  const log = () => setLogging(true);
  const summary = first
    ? `${playsCount(counted.length)} of ${countOf(games.length, 'game')} ${rangeWords(range, first, today)}. Only you see this.`
    : 'Only you see this.';

  return (
    <>
      <title>Play stats · The Game Room</title>
      <h1 className="text-[30px] leading-[1.15] font-bold tracking-[-0.5px] text-dark">Play stats</h1>
      {error && (
        <Notice tone="error" className="mt-4" action={{ label: 'Try again', onClick: retry }}>
          {error}
        </Notice>
      )}
      {collectionStatus === 'failed' && (
        <Notice tone="error" className="mt-4" action={{ label: 'Try again', onClick: reload }}>
          The collection didn't load. Check your connection and try again.
        </Notice>
      )}
      {answered && collectionStatus === 'loaded' && (
        <>
          <p className="mt-1 mb-4 text-[14px] text-text2">{summary}</p>
          {first && (
            <div className="mb-4 sm:max-w-100">
              <WideSwitch items={RANGES} value={range} onChange={setRange} label="Which plays to count" />
            </div>
          )}
          <div className="grid gap-4 *:min-w-0 sm:grid-cols-2 sm:items-start">
            {!first && <NoPlaysYet onLog={log} />}
            {first && counted.length === 0 && (
              <section aria-label="No plays" className={`${panelClass} p-4.5 text-center`}>
                <p className="text-[16px] font-semibold text-dark">
                  No plays {range === 'month' ? 'this month' : 'this year'} yet
                </p>
                <LogPlayButton onLog={log} />
              </section>
            )}
            {counted.length > 0 && (
              // Fresh for each range, so nothing stays picked that the range may not have.
              <MostPlayed key={range} games={games} today={today} />
            )}
            <Podium key={`podium-${range}`} games={games} people={people} />
            {counted.length > 0 && <WonTogether games={games} people={people} />}
            {plays.length > 0 && (
              <MissingTable games={missing(shelfGames(collection, plays, today), today)} today={today} />
            )}
          </div>
        </>
      )}
      {logging && <LogPlayFlow games={playGames(collection)} onClose={() => setLogging(false)} />}
    </>
  );
}
