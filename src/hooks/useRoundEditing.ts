import { useState, type Dispatch, type SetStateAction } from 'react';

/** What a round pad asks the confirm sheet, as `useConfirm` gives it. */
type Ask = (a: { title: string; yes: string; run: () => void }) => void;

/**
 * Which round of a round pad is being fixed (null while none is), the line a
 * screen reader hears about it, and the two ways out of fixing one besides
 * Save: Cancel, and Delete, which asks first. The pad says how to blank its
 * entry boxes (`clearDraft`) and how its round is named.
 */
export function useRoundEditing<Round>({
  ask,
  roundName,
  setRounds,
  clearDraft,
}: {
  ask: Ask;
  roundName: (index: number) => string;
  setRounds: Dispatch<SetStateAction<Round[]>>;
  clearDraft: () => void;
}) {
  const [editing, setEditing] = useState<number | null>(null);
  const [said, setSaid] = useState('');

  function cancel() {
    setEditing(null);
    clearDraft();
    setSaid('');
  }

  function remove() {
    if (editing === null) return;
    const at = editing;
    ask({
      title: `Delete ${roundName(at).toLowerCase()}?`,
      yes: 'Delete',
      run: () => {
        setRounds((prev) => prev.filter((_, i) => i !== at));
        setSaid(`${roundName(at)} deleted.`);
        setEditing(null);
        clearDraft();
      },
    });
  }

  return { editing, setEditing, said, setSaid, cancel, remove };
}
