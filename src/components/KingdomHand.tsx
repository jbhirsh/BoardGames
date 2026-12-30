import { useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { useIsPhone } from '../hooks/useIsPhone';
import { REDUCED_MOTION, useMediaQuery } from '../hooks/useMediaQuery';
import type { KingdomCardInfo } from '../utils/kingdomCards';
import { handPlaces, type Place } from '../utils/kingdomHand';
import KingdomCard, { cardCornerClass } from './KingdomCard';
import { must, present } from '../../shared/must.ts';

/** The pop-up's inside, in px, that the hand's places are for: on a 402px phone, and at its widest. */
const HELD_IN = { phone: 362, wide: 918 };

/** How long a card takes to its new place, in ms, as `spotClass` has it. */
const SLIDE = 250;

const spotClass =
  'absolute top-3 left-1/2 -ml-9 w-18 transition-transform duration-250 ease-[ease-out] motion-reduce:transition-none sm:-ml-11 sm:w-22';

/**
 * The chosen cards, held as a fan in the list's order. A card under the mouse or in focus shows
 * whole with a minus, and the others move aside. A press brings it up.
 */
export default function KingdomHand({
  cards,
  pictures,
  onLook,
  onRemove,
}: {
  /** Left to right. */
  cards: readonly KingdomCardInfo[];
  pictures: ReadonlyMap<string, string> | null;
  onLook: (name: string) => void;
  onRemove: (name: string) => void;
}) {
  const wide = !useIsPhone();
  const [over, setOver] = useState<string | null>(null);
  const open = cards.findIndex((c) => c.name === over);
  const places = handPlaces(cards.length, open, wide);
  const spots = cards.map((card, i) => ({ card, i, at: must(places[i]) }));
  // Narrower than the hand's own width, its cards close up.
  const px = `min(1px, ${100 / HELD_IN[wide ? 'wide' : 'phone']}cqw)`;
  const placed = ({ x, y, turn }: Place) => `translate(calc(${x} * ${px}), ${y}px) rotate(${turn}deg)`;
  const move = (at: Place, zIndex: number): CSSProperties => ({ transform: placed(at), zIndex });

  const group = useRef<HTMLDivElement>(null);
  const still = useMediaQuery(REDUCED_MOTION);
  /** Each card's last place, left to right. */
  const last = useRef(new Map<string, string>());
  // A sort moves the cards in the page too, so Tab goes left to right. That ends a transition, so slide them here.
  useLayoutEffect(() => {
    const now = new Map(spots.map(({ card, at }) => [card.name, placed(at)]));
    const [before, after] = [last.current, now].map((m, i, all) =>
      [...m.keys()].filter((n) => must(all[1 - i]).has(n)),
    );
    if (!still && must(before).join() !== must(after).join())
      for (const [i, el] of present(group.current).querySelectorAll(':scope > div').entries()) {
        const { name } = must(cards[i]);
        el.animate(
          { transform: [must(last.current.get(name)), must(now.get(name))] },
          { duration: SLIDE, easing: 'ease-out' },
        );
      }
    last.current = now;
  });
  return (
    <div
      ref={group}
      role="group"
      aria-label="Your Kingdom"
      className="@container relative h-37 w-full sm:h-43"
      onPointerLeave={(e) => !byKeyboard(e) && setOver(null)}
      // Not per card: the next one opens as it takes focus. Taking the last one's minus away any sooner loses it.
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOver(null)}
    >
      {/* The sheet's own color behind the hand, soft at its edges, so the list doesn't show through.
          Always A to Z, so each slides with its card. */}
      {[...spots]
        .sort((a, b) => a.card.title.localeCompare(b.card.title))
        .map(({ card, at }) => (
          <span
            key={card.name}
            aria-hidden="true"
            className={`${spotClass} aspect-600/936 rounded-xl bg-surface shadow-[0_0_16px_14px_var(--color-surface)]`}
            style={move(at, 0)}
          />
        ))}
      {spots.map(({ card, i, at }) => (
        <div
          key={card.name}
          className={`${spotClass} pointer-events-auto`}
          style={move(at, i === open ? cards.length + 1 : i + 1)}
          onPointerEnter={(e) => e.pointerType === 'mouse' && !byKeyboard(e) && setOver(card.name)}
          onFocus={(e) => e.target.matches(':focus-visible') && setOver(card.name)}
        >
          <button
            type="button"
            aria-label={`Look at ${card.title}`}
            onClick={() => onLook(card.name)}
            data-lint-ok="overlapping: Jess 2026-12-28 approved the chosen cards held as a fan, each lying over the last"
            className={`relative block w-full cursor-pointer shadow-(--shadow-md) ${cardCornerClass} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue`}
          >
            {/* Where the card lay before it stood up. Without it, a pointer at a card's edge would fall off the card. */}
            <span
              aria-hidden="true"
              className="absolute -inset-x-1.5 top-0 -bottom-6 transition-transform duration-250 ease-[ease-out] motion-reduce:transition-none"
              style={i === open ? restingUnder(must(handPlaces(cards.length, -1, wide)[i]), at, px) : undefined}
            />
            <KingdomCard card={card} picture={pictures?.get(card.name)} />
          </button>
          {i === open && (
            <button
              type="button"
              aria-label={`Remove ${card.title}`}
              // Pressing it would take focus from its card, whose blur takes the minus away before the click.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onRemove(card.name)}
              className="absolute -top-2.5 -right-2.5 grid size-5 cursor-pointer place-items-center rounded-full bg-text text-surface ring-2 ring-surface transition-[transform,opacity] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue motion-reduce:transition-none sm:size-6 starting:scale-50 starting:opacity-0 can-hover:hover:scale-115"
            >
              <svg
                width="12"
                height="12"
                viewBox="0 0 12 12"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M2.5 6h7" />
              </svg>
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

/** The resting place as seen from the open card, which stands straight at the top. */
const restingUnder = (rest: { x: number; y: number; turn: number }, at: { x: number }, px: string): CSSProperties => ({
  transform: `translate(calc(${rest.x - at.x} * ${px}), ${rest.y}px) rotate(${rest.turn}deg)`,
});

/** While the keyboard is in the hand, cards sliding under a resting mouse must not take its minus away. */
const byKeyboard = (e: PointerEvent) =>
  present(e.currentTarget.closest('[role="group"]')).querySelector(':focus-visible') !== null;
