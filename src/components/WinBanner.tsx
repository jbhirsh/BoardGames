import type { ReactNode } from 'react';
import type { LoggedPlayer } from '../utils/playQueue';
import Confetti from './firstPlayer/Confetti';
import PlaySavedLine from './PlaySavedLine';

/**
 * Every score pad's result banner with confetti when just won (`celebrate`, useJustWon); no crown
 * here. `result` is the owner's logged play (#627), saved as shown (PlaySavedLine) only on her
 * signed-in collection score pages.
 */
export default function WinBanner({
  headline,
  detail,
  celebrate = false,
  result,
}: {
  headline: ReactNode;
  detail?: ReactNode;
  celebrate?: boolean;
  result?: readonly LoggedPlayer[];
}) {
  return (
    <div
      className="relative flex flex-col items-center justify-center gap-1 rounded-panel border border-win bg-win/10 p-4 text-center text-[22px] font-bold text-text"
      role="status"
    >
      {celebrate && <Confetti x="50%" y="30%" />}
      {headline}
      {detail && <span className="block text-[16px] font-normal text-text2">{detail}</span>}
      {result && <PlaySavedLine players={result} />}
    </div>
  );
}
