import { useState, type ReactNode } from 'react';
import SheetFrame from './SheetFrame';
import { sheetMainClass, sheetQuietClass } from './formClasses';

interface Ask {
  title: string;
  /** What it will do, one short line. */
  body?: string;
  /** The button that does it ("Delete", "Start over"). */
  yes: string;
  run: () => void;
}

/**
 * "Are you sure?" on the shared sheet, in place of the browser's own box: a
 * title, one line, Cancel and the action in equal halves. `ask` opens it;
 * render `dialog` once in the component.
 */
export function useConfirm(): { ask: (a: Ask) => void; dialog: ReactNode } {
  const [pending, setPending] = useState<Ask | null>(null);
  const close = () => setPending(null);
  return {
    ask: setPending,
    dialog: pending && (
      <SheetFrame
        title={pending.title}
        onClose={close}
        footer={
          <div className="grid grid-cols-2 gap-3">
            <button type="button" className={sheetQuietClass} onClick={close}>
              Cancel
            </button>
            <button
              type="button"
              className={sheetMainClass}
              onClick={() => {
                close();
                pending.run();
              }}
            >
              {pending.yes}
            </button>
          </div>
        }
      >
        {pending.body && <p className="text-[14px] text-text2">{pending.body}</p>}
      </SheetFrame>
    ),
  };
}
