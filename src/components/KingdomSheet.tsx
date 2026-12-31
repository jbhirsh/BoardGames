import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useKingdomPictures } from '../hooks/useKingdomPictures';
import { KINGDOM_LIST, KINGDOM_SIZE, setsFor, sortCards, type KingdomSort } from '../utils/kingdomCards';
import { FilterIcon } from './Icons';
import KingdomCardDialog from './KingdomCardDialog';
import KingdomHand from './KingdomHand';
import KingdomPicker from './KingdomPicker';
import SheetFrame from './SheetFrame';
import { sheetMainClass } from './formClasses';
import { tapTargetClass } from './sharedClasses';
import { present } from '../../shared/must.ts';

/** How long the word on an 11th card stays up, in ms. */
const FULL_FOR = 4000;

/**
 * Dominion's Kingdom cards pop-up on the setup card, "Recommended" for New players. Every card is in
 * rows, and the chosen ones are a hand at its foot, in the list's order. The pad scores the scoring
 * picks.
 */
export default function KingdomSheet({
  picked,
  onChange,
  expansion,
  title,
  onClose,
}: {
  picked: string[];
  expansion: boolean;
  title: string;
  onChange: (picked: string[]) => void;
  onClose: () => void;
}) {
  const pictures = useKingdomPictures(true);
  const [only, setOnly] = useState(false);
  const [sort, setSort] = useState<KingdomSort>('name');
  const [looking, setLooking] = useState<string | null>(null);
  /** Counts the taps on an 11th card, so each one shows the word anew. */
  const [refused, setRefused] = useState(0);
  // Picks from a set this page doesn't show stay with the game, and out of the count.
  const hand = sortCards(
    KINGDOM_LIST.filter((c) => picked.includes(c.name) && setsFor(expansion).includes(c.set)),
    sort,
  );
  const held = hand.find((c) => c.name === looking);

  const remove = (name: string) => onChange(picked.filter((n) => n !== name));
  const toggle = (name: string) => {
    if (picked.includes(name)) remove(name);
    else if (hand.length >= KINGDOM_SIZE) setRefused(refused + 1);
    else onChange([...picked, name]);
  };
  useEffect(() => {
    if (!refused) return;
    const timer = setTimeout(() => setRefused(0), FULL_FOR);
    return () => clearTimeout(timer);
  }, [refused]);
  // A card taken out of the hand takes its button, and the focus, with it.
  const done = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (document.activeElement === document.body) present(done.current).focus({ preventScroll: true });
  }, [picked]);

  return (
    <>
      <SheetFrame
        title={title}
        size="xl"
        onClose={onClose}
        className={hand.length ? 'scroll-pb-58 pb-58! sm:scroll-pb-64 sm:pb-64!' : 'scroll-pb-22 pb-22!'}
        aside={
          <>
            <span role="status" className="sr-only">
              {hand.length} of {KINGDOM_SIZE} chosen
            </span>
            <button
              type="button"
              aria-pressed={only}
              onClick={() => setOnly(!only)}
              className={`relative inline-flex h-7 cursor-pointer items-center gap-2 rounded-full border px-2.5 text-[14px] leading-none font-medium ${tapTargetClass} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${only ? 'border-blue/70 bg-blue-bg text-blue' : 'border-border text-text2'}`}
            >
              <span className="sr-only">Show only chosen cards,</span>{' '}
              <span>
                {hand.length} of {KINGDOM_SIZE}
              </span>
              <FilterIcon />
            </button>
          </>
        }
        floating
        footer={
          <>
            {refused > 0 && hand.length >= KINGDOM_SIZE && (
              <p
                key={refused}
                role="alert"
                className="absolute inset-x-0 bottom-full mx-auto mb-2 max-w-90 rounded-control bg-bg3 px-4 py-3 text-center text-[14px] text-text shadow-(--shadow-md)"
              >
                You have {KINGDOM_SIZE}. Take one out to add another.
              </p>
            )}
            {hand.length > 0 && <KingdomHand cards={hand} pictures={pictures} onLook={setLooking} onRemove={remove} />}
            <div className="pointer-events-auto relative z-20 mx-auto w-40">
              <button type="button" ref={done} className={sheetMainClass} onClick={onClose}>
                Done
              </button>
            </div>
          </>
        }
      >
        <KingdomPicker
          picked={picked}
          pictures={pictures}
          sort={sort}
          onSort={setSort}
          onChange={onChange}
          onToggle={toggle}
          expansion={expansion}
          onlyChosen={only}
        />
      </SheetFrame>
      {held && (
        <KingdomCardDialog
          card={held}
          picture={pictures?.get(held.name)}
          onClose={() => setLooking(null)}
          onRemove={() => {
            setLooking(null);
            remove(held.name);
          }}
        />
      )}
    </>
  );
}
