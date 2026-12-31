import { PlusIcon } from '../Icons';

/** Log a play, across the panel it closes. `quiet`: tinted, where it can't sit low enough to be the screen's main button. */
export default function LogPlayButton({ onLog, quiet = false }: { onLog: () => void; quiet?: boolean }) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={onLog}
      className={`mt-4 flex min-h-12.5 w-full cursor-pointer items-center justify-center gap-2 rounded-control px-4 text-[16px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current ${quiet ? 'border border-blue-tint/35 bg-blue-bg text-blue can-hover:hover:bg-blue-bg2' : 'bg-blue-fill text-on-fill can-hover:hover:bg-blue-fill-hover'}`}
    >
      {/* Its own blank edge hangs out, so the plus and the words sit in the middle as one. */}
      <span className="-ml-0.75">
        <PlusIcon />
      </span>
      Log a play
    </button>
  );
}
