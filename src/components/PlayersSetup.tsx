import type { ReactNode } from 'react';
import PlayerNames from './PlayerNames';
import ScoringRules from './ScoringRules';
import type { RuleLine } from '../data/scoreCalculators';
import { wideNextClass } from './scorePadClasses';
import { useRememberedNames } from '../hooks/useRememberedNames';
import { namesToRemember } from '../utils/playerNames';
import { renameSeat } from '../utils/renameSeat';

/** How typing changes the names: a pad's own `onRename`, else its names setter, which renames that seat. */
type Rename =
  | { onRename: (index: number, name: string) => void; setNames?: (update: (names: string[]) => string[]) => void }
  | { onRename?: undefined; setNames: (update: (names: string[]) => string[]) => void };

/**
 * The setup step every score pad shares: the players' names (PlayerNames,
 * a small − while there are more than the fewest and a dashed + while
 * there is room), Start, and the game's Scoring Rules closed under it. A
 * pad with something more to ask puts it above the names (`before`) or
 * between them and Start (`between`); a pad whose rules have no lines
 * leaves the card out.
 *
 * Where the seats are people (`remember`), each box offers the names this
 * phone remembers (#626), and Start remembers the names typed, leaving out
 * blanks and the seats' default names ("Player 2").
 */
export default function PlayersSetup({
  names,
  onRename,
  setNames,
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
  remember = false,
}: Rename & {
  names: readonly string[];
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
  /** The seats are people, whose names this phone remembers (#626); false for teams. */
  remember?: boolean;
}) {
  const remembered = useRememberedNames();
  const start = () => {
    if (remember) remembered.remember(namesToRemember(names, placeholder));
    onStart();
  };
  return (
    <>
      <section className="flex flex-col gap-2" aria-label={label}>
        {before}
        <PlayerNames
          names={names}
          placeholder={placeholder}
          label={nameLabel}
          onRename={onRename ? onRename : (index, name) => setNames(renameSeat(index, name))}
          onAdd={onAdd && seats && names.length < seats.max ? onAdd : undefined}
          onRemove={onRemove && seats && names.length > seats.min ? onRemove : undefined}
          remembered={remember ? remembered : undefined}
        />
        {between}
        <button type="button" className={wideNextClass} onClick={start}>
          Start
        </button>
      </section>
      {lines && <ScoringRules lines={lines} slug={slug} part={part} />}
    </>
  );
}
