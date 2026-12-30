import { present } from '../../shared/must';
import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import cardBack from '../assets/fortune/card-back.svg';
import type { Pick } from '../utils/resolvePick';
import type { CardPlace } from './FortuneHand';
import { FortuneRays, FortuneSparkles } from './FortuneArt';
import { ClockIcon, DiceIcon, UserIcon } from './Icons';
import { dealButtonClass, fortuneColumnClass } from './fortuneClasses';

const factClass = 'flex items-center gap-1.25 [&_svg]:size-3.75';

/**
 * The result of every way to pick. The card tapped flies up and turns over to tonight's game, and
 * the others fall away. A spin's cover grows into it (`flat`). With less motion asked for, it is
 * simply there.
 */
export default function FortuneCard({
  pick: { game, sub },
  name,
  why,
  lastPlayed,
  from,
  fallen,
  rules,
  again,
  flat = false,
  onDeal,
}: {
  pick: Pick;
  /** What to play: a deck's game by its own name. */
  name: string;
  why: string;
  /** When it was last played, for the owner. */
  lastPlayed?: string;
  from: CardPlace;
  fallen: readonly CardPlace[];
  /** View rules. */
  rules: ReactNode;
  /** The second button's words. */
  again: string;
  /** It grows from a spin's cover rather than turning over from a card. */
  flat?: boolean;
  onDeal: () => void;
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const flyRef = useRef<HTMLDivElement>(null);
  // Before the first paint: how far off, and how small, the card starts its flight.
  useLayoutEffect(() => {
    const to = present(frameRef.current).getBoundingClientRect();
    const { style } = present(flyRef.current);
    style.setProperty('--turn', from.turn);
    style.setProperty('--fly-x', `${from.left + from.width / 2 - to.left - to.width / 2}px`);
    style.setProperty('--fly-y', `${from.top + from.height / 2 - to.top - to.height / 2}px`);
    style.setProperty('--fly-scale', `${from.width / to.width}`);
  }, [from]);
  const shown = sub ?? game;
  return (
    <>
      <div aria-hidden="true" className="hidden motion-safe:block">
        {fallen.map(({ turn, fall, ...place }, i) => (
          <img
            key={i}
            src={cardBack}
            alt=""
            className="pointer-events-none fixed animate-fortune-fall rounded-[10%/6%] opacity-0"
            style={
              { ...place, '--turn': turn, '--fall-x': fall, animationDelay: `${0.04 + i * 0.05}s` } as CSSProperties
            }
          />
        ))}
      </div>
      <div className={fortuneColumnClass}>
        <p
          className="relative mx-12 mt-3 text-center text-[14px] leading-[1.45] font-semibold tracking-[2px] text-gold-text uppercase motion-safe:animate-fortune-rise"
          aria-hidden="true"
        >
          Tonight, play
        </p>
        <div
          ref={frameRef}
          className="relative mx-auto mt-2.5 h-[clamp(360px,calc(100dvh-220px),520px)] min-h-[22em] w-full max-w-78.5"
        >
          <FortuneRays />
          <FortuneSparkles />
          <div ref={flyRef} className="absolute inset-0 perspective-[1100px] motion-safe:animate-fortune-fly">
            {!flat && (
              <img
                src={cardBack}
                alt=""
                className="absolute inset-0 size-full rounded-[32px] opacity-0 motion-safe:animate-fortune-back"
              />
            )}
            <div
              className={`pick-card absolute inset-0 flex flex-col items-center overflow-x-hidden overflow-y-auto rounded-[30px] bg-surface px-6.5 pt-6.5 pb-5.5 text-center shadow-(--shadow-card-front) ${flat ? '' : 'motion-safe:animate-fortune-front'}`}
            >
              <span
                className="pointer-events-none absolute inset-2.25 rounded-[22px] border-2 border-gold"
                aria-hidden="true"
              />
              {/* With no art in this build, its place stays empty. Long names take their room from it. */}
              <span className="flex min-h-0 w-full flex-1 justify-center" aria-hidden="true">
                {game.img ? (
                  <img
                    src={game.img}
                    alt=""
                    className="aspect-square h-full max-h-65.5 rounded-[14px] border border-border bg-art-matte object-cover filter-(--art-dim)"
                  />
                ) : (
                  <span className="aspect-square h-full max-h-65.5 rounded-[14px] bg-bg2" />
                )}
              </span>
              <h2 className="pick-name mt-3 text-[22px] leading-[1.15] font-bold tracking-[-0.4px] text-dark">
                {name}
              </h2>
              {sub && (
                <p className="mt-1 text-[14px] leading-tight font-semibold text-blue">
                  {sub.kind === 'card-game' ? `Played with the ${game.name}` : `with the ${sub.name}`}
                </p>
              )}
              <p className="mt-2 flex items-center gap-4 text-[14px] text-text2">
                <span className={factClass}>
                  <UserIcon />
                  {shown.players === '1' ? '1 player' : `${shown.players} players`}
                </span>
                <span className={factClass}>
                  <ClockIcon />
                  {shown.dur}
                </span>
              </p>
              <p className="mt-2 mb-3 text-[16px] leading-[1.35] text-text">{shown.short}</p>
              {lastPlayed && (
                <p className="flex min-h-8.5 items-center gap-1.75 rounded-full bg-gold/14 px-3.5 text-[14px] font-semibold text-award-fg [&_svg]:size-4">
                  <ClockIcon />
                  {lastPlayed}
                </p>
              )}
              <span
                className="absolute inset-y-0 left-0 w-[55%] bg-linear-90 from-transparent via-gold/40 to-transparent opacity-0 motion-safe:animate-fortune-sweep"
                aria-hidden="true"
              />
            </div>
          </div>
        </div>
        <div className="relative mx-auto w-full max-w-92.5 motion-safe:animate-fortune-rise">
          <p className="my-3 text-center text-[14px] leading-[1.45] text-stage-text">{why}</p>
          {rules}
          <button type="button" className={`${dealButtonClass} mt-3`} onClick={onDeal}>
            <DiceIcon />
            {again}
          </button>
        </div>
      </div>
    </>
  );
}
