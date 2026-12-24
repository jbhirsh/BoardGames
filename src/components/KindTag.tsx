import type { ReactNode } from 'react';

/**
 * The gold relation word after a name ("expansion", "version"), one look
 * everywhere.
 */
export default function KindTag({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <span className={`shrink-0 text-[12px] font-bold text-gold-text uppercase ${className}`}>{children}</span>;
}

/**
 * A name with its tag ending the last line, raised so capital middles align.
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
