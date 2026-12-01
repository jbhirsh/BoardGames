import { useId, useState, type FormEvent } from 'react';
import { NAME_RE } from '../utils/displayName';
import SheetFrame from './SheetFrame';
import { fieldLabelClass, sheetFieldClass, sheetMainClass, sheetQuietClass } from './formClasses';

/**
 * "Who's voting?": asks a friend's first name at their first tick (the
 * remembered one is prefilled), naming the game that tick is for above two
 * equal buttons. Not now drops the tick.
 */
export default function VoterNameSheet({
  initial,
  subject,
  action,
  onName,
  onClose,
}: {
  initial: string;
  /** What the name is for: "Your first tick: Catan". */
  subject: string;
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
    <SheetFrame label="Who's voting?" onClose={onClose}>
      <div>
        <h3 className="font-display text-[20px] leading-[1.2] font-bold text-dark">Who's voting?</h3>
        <p className="mt-1 text-[13px] text-text2">{subject}</p>
      </div>
      <form className="flex flex-col gap-4" onSubmit={submit}>
        <div className="flex flex-col gap-1.5">
          <label className={fieldLabelClass} htmlFor={id}>
            Your first name, so friends see who picked what
          </label>
          <input
            id={id}
            className={sheetFieldClass}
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
            <p role="alert" className="text-[12.5px] text-error-fg">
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
