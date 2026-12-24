import type { EditTarget } from '../utils/editTarget';
import CardsRow from './CardsRow';
import SheetFrame from './SheetFrame';

/**
 * The pencil on a contained game (Euchre, #575): its own cards and review, or
 * Generate. Details stay on the game's pencil.
 */
export default function PartCardsSheet({ target, onClose }: { target: EditTarget; onClose: () => void }) {
  const name = target.part?.name ?? target.name;
  return (
    <SheetFrame title="Edit cards" label={`Edit ${name}`} onClose={onClose}>
      <CardsRow target={target} openAtStart />
    </SheetFrame>
  );
}
