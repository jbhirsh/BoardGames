import { useId, useState } from 'react';
import type { WishlistItem } from '../data/types';
import { useAuth } from '../context/useAuth';
import { useWishlistItems } from '../context/useWishlistItems';
import { removeGame } from '../client/adminApi';
import { fromWishlist } from '../utils/editTarget';
import ConfirmRemove from './ConfirmRemove';
import EditGameSheet from './EditGameSheet';
import { BinIcon, PencilIcon } from './Icons';
import { binOpenClass, ownerIconClass } from './sharedClasses';
import { adminErrorClass } from './formClasses';

interface Props {
  item: WishlistItem;
  /**
   * The footer is too narrow for the buttons at their full size (the
   * desktop's narrowest card): they are drawn 28px and 4px apart from `sm` up.
   * A phone's are never made smaller, as its taps need the room.
   */
  compact?: boolean;
}

/**
 * Edit and Remove for one wishlist game, whichever way it got there, as a
 * pencil and a bin, each named in full ("Edit SETI: Search for Extraterrestrial
 * Intelligence"), matching the cart and YouTube buttons they share a line with:
 * 32px drawn, 44px to tap (ownerIconClass). Edit opens the one edit sheet
 * (EditGameSheet), which also moves the game to Coming soon or the collection
 * (#456). Rendered into a footer that wraps: the two buttons sit in its line,
 * and Remove's question takes a full-width line of its own below it. Renders
 * nothing unless the owner is signed in, and holds no state until then.
 */
export default function AdminItemControls({ item, compact = false }: Props) {
  const { admin } = useAuth();
  if (!admin) return null;
  return <Controls item={item} compact={compact} />;
}

function Controls({ item, compact }: Required<Props>) {
  const { reload } = useWishlistItems();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const removeId = useId();

  const remove = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const result = await removeGame(item.id);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    reload();
  };

  return (
    <>
      <span className={`flex items-center gap-3 ${compact ? 'sm:gap-1' : 'sm:gap-1.5'}`}>
        <button
          type="button"
          className={`${ownerIconClass} ${compact ? 'sm:size-7' : ''}`}
          aria-label={`Edit ${item.name}`}
          title={`Edit ${item.name}`}
          aria-haspopup="dialog"
          onClick={() => setEditing(true)}
        >
          <PencilIcon />
        </button>
        <button
          type="button"
          className={`${confirming ? binOpenClass : ownerIconClass} ${compact ? 'sm:size-7' : ''}`}
          aria-label={`Remove ${item.name}`}
          title={`Remove ${item.name}`}
          aria-expanded={confirming}
          aria-controls={confirming ? removeId : undefined}
          onClick={() => {
            setError(null);
            setConfirming((c) => !c);
          }}
        >
          <BinIcon />
        </button>
      </span>
      {/* Mounted only while open, so every Edit starts from the entry as it is now. */}
      {editing && <EditGameSheet target={fromWishlist(item)} onClose={() => setEditing(false)} />}
      {(confirming || error) && (
        <div className="order-last basis-full">
          {confirming && (
            <ConfirmRemove
              id={removeId}
              name={item.name}
              from="the wishlist"
              busy={busy}
              onRemove={() => void remove()}
              onKeep={() => setConfirming(false)}
            />
          )}
          {error && (
            <p className={adminErrorClass} role="alert">
              {error}
            </p>
          )}
        </div>
      )}
    </>
  );
}
