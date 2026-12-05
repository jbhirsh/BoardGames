import { useId, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { GROUPS } from '../data/keywords';
import { ARRIVING_MAX } from '../data/suggestionLimits';
import type { GroupId } from '../data/types';
import { useModalSheet } from '../hooks/useModalSheet';
import { GROUP_CHOICES } from '../utils/moveGroup';
import Backdrop from './Backdrop';
import Notice from './Notice';
import { adminButtonClass, adminGhostClass, adminMutedClass, fieldClass, fieldLabelClass } from './formClasses';

interface Props {
  /** The game, as the heading and the buttons name it. */
  name: string;
  /** "We bought it" asks for the group and the due label; "Change details" the same, for a collection game. */
  title: 'We bought it' | 'Change details';
  submitLabel: string;
  /** The group to preselect, or none: the owner then has to choose. */
  group: GroupId | '';
  /** The due label to start from. */
  arriving?: string;
  /** Whether the game is still on its way: a game on the shelf has no due label. */
  dueLabel?: boolean;
  /** Offer "It's arrived" (Change details on a Coming Soon game): ticked, the save also moves it to the shelf. */
  arrivedChoice?: boolean;
  /**
   * Does the move or the change, answering what went wrong, or null when it
   * worked (the owner's caller then reloads). `arrived` is whether "It's
   * arrived" was ticked, the due label then left empty.
   */
  onSubmit: (group: GroupId, arriving: string, arrived: boolean) => Promise<string | null>;
  onClose: () => void;
}

/**
 * The small dialog the owner's "We bought it" and "Change details" open:
 * which of the collection's five groups the game files under (required, and
 * preselected where the wishlist's section says) and, while the game is on
 * its way, when it is due (optional free text, "December 2"). Change details
 * on a game on its way also offers "It's arrived", unticked, which moves it
 * to the shelf as it saves, and hides the due label while ticked. A refusal
 * (the game was moved elsewhere, or lacks what the collection needs) shows
 * in a Notice and keeps the dialog open. A sheet rising from the bottom on a
 * phone and a centred dialog from `sm` up, as BggMatchSheet is, with the same keyboard
 * handling; focus goes back to what opened it when it closes.
 */
export default function MoveSheet({
  name,
  title,
  submitLabel,
  group: initialGroup,
  arriving: initialArriving = '',
  dueLabel = true,
  arrivedChoice = false,
  onSubmit,
  onClose,
}: Props) {
  const ref = useModalSheet(onClose);
  const uid = useId();
  const [group, setGroup] = useState<GroupId | ''>(initialGroup);
  const [arriving, setArriving] = useState(initialArriving);
  const [tickedArrived, setArrived] = useState(false);
  // Ticked only while it's offered: a refused move reloads the game, which may then read as on the
  // shelf, and a tick the owner can no longer see must not ride along on the next save.
  const arrived = arrivedChoice && tickedArrived;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (group === '') {
      setError('Choose a group first: it is where the game sits in the collection.');
      return;
    }
    setBusy(true);
    setError(null);
    const problem = await onSubmit(group, arrived ? '' : arriving, arrived);
    setBusy(false);
    if (problem) setError(problem);
    else onClose();
  };

  return createPortal(
    <div className="fixed inset-0 z-1000 flex items-end justify-center sm:items-center sm:p-6">
      <Backdrop onClick={onClose} />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={`${title}: ${name}`}
        tabIndex={-1}
        className="relative flex max-h-[85dvh] w-full flex-col gap-3 overflow-y-auto overscroll-contain rounded-t-panel border border-border bg-surface p-4 pb-6 shadow-(--shadow-dialog) sm:max-w-120 sm:rounded-panel"
      >
        <h3 className="font-display text-[22px] font-bold text-dark">
          {title}: {name}
        </h3>
        <form className="flex flex-col gap-3" onSubmit={submit}>
          <fieldset className="flex flex-col gap-0.5">
            <legend className={`${fieldLabelClass} mb-1 p-0`}>Which group does it go in?</legend>
            {GROUP_CHOICES.map((id) => (
              <label key={id} className="flex min-h-11 cursor-pointer items-center gap-2.5 text-[14px] text-text">
                <input
                  type="radio"
                  name={`${uid}-group`}
                  value={id}
                  checked={group === id}
                  onChange={() => setGroup(id)}
                />
                {GROUPS[id]}
              </label>
            ))}
          </fieldset>
          {dueLabel && !arrived && (
            <div className="flex flex-col gap-1.5">
              <label className={fieldLabelClass} htmlFor={`${uid}-due`}>
                When is it due? (optional)
              </label>
              <input
                id={`${uid}-due`}
                className={`${fieldClass} h-8.5`}
                placeholder="December 2"
                maxLength={ARRIVING_MAX}
                value={arriving}
                onChange={(e) => setArriving(e.target.value)}
              />
              <span className={adminMutedClass}>Shown on its card as “Arriving …”.</span>
            </div>
          )}
          {arrivedChoice && (
            <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-[14px] text-text">
              <input type="checkbox" checked={arrived} onChange={(e) => setArrived(e.target.checked)} />
              It’s arrived: move it to the shelf
            </label>
          )}
          {error && <Notice tone="error">{error}</Notice>}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button type="button" className={adminGhostClass} disabled={busy} onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className={adminButtonClass} disabled={busy}>
              {busy ? 'Saving…' : submitLabel}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
