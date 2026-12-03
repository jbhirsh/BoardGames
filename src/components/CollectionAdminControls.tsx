import { useId, useState } from 'react';
import type { Game } from '../data/types';
import { focusSection } from '../client/focus';
import { useAuth } from '../context/useAuth';
import { useGames } from '../context/useGames';
import { removeGame } from '../client/adminApi';
import { fromGame } from '../utils/editTarget';
import ConfirmRemove from './ConfirmRemove';
import EditGameSheet from './EditGameSheet';
import Notice from './Notice';
import { BinIcon, PencilIcon } from './Icons';
import { binOpenClass, ownerIconClass } from './sharedClasses';

/**
 * The owner's Edit and Remove on every collection game, on the shelf or on
 * Coming Soon, imported or moved from the wishlist (#375): a pencil and a
 * bin, as on the wishlist (AdminItemControls), each named in full ("Edit
 * Root"). Edit opens the one edit sheet (EditGameSheet, #456), which also
 * moves a game on Coming Soon to the collection. Remove asks first, then takes the game off the list. Each
 * change reloads the games query, so the game appears where it now
 * belongs; a refusal (moved already, say, from another tab) shows in a
 * Notice under the buttons. Renders nothing unless the owner is signed in.
 */
export default function CollectionAdminControls({ game, className = '' }: { game: Game; className?: string }) {
  const { admin } = useAuth();
  if (!admin) return null;
  return <Controls game={game} className={className} />;
}

function Controls({ game, className }: { game: Game; className: string }) {
  const { reload } = useGames();
  const onItsWay = game.arriving !== undefined;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [changing, setChanging] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const removeId = useId();

  /** Reloads the games; the game is leaving where it was, taking focus with it: the list's heading gets it. */
  const left = () => {
    reload();
    focusSection();
  };

  const remove = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const result = await removeGame(game.slug);
    setBusy(false);
    if (result.ok) left();
    else setError(result.error);
  };

  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      <span className="flex items-center gap-3 sm:gap-1.5">
        <button
          type="button"
          className={ownerIconClass}
          aria-label={`Edit ${game.name}`}
          title={`Edit ${game.name}`}
          aria-haspopup="dialog"
          disabled={busy}
          onClick={() => setChanging(true)}
        >
          <PencilIcon />
        </button>
        <button
          type="button"
          className={confirming ? binOpenClass : ownerIconClass}
          aria-label={`Remove ${game.name}`}
          title={`Remove ${game.name}`}
          aria-expanded={confirming}
          aria-controls={confirming ? removeId : undefined}
          disabled={busy}
          onClick={() => {
            setError(null);
            setConfirming((c) => !c);
          }}
        >
          <BinIcon />
        </button>
      </span>
      {confirming && (
        <ConfirmRemove
          id={removeId}
          name={game.name}
          from={onItsWay ? 'Coming Soon' : 'the collection'}
          busy={busy}
          onRemove={() => void remove()}
          onKeep={() => setConfirming(false)}
        />
      )}
      {error && <Notice tone="error">{error}</Notice>}
      {changing && <EditGameSheet target={fromGame(game)} onClose={() => setChanging(false)} />}
    </div>
  );
}
