import type { ReactNode } from 'react';

/**
 * The small gold word to the right of a name that says what the game is to
 * another ("expansion", "version"): on a card's title, in a pop-up and on a
 * game's page. One look, so the places that show it can't drift apart.
 */
export default function KindTag({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <span className={`shrink-0 text-[12px] font-bold text-gold-text uppercase ${className}`}>{children}</span>;
}

/**
 * A name with its tag on the end of its last line: the title takes the whole
 * width and wraps like text, and the tag stays with the last word. The tag is
 * raised so the middle of its capitals meets the middle of the title's: half
 * a cap height of the name's size less half of the tag's own.
 */
export function NameWithTag({ name, tag }: { name: string; tag?: ReactNode }) {
  if (!tag) return name;
  const at = name.lastIndexOf(' ') + 1;
  return (
    <>
      {name.slice(0, at)}
      <span className="whitespace-nowrap">
        {name.slice(at)}
        <span className="ml-2 inline-block align-[calc(0.33em-4.3px)]">{tag}</span>
      </span>
    </>
  );
}
