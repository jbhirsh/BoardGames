import { CheckIcon } from './Icons';
import { tapTargetClass } from './sharedClasses';

/**
 * A poll game's vote button: the count in plain text, and beside it a 32px
 * ring that becomes a solid blue disc with a white check once ticked, its tap
 * area 44px. Named for the verb, with its state in `aria-pressed`.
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
    <div className="flex flex-none items-center gap-2.5">
      <span className="min-w-3.5 text-right text-[13px] font-semibold text-text2 tabular-nums" aria-hidden="true">
        {count}
      </span>
      <button
        type="button"
        aria-pressed={ticked}
        aria-label={`Vote for ${name} (${count} ${count === 1 ? 'vote' : 'votes'})`}
        onClick={onTick}
        className={`grid size-8 cursor-pointer place-items-center rounded-full border-2 [transition:background_0.15s,border-color_0.15s] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue [&_svg]:size-4 [&_svg]:fill-none [&_svg]:stroke-current [&_svg]:stroke-2 ${tapTargetClass} ${ticked ? 'border-blue-fill bg-blue-fill text-on-fill' : 'border-border2 bg-surface text-transparent can-hover:hover:border-blue-tint/60'}`}
      >
        <CheckIcon />
      </button>
    </div>
  );
}
