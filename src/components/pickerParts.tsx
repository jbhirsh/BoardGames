// What the two campaign pickers share: the capsule that opens them, their sheet and a person's button.
import { useState, type ReactNode } from 'react';
import SheetFrame from './SheetFrame';
import { tapTargetBorderedClass } from './sharedClasses';

const capsuleClass = `inline-flex h-10 cursor-pointer items-center gap-2 rounded-full border border-border bg-bg px-4 text-[14px] text-text2 shadow-(--shadow-sm) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${tapTargetBorderedClass}`;

export const quietLinkClass =
  "relative cursor-pointer text-[14px] font-semibold text-blue after:absolute after:-inset-3 after:content-[''] focus-visible:outline-2 focus-visible:outline-blue";

/** One line saying what is being played, which opens into the picker. */
export function Capsule({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex justify-center border-b border-border px-4 py-2">
      <button type="button" aria-haspopup="dialog" className={capsuleClass} onClick={() => setOpen(true)}>
        <b className="font-semibold text-text">{title}</b> <span>{note}</span>
      </button>
      {open && (
        <SheetFrame title="What you’re playing" onClose={() => setOpen(false)}>
          <div className="flex flex-col gap-3 p-4">{children}</div>
        </SheetFrame>
      )}
    </div>
  );
}

/** A crawler or hero, in or out of the game. */
export function Person({
  name,
  picture,
  on,
  onClick,
}: {
  name: string;
  picture: string | undefined;
  on: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`flex min-h-11 flex-1 cursor-pointer flex-col items-center gap-1 rounded-control border py-2 text-[14px] font-semibold focus-visible:outline-2 focus-visible:outline-blue ${on ? 'border-blue text-text' : 'border-border text-text2'}`}
    >
      {picture ? (
        <img src={picture} alt="" className={`size-12 rounded-full object-cover ${on ? '' : 'opacity-45 grayscale'}`} />
      ) : (
        <span aria-hidden="true" className="grid size-12 place-items-center rounded-full bg-bg text-[22px]">
          {name.charAt(0)}
        </span>
      )}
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
