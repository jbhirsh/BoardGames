import type { ReactNode } from 'react';
import PlayerNames from './PlayerNames';
import ScoringRules from './ScoringRules';
import type { RuleLine } from '../data/scoreCalculators';
import { wideNextClass } from './scorePadClasses';

/**
 * The setup step every score pad shares: the players' names (PlayerNames,
 * a small − while there are more than the fewest and a dashed + while
 * there is room), Start, and the game's Scoring Rules closed under it. A
 * pad with something more to ask puts it above the names (`before`) or
 * between them and Start (`between`); a pad whose rules have no lines
 * leaves the card out.
 */
export default function PlayersSetup({
  names,
  onRename,
  seats,
  onAdd,
  onRemove,
  onStart,
  lines,
  slug,
  part,
  label = 'Players',
  placeholder = (i) => `Player ${i + 1}`,
  nameLabel,
  before,
  between,
}: {
  names: readonly string[];
  onRename: (index: number, name: string) => void;
  /** The fewest and most players; a pad with no more seats to fill leaves out onAdd and onRemove. */
  seats?: { min: number; max: number };
  onAdd?: () => void;
  onRemove?: (index: number) => void;
  onStart: () => void;
  /** The rules to close under Start. */
  lines?: readonly RuleLine[];
  slug?: string;
  part?: string;
  /** The section's name, for what the names are called ("Partnerships"). */
  label?: string;
  /** What an empty name stands for: "Player 2", "Team 1". */
  placeholder?: (index: number) => string;
  /** What a name's box is called to a screen reader; the placeholder when absent. */
  nameLabel?: (index: number) => string;
  before?: ReactNode;
  between?: ReactNode;
}) {
  return (
    <>
      <section className="flex flex-col gap-2" aria-label={label}>
        {before}
        <PlayerNames
          names={names}
          placeholder={placeholder}
          label={nameLabel}
          onRename={onRename}
          onAdd={onAdd && seats && names.length < seats.max ? onAdd : undefined}
          onRemove={onRemove && seats && names.length > seats.min ? onRemove : undefined}
        />
        {between}
        <button type="button" className={wideNextClass} onClick={onStart}>
          Start
        </button>
      </section>
      {lines && <ScoringRules lines={lines} slug={slug} part={part} />}
    </>
  );
}
