import PlayerNames from './PlayerNames';
import ScoringRules from './ScoringRules';
import type { RuleLine } from '../data/scoreCalculators';
import { wideNextClass } from './scorePadClasses';

/**
 * The setup screen the pads with nothing else to ask share: the players'
 * names (PlayerNames, a small − while there are more than the fewest and a
 * dashed + while there is room), Start, and the game's Scoring Rules closed
 * under it. A pad whose rules have no lines leaves the card out.
 */
export default function PlayersSetup({
  names,
  setNames,
  seats,
  onAdd,
  onRemove,
  onStart,
  lines,
  slug,
}: {
  names: readonly string[];
  setNames: (update: (names: string[]) => string[]) => void;
  /** The fewest and most players. */
  seats: { min: number; max: number };
  onAdd: () => void;
  onRemove: (index: number) => void;
  onStart: () => void;
  /**
   * The rules to close under Start; a pad that keeps its own Scoring Rules
   *  card in place across Start (so it stays open) leaves these out.
   */
  lines?: readonly RuleLine[];
  slug?: string;
}) {
  return (
    <>
      <section className="flex flex-col gap-2" aria-label="Players">
        <PlayerNames
          names={names}
          placeholder={(i) => `Player ${i + 1}`}
          onRename={(i, name) => setNames((prev) => prev.map((n, j) => (j === i ? name : n)))}
          onAdd={names.length < seats.max ? onAdd : undefined}
          onRemove={names.length > seats.min ? onRemove : undefined}
        />
        <button type="button" className={wideNextClass} onClick={onStart}>
          Start
        </button>
      </section>
      {lines && slug && lines.length > 0 && <ScoringRules lines={lines} slug={slug} />}
    </>
  );
}
