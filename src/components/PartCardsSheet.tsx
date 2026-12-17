import type { EditTarget } from '../utils/editTarget';
import CardsRow from './CardsRow';
import SheetFrame from './SheetFrame';

/**
 * What the owner's pencil opens on a game inside a game (Euchre in Card Deck, #575):
 * that part's own setup and score cards, with their review open as soon as there is
 * one to see, not the main game's edit sheet. With nothing drafted yet it shows the
 * row with Generate. The game's own details stay on the game's pencil.
 */
export default function PartCardsSheet({ target, onClose }: { target: EditTarget; onClose: () => void }) {
  const name = target.part?.name ?? target.name;
  return (
    <SheetFrame title="Edit cards" label={`Edit ${name}`} onClose={onClose}>
      <CardsRow target={target} openAtStart />
    </SheetFrame>
  );
}
