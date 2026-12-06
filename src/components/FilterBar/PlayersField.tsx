import { useId } from 'react';
import { pillClass, pillNudgeClass } from './pillClasses';
import { PlayersInput } from './FilterOptions';

/**
 * The desktop's Players pill: not a dropdown, a field. A blue "Any" sits beside the word until you type a
 * number over it (it opens no menu), and clearing the number brings Any back.
 */
export default function PlayersField({ className }: { className?: string }) {
  const id = useId();
  return (
    <label
      htmlFor={id}
      className={`${pillClass(false, false)} ${pillNudgeClass} relative justify-center focus-within:border-blue focus-within:shadow-[0_0_0_3px_var(--color-blue-bg2)] ${className ?? ''}`}
    >
      <span className="font-semibold text-text">Players</span>
      <PlayersInput
        id={id}
        className="ml-1 h-full w-8 bg-transparent p-0 text-center font-semibold text-blue outline-none placeholder:font-semibold placeholder:text-blue"
      />
    </label>
  );
}
