import { useId, useRef, type CSSProperties } from 'react';
import cardBack from '../assets/fortune/card-back.svg';
import type { FilterState } from '../data/types';
import type { FilterPatch } from '../utils/filterState';
import { dealtLine } from '../utils/drawLines';
import FortuneFilters from './FortuneFilters';
import { DiceIcon } from './Icons';
import { dealButtonClass, fortuneColumnClass } from './fortuneClasses';

/** Where a face-down card lay on the screen, how it was turned, and how far aside it falls. */
export interface CardPlace {
  left: number;
  top: number;
  width: number;
  height: number;
  turn: string;
  fall: string;
}

/** How each card lies, how far aside it's dealt from (in card widths), and how far aside it falls. */
const LIE = [
  { turn: '-5deg', from: '113%', fall: '-90px' },
  { turn: '1deg', from: '0%', fall: '20px' },
  { turn: '5deg', from: '-113%', fall: '90px' },
  { turn: '-3deg', from: '60%', fall: '-50px' },
  { turn: '4deg', from: '-60%', fall: '60px' },
];

/**
 * Three cards and then two on a phone, as big as leaves the rest (--rest tall) in view. One row where
 * it's wide.
 */
const handClass =
  'mx-auto my-3 flex flex-wrap justify-center gap-3.5 [--card-w:clamp(72px,min(calc((100dvh-var(--rest))/3.32),calc((100vw-60px)/3)),108px)] sm:max-w-none sm:flex-nowrap sm:gap-5 sm:[--card-w:clamp(84px,calc((100dvh-var(--rest)-20px)/1.66),124px)]';

/** The owner's switch: a card that is all one button. */
function FavorSwitch({ on, note, onToggle }: { on: boolean; note: string; onToggle: () => void }) {
  const id = useId();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-labelledby={`${id}-name`}
      aria-describedby={`${id}-note`}
      onClick={onToggle}
      className="mx-auto mt-3 flex w-full max-w-92.5 cursor-pointer items-center gap-3.5 rounded-panel border border-field bg-surface px-4 py-2.5 text-left shadow-(--shadow-sm) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
    >
      <span className="flex-1">
        <span
          id={`${id}-name`}
          className="block text-[14px] leading-tight font-semibold text-text [@media(min-height:800px)]:text-[16px]"
        >
          Favor games we haven't played lately
        </span>
        <span id={`${id}-note`} className="mt-0.75 block text-[14px] leading-[1.35] text-text2">
          {note}
        </span>
      </span>
      <span
        aria-hidden="true"
        className={`h-7.75 w-12.75 flex-none rounded-full p-0.5 [transition:background_0.2s] ${on ? 'bg-blue-fill' : 'bg-field'}`}
      >
        <span
          className={`block size-6.75 rounded-full bg-white shadow-(--shadow-sm) [transition:transform_0.2s] ${on ? 'translate-x-5' : ''}`}
        />
      </span>
    </button>
  );
}

/** The fortune draw's first stage: the filters, the cards face down, and Deal again. */
export default function FortuneHand({
  round,
  dealt,
  games,
  state,
  favor,
  onFilter,
  onFlip,
  onDeal,
}: {
  /** Which deal this is: a new one deals its cards in again. */
  round: number;
  /** How many cards are dealt, and from how many games. */
  dealt: number;
  games: number;
  state: FilterState;
  /** The owner's "Favor games we haven't played lately"; nobody else has it. */
  favor?: { on: boolean; failed: boolean; onToggle: () => void };
  onFilter: (patch: FilterPatch) => void;
  /** Card `at` was tapped, with where every card lay. */
  onFlip: (at: number, places: CardPlace[]) => void;
  onDeal: () => void;
}) {
  const handRef = useRef<HTMLDivElement>(null);
  const flip = (at: number) => {
    // The frames, which stay level: each card is turned inside its own.
    const places = [...handRef.current!.children].map((frame, i) => {
      const { left, top, width, height } = frame.getBoundingClientRect();
      return { left, top, width, height, turn: LIE[i].turn, fall: LIE[i].fall };
    });
    onFlip(at, places);
  };
  return (
    <div className={`${fortuneColumnClass} max-sm:mt-0 sm:max-w-190`}>
      <div className="sm:text-center">
        <h2 className="mr-12 flex min-h-11 items-center text-[30px] leading-[1.2] font-bold tracking-[-0.5px] text-dark sm:mx-12 sm:justify-center">
          Fortune draw
        </h2>
        <p className="text-[16px] leading-[1.4] text-stage-text max-xs:text-[14px]">
          Flip a card. Whatever's on it is tonight's game.
        </p>
      </div>
      <FortuneFilters state={state} onChange={onFilter} />
      {dealt > 0 && (
        <div
          key={round}
          ref={handRef}
          role="group"
          aria-label="Face-down cards"
          className={`${handClass} ${favor ? '[--rest:394px]' : '[--rest:310px]'} ${dealt === 4 ? 'max-w-[calc(var(--card-w)*2+14px)]' : 'max-w-[calc(var(--card-w)*3+28px)]'}`}
        >
          {LIE.slice(0, dealt).map(({ turn, from }, i) => (
            <div key={i} className="aspect-314/520 w-(--card-w) flex-none">
              <button
                type="button"
                aria-label={`Flip card ${i + 1} of ${dealt}`}
                onClick={() => flip(i)}
                style={{ '--turn': turn, '--deal-x': from, animationDelay: `${i * 0.11}s` } as CSSProperties}
                className="relative block size-full transform-[rotate(var(--turn))] cursor-pointer overflow-hidden rounded-[10%/6%] bg-card-back shadow-(--shadow-card-back) focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-blue motion-safe:animate-fortune-deal"
              >
                <img src={cardBack} alt="" className="size-full" />
                <span
                  className="absolute inset-y-0 left-0 w-[45%] transform-[translateX(-130%)] bg-linear-90 from-transparent via-white/40 to-transparent motion-safe:animate-fortune-foil"
                  style={{ animationDelay: `${1.2 + i * 0.22}s` }}
                />
              </button>
            </div>
          ))}
        </div>
      )}
      <p
        role="status"
        className={`text-center text-[14px] leading-[1.45] text-stage-text ${dealt > 0 ? '' : 'mt-10 mb-8'}`}
      >
        {dealtLine(state, dealt, games)}
      </p>
      {favor && (
        <FavorSwitch
          on={favor.on}
          onToggle={favor.onToggle}
          note={
            favor.failed
              ? "The play log didn't load, so every game has the same odds."
              : 'The longer a game has waited, the better its odds.'
          }
        />
      )}
      <button
        type="button"
        className={`${dealButtonClass} mx-auto mt-3 max-w-92.5`}
        onClick={onDeal}
        disabled={games === 0}
      >
        <DiceIcon />
        Deal again
      </button>
    </div>
  );
}
