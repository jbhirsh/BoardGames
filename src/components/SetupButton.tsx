import type { SetupCardState } from '../hooks/useSetupCard';
import { ChevronIcon, DoneIcon, SetupIcon } from './Icons';
import { headerButtonLiveClass, tapTargetClass } from './sharedClasses';

// The buttons inside the one the header draws: the same look as the
// assistant's (headerButtonClass), the Setup label and the count each their
// own tap area, 44px on a phone, and a hairline between them.
const partClass = `inline-flex items-center justify-center gap-2 py-2.5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue [&_svg]:-my-0.5 ${tapTargetClass}`;

/**
 * The Setup button beside the assistant's in a game's header (#424). It
 * reads "Setup" with the player count beside it ("4", tapped to change it:
 * the card's count only, never the filter's); a card that has no count yet
 * has the label alone and asks for one when it opens. Once every line is
 * ticked the card has closed and the button is a green "Set up" with a tick,
 * which a tap unticks and opens again.
 */
export default function SetupButton({ setup }: { setup: SetupCardState }) {
  const { open, players, picking, done } = setup;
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
    <div className={`${frame} ${headerButtonLiveClass}`}>
      <button
        type="button"
        onClick={setup.toggle}
        data-focus-target="setup"
        aria-expanded={open}
        {...(open ? { 'aria-controls': 'setup-card' } : {})}
        className={`${partClass} min-w-0 pr-4 pl-3 sm:pl-5`}
      >
        <SetupIcon />
        Setup
      </button>
      {players !== null && (
        <button
          type="button"
          onClick={setup.pick}
          aria-expanded={picking}
          {...(open ? { 'aria-controls': 'setup-card' } : {})}
          aria-label={`Players: ${players}. Change`}
          className={`${partClass} relative gap-1 pr-3 pl-4 before:absolute before:top-1/2 before:left-0 before:h-5 before:w-px before:-translate-y-1/2 before:bg-blue before:content-[''] sm:pr-5`}
        >
          {players}
          <ChevronIcon />
        </button>
      )}
    </div>
  );
}
