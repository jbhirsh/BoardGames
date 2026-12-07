import type { ReactNode } from 'react';
import Confetti from './firstPlayer/Confetti';

/**
 * The result of every score pad: a gold-edged banner, centred, with the
 * result in the display size (22px bold) and the total beneath in the body
 * size, and confetti when the game has just been won (`celebrate`, from
 * useJustWon). No crown: that stays on the winner's own pill or row.
 */
export default function WinBanner({
  headline,
  detail,
  celebrate = false,
}: {
  headline: ReactNode;
  detail?: ReactNode;
  celebrate?: boolean;
}) {
  return (
    <div
      className="relative flex flex-col items-center justify-center gap-1 rounded-panel border border-win bg-win/10 p-4 text-center text-[22px] font-bold text-text"
      role="status"
    >
      {celebrate && <Confetti x="50%" y="30%" />}
      {headline}
      {detail && <span className="block text-[16px] font-normal text-text2">{detail}</span>}
    </div>
  );
}
