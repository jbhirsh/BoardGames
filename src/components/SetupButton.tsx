import type { SetupCardState } from '../hooks/useSetupCard';
import { DoneIcon, SetupIcon } from './Icons';
import { headerButtonLiveClass, tapTargetClass } from './sharedClasses';

// The same look as the assistant's (headerButtonClass), its tap area 44px on a phone.
const partClass = `inline-flex cursor-pointer items-center justify-center gap-2 py-2.5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue [&_svg]:-my-0.5 ${tapTargetClass}`;

/**
 * The Setup button beside the assistant's in a game's header (#424): it opens
 * and closes the setup card, which holds the count to pick (#424's count is
 * the card's alone, never the filter's). Once every line is ticked the card
 * has closed and the button is a green "Set up" with a tick, which a tap
 * unticks and opens again.
 */
export default function SetupButton({ setup }: { setup: SetupCardState }) {
  const { open, done } = setup;
  const frame =
    'inline-flex shrink-0 items-stretch justify-center rounded-control border text-[14px] leading-4 font-semibold [transition:background_0.15s,border-color_0.15s] max-sm:flex-[1_1_calc(50%-7px)]';
  if (done) {
    return (
      <button
        type="button"
        onClick={setup.toggle}
        data-focus-target="setup"
        aria-label="Set up, done. Untick everything to set up again"
        className={`${frame} ${partClass} cursor-pointer border-ok-fg bg-blue-bg text-ok-fg hover:bg-blue-tint/12 max-sm:px-3 sm:px-5`}
      >
        <DoneIcon />
        Set up
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={setup.toggle}
      data-focus-target="setup"
      aria-expanded={open}
      {...(open ? { 'aria-controls': 'setup-card' } : {})}
      className={`${frame} ${partClass} ${headerButtonLiveClass} px-3 2xl:px-5`}
    >
      <SetupIcon />
      {open ? 'Close setup' : 'Setup'}
    </button>
  );
}
