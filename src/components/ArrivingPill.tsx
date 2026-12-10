import { arrivesText } from '../utils/editTarget';
import { CalendarIcon } from './Icons';
import Popover from './Popover';

/**
 * A small calendar on a game on its way, at the top right corner of its Play arrow (a card's, a row's, a line's): hovering it (a tap on touch) shows
 * "Arriving Dec 2" in a panel, so it never takes a line under the name. It is
 * the card's own calendar, used in the collection's list rows and lines too.
 * `arriving` is the Arrives date the owner picked ("Dec 2"), a label written
 * before the date picker as it was written, or empty for none, which says
 * "Arriving soon".
 */
export default function ArrivingPill({
  name,
  arriving,
  corner = false,
}: {
  name: string;
  arriving: string;
  /** A small round badge on the top right corner of the Play arrow beside it, for a parent that is `relative`; without it the calendar stands alone, where the arrow would be. */
  corner?: boolean;
}) {
  return (
    <Popover
      className={`z-10 text-gold ${corner ? 'absolute -top-1.5 -right-1.5' : 'relative inline-flex w-fit'}`}
      buttonClassName={() =>
        `relative cursor-pointer after:absolute ${corner ? 'after:top-[-12px] after:right-[-12px] after:bottom-0 after:left-0' : 'after:-inset-3'} after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${corner ? 'grid size-4 place-items-center rounded-full border border-gold/60 bg-surface shadow-(--shadow-md) [&_svg]:size-2.5' : 'inline-flex'}`
      }
      label={`${name}: ${arriving ? `arriving ${arrivesText(arriving)}` : 'arriving soon'}`}
      title={`${name}: arriving`}
      quiet
      above
      trigger={<CalendarIcon />}
    >
      <span className="text-[14px] font-semibold whitespace-nowrap text-award-fg">
        {arriving ? `Arriving ${arrivesText(arriving)}` : 'Arriving soon'}
      </span>
    </Popover>
  );
}
