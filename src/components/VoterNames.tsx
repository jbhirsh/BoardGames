import { useState } from 'react';
import { tapTargetClass } from './sharedClasses';

/** A character without its title, which fits beside a button ("Mr. Green" is "Green"). */
const surname = (alias: string): string => alias.replace(/^(Miss|Colonel|Mrs\.|Mr\.|Professor) /, '');

const buttonClass = `cursor-pointer text-[12px] leading-4 font-semibold text-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${tapTargetClass}`;

/**
 * Who voted, written beside a phone's vote button: a few names, then "+N". A tap shows them all. A screen reader
 * hears every name either way.
 */
export default function VoterNames({
  voters,
  masked,
  inline,
}: {
  voters: string[];
  /** The names are Clue characters, which a narrow column cuts to their surnames. */
  masked: boolean;
  /** On one line, as in a card's footer; else one under another, as beside a row's button. */
  inline?: boolean;
}) {
  const [all, setAll] = useState(false);
  const limit = inline || voters.length > 3 ? 2 : 3;
  const shown = all ? voters : voters.slice(0, limit);
  const more = voters.length - shown.length;
  const line = all ? 'max-w-full wrap-anywhere' : 'max-w-full truncate';
  return (
    <button
      type="button"
      aria-expanded={all}
      data-lint-input
      className={`${buttonClass} ${inline ? 'flex min-h-8.5 min-w-0 flex-1 items-center gap-1 text-left' : `flex min-w-8 flex-none flex-col items-end ${all ? 'max-w-24' : 'max-w-16'}`}`}
      onClick={() => setAll(!all)}
    >
      <span className="sr-only">Voted by {voters.join(', ')}</span>
      {inline ? (
        <>
          <span aria-hidden="true" className={`min-w-0 ${line}`}>
            {shown.join(', ')}
          </span>
          {more > 0 && (
            <span aria-hidden="true" className="flex-none">
              +{more}
            </span>
          )}
        </>
      ) : (
        <>
          {shown.map((name, i) => (
            // Two friends may share a name, so the place is part of the key.
            <span key={`${i}-${name}`} aria-hidden="true" className={line}>
              {masked ? surname(name) : name}
            </span>
          ))}
          {more > 0 && <span aria-hidden="true">+{more}</span>}
        </>
      )}
    </button>
  );
}
