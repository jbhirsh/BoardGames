import { lazy, useState } from 'react';
import { useAuth } from '../context/useAuth';
import { useFilterResults } from '../context/useFilter';
import { useGames } from '../context/useGames';
import LazySheet from './LazySheet';
import { tapTargetClass } from './sharedClasses';

// The owner's alone, with the picture it draws, so no visitor's first load carries it.
const StartPollSheet = lazy(() => import('./StartPollSheet'));

/**
 * The owner's quiet Poll pill, starting a poll with filtered games. Hidden
 * from others, and with no games.
 */
export default function PollPill() {
  const { admin } = useAuth();
  const { collectionStatus } = useGames();
  const { filteredGames, state } = useFilterResults();
  const [open, setOpen] = useState(false);
  if (!admin || collectionStatus !== 'loaded' || filteredGames.length === 0) return null;
  return (
    <>
      <button
        type="button"
        className={`inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-control border border-border2 bg-surface px-3 text-[12px] font-semibold text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue can-hover:hover:bg-bg2 ${tapTargetClass}`}
        onClick={() => setOpen(true)}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M3 13V8M8 13V3M13 13V6" />
        </svg>
        Poll
      </button>
      {open && (
        <LazySheet title="Start a poll" onClose={() => setOpen(false)}>
          <StartPollSheet games={filteredGames} state={state} onClose={() => setOpen(false)} />
        </LazySheet>
      )}
    </>
  );
}
