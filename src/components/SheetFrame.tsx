import { useId, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useSheetDismiss } from '../hooks/useSheetDismiss';
import Backdrop from './Backdrop';
import { tapTargetClass } from './sharedClasses';

interface Props {
  /** Names the dialog for assistive tech when the heading alone is not the name ("Edit Root" under a title "Edit game"). */
  label?: string;
  /** The heading: Title case, 22px, with the ✕ on its right. Left out, the sheet draws its own header and `bare` is set. */
  title?: string;
  /** A small picture before the heading (the Ask AI sheet's icon); decorative, so the heading's text is still the name. */
  icon?: ReactNode;
  /** A quieter heading (16px semibold, like the desktop Ask AI panel's) for a sheet that is a conversation, not a form. */
  quietTitle?: boolean;
  onClose: () => void;
  /** A short note beside the ✕ in the header (a count). */
  aside?: ReactNode;
  /** Pinned under the scrolling body (Done, Save and the like). */
  footer?: ReactNode;
  /** A header button beside the ✕ (Edit on the cards sheet), made with `SheetIconButton`. */
  action?: ReactNode;
  /** `md` (480px), `lg` (640px) or `xl` (960px) from `sm` up; a phone's sheet is always full width. */
  size?: 'md' | 'lg' | 'xl';
  /** The sheet draws its own header and padding inside; only the shell, backdrop and keyboard handling are shared. */
  bare?: boolean;
  /** A call is running: the dialog says so to assistive tech. */
  busy?: boolean;
  /** A dialog in the middle of the screen on a phone too (the players pop-up), not a sheet rising from the bottom. With no grab bar above the title its header is 5px taller and the title 5px lower, so the title's top is as far from the edge as its left is. */
  centered?: boolean;
  /** Extra classes on the panel (a bare sheet's own padding and gap). */
  className?: string;
  children: ReactNode;
}

/** The panel's width from `sm` up: 480, 640 or 960px. */
const SIZES = { md: 'sm:max-w-120', lg: 'sm:max-w-160', xl: 'sm:max-w-240' } as const;

const panelClass =
  'relative flex max-h-[88dvh] w-full flex-col overflow-hidden border border-border bg-surface shadow-(--shadow-dialog)';

/**
 * A round button for a sheet's header, 24px unless `size` says otherwise (the ✕ is 28px, as tall
 * as the pills and links beside it), with a 44px tap area; `pressed` makes it a toggle.
 */
export function SheetIconButton({
  label,
  onClick,
  disabled,
  pressed,
  size = 'size-6',
  className = '',
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  pressed?: boolean;
  size?: 'size-6' | 'size-7';
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={`flex ${size} flex-none cursor-pointer items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue disabled:cursor-default disabled:opacity-50 ${pressed ? 'bg-blue-bg text-blue' : 'bg-bg2 text-text2'} ${tapTargetClass} ${className}`}
      aria-label={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

/** The ✕ every sheet closes with: 28px, a 44px tap area, top right. */
export function SheetClose({
  label,
  onClick,
  disabled,
  className = '',
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <SheetIconButton label={label} onClick={onClick} disabled={disabled} size="size-7" className={className}>
      <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="size-3.5">
        <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    </SheetIconButton>
  );
}

/**
 * The one shell every sheet and pop-up shares: a sheet rising from the bottom
 * of a phone and a centred dialog from `sm` up, over a backdrop, with the
 * keyboard handling (Escape, focus held and returned, useModalSheet). Given a
 * `title` it draws the header (22px heading, ✕), scrolls the body and pins a
 * `footer`; a `bare` sheet draws its own inside the same shell.
 */
export default function SheetFrame({
  label,
  title,
  icon,
  quietTitle,
  onClose,
  aside,
  footer,
  action,
  size = 'md',
  bare = false,
  busy,
  centered = false,
  className = '',
  children,
}: Props) {
  // A tap on ✕, the backdrop or Escape closes at once; a swipe slides the sheet away first.
  const { modalRef, panelRef, scrollRef, onTransitionEnd } = useSheetDismiss(onClose, {
    animated: false,
    drag: !bare,
  });
  const titleId = useId();
  const width = centered ? 'max-w-90 rounded-panel' : `rounded-t-panel sm:rounded-panel ${SIZES[size]}`;
  return createPortal(
    <div
      className={`fixed inset-0 z-1000 flex justify-center ${centered ? 'items-center p-6' : 'items-end sm:items-center sm:p-6'}`}
    >
      <Backdrop onClick={onClose} />
      <div
        ref={(el) => {
          modalRef.current = el;
          panelRef.current = el;
        }}
        onTransitionEnd={onTransitionEnd}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        aria-labelledby={label === undefined && title !== undefined ? titleId : undefined}
        aria-busy={busy}
        tabIndex={-1}
        className={`${panelClass} ${width} ${bare ? `overflow-y-auto overscroll-contain ${className}` : ''}`}
      >
        {bare ? (
          children
        ) : (
          <>
            {!centered && (
              <span
                data-sheet-grab
                className="mx-auto mt-2 h-1 w-9 flex-none rounded-full bg-border2 sm:hidden"
                aria-hidden="true"
              />
            )}
            {title !== undefined && (
              <div
                data-sheet-grab
                className={`flex flex-none items-center justify-between gap-3 px-5 ${centered ? 'min-h-13.25 pt-2.25 pb-1' : 'min-h-12 py-1 sm:min-h-13 sm:pt-2'}`}
              >
                {/* a long title wraps (a word breaks if it must) rather than pushing the close off the screen */}
                <h2
                  id={titleId}
                  className={`flex min-w-0 items-center gap-2 wrap-break-word text-dark ${quietTitle ? 'text-[16px] font-semibold' : 'text-[22px] leading-[1.2] font-bold'}`}
                >
                  {icon !== undefined && (
                    <span aria-hidden="true" className="translate-y-[-0.5px] text-blue">
                      {icon}
                    </span>
                  )}
                  {title}
                </h2>
                <div className="flex flex-none items-center gap-3">
                  {aside}
                  {action}
                  <SheetClose label={`Close ${title}`} onClick={onClose} />
                </div>
              </div>
            )}
            <div
              ref={scrollRef}
              data-sheet-scroll
              className={`flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-5 pt-2 pb-5 ${className}`}
            >
              {children}
            </div>
            {footer !== undefined && <div className="flex-none border-t border-border px-5 pt-3 pb-6">{footer}</div>}
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
