import { adminActionsClass, adminDangerClass, adminGhostClass } from './formClasses';

interface Props {
  /** Its id, which the bin that opens it names in `aria-controls`. */
  id: string;
  /** The game, as the question names it. */
  name: string;
  /** Where it comes off, as the question says it: "the wishlist", "Coming Soon", "the collection". */
  from: string;
  busy: boolean;
  onRemove: () => void;
  onKeep: () => void;
}

/**
 * The owner's Remove, asking first ("Remove Root from the wishlist?"), with
 * Yes, remove and Keep it: a red line of its own under the game's buttons,
 * on the wishlist (AdminItemControls) and the collection
 * (CollectionAdminControls) alike. A group named "Remove <name>?".
 */
export default function ConfirmRemove({ id, name, from, busy, onRemove, onKeep }: Props) {
  return (
    <div
      id={id}
      className={`${adminActionsClass} rounded-lg border border-danger-border bg-danger-bg px-3 py-2`}
      role="group"
      aria-label={`Remove ${name}?`}
    >
      <span className="mr-auto text-[12.5px] text-danger-fg">
        Remove {name} from {from}?
      </span>
      <button type="button" className={adminDangerClass} disabled={busy} onClick={onRemove}>
        Yes, remove
      </button>
      <button type="button" className={adminGhostClass} disabled={busy} onClick={onKeep}>
        Keep it
      </button>
    </div>
  );
}
