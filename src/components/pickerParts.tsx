// What the two campaign pickers share: the capsule that opens them, their sheet and a person's button.
import type { ReactNode } from 'react';
import SheetFrame from './SheetFrame';
import { tapTargetBorderedClass } from './sharedClasses';

const capsuleClass = `inline-flex h-10 cursor-pointer items-center gap-2 rounded-full border border-border bg-bg px-4 text-[14px] text-text2 shadow-(--shadow-sm) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${tapTargetBorderedClass}`;

/** A button over a picture for a keyboard or screen reader, seen only while focused. */
export const unseenKeyClass =
  'sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:top-2.5 focus-visible:left-2.5 focus-visible:z-1 focus-visible:rounded-control focus-visible:bg-surface focus-visible:px-2.5 focus-visible:py-1.5 focus-visible:outline-2 focus-visible:outline-blue';

const quietLinkClass =
  "relative cursor-pointer text-[14px] font-semibold text-blue after:absolute after:-inset-3 after:content-[''] focus-visible:outline-2 focus-visible:outline-blue";

/** One line saying what is being played, which opens into the picker. */
export function Capsule({
  title,
  detail,
  heading = 'What you’re playing',
  compact = false,
  aside,
  open,
  onOpen,
  children,
}: {
  title: string;
  /** Said after the title: a word, or the Heroes' faces. */
  detail: ReactNode;
  /** The sheet's title. */
  heading?: string;
  /** The title row holds controls too, so the title stays on one line. */
  compact?: boolean;
  /** Beside the sheet's close button. */
  aside?: ReactNode;
  open: boolean;
  onOpen: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <div className="flex justify-center border-b border-border px-4 py-2">
      <button type="button" aria-haspopup="dialog" className={capsuleClass} onClick={() => onOpen(true)}>
        <b className="font-semibold text-text">{title}</b> {detail}
      </button>
      {open && (
        <SheetFrame title={heading} compact={compact} aside={aside} onClose={() => onOpen(false)}>
          <div className="flex flex-col gap-3 p-4">{children}</div>
        </SheetFrame>
      )}
    </div>
  );
}

/** A Hero's face, moving. The SVG is our own static file's (public/campaign/heroes.js), never data. */
export function Face({ art, className }: { art: string; className: string }) {
  return (
    <span
      aria-hidden="true"
      className={`block overflow-hidden rounded-full *:block *:size-full ${className}`}
      dangerouslySetInnerHTML={{ __html: art }}
    />
  );
}

/** A crawler's picture or a Hero's face, greyed while out of the game. Without either, the name's first letter. */
function Portrait({ name, picture, art, on }: { name: string; picture?: string; art?: string; on: boolean }) {
  const off = on ? '' : 'opacity-45 grayscale';
  if (art) return <Face art={art} className={`size-12 ${off}`} />;
  if (picture) return <img src={picture} alt="" className={`size-12 rounded-full object-cover ${off}`} />;
  return (
    <span aria-hidden="true" className="grid size-12 place-items-center rounded-full bg-bg text-[22px]">
      {name.charAt(0)}
    </span>
  );
}

/** A crawler or hero, in or out of the game. */
export function Person({
  name,
  picture,
  art,
  portrait,
  row = false,
  on,
  lively,
  onClick,
}: {
  name: string;
  picture?: string | undefined;
  /** A Hero's face, as SVG. */
  art?: string | undefined;
  /** Drawn in place of the picture or face. Null draws the name alone. */
  portrait?: ReactNode;
  /** The picture beside the name, not over it. */
  row?: boolean;
  on: boolean;
  /** Just picked, so the face makes its move at once. */
  lively?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      data-hero-hi={lively || undefined}
      // The check skips a greyed face, so it reads the name under it as set too low.
      data-lint-ok={art === undefined ? undefined : 'centred: the name sits under the face, greyed while out'}
      onClick={onClick}
      className={`flex min-h-11 flex-1 cursor-pointer items-center rounded-control border text-[14px] font-semibold ${row ? 'justify-center gap-2 py-0.5' : 'flex-col gap-1 py-2'} focus-visible:outline-2 focus-visible:outline-blue ${on ? 'border-blue text-text' : 'border-border text-text2'}`}
    >
      {portrait === undefined ? <Portrait name={name} picture={picture} art={art} on={on} /> : portrait}
      {name}
    </button>
  );
}

/** Says the floor or game shown isn't the next to play, with the way back. */
export function Peek({ text, back, onBack }: { text: string; back: string; onBack: () => void }) {
  return (
    <div className="mx-4 mt-3 flex min-h-11 items-center justify-between gap-3 rounded-control bg-bg px-3 text-[14px] text-text2">
      <span>{text}</span>
      <button type="button" className={quietLinkClass} onClick={onBack}>
        {back}
      </button>
    </div>
  );
}
