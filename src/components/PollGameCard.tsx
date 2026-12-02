import { useId, useState } from 'react';
import type { PollEntry } from '../utils/poll';
import AwardsBadge, { AwardsSection } from './AwardsBadge';
import DifficultyMeta from './DifficultyMeta';
import GameActions from './GameActions';
import GameDetail from './GameDetail';
import PollTick from './PollTick';
import { cardMoreClass } from './sharedClasses';

/**
 * One game on a poll's page, a row of the poll's list (#291): its box art on
 * the left with its awards as a sticker over the art's bottom edge, its name,
 * players, time and difficulty, its one line with More (which opens the same
 * full entry the collection's card shows, with the game's rules and tools), who ticked it, and the vote button
 * at the end. A game a friend added says who added it, from BoardGameGeek.
 */
export default function PollGameCard({
  entry,
  voters,
  ticked,
  onTick,
}: {
  entry: PollEntry;
  voters: string[];
  ticked: boolean;
  onTick: () => void;
}) {
  const [more, setMore] = useState(false);
  const moreId = useId();
  return (
    <li>
      <div className="flex items-start gap-3 py-3.5 pr-3 pl-3.5">
        <div className="relative size-13 flex-none">
          {entry.img ? (
            <img
              src={entry.img}
              alt={`${entry.name} box art`}
              className="size-13 rounded-lg border border-border bg-art-matte object-contain filter-(--art-dim)"
              loading="lazy"
            />
          ) : (
            <span className="block size-13 rounded-lg border border-border bg-art-matte" aria-hidden="true" />
          )}
          <div className="absolute top-[calc(100%-14px)] left-1/2 -translate-x-1/2 rounded-[999px] bg-surface empty:hidden">
            <AwardsBadge itemName={entry.name} awards={entry.awards} sticker />
          </div>
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-[17px] leading-[1.2] font-bold text-dark">{entry.name}</h2>
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[12px] text-text3">
            <span>
              {entry.players} players{entry.dur ? ` · ${entry.dur}` : ''}
            </span>
            {entry.game && <DifficultyMeta item={entry.game} />}
          </div>
          {entry.short && (
            <p className="mt-1.5 text-[13px] leading-normal text-text2">
              {entry.short}{' '}
              <button
                type="button"
                className={cardMoreClass}
                aria-expanded={more}
                aria-controls={moreId}
                aria-label={`${more ? 'Less' : 'More'} about ${entry.name}`}
                onClick={() => setMore((m) => !m)}
              >
                {more ? 'Less' : 'More'}
              </button>
            </p>
          )}
          {entry.addedBy && (
            <p className="mt-1.5 text-[12px] text-text3">Added by {entry.addedBy} · from BoardGameGeek</p>
          )}
          {voters.length > 0 && (
            <ul
              className="mt-2 flex flex-wrap gap-x-1.5 text-[12px] font-semibold text-blue"
              aria-label={`Who voted for ${entry.name}`}
            >
              {voters.map((v, i) => (
                <li key={`${v}-${i}`} className="not-last:after:content-[',']">
                  {v}
                </li>
              ))}
            </ul>
          )}
        </div>
        <PollTick count={voters.length} ticked={ticked} name={entry.name} onTick={onTick} />
      </div>
      {more && (
        <div
          id={moreId}
          className="border-t border-border px-3.5 pt-3 pb-4 *:break-inside-avoid [&>.detail-section]:mb-3 [&>.detail-section:last-child]:mb-0"
        >
          <GameDetail sections={entry.game?.detail ?? []} />
          <AwardsSection awards={entry.awards} />
          {entry.game && <GameActions game={entry.game} variant="row" />}
        </div>
      )}
    </li>
  );
}
