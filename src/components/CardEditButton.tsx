import { lazy, useState } from 'react';
import { useAuth } from '../context/useAuth';
import { useGames } from '../context/useGames';
import type { EditTarget } from '../utils/editTarget';
import LazySheet from './LazySheet';
import { PencilIcon } from './Icons';

// The owner's sheets load when first opened; they'd bring pdf.js to every visitor's home page (#689).
const EditGameSheet = lazy(() => import('./EditGameSheet'));
const PartCardsSheet = lazy(() => import('./PartCardsSheet'));

/**
 * The owner's edit pencil, top-right on the art, visible on any art. Owner only. Its 44px tap area reaches down, away
 * from the clipped edge (pager arrows are above).
 */
export default function CardEditButton({
  name,
  target,
  large = false,
}: {
  name: string;
  target: () => EditTarget;
  /** The pop-up's: 28px over the 88px art's top-right corner, where the card's is 24px on its 80px art. */
  large?: boolean;
}) {
  const { admin } = useAuth();
  const { savedOnly } = useGames();
  const [changing, setChanging] = useState(false);
  // The sheet keeps what it opened with, so the pencil waits while the page holds only its own saved
  // copy. A saved answer from the service worker still shows it.
  if (!admin || savedOnly) return null;
  const sheetTarget = changing ? target() : null;
  // A contained game (Euchre) goes to its own cards; game details are on the game's pencil.
  const sheet =
    sheetTarget?.part !== undefined ? (
      <PartCardsSheet target={sheetTarget} onClose={() => setChanging(false)} />
    ) : (
      sheetTarget && <EditGameSheet target={sheetTarget} onClose={() => setChanging(false)} />
    );
  return (
    <>
      <button
        type="button"
        className={`absolute z-30 grid cursor-pointer place-items-center rounded-full border border-white/20 bg-black/80 text-on-fill shadow-(--shadow-md) after:absolute after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue can-hover:hover:bg-black ${
          large
            ? '-top-2.5 -right-2.5 size-7 after:-inset-2.25'
            : '-top-2 -right-1.5 size-6 after:-inset-x-3.5 after:-top-2.25 after:-bottom-5'
        }`}
        aria-label={`Edit ${name}`}
        title={`Edit ${name}`}
        aria-haspopup="dialog"
        onClick={(e) => {
          e.stopPropagation();
          setChanging(true);
        }}
      >
        <PencilIcon />
      </button>
      {/* The sheet's events bubble through React to a row's own click, which would open its pop-up. */}
      {changing && (
        <div onClick={(e) => e.stopPropagation()} role="presentation">
          <LazySheet onClose={() => setChanging(false)}>{sheet}</LazySheet>
        </div>
      )}
    </>
  );
}
