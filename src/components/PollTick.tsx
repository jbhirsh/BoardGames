import { CheckIcon } from './Icons';
import { tapTargetBorderedClass } from './sharedClasses';

/**
 * A vote button: check and `data-count`, so its name is its only text. `aria-pressed`; 44px
 * tap on phones.
 */
export default function PollTick({
  count,
  ticked,
  name,
  onTick,
  wide,
  describedBy,
}: {
  count: number;
  ticked: boolean;
  name: string;
  onTick: () => void;
  wide?: boolean;
  /** The element that says who voted (PollVote). */
  describedBy?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={ticked}
      aria-describedby={describedBy}
      aria-label={`Vote for ${name} (${count} ${count === 1 ? 'vote' : 'votes'})`}
      onClick={onTick}
      data-count={count > 0 ? count : undefined}
      className={`flex h-8.5 min-w-12.5 flex-none cursor-pointer items-center justify-center gap-2 rounded-lg border px-2.5 text-[14px] font-bold [transition:background_0.15s,border-color_0.15s] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue data-count:before:order-1 data-count:before:content-[attr(data-count)] [&_svg]:size-4 [&_svg]:fill-none [&_svg]:stroke-current [&_svg]:stroke-2 ${tapTargetBorderedClass} ${wide ? 'w-full' : ''} ${ticked ? 'border-blue-fill bg-blue-fill text-on-fill' : 'border-blue-tint/50 bg-blue-bg text-blue data-count:before:text-dark can-hover:hover:border-blue-tint'}`}
    >
      <CheckIcon />
    </button>
  );
}
