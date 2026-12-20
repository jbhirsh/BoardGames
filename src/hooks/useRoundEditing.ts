import { useState, type Dispatch, type SetStateAction } from 'react';
import { unlockSound } from '../client/tableSound';
import { useNewPlay } from './useSaveToLog';

/** What a round pad asks the confirm sheet, as `useConfirm` gives it. */
type Ask = (a: { title: string; body?: string; yes: string; run: () => void }) => void;

/**
 * What a round pad does with its rounds besides drawing them: save the
 * round in the form (adding it, or replacing the one being fixed), take one
 * back into the form to fix (`edit`) or to change and add again
 * (`undoRound`), Cancel and Delete (which asks first) out of fixing one,
 * and New game (which asks first when there are rounds, and starts a new play
 * for the owner's log), with the line a
 * screen reader hears about each. `editing` is the round being fixed, null
 * while none is. The pad says what its form's draft holds for a round
 * (`draftOf`), how to blank it (`emptyDraft`) and how its rounds are named.
 */
export function useRoundEditing<Round, Draft>({
  ask,
  roundName,
  rounds,
  setRounds,
  setStarted,
  setDraft,
  emptyDraft,
  draftOf,
}: {
  ask: Ask;
  roundName: (index: number) => string;
  rounds: readonly Round[];
  setRounds: Dispatch<SetStateAction<Round[]>>;
  /** New game goes back to the players' setup. */
  setStarted: (started: boolean) => void;
  setDraft: (draft: Draft) => void;
  emptyDraft: () => Draft;
  draftOf: (round: Round) => Draft;
}) {
  const [editing, setEditing] = useState<number | null>(null);
  const [said, setSaid] = useState('');
  const newPlay = useNewPlay();

  const clearDraft = () => setDraft(emptyDraft());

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

  /** Adds the round the form holds, or puts it in the place of the one being fixed. */
  function save(made: Round) {
    unlockSound();
    const at = editing ?? rounds.length;
    setRounds((prev) => (editing === null ? [...prev, made] : prev.map((r, i) => (i === editing ? made : r))));
    clearDraft();
    setEditing(null);
    setSaid(`${roundName(at)} ${editing === null ? 'added' : 'saved'}.`);
  }

  /** Loads round `i` into the form to fix. */
  function edit(i: number) {
    setEditing(i);
    setDraft(draftOf(rounds[i]!));
    setSaid(`Editing ${roundName(i).toLowerCase()}.`);
  }

  /** New game keeps the names, clears the rounds and asks for the names again. */
  function newGame() {
    const start = () => {
      newPlay();
      setRounds([]);
      setEditing(null);
      clearDraft();
      setStarted(false);
      setSaid('');
    };
    if (rounds.length === 0) start();
    else
      ask({
        title: 'Start a new game?',
        body: 'Every round is cleared. The players stay.',
        yes: 'Start over',
        run: start,
      });
  }

  /** Takes the last round back into the form, to change and add again. */
  function undoRound() {
    setDraft(draftOf(rounds.at(-1)!));
    setRounds((prev) => prev.slice(0, -1));
    setSaid(`${roundName(rounds.length - 1)} taken back.`);
  }

  return { editing, said, cancel, remove, save, edit, newGame, undoRound };
}
