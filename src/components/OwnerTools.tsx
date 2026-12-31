import { useState, type ComponentType } from 'react';
import { useMenu } from '../hooks/useMenu';
import { WrenchIcon } from './Icons';
import { tapTargetClass } from './sharedClasses';

export interface OwnerPanelProps {
  /** Told how many suggestions wait for a decision, which the button shows. */
  onWaiting: (waiting: number) => void;
}

/**
 * The wrench on the wishlist's heading, and the owner's tools under it. The panel stays mounted while
 * closed, so the button knows what's waiting and a half-typed game is kept. A sheet opened from it
 * leaves it open (useMenu).
 */
export default function OwnerTools({ panel: Panel }: { panel: ComponentType<OwnerPanelProps> }) {
  const { open, setOpen, wrap, button, id } = useMenu();
  const [waiting, setWaiting] = useState(0);
  return (
    <div ref={wrap} className="sm:relative">
      <button
        ref={button}
        type="button"
        className={`relative inline-flex size-8 cursor-pointer items-center justify-center rounded-xl border text-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${open ? 'border-blue/40 bg-blue/12' : 'border-border bg-bg2'} ${tapTargetClass}`}
        aria-label={waiting > 0 ? `Open owner tools, ${waiting} waiting` : 'Open owner tools'}
        title="Owner tools"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        <WrenchIcon />
        {waiting > 0 && (
          <span
            className="absolute -top-1.5 -right-1.5 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-blue px-1 text-[12px] leading-none font-bold text-on-fill"
            aria-hidden="true"
          >
            {waiting}
          </span>
        )}
      </button>
      <div
        id={id}
        hidden={!open}
        className="absolute top-full right-0 z-50 mt-2 max-h-[70dvh] w-120 overflow-y-auto rounded-panel border border-border bg-surface shadow-(--shadow-lg) max-sm:left-0 max-sm:w-auto"
      >
        <Panel onWaiting={setWaiting} />
      </div>
    </div>
  );
}
