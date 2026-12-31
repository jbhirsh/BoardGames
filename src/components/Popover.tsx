import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { present } from '../../shared/must.ts';

interface Props {
  /** Class on the wrapper around the button. Words in a sentence have none. */
  className?: string;
  /** The button's classes, open (the panel showing) or not. */
  buttonClassName: (open: boolean) => string;
  /** What the button says to a screen reader. */
  label: string;
  /** The panel's heading. */
  title: string;
  /** Screen-reader heading, panel as narrow as its text (trophy counts). */
  quiet?: boolean;
  /** Opens above the button when there is room (a badge that sits on a control the panel must not cover). */
  above?: boolean;
  /** What the button shows. */
  trigger: ReactNode;
  /** The panel's body. */
  children: ReactNode;
  /**
   * Its button is words of a sentence, which wrap, as WebKit keeps a real button in one block. Only
   * a tap opens the panel, a dialog, so the tap that closes it does nothing else.
   */
  inText?: boolean;
  /**
   * For click-acting buttons: the panel is a hover preview describing the
   * button.
   */
  activate?: { onClick: () => void; expanded: boolean; controls: string };
}

const POP_WIDTH = 260;
/** One of pictures, opened from words in a sentence: five of a set in a row. */
const IN_TEXT_WIDTH = 288;
/** The widest a panel can be on this screen. */
const widest = (inText: boolean) => Math.min(inText ? IN_TEXT_WIDTH : POP_WIDTH, window.innerWidth - 16);
const GAP = 6;

/**
 * A button opening a floating list (hover or tap): disclosure semantics, a
 * pinned labelled group, not a tooltip. Clicks don't reach rows behind.
 * `inText` words in a sentence open a modal dialog instead, on a tap or key only.
 */
export default function Popover({
  className,
  buttonClassName,
  label,
  title,
  quiet = false,
  above: preferAbove = false,
  inText = false,
  trigger,
  children,
  activate,
}: Props) {
  const [pinned, setPinned] = useState(false);
  const [hover, setHover] = useState(false);
  const [pos, setPos] = useState<CSSProperties>({});
  const btnRef = useRef<HTMLElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const id = useId();
  // A preview has nothing to add once the full list it previews is open.
  const open = pinned || (hover && !activate?.expanded);

  // Fixed on body from the button's measure, escaping card clips and
  // transforms. Below unless only above fits; scroll closes it.
  useLayoutEffect(() => {
    if (!open) return;
    const r = present(btnRef.current).getBoundingClientRect();
    const width = widest(inText);
    // A quiet panel is as wide as its text, so it is the text's width that keeps it on screen.
    const shown = quiet ? Math.min(width, present(popRef.current).offsetWidth) : width;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - shown - 8));
    const height = present(popRef.current).offsetHeight;
    const below = r.bottom + GAP;
    const above = r.top - GAP - height;
    const top = (preferAbove || below + height > window.innerHeight - 8) && above >= 8 ? above : below;
    setPos({ position: 'fixed', top, left });
  }, [open, quiet, preferAbove, inText]);

  // Anchored to the button, so scroll, outside clicks or Escape close it.
  useEffect(() => {
    if (!open) return;
    const close = () => {
      setPinned(false);
      setHover(false);
    };
    const onKey = (e: KeyboardEvent) => {
      // The pop-up alone: a sheet under it listens on the window, and would close too.
      if (e.key === 'Escape') {
        e.stopPropagation();
        close();
      }
      // The dialog is last on the page, with nothing to move to. So a Tab goes on from the words.
      if (e.key === 'Tab' && inText) {
        present(btnRef.current).focus({ preventScroll: true });
        close();
      }
    };
    const onOutside = (e: Event) => {
      const t = e.target as Node;
      if (!present(btnRef.current).contains(t) && !present(popRef.current).contains(t)) close();
    };
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    document.addEventListener('keydown', onKey);
    // A tap-only panel's cover takes the presses outside it. A pointer event, as iOS sends no mouse events for a tap
    // on blank space in a sheet.
    if (!inText) document.addEventListener('pointerdown', onOutside);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onOutside);
    };
  }, [open, inText]);

  // The dialog takes the focus, and gives it back unless something else has it.
  useEffect(() => {
    if (!open || !inText) return;
    const word = present(btnRef.current);
    present(popRef.current).focus({ preventScroll: true });
    return () => {
      if (document.activeElement === document.body) word.focus({ preventScroll: true });
    };
  }, [open, inText]);

  // Measured at its final width before placement.
  const maxWidth = widest(inText);
  const firstPaint: CSSProperties = {
    position: 'fixed',
    top: 0,
    left: 0,
    ...(quiet ? { width: 'max-content', maxWidth } : { width: maxWidth }),
  };

  const button = {
    ref: (el: HTMLElement | null) => {
      btnRef.current = el;
    },
    className: buttonClassName(open),
    'aria-label': label,
    'aria-expanded': activate ? activate.expanded : open,
    'aria-controls': activate ? activate.controls : open ? id : undefined,
    'aria-describedby': activate && open ? id : undefined,
    // Taps fire mouseenter then click, never mouseleave, so click owns state after.
    onClick: (e: MouseEvent) => {
      e.stopPropagation();
      setHover(false);
      if (activate) activate.onClick();
      else setPinned((p) => !p);
    },
  };

  return (
    <>
      {inText ? (
        <span
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            e.currentTarget.click();
          }}
          {...button}
        >
          {trigger}
        </span>
      ) : (
        <span className={className}>
          <button type="button" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} {...button}>
            {trigger}
          </button>
        </span>
      )}
      {open &&
        createPortal(
          // Portal clicks bubble up the React tree to rows, so the wrapper stops them. An aside holds the body-level
          // panel in a landmark.
          <aside>
            <div role="presentation" onClick={(e) => e.stopPropagation()}>
              {/* Over the page, so a tap that closes the panel can't also tick the step under it. */}
              {inText && (
                <div
                  role="presentation"
                  className="fixed inset-0 z-1099 cursor-default"
                  onClick={() => setPinned(false)}
                />
              )}
              <div
                id={id}
                ref={popRef}
                className="z-1100 animate-pop-in rounded-control border border-border bg-surface px-3 py-2.5 text-left font-normal whitespace-normal shadow-(--shadow-lg) outline-none"
                role={activate ? 'tooltip' : inText ? 'dialog' : 'group'}
                aria-modal={inText || undefined}
                tabIndex={inText ? -1 : undefined}
                aria-labelledby={activate ? undefined : `${id}-title`}
                style={{ ...firstPaint, ...pos }}
              >
                <div
                  id={`${id}-title`}
                  className={quiet ? 'sr-only' : 'mb-2 text-[12px] font-semibold tracking-[0.6px] text-text3 uppercase'}
                >
                  {title}
                </div>
                {children}
                {/* A screen reader kept inside the dialog can't reach the cover. */}
                {inText && (
                  <button type="button" className="sr-only" onClick={() => setPinned(false)}>
                    Close
                  </button>
                )}
              </div>
            </div>
          </aside>,
          document.body,
        )}
    </>
  );
}
