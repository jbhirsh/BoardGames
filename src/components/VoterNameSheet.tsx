import { useId, useState, type SubmitEvent } from 'react';
import { NAME_RE } from '../utils/displayName';
import SheetFrame from './SheetFrame';
import { sheetFieldClass, sheetMainClass, sheetQuietClass } from './formClasses';
import Clearable from './Clearable';

/**
 * "Who's voting?": asks a first name at the first tick (prefilled if remembered). Left blank, the
 * vote is anonymous. Not now drops the tick.
 */
export default function VoterNameSheet({
  initial,
  action,
  onName,
  onClose,
}: {
  initial: string;
  /** The main button's word: Vote, Save, Add. */
  action: string;
  onName: (name: string) => void;
  onClose: () => void;
}) {
  const id = useId();
  const [name, setName] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const submit = (e: SubmitEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (trimmed !== '' && !NAME_RE.test(trimmed)) {
      setError("Use a first name: letters, numbers, spaces and . ' - (up to 30).");
      return;
    }
    onName(trimmed);
    onClose();
  };
  return (
    <SheetFrame title="Who's voting?" onClose={onClose}>
      <form className="flex flex-col gap-4" onSubmit={submit}>
        <div className="flex flex-col gap-2">
          <label className="sr-only" htmlFor={id}>
            Your first name (optional)
          </label>
          <Clearable>
            <input
              id={id}
              className={sheetFieldClass}
              placeholder="First name"
              value={name}
              maxLength={30}
              autoComplete="given-name"
              aria-invalid={error ? true : undefined}
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
            />
          </Clearable>
          <p id={`${id}-hint`} className="text-[14px] text-text2">
            Leave it blank to vote anonymously. If you're the only anonymous voter, we will swap everyone's names for
            Clue characters.
          </p>
          {error && (
            <p role="alert" className="text-[12px] text-error-fg">
              {error}
            </p>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <button type="button" className={sheetQuietClass} onClick={onClose}>
            Not now
          </button>
          <button type="submit" className={sheetMainClass}>
            {action}
          </button>
        </div>
      </form>
    </SheetFrame>
  );
}
