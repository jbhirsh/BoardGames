import { useState } from 'react';
import { useAuth } from '../context/useAuth';
import { useFilterResults } from '../context/useFilter';
import { useGames } from '../context/useGames';
import StartPollSheet from './StartPollSheet';
import { tapTargetClass } from './sharedClasses';

/**
 * The owner's Poll pill on the collection's heading line, quiet and outlined
 * so Pick for us stays the one filled button: it opens "Start a poll" with
 * the games the filters show. Nothing for anyone else, or before the
 * collection has loaded, or when the filters leave no game.
 */
export default function PollPill() {
  const { admin } = useAuth();
  const { collectionStatus } = useGames();
  const { filteredGames } = useFilterResults();
  const [open, setOpen] = useState(false);
  if (!admin || collectionStatus !== 'loaded' || filteredGames.length === 0) return null;
  return (
    <>
      <button
        type="button"
        className={`inline-flex h-8.5 shrink-0 cursor-pointer items-center gap-1.5 rounded-control border border-border2 bg-surface px-3 text-[14px] font-semibold text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue can-hover:hover:bg-bg2 ${tapTargetClass}`}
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
      {open && <StartPollSheet games={filteredGames} onClose={() => setOpen(false)} />}
    </>
  );
}
