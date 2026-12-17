import { arrivesText } from '../utils/editTarget';
import { CalendarIcon } from './Icons';
import Popover from './Popover';
import { tapTargetClass } from './sharedClasses';

/**
 * A game on its way's calendar (a card's, a row's, a line's), a gold pill the size of the Play arrow, which sits
 * beside it (PlayActions): hovering it (a tap on touch) shows "Arriving Dec 2" in a panel, so the date never takes
 * a line under the name.
 * `arriving` is the Arrives date the owner picked ("Dec 2"), a label written
 * before the date picker as it was written, or empty for none, which says
 * "Arriving soon".
 */
export default function ArrivingPill({ name, arriving }: { name: string; arriving: string }) {
  return (
    <Popover
      className="relative z-10 inline-flex text-gold"
      buttonClassName={() =>
        `inline-flex h-6 w-8 cursor-pointer items-center justify-center rounded-full border border-gold/60 bg-surface hover:bg-gold/12 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${tapTargetClass} [&_svg]:size-4`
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
