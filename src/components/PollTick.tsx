import { CheckIcon } from './Icons';
import { tapTargetBorderedClass } from './sharedClasses';

/**
 * A poll game's vote button: a small rounded button with a check and, once
 * anyone has voted, the count beside it, drawn from `data-count` so the button's
 * name (which says the count in words) is its only text. Pale blue until ticked, then solid
 * blue with a white check; its tap area is 44px on a phone. Named for the
 * verb, with its state in `aria-pressed`.
 */
export default function PollTick({
  count,
  ticked,
  name,
  onTick,
}: {
  count: number;
  ticked: boolean;
  name: string;
  onTick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={ticked}
      aria-label={`Vote for ${name} (${count} ${count === 1 ? 'vote' : 'votes'})`}
      onClick={onTick}
      data-count={count > 0 ? count : undefined}
      className={`flex h-8.5 min-w-12.5 flex-none cursor-pointer items-center justify-center gap-2 rounded-lg border px-2.5 text-[14px] font-bold [transition:background_0.15s,border-color_0.15s] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue data-count:before:order-1 data-count:before:content-[attr(data-count)] [&_svg]:size-4 [&_svg]:fill-none [&_svg]:stroke-current [&_svg]:stroke-2 ${tapTargetBorderedClass} ${ticked ? 'border-blue-fill bg-blue-fill text-on-fill' : 'border-blue-tint/50 bg-blue-bg text-blue data-count:before:text-dark can-hover:hover:border-blue-tint'}`}
    >
      <CheckIcon />
    </button>
  );
}
