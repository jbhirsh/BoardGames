import { useState, type Dispatch, type SetStateAction } from 'react';
import { unlockSound } from '../client/tableSound';
import { useNewPlay } from './useSaveToLog';
import { must, present } from '../../shared/must.ts';

/** What a round pad asks the confirm sheet, as `useConfirm` gives it. */
type Ask = (a: { title: string; body?: string; yes: string; run: () => void }) => void;

/**
 * A round pad's actions: save, `edit`, `undoRound`, Cancel, Delete (asks), New game (asks; new
 * play), with screen reader lines. `editing` is the fixed round or null. `typed` is the unsaved round, kept through a fix.
 */
export function useRoundEditing<Round, Draft>({
  ask,
  roundName,
  rounds,
  setRounds,
  setStarted,
  draft,
  setDraft,
  emptyDraft,
  isBlank,
  draftOf,
}: {
  ask: Ask;
  roundName: (index: number) => string;
  rounds: readonly Round[];
  setRounds: Dispatch<SetStateAction<Round[]>>;
  /** New game goes back to the players' setup. */
  setStarted: (started: boolean) => void;
  draft: Draft;
  setDraft: (draft: Draft) => void;
  emptyDraft: () => Draft;
  /** Whether nothing has been put in the form, so nothing is lost by replacing it. */
  isBlank: (draft: Draft) => boolean;
  draftOf: (round: Round) => Draft;
}) {
  const [editing, setEditing] = useState<number | null>(null);
  const [said, setSaid] = useState('');
  const newPlay = useNewPlay();
  // The new round's form, while the form holds an older round being fixed.
  const [aside, setAside] = useState<Draft | null>(null);

  const clearDraft = () => {
    setAside(null);
    setDraft(emptyDraft());
  };
  const giveBack = () => {
    setDraft(aside ?? emptyDraft());
    setAside(null);
  };

  function cancel() {
    setEditing(null);
    giveBack();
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
        giveBack();
      },
    });
  }

  /** Adds the round the form holds, or puts it in the place of the one being fixed. */
  function save(made: Round) {
    unlockSound();
    const at = editing ?? rounds.length;
    setRounds((prev) => (editing === null ? [...prev, made] : prev.map((r, i) => (i === editing ? made : r))));
    if (editing === null) clearDraft();
    else giveBack();
    setEditing(null);
    setSaid(`${roundName(at)} ${editing === null ? 'added' : 'saved'}.`);
  }

  /** Loads round `i` into the form to fix. */
  function edit(i: number) {
    if (editing === null) setAside(draft);
    setEditing(i);
    setDraft(draftOf(must(rounds[i])));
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

  /**
   * Takes the last round back into the form, to change and add again. The form is replaced, so anything in it
   * (another round taken back, say) is asked about first.
   */
  function undoRound() {
    const back = () => {
      setDraft(draftOf(must(rounds.at(-1))));
      setRounds((prev) => prev.slice(0, -1));
      setSaid(`${roundName(rounds.length - 1)} taken back.`);
    };
    if (isBlank(draft)) back();
    else
      ask({
        title: `Undo ${roundName(rounds.length - 1).toLowerCase()}?`,
        body: 'The scores in the form are cleared.',
        yes: 'Replace',
        run: back,
      });
  }

  const typed = editing === null ? draft : present(aside);

  return { editing, said, typed, cancel, remove, save, edit, newGame, undoRound };
}
