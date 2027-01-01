import { use, type ReactNode, type Ref } from 'react';
import { InlinePadContext } from '../context/helperFrameValue';
import { useHelperColumn } from '../hooks/useHelperColumn';

/**
 * What fills in one square of the score sheet: its name, its sum and its points, over the keys.
 * At the foot of a phone's screen, or beside the sheet at a computer.
 */
export default function KeysFrame({
  label,
  title,
  sum,
  result,
  inline = false,
  wall = false,
  ref,
  children,
}: {
  /** The row and whose square it is, for VoiceOver. */
  label: string;
  title: string;
  sum: string;
  result: string;
  /** Inside a pop-up: under the sheet, not at the foot of the screen. */
  inline?: boolean;
  /** Azul's wall in place of the keys. It takes the focus the open square keeps for typing. */
  wall?: boolean;
  ref?: Ref<HTMLDivElement>;
  children: ReactNode;
}) {
  // The Rule Helper's column has no margin beside it to put them in.
  const inPad = use(InlinePadContext);
  const column = useHelperColumn();
  const under = inline || (inPad && column);
  const insetClass = wall
    ? 'max-[1344px]:px-[max(16px,calc(50%-185px))] min-[1344px]:px-3'
    : 'max-[1344px]:px-[max(16px,calc(50%-200px))]';
  const frame = (
    <div
      ref={ref}
      role="group"
      tabIndex={wall ? -1 : undefined}
      aria-label={label}
      data-testid="score-keys"
      className={`border-border bg-surface px-4 pt-3 outline-none ${under ? 'mt-3 rounded-panel border pb-4' : `rounded-t-[22px] border-t pb-[calc(16px+env(safe-area-inset-bottom,0px))] shadow-(--shadow-md) max-[1344px]:fixed max-[1344px]:inset-x-0 max-[1344px]:bottom-0 max-[1344px]:z-20 max-[1344px]:max-h-svh max-[1344px]:overflow-y-auto min-[1344px]:sticky min-[1344px]:top-4 min-[1344px]:rounded-panel min-[1344px]:border min-[1344px]:pb-4 ${insetClass}`}`}
    >
      <div className="mb-3 flex min-h-11 items-center gap-3">
        <span className="min-w-0 flex-1">
          <span className="block text-[16px] font-semibold text-text">{title}</span>
          <span className="block text-[14px] text-text2 tabular-nums">{sum}</span>
        </span>
        <output className="text-[30px] leading-none font-bold text-text tabular-nums">{result}</output>
      </div>
      {children}
    </div>
  );
  // In the page's empty margin where it has room, so the sheet's columns never make way for the keys.
  return under ? (
    frame
  ) : (
    <div
      className={`min-[1344px]:absolute min-[1344px]:inset-y-0 min-[1344px]:left-full min-[1344px]:ml-4 ${wall ? 'min-[1344px]:w-74' : 'min-[1344px]:w-70'}`}
    >
      {frame}
    </div>
  );
}
