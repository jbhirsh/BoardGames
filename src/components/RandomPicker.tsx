import { lazy, Suspense, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { useNavigate } from 'react-router';
import { playFanfare, tapFanfare, unlockSound } from '../client/tableSound';
import { useAuth } from '../context/useAuth';
import { useFilterResults } from '../context/useFilter';
import { useGames } from '../context/useGames';
import type { FilterState, Game } from '../data/types';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { useLastPlays } from '../hooks/useLastPlays';
import { useSavedState } from '../hooks/useSavedState';
import { useScrollLock } from '../hooks/useScrollLock';
import { dealtLine, spinLine, spinningLine, WAYS, whyLine, type Way } from '../utils/drawLines';
import { filterGames } from '../utils/filterGames';
import { FROM_LIST } from '../utils/fromList';
import { dealWeighted, lastPlayedLine, waitWeight } from '../utils/notLately';
import { playKey } from '../utils/playLog';
import { localDay } from '../utils/playQueue';
import { offeredIn, resolvePick, type Pick } from '../utils/resolvePick';
import { rulebookPath } from '../utils/rulebooks';
import { shuffled } from '../utils/shuffle';
import { rulesURL } from '../utils/urls';
import { SPOTS } from '../utils/wheel';
import ExternalLink from './ExternalLink';
import { FortuneSky } from './FortuneArt';
import FortuneCard from './FortuneCard';
import FortuneHand, { type CardPlace } from './FortuneHand';
import { DiceIcon } from './Icons';
import PickSheet from './PickSheet';
import type SpinStageType from './SpinStage';
import type { SpinPlay } from './SpinStage';
import { rulesButtonClass } from './fortuneClasses';
import { phoneActionClass, pickButtonClass, pickHeaderClass } from './sharedClasses';

// The spins load as the sheet opens, to keep them out of a first visit. Once in, a deal draws
// them at once: a lazy one shows a gap first, code here or not.
let loaded: typeof SpinStageType | undefined;
const loadSpinStage = () =>
  import('./SpinStage').then((module) => {
    loaded = module.default;
    return module;
  });
const LazySpinStage = lazy(loadSpinStage);

/** The most cards a deal has. */
const HAND = 5;
/** The longest the owner's play log is waited for once a way is tapped. */
const LOG_WAIT_MS = 1000;

/** What a hand is dealt from, and by. */
interface Pool {
  /** The games not turned over yet this session. */
  from: readonly Game[];
  /** Its random numbers: the hand stays the same draw when the play log comes in and changes the odds. */
  rolls: readonly number[];
  today: string;
}

/** One deal. */
interface Round extends Pool {
  id: number;
  /** The filters it was dealt under, and how many games they left. */
  state: FilterState;
  games: number;
  /** The way picked, with what its spin runs on. The spotlight's winner is set as it starts. */
  play: { way: 'cards' } | SpinPlay;
  /** What draws a spin, fixed as it is dealt: a swap partway would start it again. */
  Stage: typeof SpinStageType | typeof LazySpinStage;
}

/** The card turned over, and why it. */
interface Revealed {
  pick: Pick;
  why: string;
  from: CardPlace;
  fallen: CardPlace[];
}

/** Each game's odds: by how long it has waited, where the log is in and favored. */
const oddsOf = (days: ReadonlyMap<string, string> | null, today: string) => (g: Game) =>
  days ? waitWeight(days.get(playKey(g.slug)), today) : 1;

/** A round's cards, by its own random numbers. */
function handOf({ from, rolls, today }: Pool, days: ReadonlyMap<string, string> | null): Game[] {
  let at = 0;
  return dealWeighted(from, HAND, oddsOf(days, today), () => rolls[at++]);
}

/** A spin's winner: one draw by the odds, the same for a round however often it's asked. */
function spinWinner({ from, rolls, today }: Pool, days: ReadonlyMap<string, string> | null): Game {
  // A second number places it among the winners, of which there is one.
  return dealWeighted(from, 1, oddsOf(days, today), () => rolls[0])[0];
}

/**
 * Pick for us: a sheet of three ways, then the pick, not offered again until all have been. Phones:
 * bottom bar (`variant="bar"`, PhoneNav), mounted but `hidden` on the wishlist, so picks don't
 * repeat.
 */
export default function RandomPicker({
  variant = 'header',
  hidden = false,
}: {
  variant?: 'header' | 'bar';
  hidden?: boolean;
}) {
  const { state, filteredGames } = useFilterResults();
  const { collection, collectionStatus } = useGames();
  const { admin } = useAuth();
  const navigate = useNavigate();
  const [asking, setAsking] = useState(false);
  // A way tapped while the play log is still on its way.
  const [chosen, setChosen] = useState<Way | null>(null);
  const [round, setRound] = useState<Round | null>(null);
  const [revealed, setRevealed] = useState<Revealed | null>(null);
  const [favor, setFavor] = useState(true);
  const [sound, setSound] = useSavedState('gameroom:spin-sound', true, (v) => (typeof v === 'boolean' ? v : null));
  // The games turned over this session, and the last of them.
  const offeredRef = useRef<ReadonlySet<string>>(new Set());
  const lastRef = useRef<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const open = round !== null;
  const { days, failed } = useLastPlays(asking || open);
  const odds = favor ? days : null;
  const logIn = !admin || !favor || days !== null || failed;
  const hand = useMemo(() => (round ? handOf(round, odds) : []), [round, odds]);

  const close = useCallback(() => {
    setRound(null);
    setRevealed(null);
    triggerRef.current!.focus();
  }, []);
  const dismiss = () => {
    setAsking(false);
    setChosen(null);
  };

  const deal = (way: Way, filters: FilterState) => {
    const pool = filterGames(collection, filters);
    const offered = offeredIn(pool, offeredRef.current, lastRef.current);
    offeredRef.current = offered;
    // Gone since the button was pressed: the filters or the collection changed.
    if (pool.length === 0) return close();
    const dealt = {
      from: pool.filter((g) => !offered.has(g.slug)),
      // Two for each card: which game, and where it goes.
      rolls: Array.from({ length: HAND * 2 }, () => Math.random()),
      today: localDay(new Date()),
    };
    let play: Round['play'];
    if (way === 'light') {
      const winner = spinWinner(dealt, odds);
      const rest = dealWeighted(
        dealt.from.filter((g) => g !== winner),
        SPOTS - 1,
        oddsOf(odds, dealt.today),
        Math.random,
      );
      play = { way, winner, games: shuffled([winner, ...rest], Math.random) };
    } else if (way === 'slot') {
      const games = shuffled(dealt.from, Math.random);
      play = { way, games, lines: games.map((g) => ({ key: g.slug, name: g.name, img: g.img })) };
    } else play = { way };
    setRound((was) => ({
      ...dealt,
      id: (was?.id ?? 0) + 1,
      state: filters,
      games: pool.length,
      play,
      Stage: loaded ?? LazySpinStage,
    }));
    setRevealed(null);
  };

  const begin = (way: Way) => {
    dismiss();
    deal(way, state);
  };
  const beginChosen = useEffectEvent(begin);
  useEffect(() => {
    if (!chosen) return;
    const wait = setTimeout(() => beginChosen(chosen), logIn ? 0 : LOG_WAIT_MS);
    return () => clearTimeout(wait);
  }, [chosen, logIn]);

  const choose = (way: Way) => {
    // In the tap, so a spin that starts by itself is heard. The cards make no sound.
    if (sound && way !== 'cards') unlockSound();
    if (chosen) return;
    if (logIn) begin(way);
    else setChosen(way);
  };

  const reveal = (dealt: Round, game: Game, from: CardPlace, fallen: CardPlace[]) => {
    offeredRef.current = new Set([...offeredRef.current, game.slug]);
    lastRef.current = game.slug;
    setRevealed({ pick: resolvePick(game, dealt.state), why: whyLine(dealt.state, dealt.games), from, fallen });
    toTop();
  };

  // A spin's card grows from the cover it landed on.
  const landed = (dealt: Round, game: Game, cover: HTMLElement, instant: boolean) => {
    const { left, top, width, height } = cover.getBoundingClientRect();
    // With no spin, the tap has only just woken the audio, so the fanfare waits for it. After a spin it
    // plays only if the audio is awake, never at some later tap.
    if (sound) (instant ? tapFanfare : playFanfare)();
    reveal(dealt, game, { left, top, width, height, turn: '0deg', fall: '0px' }, []);
  };

  // The button pressed goes with its stage: the dialog keeps the focus, and starts from its top.
  const toTop = () => {
    dialogRef.current!.focus({ preventScroll: true });
    dialogRef.current!.scrollTop = 0;
  };

  useScrollLock(open);
  useDialogFocus(dialogRef, open, close);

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
        onClick={() => {
          setAsking(true);
          // A load that fails is tried again as the stage renders, which reports it.
          loadSpinStage().catch(() => {});
        }}
        disabled={disabled}
        hidden={hidden}
        // Until the collection is in, there's nothing to pick from, and no
        // filters to blame.
        title={disabled && collectionStatus === 'loaded' ? 'No games match your filters' : undefined}
      >
        {variant === 'bar' && <DiceIcon />}
        Pick for us
      </button>
      {asking && (
        <PickSheet
          line={spinLine(state, filteredGames.length)}
          covers={filteredGames.map((g) => g.img)}
          favor={admin ? { on: favor, failed, onToggle: () => setFavor(!favor) } : undefined}
          onPick={choose}
          onClose={dismiss}
        />
      )}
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
            aria-label={spoken || WAYS[round.play.way]}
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
                  again={round.play.way === 'cards' ? 'Deal again' : 'Spin again'}
                  flat={round.play.way !== 'cards'}
                  onDeal={() => {
                    toTop();
                    deal(round.play.way, round.state);
                  }}
                />
              ) : round.play.way === 'cards' ? (
                <FortuneHand
                  title={WAYS.cards}
                  line={dealtLine(round.state, hand.length, round.games)}
                  cards={{
                    round: round.id,
                    dealt: hand.length,
                    onFlip: (at, places) =>
                      reveal(
                        round,
                        hand[at],
                        places[at],
                        places.filter((_, i) => i !== at),
                      ),
                  }}
                  action={{ label: 'Deal again', onPress: () => deal('cards', round.state) }}
                />
              ) : (
                <Suspense key={round.id}>
                  <round.Stage
                    play={round.play}
                    title={WAYS[round.play.way]}
                    line={spinningLine(round.play.way, round.state, round.from.length, round.games)}
                    sound={sound}
                    onToggleSound={() => {
                      unlockSound();
                      setSound(!sound);
                    }}
                    draw={() => spinWinner(round, odds)}
                    onLand={(game, cover, instant) => landed(round, game, cover, instant)}
                  />
                </Suspense>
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
