import { useCallback, useMemo, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { useNavigate } from 'react-router';
import { focusTarget } from '../client/focus';
import { useAuth } from '../context/useAuth';
import { useFilter } from '../context/useFilter';
import { useGames } from '../context/useGames';
import type { FilterState, Game } from '../data/types';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { useLastPlays } from '../hooks/useLastPlays';
import { useScrollLock } from '../hooks/useScrollLock';
import { useSectionAfterFilters } from '../hooks/useSectionAfterFilters';
import { whyLine } from '../utils/drawLines';
import { filterGames } from '../utils/filterGames';
import { withFilters, type FilterPatch } from '../utils/filterState';
import { FROM_LIST } from '../utils/fromList';
import { dealWeighted, lastPlayedLine, waitWeight } from '../utils/notLately';
import { playKey } from '../utils/playLog';
import { localDay } from '../utils/playQueue';
import { offeredIn, resolvePick, type Pick } from '../utils/resolvePick';
import { rulebookPath } from '../utils/rulebooks';
import { rulesURL } from '../utils/urls';
import ExternalLink from './ExternalLink';
import { FortuneSky } from './FortuneArt';
import FortuneCard from './FortuneCard';
import FortuneHand, { type CardPlace } from './FortuneHand';
import { DiceIcon } from './Icons';
import { rulesButtonClass } from './fortuneClasses';
import { phoneActionClass, pickButtonClass, pickHeaderClass } from './sharedClasses';

/** The most cards a deal has. */
const HAND = 5;

/** One deal. */
interface Round {
  id: number;
  /** The filters it was dealt under, and how many games they left. */
  state: FilterState;
  games: number;
  /** Those of them not turned over yet this session. */
  from: readonly Game[];
  /** Its random numbers: the hand stays the same draw when the play log comes in and changes the odds. */
  rolls: readonly number[];
  today: string;
}

/** The card turned over, and why it. */
interface Revealed {
  pick: Pick;
  why: string;
  from: CardPlace;
  fallen: CardPlace[];
}

/** A round's cards, by its own random numbers. */
function handOf({ from, rolls, today }: Round, days: ReadonlyMap<string, string> | null): Game[] {
  let at = 0;
  return dealWeighted(
    from,
    HAND,
    (g) => (days ? waitWeight(days.get(playKey(g.slug)), today) : 1),
    () => rolls[at++],
  );
}

/**
 * Pick for us: the fortune draw. Up to five games face down; the one tapped is tonight's. It isn't
 * dealt again until all have been. Phones: bottom bar (`variant="bar"`, PhoneNav), mounted but
 * `hidden` on the wishlist, so picks don't repeat.
 */
export default function RandomPicker({
  variant = 'header',
  hidden = false,
}: {
  variant?: 'header' | 'bar';
  hidden?: boolean;
}) {
  const { state, dispatch, filteredGames } = useFilter();
  const { collection, collectionStatus } = useGames();
  const { admin } = useAuth();
  const navigate = useNavigate();
  const [round, setRound] = useState<Round | null>(null);
  const [revealed, setRevealed] = useState<Revealed | null>(null);
  const [favor, setFavor] = useState(true);
  // The games turned over this session, and the last of them.
  const offeredRef = useRef<ReadonlySet<string>>(new Set());
  const lastRef = useRef<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const open = round !== null;
  const { days, failed } = useLastPlays(open);
  const odds = favor ? days : null;
  const hand = useMemo(() => (round ? handOf(round, odds) : []), [round, odds]);

  const close = useCallback(() => {
    setRound(null);
    setRevealed(null);
    // Filters that leave no games turn the button off, and it can't take focus. The list's heading
    // takes it at once. A frame later, focus would have fallen to the page.
    if (!triggerRef.current!.disabled) triggerRef.current!.focus();
    else focusTarget(document.getElementById('collection')!, 'title', { preventScroll: true });
  }, []);

  const deal = (filters: FilterState) => {
    const pool = filterGames(collection, filters);
    const offered = offeredIn(pool, offeredRef.current, lastRef.current);
    offeredRef.current = offered;
    setRound((was) => ({
      id: (was?.id ?? 0) + 1,
      state: filters,
      games: pool.length,
      from: pool.filter((g) => !offered.has(g.slug)),
      // Two for each card: which game, and where it goes.
      rolls: Array.from({ length: HAND * 2 }, () => Math.random()),
      today: localDay(new Date()),
    }));
    setRevealed(null);
  };

  const flip = (dealt: Round, at: number, places: CardPlace[]) => {
    const game = hand[at];
    offeredRef.current = new Set([...offeredRef.current, game.slug]);
    lastRef.current = game.slug;
    setRevealed({
      pick: resolvePick(game, dealt.state),
      why: whyLine(dealt.state, dealt.games),
      from: places[at],
      fallen: places.filter((_, i) => i !== at),
    });
    toTop();
  };

  // The button pressed goes with its stage: the dialog keeps the focus, and starts from its top.
  const toTop = () => {
    dialogRef.current!.focus({ preventScroll: true });
    dialogRef.current!.scrollTop = 0;
  };

  useScrollLock(open);
  useDialogFocus(dialogRef, open, close);
  useSectionAfterFilters(open, state);

  const disabled = filteredGames.length === 0;

  // A deck's game is named on its own ("Hearts"); an add-on rides with its game.
  const pick = revealed?.pick;
  const sub = pick?.sub;
  const ownGame = sub?.kind === 'card-game';
  const playName = ownGame ? sub.name : (pick?.game.name ?? '');
  // What the dialog and the live region announce, add-on included.
  const spoken = pick ? `Tonight, play — ${sub && !ownGame ? `${playName} with the ${sub.name}` : playName}` : '';

  const viewRules = ({ game, sub: part }: Pick) =>
    game.rules || part?.rules ? (
      <button
        type="button"
        className={rulesButtonClass}
        onClick={() => {
          const to = rulebookPath(game.slug, part?.rules ? part.slug : undefined);
          // Closed before leaving: the scroll lock's cleanup restores the list's offset, which the
          // router saves for Back. Still pinned, the page would read as 0.
          flushSync(close);
          navigate(to, { state: FROM_LIST });
        }}
      >
        View rules
      </button>
    ) : (
      // A game without its own rulebook (one the owner moved) has no rules page: search the web instead.
      <ExternalLink className={rulesButtonClass} href={rulesURL(game.name)}>
        View rules
      </ExternalLink>
    );

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`pick-btn ${pickButtonClass} ${variant === 'bar' ? `phone-action ${phoneActionClass}` : pickHeaderClass}`}
        onClick={() => deal(state)}
        disabled={disabled}
        hidden={hidden}
        // Until the collection is in, there's nothing to pick from, and no
        // filters to blame.
        title={disabled && collectionStatus === 'loaded' ? 'No games match your filters' : undefined}
      >
        {variant === 'bar' && <DiceIcon />}
        Pick for us
      </button>
      {/* Stays mounted at top level so older NVDA+Firefox / VoiceOver combos that ignore late-added
          live regions still hear the pick. */}
      <span className="sr-only" aria-live="polite" aria-atomic="true">
        {spoken}
      </span>

      {/* Outside the phone bar, whose sticky stacking and backdrop blur would trap a fixed
          dialog. */}
      {round &&
        createPortal(
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={spoken || 'Fortune draw'}
            tabIndex={-1}
            className="fixed inset-0 z-1000 overflow-y-auto overscroll-contain bg-bg bg-[radial-gradient(120%_60%_at_50%_48%,var(--color-stage)_0%,var(--color-stage2)_45%,var(--color-bg)_100%)] text-text outline-none"
          >
            <FortuneSky />
            {/* Clips the cards on their way in, which would scroll the dialog. */}
            <div className="relative flex min-h-full overflow-clip">
              {revealed ? (
                <FortuneCard
                  // Each card turned over flies anew.
                  key={round.id}
                  pick={revealed.pick}
                  name={playName}
                  why={revealed.why}
                  lastPlayed={
                    days
                      ? lastPlayedLine(days.get(playKey(revealed.pick.game.slug, ownGame ? sub.slug : '')), round.today)
                      : undefined
                  }
                  from={revealed.from}
                  fallen={revealed.fallen}
                  rules={viewRules(revealed.pick)}
                  onDeal={() => {
                    toTop();
                    deal(round.state);
                  }}
                />
              ) : (
                <FortuneHand
                  round={round.id}
                  dealt={hand.length}
                  games={round.games}
                  state={round.state}
                  favor={
                    admin
                      ? {
                          on: favor,
                          failed,
                          onToggle: () => {
                            setFavor(!favor);
                            deal(round.state);
                          },
                        }
                      : undefined
                  }
                  onFilter={(patch: FilterPatch) => {
                    dispatch({ type: 'SET_FILTERS', payload: patch });
                    deal(withFilters(state, patch));
                  }}
                  onFlip={(at, places) => flip(round, at, places)}
                  onDeal={() => deal(round.state)}
                />
              )}
              <button
                type="button"
                className="group absolute top-[max(8px,env(safe-area-inset-top))] right-2 flex size-11 cursor-pointer items-center justify-center text-text2 outline-none"
                onClick={close}
                aria-label="Close"
              >
                <span className="flex size-8 items-center justify-center rounded-full bg-bg3 text-text2 group-focus-visible:outline-2 group-focus-visible:outline-blue">
                  <svg className="size-3.5" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                    <path d="M2 2l10 10M12 2L2 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                  </svg>
                </span>
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
