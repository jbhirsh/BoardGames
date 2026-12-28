import { arrivesText } from '../utils/editTarget';
import { CalendarIcon } from './Icons';
import Popover from './Popover';
import { tapTargetClass } from './sharedClasses';

/**
 * The gold calendar pill beside Play: hover or tap shows "Arriving Dec 2", saving a line. `arriving` is the
 * Arrives date or older label; empty says "Arriving soon".
 */
export default function ArrivingPill({ name, arriving }: { name: string; arriving: string }) {
  return (
    <Popover
      className="relative z-10 inline-flex text-gold-text"
      buttonClassName={() =>
        `inline-flex h-6 w-8 cursor-pointer items-center justify-center rounded-full border border-gold/60 bg-surface hover:bg-gold/12 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${tapTargetClass} [&_svg]:size-4`
      }
      label={`${name}: ${arriving ? `arriving ${arrivesText(arriving)}` : 'arriving soon'}`}
      title={`${name}: arriving`}
      quiet
      above
      trigger={<CalendarIcon />}
    >
      <span className="block text-[14px] font-semibold whitespace-nowrap text-award-fg">
        {arriving ? `Arriving ${arrivesText(arriving)}` : 'Arriving soon'}
      </span>
    </Popover>
  );
}
