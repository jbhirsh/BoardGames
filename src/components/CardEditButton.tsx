import { useState } from 'react';
import { useAuth } from '../context/useAuth';
import type { EditTarget } from '../utils/editTarget';
import EditGameSheet from './EditGameSheet';
import { PencilIcon } from './Icons';

/**
 * The owner's way into the edit sheet from a game card: a round pencil on the
 * art's top-right corner, opposite the trophy's corner badge on the left.
 * Remove is in the sheet. Renders nothing unless the owner is signed in. Its
 * 44px tap area reaches down over the art, away from the clipped edge (the pager's arrows sit above it).
 */
export default function CardEditButton({ name, target }: { name: string; target: () => EditTarget }) {
  const { admin } = useAuth();
  const [changing, setChanging] = useState(false);
  if (!admin) return null;
  return (
    <>
      <button
        type="button"
        className="absolute -top-2 -right-1.5 z-30 grid size-6 cursor-pointer place-items-center rounded-full border border-border bg-surface text-text2 shadow-(--shadow-md) after:absolute after:-inset-x-3.5 after:-top-2.25 after:-bottom-8.25 after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue can-hover:hover:border-border-hover can-hover:hover:bg-bg2 can-hover:hover:text-text"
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
          <EditGameSheet target={target()} onClose={() => setChanging(false)} />
        </div>
      )}
    </>
  );
}
