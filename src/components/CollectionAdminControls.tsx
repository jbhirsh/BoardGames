import { useId, useState } from 'react';
import type { Game, GroupId } from '../data/types';
import { focusSection } from '../client/focus';
import { useAuth } from '../context/useAuth';
import { useGames } from '../context/useGames';
import { moveGame, removeGame, setCollectionDetails } from '../client/adminApi';
import ConfirmRemove from './ConfirmRemove';
import MoveSheet from './MoveSheet';
import Notice from './Notice';
import { BinIcon, PencilIcon } from './Icons';
import { binOpenClass, ownerIconClass } from './sharedClasses';

/**
 * The owner's Edit and Remove on every collection game, on the shelf or on
 * Coming Soon, imported or moved from the wishlist (#375): a pencil and a
 * bin, as on the wishlist (AdminItemControls), each named in full ("Edit
 * Root"). Edit opens MoveSheet's Change details: the group, and on Coming
 * Soon the due label and "It's arrived", which moves the game to the shelf
 * as it saves. Remove asks first, then takes the game off the list. Each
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

  /**
   * Saves the group and due label, or, with It's arrived ticked, moves the
   * game to the shelf with the group in one request, so a refused move
   * changes nothing (its due label stays).
   */
  const save = async (group: GroupId, arriving: string, arrived: boolean) => {
    const result = arrived
      ? await moveGame(game.slug, 'owned', { group })
      : await setCollectionDetails(game.slug, group, arriving);
    if (!result.ok) return result.error;
    if (arrived) left();
    else reload();
    return null;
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
      {changing && (
        <MoveSheet
          name={game.name}
          title="Change details"
          submitLabel="Save"
          group={game.group}
          arriving={game.arriving ?? ''}
          dueLabel={onItsWay}
          arrivedChoice={onItsWay}
          onSubmit={save}
          onClose={() => setChanging(false)}
        />
      )}
    </div>
  );
}
