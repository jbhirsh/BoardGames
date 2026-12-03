import { arrivesText } from '../utils/editTarget';

/**
 * "Arriving Dec 2" on a game on its way, in the collection's list rows
 * and lines (a card has its own grey pill). `arriving` is the Arrives date the
 * owner picked ("Dec 2"), a label written before the date picker as it was
 * written, or empty for none, which says just "Arriving".
 */
export default function ArrivingPill({ arriving }: { arriving: string }) {
  return (
    <span className="inline-block w-fit rounded-[999px] border border-blue-tint/25 bg-blue-bg px-2 py-px text-[11.5px] leading-normal font-semibold text-blue">
      Arriving{arriving && ` ${arrivesText(arriving)}`}
    </span>
  );
}
