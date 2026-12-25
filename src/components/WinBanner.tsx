import { useState, type ReactNode } from 'react';
import { tapFanfare } from '../client/tableSound';
import type { LoggedPlayer } from '../utils/playQueue';
import Confetti from './firstPlayer/Confetti';
import PlaySavedLine from './PlaySavedLine';
import { ScoreIcon } from './ScoreIcons';

/**
 * Every score pad's result banner: a crown drops onto the winner, with confetti when just won
 * (`celebrate`, useJustWon). A tap drops the crown again with confetti and fanfare. The confetti
 * stays behind the words; reduced motion leaves the crown still. `result` is the owner's logged play (#627), saved as shown (PlaySavedLine) only on her
 * signed-in collection score pages.
 */
export default function WinBanner({
  headline,
  detail,
  celebrate = false,
  silent = false,
  result,
}: {
  headline: ReactNode;
  detail?: ReactNode;
  celebrate?: boolean;
  /** A preview's banner: a tap drops the crown with no sound. */
  silent?: boolean;
  result?: readonly LoggedPlayer[];
}) {
  // Each tap keys the crown and confetti afresh, which plays them again.
  const [taps, setTaps] = useState(0);
  return (
    <div className="relative isolate flex flex-col items-center justify-center overflow-hidden rounded-panel border border-win bg-win/10 px-4 py-2 text-center text-text max-sm:flex-1">
      <button
        type="button"
        className="absolute inset-0 cursor-pointer rounded-panel focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue"
        aria-label="Celebrate again"
        onClick={() => {
          if (!silent) tapFanfare();
          setTaps(taps + 1);
        }}
      />
      {(celebrate || taps > 0) && (
        <div className="pointer-events-none absolute inset-0 -z-10">
          <Confetti key={taps} x="50%" y="30%" />
        </div>
      )}
      <span key={taps} className="pointer-events-none relative mb-1 origin-bottom animate-crown-drop text-award-fg">
        <ScoreIcon kind="winner" className="size-10" />
      </span>
      {/* Taps fall through to the button; the saved line's own buttons take theirs. */}
      <div className="pointer-events-none relative flex w-full flex-col items-center" role="status">
        <span className="text-[30px] leading-[1.2] font-bold wrap-anywhere">{headline}</span>
        {detail && <span className="block text-[16px] leading-[1.4] wrap-anywhere text-text2">{detail}</span>}
        {result && (
          <div className="pointer-events-auto">
            <PlaySavedLine players={result} />
          </div>
        )}
      </div>
    </div>
  );
}
