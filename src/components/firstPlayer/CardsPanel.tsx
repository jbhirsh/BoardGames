import { useState } from 'react';
import { playFanfare, playPop, unlockSound } from '../../client/tableSound';
import { dealCards } from '../../utils/firstPlayer';
import ActionRow from './ActionRow';
import { panelClass, timerMainClass, timerQuietClass } from '../timerClasses';
import Confetti from './Confetti';
import { playerName, type PanelProps } from './panelTypes';

/**
 * Cards: one face-down card a player, one of them secretly 1st. Each player
 * taps a card in turn; it flips to "Pass it on" or, once, to "1st", which
 * ends the round. The first card is dealt before anyone taps, so the order
 * of picking can't change who is first.
 */
export default function CardsPanel({ players, sound, random, timerHref, names, onPicked }: PanelProps) {
  const [first, setFirst] = useState(() => dealCards(players, random));
  const [flips, setFlips] = useState<number[]>([]);
  const found = flips.includes(first);

  function shuffle() {
    if (sound) unlockSound();
    setFirst(dealCards(players, random));
    setFlips([]);
  }
  function flip(card: number) {
    if (found || flips.includes(card)) return;
    if (sound) {
      unlockSound();
      if (card === first) playFanfare();
      else playPop();
    }
    setFlips([...flips, card]);
    if (card === first) onPicked?.();
  }

  const words = found
    ? `${playerName(names, flips.length - 1)} goes first`
    : `${playerName(names, flips.length)}, pick a card`;
  return (
    <>
      <div className={`${panelClass} justify-between gap-4`}>
        <div
          className="relative grid flex-1 grid-cols-2 gap-3"
          style={{ gridTemplateRows: `repeat(${Math.ceil(players / 2)}, minmax(0, 1fr))` }}
        >
          {found && (
            <Confetti
              x={first % 2 === 0 ? '25%' : '75%'}
              y={`${((Math.floor(first / 2) + 0.5) / Math.ceil(players / 2)) * 100}%`}
            />
          )}
          {Array.from({ length: players }, (_, i) => {
            const turned = flips.includes(i);
            const isFirst = turned && i === first;
            let face = 'border border-border bg-bg2 text-text3';
            if (isFirst)
              face = 'bg-team-3 text-black shadow-[0_0_0_3px_var(--color-surface),0_0_0_6px_var(--color-team-3)]';
            else if (turned) face = 'bg-danger-fill text-on-fill';
            return (
              <button
                key={i}
                type="button"
                onClick={() => flip(i)}
                disabled={found && !turned}
                aria-label={turned ? (isFirst ? 'Card: 1st' : 'Card: Pass it on') : `Card ${i + 1}, face down`}
                className={`grid cursor-pointer place-items-center rounded-xl px-1 text-center text-[14px] leading-tight font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue disabled:cursor-default ${face}`}
              >
                {isFirst ? '1st' : turned ? 'Pass it on' : '?'}
              </button>
            );
          })}
        </div>
        <b className="text-center text-[16px]" role="status">
          {words}
        </b>
      </div>
      <ActionRow timerHref={found ? timerHref : undefined}>
        <button type="button" className={found ? timerQuietClass : timerMainClass} onClick={shuffle}>
          {found ? 'Pick again' : 'Shuffle'}
        </button>
      </ActionRow>
    </>
  );
}
