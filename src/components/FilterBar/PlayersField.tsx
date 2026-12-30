import { useId } from 'react';
import { pillClass, pillNudgeClass } from './pillClasses';
import { PlayersInput } from './FilterOptions';

/** The field pill keeps its outline on hover. */
const fieldPillClass = pillClass(false, false).replace(' hover:border-field', '');

/** The desktop Players pill is a field: blue "Any" until typed into, blank while it is; clearing restores it. */
export default function PlayersField({ className }: { className?: string }) {
  const id = useId();
  return (
    <div className={`relative ${className ?? ''}`}>
      <label
        htmlFor={id}
        className={`${fieldPillClass} ${pillNudgeClass} relative w-full justify-center focus-within:border-blue focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-blue`}
      >
        <span className="font-semibold text-text">Players</span>
        <PlayersInput
          id={id}
          className="ml-2 h-full w-8 bg-transparent p-0 text-center font-semibold text-blue outline-none placeholder:font-semibold placeholder:text-blue focus:placeholder:text-transparent"
        />
      </label>
    </div>
  );
}
