// Where the Rule Helper sits (#886): a column beside the rulebook on wide windows.
// Else it is a dock of tabs at the bottom. Neither is a dialog, as the rules stay usable.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { HelperRaiseContext } from '../context/helperFrameValue';
import { REDUCED_MOTION } from '../hooks/useMediaQuery';
import { useColumnTop } from '../hooks/useColumnTop';
import { useDockDrag } from '../hooks/useDockDrag';
import { useDockHeight } from '../hooks/useDockHeight';
import { useGrowFrom } from '../hooks/useGrowFrom';
import { useScrollAway } from '../hooks/useScrollAway';
import { SheetClose } from './SheetFrame';

export interface FrameProps {
  /** The column beside the rulebook, or else the dock. */
  column: boolean;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
}

/** Escape closes it, unless something on top of it took the key or a sheet is open over it. */
function useEscape(on: boolean, onClose: () => void) {
  useEffect(() => {
    if (!on) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('[aria-modal="true"]')) return;
      onClose();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [on, onClose]);
}

/** Focus on the panel's open tab, or else its first button: the dock's handle, or the column's close. */
function focusInside(el: HTMLElement) {
  (el.querySelector<HTMLElement>('[aria-pressed="true"]') ?? el.querySelector('button'))?.focus({
    preventScroll: true,
  });
}

/**
 * Hands focus back to what opened the panel. Where that is gone and the panel itself had focus, it stays on the panel.
 * The pill is drawn again as the helper closes, so it isn't the element that was pressed.
 */
function handBack(el: HTMLElement, opener: Element | null, held: boolean) {
  const again = opener?.hasAttribute('data-ask-pill') ? '[data-ask-pill]' : '[data-helper-opener]';
  const pressed = opener instanceof HTMLElement && opener.isConnected ? opener : null;
  const back = pressed ?? document.querySelector<HTMLElement>(again);
  if (back) back.focus({ preventScroll: true });
  else if (held) focusInside(el);
}

/**
 * Keeps a keyboard's place. Opening moves it to the open tab, and closing hands it back.
 * A helper that opens by itself takes no focus.
 */
function useHandFocus(panel: { current: HTMLElement | null }, open: boolean) {
  const opener = useRef<Element | null>(null);
  // What last had focus, as the button that opened it has lost it by the time it has gone.
  const last = useRef<Element | null>(null);
  useEffect(() => {
    const note = (e: FocusEvent) => {
      last.current = e.target as Element;
    };
    document.addEventListener('focusin', note);
    return () => document.removeEventListener('focusin', note);
  }, []);
  const was = useRef(open);
  useEffect(() => {
    const changed = was.current !== open;
    was.current = open;
    const el = panel.current;
    if (!changed || !el) return;
    const at = document.activeElement;
    const lost = at === null || at === document.body;
    if (open) {
      const from = lost ? last.current : at;
      if (!from?.hasAttribute('data-helper-opener')) return;
      opener.current = from;
      focusInside(el);
    } else if (lost || el.contains(at)) {
      // Whether the helper itself had focus, which closing is about to make inert or hide.
      handBack(el, opener.current, el.contains(lost ? last.current : at));
    }
  }, [open, panel]);
}

/** The rulebook's page scroll, up to its top, when a tab opens the dock from further down the header. */
function scrollReaderUp() {
  const top = document.querySelector('.pdf-reader')?.getBoundingClientRect().top ?? 0;
  if (top <= 8) return;
  const behavior = window.matchMedia(REDUCED_MOTION).matches ? 'instant' : 'smooth';
  window.scrollBy({ top, behavior });
}

/**
 * The column or the dock. `header` is the tabs, always on the dock. `children` is what they show, and stays mounted
 * once it has been, so a chat carries on while closed.
 */
export default function HelperFrame({
  peek,
  column,
  open,
  onOpen,
  onClose,
  header,
  children,
}: FrameProps & {
  /** Whether the dock's tabs show while it is closed. Not for a game with only Ask AI, which has its button. */
  peek: boolean;
  header: ReactNode;
  children: ReactNode;
}) {
  const panel = useRef<HTMLElement>(null);
  const [tall, setTall] = useState(false);
  // A dock dragged up to full height comes back at half.
  if (tall && !open) setTall(false);
  const raise = useCallback(() => {
    if (!column) setTall(true);
  }, [column]);
  const size = useDockHeight(!column, tall);
  const top = useColumnTop(column && open);
  const shown = useGrowFrom(panel, open, column);
  useEscape(open, onClose);
  useHandFocus(panel, open);
  useScrollAway(!column && open, panel, onClose);
  const drag = useDockDrag(panel, { open, tall, setTall, onOpen, onClose });

  const body = <HelperRaiseContext value={raise}>{children}</HelperRaiseContext>;

  if (column) {
    return (
      <section
        ref={panel}
        aria-label="Rule Helper"
        hidden={!shown}
        style={{ top }}
        className="fixed bottom-6 left-[calc(50%+236px)] z-20 flex w-114 flex-col overflow-clip rounded-panel border border-border bg-surface shadow-(--shadow-lg) print:hidden"
      >
        <div className="flex items-center gap-2 border-b border-border bg-bg py-2.5 pr-2.5 pl-4">
          <div className="@container min-w-0 flex-1">{shown && header}</div>
          <SheetClose label="Close Rule Helper" onClick={onClose} />
        </div>
        {body}
      </section>
    );
  }
  return (
    <section
      ref={panel}
      aria-label="Rule Helper"
      style={{
        height: size.height,
        // Closed, the tabs stay at the bottom, under any keyboard.
        bottom: open ? size.bottom : 0,
        translate: open ? '0 0' : peek ? `0 calc(${size.height}px - var(--dock-peek))` : '0 100%',
      }}
      className={`fixed inset-x-0 z-20 mx-auto flex max-w-228 flex-col rounded-t-panel border border-b-0 border-border bg-surface shadow-(--shadow-lg) [transition:translate_0.42s_var(--ease-glide),height_0.2s] motion-reduce:transition-none print:hidden ${open || peek ? '' : 'invisible'}`}
    >
      <div {...drag} className="flex-none touch-none select-none">
        <div className="flex h-4.5 justify-center">
          <button
            type="button"
            aria-label={
              open ? (tall ? 'Make the Rule Helper shorter' : 'Make the Rule Helper taller') : 'Open the Rule Helper'
            }
            onClick={() => (open ? setTall(!tall) : onOpen())}
            // Its 44px reach goes up, over the rulebook: the tabs below have their own.
            className="relative grid h-full w-16 cursor-grab place-items-center after:absolute after:inset-x-0 after:-top-7.75 after:h-11 after:content-[''] focus-visible:outline-2 focus-visible:outline-blue"
          >
            <span aria-hidden="true" className="h-1 w-9 rounded-full bg-border" />
          </button>
        </div>
        <div
          className="@container px-4 pb-2.5"
          onClickCapture={(e) => !open && (e.target as Element).closest('button') && scrollReaderUp()}
        >
          {header}
        </div>
      </div>
      <div
        inert={!open}
        className={`flex min-h-0 flex-1 flex-col overflow-hidden border-t border-border [transition:opacity_0.2s,visibility_0s_0.4s] motion-reduce:transition-none ${open ? 'visible opacity-100 delay-[0s]' : 'invisible opacity-0'}`}
      >
        {body}
      </div>
    </section>
  );
}
