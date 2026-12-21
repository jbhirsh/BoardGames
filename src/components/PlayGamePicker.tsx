import { useId, useState } from 'react';
import SheetFrame from './SheetFrame';
import { sheetFieldClass } from './formClasses';
import { rowsBoxClass } from './playLogClasses';
import { ArrowRightSmallIcon } from './PlayLogIcons';
import type { PlayGame } from '../utils/playGames';

interface Props {
  games: readonly PlayGame[];
  onPick: (game: PlayGame) => void;
  onClose: () => void;
}

/**
 * Log a play's first step on the log page (#627): which game, from the
 * shelf, a game inside a box by its own name (Hearts, not the Card Deck),
 * with a search box over the list.
 */
export default function PlayGamePicker({ games, onPick, onClose }: Props) {
  const uid = useId();
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const shown = q ? games.filter((g) => g.name.toLowerCase().includes(q)) : games;
  return (
    <SheetFrame title="Log a play" onClose={onClose}>
      <label className="sr-only" htmlFor={`${uid}-q`}>
        Search games
      </label>
      <input
        id={`${uid}-q`}
        className={`${sheetFieldClass} mt-2 w-full flex-none rounded-xl`}
        type="search"
        placeholder="Search games"
        value={query}
        maxLength={80}
        enterKeyHint="search"
        onChange={(e) => setQuery(e.target.value)}
      />
      {shown.length === 0 ? (
        <p className="py-4 text-center text-[14px] text-text2">No game on the shelf by that name</p>
      ) : (
        <ul className={`${rowsBoxClass} flex-none`} aria-label="Games">
          {shown.map((g) => (
            <li key={`${g.gameId}/${g.part}`}>
              <button
                type="button"
                className="flex min-h-14 w-full cursor-pointer items-center gap-3 px-3 py-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue can-hover:hover:bg-bg2"
                onClick={() => onPick(g)}
              >
                <span className="size-10 flex-none overflow-hidden rounded-lg border border-border bg-art-matte">
                  {g.img && <img className="size-full object-contain filter-(--art-dim)" src={g.img} alt="" />}
                </span>
                <span className="min-w-0 flex-1 text-[16px] font-bold text-dark">{g.name}</span>
                <ArrowRightSmallIcon />
              </button>
            </li>
          ))}
        </ul>
      )}
    </SheetFrame>
  );
}
