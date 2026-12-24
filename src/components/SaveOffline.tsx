import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { SaveState } from '../pdfjs/saved';
import { SavedIcon, SaveOfflineIcon, SavingIcon, WarningIcon } from './Icons';
import { rulesLinkClass } from './sharedClasses';

/** What the live region says as a save ends. */
const ENDED: Partial<Record<SaveState, string>> = {
  saved: 'Saved on this device.',
  failed: 'The rulebook couldn’t be saved.',
  full: 'Not enough space on this device to save the rulebook.',
};

/**
 * Phones (600px and narrower) show `short` to keep one line, reading out `full` instead
 * (fewerWordsClass).
 */
function Said({ full, short }: { full: string; short: string }) {
  return (
    <>
      <span className="rules-more">{full}</span>
      <span className="rules-short" aria-hidden="true">
        {short}
      </span>
    </>
  );
}

/** What each state that isn't a button says, after its icon. */
const STATUS: Partial<Record<SaveState, ReactNode>> = {
  saving: (
    <>
      <SavingIcon />
      Saving…
    </>
  ),
  saved: (
    <>
      <SavedIcon />
      <Said full="Saved on this device" short="Saved" />
    </>
  ),
  full: (
    <>
      <WarningIcon />
      <Said full="Not enough space on this device" short="No space" />
    </>
  ),
};

/**
 * Save for offline, first in the reader's toolbar, described by cost (`sized`). A button or status,
 * shortened on phones. `hidden` holds its place. Focus follows the swap. Only fresh results are
 * announced.
 */
export default function SaveOffline({
  pdf,
  state,
  hidden = false,
  sized,
  onSave,
}: {
  pdf: string;
  state: SaveState;
  hidden?: boolean;
  sized: boolean;
  onSave: () => void;
}) {
  // Saving… shown, not just sizing: a saved item may show it until the check says Saved.
  const [last, setLast] = useState({ pdf, state, hidden });
  const [ended, setEnded] = useState<string | null>(null);
  if (last.pdf !== pdf || last.state !== state || last.hidden !== hidden) {
    setLast({ pdf, state, hidden });
    if (last.pdf !== pdf || last.state !== state) {
      setEnded(last.pdf === pdf && last.state === 'saving' && !last.hidden ? (ENDED[state] ?? null) : null);
    }
  }

  const item = useRef<HTMLElement | null>(null);
  // Focus is lost when button and status swap; keep it on the replacement.
  const focused = useRef(false);
  const button = state === 'unsaved' || state === 'failed';
  useEffect(() => {
    if (focused.current && document.activeElement === document.body) item.current?.focus({ preventScroll: true });
  }, [button]);
  const ref = (node: HTMLElement | null) => {
    item.current = node;
  };

  return (
    <span
      className="inline-flex"
      style={hidden ? { visibility: 'hidden' } : undefined}
      onFocus={() => {
        focused.current = true;
      }}
      onBlur={() => {
        focused.current = false;
      }}
    >
      {button ? (
        <button
          ref={ref}
          type="button"
          className={`rules-save ${rulesLinkClass} cursor-pointer p-0 [&_svg]:size-3.5 [&_svg]:flex-none`}
          aria-describedby={state === 'unsaved' && sized ? 'rules-download-size' : undefined}
          onClick={onSave}
        >
          <SaveOfflineIcon />
          {/* Phones: "Save offline", named as shown (spoken names must hold visible words), and
              Try again, prior state read unseen. */}
          {state === 'unsaved' ? (
            <span>
              Save <span className="rules-wide">for</span> offline
            </span>
          ) : (
            <span>
              <span className="rules-more">Couldn’t save.</span> Try again
            </span>
          )}
        </button>
      ) : (
        <span
          ref={ref}
          className={`rules-save rules-save-status rules-save-${state} inline-flex items-center gap-2 text-[14px] text-text2 focus:outline-none max-xs:gap-1.25 [&_svg]:size-3.5 [&_svg]:flex-none ${state === 'saved' ? '[&_svg]:text-ok-fg' : ''}`}
          tabIndex={-1}
        >
          {STATUS[state]}
        </span>
      )}
      <span className="sr-only" aria-live="polite">
        {ended}
      </span>
    </span>
  );
}
