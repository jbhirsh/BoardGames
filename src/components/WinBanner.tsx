import type { ReactNode } from 'react';
import type { LoggedPlayer } from '../utils/playQueue';
import Confetti from './firstPlayer/Confetti';
import PlaySavedLine from './PlaySavedLine';

/**
 * The result of every score pad: a gold-edged banner, centred, with the
 * result in the display size (22px bold) and the total beneath in the body
 * size, and confetti when the game has just been won (`celebrate`, from
 * useJustWon). No crown: that stays on the winner's own pill or row.
 * `result`, each player's name, total and win, is the play the owner's log
 * keeps (#627): it's saved as the banner shows, with its line beneath
 * (PlaySavedLine), on the score page for a collection game she's signed in
 * for, and nowhere else.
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
