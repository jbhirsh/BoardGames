import { must, present } from '../../shared/must';
import { useEffect, useEffectEvent, useRef, type CSSProperties, type ReactNode } from 'react';
import cardBack from '../assets/fortune/card-back.svg';
import { playDeal } from '../client/tableSound';
import { REDUCED_MOTION, useMediaQuery } from '../hooks/useMediaQuery';
import { DiceIcon } from './Icons';
import { dealButtonClass, fortuneColumnClass, rulesButtonClass } from './fortuneClasses';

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
  'mx-auto my-3 flex flex-wrap justify-center gap-3.5 [--card-w:clamp(72px,min(calc((100dvh-var(--rest))/3.32),calc((100vw-60px)/3)),114px)] max-sm:my-auto max-sm:py-3 sm:max-w-none sm:flex-nowrap sm:gap-5 sm:[--card-w:clamp(84px,calc((100dvh-var(--rest)-20px)/1.66),124px)]';

/** The cards face down. */
interface Cards {
  /** Which deal this is: a new one deals its cards in again. */
  round: number;
  /** How many are dealt. */
  dealt: number;
  /** Card `at` was tapped, with where every card lay. */
  onFlip: (at: number, places: CardPlace[]) => void;
}

function Hand({ round, dealt, onFlip, sound }: Cards & { sound: boolean }) {
  const handRef = useRef<HTMLDivElement>(null);
  const still = useMediaQuery(REDUCED_MOTION);
  // Once a deal, as its cards start to fly: switching the sound never deals it again.
  const dealIn = useEffectEvent(() => {
    if (sound) playDeal(dealt, still);
  });
  useEffect(() => dealIn(), [round]);
  const flip = (at: number) => {
    // The frames, which stay level: each card is turned inside its own.
    const places = [...present(handRef.current).children].map((frame, i) => {
      const { left, top, width, height } = frame.getBoundingClientRect();
      const { turn, fall } = must(LIE[i], 'card lie');
      return { left, top, width, height, turn, fall };
    });
    onFlip(at, places);
  };
  return (
    <div
      key={round}
      ref={handRef}
      role="group"
      aria-label="Face-down cards"
      className={`${handClass} [--rest:222px] ${dealt === 4 ? 'max-w-[calc(var(--card-w)*2+14px)]' : 'max-w-[calc(var(--card-w)*3+28px)]'}`}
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
  );
}

const soundButtonClass =
  'absolute top-[max(8px,env(safe-area-inset-top))] right-14 flex size-11 cursor-pointer items-center justify-center text-text2 outline-none sm:fixed';

/** The speaker: the pick's sound on or off. */
function SoundToggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={on}
      aria-label="Sound"
      className={`group ${soundButtonClass}`}
    >
      <span className="flex size-8 items-center justify-center rounded-full bg-bg3 group-focus-visible:outline-2 group-focus-visible:outline-blue">
        <svg
          className="size-4.5"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M11 5 6 9H3v6h3l5 4z" fill="currentColor" />
          {on ? <path d="M15.5 9a4.2 4.2 0 0 1 0 6M18.3 6.2a8.2 8.2 0 0 1 0 11.6" /> : <path d="m16 9.5 5 5m0-5-5 5" />}
        </svg>
      </span>
    </button>
  );
}

/**
 * The first stage of each way to pick, with its button under it. It holds the fortune cards face
 * down, or a spin in their place.
 */
export default function FortuneHand({
  title,
  line,
  cards,
  stage,
  sound,
  action,
}: {
  title: string;
  /** What it picks from. */
  line: string;
  /** The fortune cards; a spin has a `stage` instead. */
  cards?: Cards;
  stage?: ReactNode;
  sound?: { on: boolean; onToggle: () => void };
  /** The button: Deal again, Spin or Stop. `primary` starts something, in blue. */
  action: { label: string; onPress: () => void; primary?: boolean; busy?: boolean };
}) {
  return (
    <div className={`${fortuneColumnClass} max-sm:my-0 max-sm:min-h-dvh sm:max-w-190`}>
      <div className="sm:text-center">
        <h2
          className={`${sound ? 'mr-24' : 'mr-12'} flex min-h-11 items-center text-[30px] leading-[1.2] font-bold tracking-[-0.5px] text-dark sm:mx-12 sm:justify-center`}
        >
          {title}
        </h2>
        {sound && <SoundToggle on={sound.on} onToggle={sound.onToggle} />}
        {cards && (
          <p className="text-[16px] leading-[1.4] text-stage-text max-xs:text-[14px]">
            Flip a card. Whatever's on it is tonight's game.
          </p>
        )}
      </div>
      {stage && <div className="flex flex-1 flex-col justify-center py-4 [--rest:176px] sm:py-6">{stage}</div>}
      {cards && <Hand {...cards} sound={sound?.on ?? false} />}
      <p role="status" className="text-center text-[14px] leading-[1.45] text-stage-text max-sm:mb-auto">
        {line}
      </p>
      <button
        type="button"
        className={`${action.primary ? `${rulesButtonClass} [&_svg]:size-5` : dealButtonClass} mx-auto mt-3 max-w-92.5`}
        onClick={action.busy ? undefined : action.onPress}
        aria-disabled={action.busy || undefined}
      >
        <DiceIcon />
        {action.label}
      </button>
    </div>
  );
}
