import { useMemo, useState } from 'react';
import { useAuth } from '../context/useAuth';
import { useGames } from '../context/useGames';
import { usePlays } from '../hooks/usePlays';
import { playGames } from '../utils/playGames';
import { countOf, playDay, playsCount } from '../utils/playLog';
import {
  gamesPlayed,
  missing,
  peopleInOrder,
  playsIn,
  rangeWords,
  shelfGames,
  unlocked,
  type StatsRange,
} from '../utils/playStats';
import { localDay } from '../utils/playQueue';
import LogPlayFlow from './LogPlayFlow';
import NotFoundPage from './NotFoundPage';
import Notice from './Notice';
import RouteFallback from './RouteFallback';
import WideSwitch from './WideSwitch';
import FirstPlays from './playStats/FirstPlays';
import LogPlayButton from './playStats/LogPlayButton';
import MissingTable from './playStats/MissingTable';
import MostPlayed from './playStats/MostPlayed';
import Podium from './playStats/Podium';
import StillInTheBox from './playStats/StillInTheBox';
import WonTogether from './playStats/WonTogether';
import { panelClass } from './playStats/statsParts';

const RANGES = [
  ['month', 'This month'],
  ['year', 'This year'],
  ['all', 'All'],
] as const;

/**
 * The owner's play stats, /stats, over a month, a year or the whole log. The first few plays show as
 * they are, each view opening once the log is long enough (utils/playStats.ts). Others get not-found.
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
  const open = unlocked(plays, today);
  const counted = open.mostPlayed ? playsIn(plays, range, today) : plays;
  const games = gamesPlayed(counted, known);
  const first = plays.at(-1)?.playedOn;
  const log = () => setLogging(true);
  const summary = !first
    ? 'Only you see this.'
    : open.mostPlayed
      ? `${playsCount(counted.length)} of ${countOf(games.length, 'game')} ${rangeWords(range, first, today)}. Only you see this.`
      : `${playsCount(plays.length)} since ${playDay(first, today).replace('Today', 'today')}. Only you see this.`;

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
          {open.mostPlayed && (
            <div className="mb-4 sm:max-w-100">
              <WideSwitch items={RANGES} value={range} onChange={setRange} label="Which plays to count" />
            </div>
          )}
          <div className="grid gap-4 *:min-w-0 sm:grid-cols-2 sm:items-start">
            {!open.mostPlayed && (
              <FirstPlays plays={plays} collection={known} people={people} today={today} onLog={log} />
            )}
            {open.mostPlayed && counted.length === 0 && (
              <section aria-label="No plays" className={`${panelClass} p-4.5 text-center`}>
                <p className="text-[16px] font-semibold text-dark">
                  No plays {range === 'month' ? 'this month' : 'this year'} yet
                </p>
                <LogPlayButton onLog={log} />
              </section>
            )}
            {open.mostPlayed && counted.length > 0 && (
              // Fresh for each range, so nothing stays picked that the range may not have.
              <MostPlayed key={range} games={games} today={today} />
            )}
            {open.podium && <Podium key={`podium-${range}`} games={games} people={people} />}
            {open.mostPlayed && counted.length > 0 && <WonTogether games={games} people={people} />}
            {open.dusty && <MissingTable games={missing(shelfGames(collection, plays, today), today)} today={today} />}
            <StillInTheBox plays={plays.length} people={people.length} open={open} today={today} />
          </div>
        </>
      )}
      {logging && <LogPlayFlow games={playGames(collection)} onClose={() => setLogging(false)} />}
    </>
  );
}
