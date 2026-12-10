import { useId, useState, type FormEvent } from 'react';
import { NAME_RE } from '../utils/displayName';
import SheetFrame from './SheetFrame';
import { sheetFieldClass, sheetMainClass, sheetQuietClass } from './formClasses';

/**
 * "Who's voting?": asks a friend's first name at their first tick (the
 * remembered one is prefilled) in one short box above two equal buttons. Not now drops the tick.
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
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!NAME_RE.test(trimmed)) {
      setError("Use a first name: letters, numbers, spaces and . ' - (up to 30).");
      return;
    }
    onName(trimmed);
    onClose();
  };
  return (
    <SheetFrame title="Who's voting?" onClose={onClose}>
      <form className="flex flex-col gap-4" onSubmit={submit}>
        <div className="flex flex-col gap-1.5">
          <label className="sr-only" htmlFor={id}>
            Your first name
          </label>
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
