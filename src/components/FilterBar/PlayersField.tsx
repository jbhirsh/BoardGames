import { useId } from 'react';
import { pillClass, pillNudgeClass } from './pillClasses';
import { PlayersInput } from './FilterOptions';
import { NumberPad } from './NumberPad';
import { usePlayersPad } from '../../hooks/usePlayersPad';

/** The field pill keeps its outline (3:1 against the page) on hover. */
const fieldPillClass = pillClass(false, false)
  .replace('border-border2', 'border-field')
  .replace(' hover:border-border-hover', '');

/** The desktop Players pill is a field: blue "Any" until typed or picked; clearing restores it. */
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
