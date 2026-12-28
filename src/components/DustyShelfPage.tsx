import { useMemo, useState } from 'react';
import { useAuth } from '../context/useAuth';
import { useGames } from '../context/useGames';
import { usePlays } from '../hooks/usePlays';
import { localDay } from '../utils/playQueue';
import { shelfGames, shelfSummary, sortShelf, type ShelfSort } from '../utils/playStats';
import Bookcase from './dustyShelf/Bookcase';
import NotFoundPage from './NotFoundPage';
import Notice from './Notice';
import RouteFallback from './RouteFallback';
import WideSwitch from './WideSwitch';

const SORTS = [
  ['dusty', 'Dustiest first'],
  ['fresh', 'Just played'],
  ['az', 'A to Z'],
] as const;

/**
 * The owner's dusty shelf, /shelf: the collection on a bookcase, gathering dust and cobwebs since
 * each was last played (utils/playStats.ts). Games on their way aren't on it.
 * Others get not-found.
 */
export default function DustyShelfPage() {
  const { admin, loaded } = useAuth();
  const { collection, collectionStatus, reload } = useGames();
  const { plays, answered, error, retry } = usePlays(admin);
  const [sort, setSort] = useState<ShelfSort>('dusty');
  const [tonight, setTonight] = useState<string | null>(null);
  const [today] = useState(() => localDay(new Date()));
  const shelf = useMemo(() => shelfGames(collection, plays, today), [collection, plays, today]);
  const sorted = useMemo(() => sortShelf(shelf, sort), [shelf, sort]);

  if (!loaded) return <RouteFallback title="The dusty shelf" desc="" art={false} />;
  if (!admin) return <NotFoundPage />;

  return (
    <>
      <title>The dusty shelf · The Game Room</title>
      <h1 className="text-[30px] leading-[1.2] font-bold tracking-[-0.5px] text-dark">The dusty shelf</h1>
      <p className="mt-1.5 mb-3.5 text-[16px] leading-[1.45] text-text2">
        The longer a game goes unplayed, the dustier it gets. Tap one to blow the dust off.
      </p>
      {error && (
        <Notice tone="error" className="mb-4" action={{ label: 'Try again', onClick: retry }}>
          {error}
        </Notice>
      )}
      {collectionStatus === 'failed' && (
        <Notice tone="error" className="mb-4" action={{ label: 'Try again', onClick: reload }}>
          The collection didn't load. Check your connection and try again.
        </Notice>
      )}
      {answered && collectionStatus === 'loaded' && (
        <>
          <div className="sm:max-w-100">
            <WideSwitch items={SORTS} value={sort} onChange={setSort} label="Sort the shelf" />
          </div>
          {/* Fresh for each order, so an open card closes as its box moves. */}
          <Bookcase
            key={sort}
            games={sorted}
            sort={sort}
            today={today}
            since={plays.at(-1)?.playedOn}
            tonight={tonight}
            onTonight={setTonight}
          />
          <p className="mt-3.5 text-center text-[14px] leading-[1.45] text-text2">{shelfSummary(shelf)}</p>
        </>
      )}
    </>
  );
}
