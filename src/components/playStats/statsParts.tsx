/** The colour of each person's meeple, by when they first played; the seventh starts again. */
import { must } from '../../../shared/must.ts';

const PERSON = [
  'text-team-text-1',
  'text-team-text-2',
  'text-team-text-3',
  'text-team-text-4',
  'text-team-text-5',
  'text-team-text-6',
];

/** The colour class of the person at `index`; past everyone known (-1), the first. */
const personClass = (index: number): string => must(PERSON[Math.max(0, index) % PERSON.length]);

/** The outline of a meeple, in a 64 by 64 view. */
export const MEEPLE =
  'M32 4c-6.6 0-11 4.6-11 10.4 0 2.2.6 4 1.6 5.7C14 23 4 27.5 4 33.5c0 3.6 3.4 5.5 7.5 5.5 3.2 0 6.7-1 9.5-1.8-1 6-6.5 13-9.5 18.3C9.8 58.6 11.5 61 14.6 61h9.2c2 0 3-1 3.8-2.8L32 48.5l4.4 9.7c.8 1.8 1.8 2.8 3.8 2.8h9.2c3.1 0 4.8-2.4 3.1-5.5-3-5.3-8.5-12.3-9.5-18.3 2.8.8 6.3 1.8 9.5 1.8 4.1 0 7.5-1.9 7.5-5.5 0-6-10-10.5-18.6-13.4 1-1.7 1.6-3.5 1.6-5.7C43 8.6 38.6 4 32 4z';

/** One person's meeple, in their colour. */
export function Meeple({ index, className }: { index: number; className: string }) {
  return (
    <svg className={`block flex-none ${personClass(index)} ${className}`} viewBox="0 0 64 64" aria-hidden="true">
      <path className="fill-current" d={MEEPLE} />
      <path
        className="fill-none stroke-white/55"
        d="M25.5 11.5c.8-2.4 2.8-4 5.5-4.2"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** A row of meeples arm in arm, for a win together. */
export function Crew({ people }: { people: readonly number[] }) {
  return (
    <svg className="h-12 w-auto flex-none" viewBox={`0 0 ${32.5 + people.length * 33.5} 64`} aria-hidden="true">
      {people.map((index, i) => (
        <path
          key={index}
          className={`fill-current stroke-coop-bg ${personClass(index)}`}
          d={MEEPLE}
          strokeWidth="2.5"
          transform={`translate(${i * 33.5} 0)`}
        />
      ))}
    </svg>
  );
}

/** A game's box art, square; its matte alone where the game has none. */
export function BoxArt({ src, className }: { src: string | undefined; className: string }) {
  return (
    <span className={`block flex-none overflow-hidden bg-art-matte ${className}`}>
      {src && <img className="size-full object-cover filter-(--art-dim)" src={src} alt="" />}
    </span>
  );
}

/** A game's box art under a heavy blur, filling the panel it glows in, dark enough for white text. */
export function ArtGlow({ src }: { src: string | undefined }) {
  return (
    <span className="absolute inset-0 overflow-hidden rounded-panel bg-(--stats-ground)" aria-hidden="true">
      {src && (
        <span
          className="absolute -inset-15 bg-cover bg-center blur-[38px] saturate-170"
          style={{ backgroundImage: `url(${JSON.stringify(src)})` }}
        />
      )}
      <span className="absolute inset-0 bg-(image:--stats-scrim)" />
    </span>
  );
}

/** The stats page's panels. */
export const panelClass = 'relative rounded-panel border border-border bg-surface';
/** A panel's heading. */
export const panelTitleClass = 'text-[22px] leading-[1.2] font-bold tracking-[-0.3px] text-dark';
