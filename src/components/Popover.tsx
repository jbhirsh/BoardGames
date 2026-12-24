import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface Props {
  /** Class on the wrapper around the button. */
  className: string;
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
   * For click-acting buttons: the panel is a hover preview describing the
   * button.
   */
  activate?: { onClick: () => void; expanded: boolean; controls: string };
}

const POP_WIDTH = 260;
const GAP = 6;

/**
 * A button opening a floating list (hover or tap): disclosure semantics, a
 * pinned labelled group, not a tooltip. Clicks don't reach rows behind.
 */
export default function Popover({
  className,
  buttonClassName,
  label,
  title,
  quiet = false,
  above: preferAbove = false,
  trigger,
  children,
  activate,
}: Props) {
  const [pinned, setPinned] = useState(false);
  const [hover, setHover] = useState(false);
  const [pos, setPos] = useState<CSSProperties>({});
  const wrapRef = useRef<HTMLSpanElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const id = useId();
  // A preview has nothing to add once the full list it previews is open.
  const open = pinned || (hover && !activate?.expanded);

  // Fixed on body from the button's measure, escaping card clips and
  // transforms. Below unless only above fits; scroll closes it.
  useLayoutEffect(() => {
    if (!open) return;
    const r = btnRef.current!.getBoundingClientRect();
    const width = Math.min(POP_WIDTH, window.innerWidth - 16);
    // A quiet panel is as wide as its text, so it is the text's width that keeps it on screen.
    const shown = quiet ? Math.min(width, popRef.current!.offsetWidth) : width;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - shown - 8));
    const height = popRef.current!.offsetHeight;
    const below = r.bottom + GAP;
    const above = r.top - GAP - height;
    const top = (preferAbove || below + height > window.innerHeight - 8) && above >= 8 ? above : below;
    setPos({ position: 'fixed', top, left });
  }, [open, quiet, preferAbove]);

  // Anchored to the button, so scroll, outside clicks or Escape close it.
  useEffect(() => {
    if (!open) return;
    const close = () => {
      setPinned(false);
      setHover(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!wrapRef.current!.contains(t) && !popRef.current!.contains(t)) close();
    };
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, [open]);

  // Measured at its final width before placement.
  const maxWidth = Math.min(POP_WIDTH, window.innerWidth - 16);
  const firstPaint: CSSProperties = {
    position: 'fixed',
    top: 0,
    left: 0,
    ...(quiet ? { width: 'max-content', maxWidth } : { width: maxWidth }),
  };

  return (
    <span className={className} ref={wrapRef}>
      <button
        ref={btnRef}
        type="button"
        className={buttonClassName(open)}
        aria-label={label}
        aria-expanded={activate ? activate.expanded : open}
        aria-controls={activate ? activate.controls : open ? id : undefined}
        aria-describedby={activate && open ? id : undefined}
        // Taps fire mouseenter then click, never mouseleave, so click owns
        // state after.
        onClick={(e) => {
          e.stopPropagation();
          setHover(false);
          if (activate) activate.onClick();
          else setPinned((p) => !p);
        }}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
      >
        {trigger}
      </button>
      {open &&
        createPortal(
          // Portal clicks bubble up the React tree to rows, so the wrapper stops them. An aside holds the body-level
          // panel in a landmark.
          <aside>
            <div role="presentation" onClick={(e) => e.stopPropagation()}>
              <div
                id={id}
                ref={popRef}
                className="z-400 animate-pop-in rounded-control border border-border bg-surface px-3 py-2.5 text-left font-normal whitespace-normal shadow-(--shadow-lg)"
                role={activate ? 'tooltip' : 'group'}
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
              </div>
            </div>
          </aside>,
          document.body,
        )}
    </span>
  );
}
