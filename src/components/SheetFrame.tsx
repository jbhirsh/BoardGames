import { useId, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useSheetDismiss, type SheetClose as CloseSheet } from '../hooks/useSheetDismiss';
import Backdrop from './Backdrop';
import { tapTargetClass } from './sharedClasses';

interface Props {
  /** Names the dialog when the heading isn't enough ("Edit Root" under "Edit game"). */
  label?: string;
  /** The heading: Title case, 22px, with the ✕ on its right. Left out, the sheet draws its own header and `bare` is set. */
  title?: string;
  /** A small picture before the heading (the Ask AI sheet's icon); decorative, so the heading's text is still the name. */
  icon?: ReactNode;
  /** A quieter 16px heading, like desktop Ask AI, for conversational sheets. */
  quietTitle?: boolean;
  /** One line of heading, cut short if it must be, with narrower sides: for a header that holds controls too. */
  compact?: boolean;
  /** Closes the sheet; `false` keeps it open. */
  onClose: CloseSheet;
  /** A short note beside the ✕ in the header (a count). */
  aside?: ReactNode;
  /** Pinned under the scrolling body (Done, Save and the like). */
  footer?: ReactNode;
  /** The footer lies over the end of the body, which fades out behind it. The body needs its own room under it (`className`). */
  floating?: boolean;
  /** A header button beside the ✕ (Edit on the cards sheet), made with `SheetIconButton`. */
  action?: ReactNode;
  /** `md` (480px), `lg` (640px) or `xl` (960px) from `sm` up; a phone's sheet is always full width. */
  size?: 'md' | 'lg' | 'xl';
  /** The sheet draws its own header and padding inside; only the shell, backdrop and keyboard handling are shared. */
  bare?: boolean;
  /** A call is running: the dialog says so to assistive tech. */
  busy?: boolean;
  /** It interrupts to ask for an answer, so it is announced as an alert. */
  alert?: boolean;
  /**
   * Centered on phones too (players pop-up). Without a grab bar, the header is 5px taller and title 5px lower, matching
   * top and left gaps.
   */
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
 * A round sheet-header button, 24px unless `size` (✕ is 28px, matching pills), 44px tap; `pressed`
 * makes it a toggle.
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

/** The heading's size: 22px, or 16px when quiet or where the row holds controls too. */
function titleClass(compact: boolean, quiet: boolean) {
  if (compact) return 'text-[16px] leading-[1.2] font-bold';
  return `wrap-break-word ${quiet ? 'text-[16px] font-semibold' : 'text-[22px] leading-[1.2] font-bold'}`;
}

/** The heading row of a sheet with a `title`: the title, then `aside`, `action` and the ✕. */
function SheetHeader({
  title,
  titleId,
  icon,
  quietTitle = false,
  compact,
  centered,
  aside,
  action,
  onClose,
}: Pick<Props, 'icon' | 'quietTitle' | 'aside' | 'action' | 'onClose'> & {
  title: string;
  titleId: string;
  compact: boolean;
  centered: boolean;
}) {
  return (
    <div
      data-sheet-grab
      className={`flex flex-none items-center justify-between ${compact ? 'gap-2 px-3' : 'gap-3 px-5'} ${centered ? 'min-h-13.25 pt-2.25 pb-1' : 'min-h-12 py-1 sm:min-h-13 sm:pt-2'}`}
    >
      {/* a long title wraps (a word breaks if it must) rather than pushing the close off the screen */}
      <h2 id={titleId} className={`flex min-w-0 items-center gap-2 text-dark ${titleClass(compact, quietTitle)}`}>
        {icon !== undefined && (
          <span aria-hidden="true" className="translate-y-[-0.5px] text-blue">
            {icon}
          </span>
        )}
        {compact ? <span className="truncate">{title}</span> : title}
      </h2>
      <div className="flex flex-none items-center gap-3">
        {aside}
        {action}
        <SheetClose label={`Close ${title}`} onClick={onClose} />
      </div>
    </div>
  );
}

/**
 * The shared sheet and pop-up shell: bottom sheet on phones, centered from `sm`, with keyboard
 * handling (useModalSheet). With `title`: header, scrolling body, pinned `footer`; `bare` draws its
 * own.
 */
export default function SheetFrame({
  label,
  title,
  icon,
  quietTitle,
  compact = false,
  onClose,
  aside,
  footer,
  floating = false,
  action,
  size = 'md',
  bare = false,
  busy,
  alert = false,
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
        role={alert ? 'alertdialog' : 'dialog'}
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
              <SheetHeader {...{ title, titleId, icon, quietTitle, compact, centered, aside, action, onClose }} />
            )}
            <div
              ref={scrollRef}
              data-sheet-scroll
              className={`flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-5 pt-2 pb-5 ${className}`}
            >
              {children}
            </div>
            {footer !== undefined &&
              (floating ? (
                <div className="pointer-events-none absolute inset-x-0 bottom-0 z-5 px-5 pb-5">
                  <div
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-32 bg-linear-to-t from-surface from-45% to-transparent"
                  />
                  <div className="relative">{footer}</div>
                </div>
              ) : (
                <div className="flex-none border-t border-border px-5 pt-3 pb-6">{footer}</div>
              ))}
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
