import { useId } from 'react';
import { pillClass, pillNudgeClass } from './pillClasses';
import { PlayersInput } from './FilterOptions';
import { NumberPad } from './NumberPad';
import { usePlayersPad } from '../../hooks/usePlayersPad';

/** The field's pill: its outline is the field colour (3 to 1 against the page), and it keeps that colour on hover. */
const fieldPillClass = pillClass(false, false)
  .replace('border-border2', 'border-field')
  .replace(' hover:border-border-hover', '');

/**
 * The desktop's Players pill: not a dropdown, a field. A blue "Any" sits beside the word until you type a
 * number over it or pick one on the number pad that opens under it; clearing the number brings Any back.
 */
export default function PlayersField({ className }: { className?: string }) {
  const id = useId();
  const pad = usePlayersPad();
  return (
    <div className={`relative ${className ?? ''}`} {...pad.hostProps}>
      <label
        htmlFor={id}
        className={`${fieldPillClass} ${pillNudgeClass} relative w-full justify-center focus-within:border-blue focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-blue`}
      >
        <span className="font-semibold text-text">Players</span>
        <PlayersInput
          id={id}
          onOpen={pad.onOpen}
          className="ml-2 h-full w-8 bg-transparent p-0 text-center font-semibold text-blue outline-none placeholder:font-semibold placeholder:text-blue"
        />
      </label>
      {pad.open && <NumberPad />}
    </div>
  );
}
