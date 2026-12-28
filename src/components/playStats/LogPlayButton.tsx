import { PlusIcon } from '../Icons';

/** Log a play, across the panel it closes. */
export default function LogPlayButton({ onLog }: { onLog: () => void }) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={onLog}
      className="mt-4 flex min-h-12.5 w-full cursor-pointer items-center justify-center gap-2 rounded-control bg-blue-fill px-4 text-[16px] font-semibold text-on-fill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current can-hover:hover:bg-blue-fill-hover"
    >
      {/* Its own blank edge hangs out, so the plus and the words sit in the middle as one. */}
      <span className="-ml-0.75">
        <PlusIcon />
      </span>
      Log a play
    </button>
  );
}
