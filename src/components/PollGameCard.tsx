import { useState } from 'react';
import type { PollEntry } from '../utils/poll';
import AwardsBadge from './AwardsBadge';
import PollTick from './PollTick';
import { cardMoreClass, cornerArtClass, cornerClass, stickerClass } from './sharedClasses';

const voterChip = 'inline-flex h-6 items-center rounded-full bg-blue-bg px-2.5 text-[12px] font-medium text-blue';

/**
 * One game on a poll's page, a card like the collection's: its name, players
 * and time, its one line (with More, which opens the fuller description in
 * place), the box art in the corner with its awards as a sticker over the
 * art's bottom edge; under a rule, who ticked it and the vote button. A game
 * a friend added says who added it, from BoardGameGeek.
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
  const text = more ? entry.desc : entry.short;
  return (
    <li className="overflow-hidden rounded-panel border border-border bg-surface shadow-(--shadow-sm)">
      <div className="relative min-h-[calc(var(--corner-art)+40px)] border-b border-border p-4 [--corner-art:76px]">
        <div className="pr-[calc(var(--corner-art)+14px)]">
          <h2 className="font-display text-[17px] leading-[1.2] font-bold text-dark">{entry.name}</h2>
          <div className="mt-1.5 text-[12px] text-text3">
            {entry.players} players{entry.dur ? ` · ${entry.dur}` : ''}
          </div>
          {text && (
            <p className="mt-2 text-[13px] leading-[1.6] text-text2">
              {text}{' '}
              {entry.desc && entry.short && (
                <button type="button" className={cardMoreClass} aria-expanded={more} onClick={() => setMore((m) => !m)}>
                  {more ? 'Less' : 'More'}
                </button>
              )}
            </p>
          )}
          {entry.addedBy && (
            <p className="mt-2 text-[12px] text-text3">Added by {entry.addedBy} · from BoardGameGeek</p>
          )}
        </div>
        <div className={cornerClass}>
          {entry.img ? (
            <img src={entry.img} alt={`${entry.name} box art`} className={cornerArtClass} loading="lazy" />
          ) : (
            <span className={`${cornerArtClass} block`} aria-hidden="true" />
          )}
          <div className={stickerClass}>
            <AwardsBadge itemName={entry.name} awards={entry.awards} sticker />
          </div>
        </div>
      </div>
      <div className="flex items-center gap-3 px-4 py-3">
        <ul
          className="flex min-h-10 min-w-0 flex-1 flex-wrap content-center gap-1.5"
          aria-label={`Who voted for ${entry.name}`}
        >
          {voters.map((v, i) => (
            <li key={`${v}-${i}`} className={voterChip}>
              {v}
            </li>
          ))}
        </ul>
        <PollTick count={voters.length} ticked={ticked} name={entry.name} onTick={onTick} />
      </div>
    </li>
  );
}
