// Hogwarts Battle's picker: the game, tapped on the castle with its visitor, and the Heroes playing. A first win opens
// it, stamps the castle, moves on to the next game and closes.
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import CampaignCastle from './CampaignCastle';
import { Capsule, Face, Peek, Person, unseenKeyClass } from './pickerParts';
import { GAME_WINDOWS } from '../data/castleDrawing';
import { useCampaignRecord } from '../hooks/useCampaignRecord';
import { useHeroFaces, useScene, type HeroFaces, type HogwartsScene } from '../hooks/useScene';
import type { CampaignPickerState } from '../hooks/useCampaignPicker';
import { GAME_COUNT, HEROES, type Hero } from '../utils/campaignPicker';
import { GAMES, isWon, nextGame, type Attempt } from '../utils/hogwartsCampaign';
import { must, present } from '../../shared/must.ts';

/** When the stamp moves on to the next game, and when the sheet closes, in ms after a win. */
const MOVES_ON = 900;
const CLOSES = 4200;
/** How long a Hero just picked keeps making its move. */
const LIVELY = 900;

/** The castle, with the game's visitor coming in to cast at its window. */
function Castle({
  scene,
  game,
  attempts,
  win,
  onPick,
}: {
  scene: HogwartsScene | null;
  game: number;
  attempts: readonly Attempt[];
  /** The game being stamped as won, or null. */
  win: number | null;
  onPick: (n: number) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const duel = useRef<ReturnType<HogwartsScene['duel']> | null>(null);
  const won = isWon(attempts, must(GAMES[game - 1]));
  const at = useEffectEvent(() => {
    const { cx, top } = must(GAME_WINDOWS[game - 1]);
    scene?.enchant(present(present(host.current).querySelector('svg')));
    duel.current?.front();
    duel.current?.at(game, [cx, top + 14.5], won);
    // Nobody visits while the castle is being stamped.
    if (win !== null) duel.current?.calm();
  });
  useEffect(() => {
    if (!scene) return;
    const box = present(host.current);
    const svg = present(box.querySelector('svg'));
    const made = scene.duel(svg);
    duel.current = made;
    const clock = scene.clock(box, (s) => made.tick(s));
    made.open();
    at();
    clock.start();
    return () => {
      clock.stop();
      svg.querySelector('[data-duel]')?.remove();
    };
  }, [scene]);
  useEffect(() => {
    at();
  }, [game, won, attempts, win]);
  return (
    <div ref={host} className="relative">
      <CampaignCastle
        attempts={attempts}
        selected={`game-${game}`}
        stamped={win === null ? null : must(GAMES[win - 1]).id}
        onPick={(id) => onPick(must(GAMES.find((g) => g.id === id)).n)}
      />
      {/* always there, so a screen reader hears the win arrive */}
      <p role="status" className="pointer-events-none absolute inset-x-0 top-[44%] flex justify-center">
        {win !== null && (
          <span className="animate-seal-stamp rounded-panel border border-border bg-surface px-5 py-3 text-[16px] font-semibold text-ok-fg shadow-(--shadow-lg)">
            Game {win} won
          </span>
        )}
      </p>
    </div>
  );
}

function Open({
  picker,
  game,
  attempts,
  faces,
  win,
  onGame,
  onPlayers,
}: {
  picker: CampaignPickerState;
  game: number;
  attempts: readonly Attempt[];
  faces: HeroFaces | null;
  win: number | null;
  onPlayers: (n: number) => void;
  onGame: (n: number) => void;
}) {
  const scene = useScene('hogwarts');
  const [lively, setLively] = useState<Hero | null>(null);
  // Resting a Hero who isn't moving changes nothing.
  useEffect(() => {
    const rest = setTimeout(() => setLively(null), LIVELY);
    return () => clearTimeout(rest);
  }, [lively]);
  const toggle = (hero: Hero) => {
    const on = picker.heroes.includes(hero);
    // The game takes at least two.
    if (on && picker.heroes.length < 3) return;
    const heroes = on ? picker.heroes.filter((h) => h !== hero) : [...picker.heroes, hero];
    picker.setHeroes(heroes);
    onPlayers(heroes.length);
    setLively(on ? null : hero);
  };
  return (
    // The Heroes react to who is on the castle (scene.css).
    <div data-castle-picker className="contents">
      <div className="relative">
        <Castle scene={scene} game={game} attempts={attempts} win={win} onPick={onGame} />
        {/* The windows are tapped on the picture; these are the same seven for a keyboard or screen reader. */}
        <div role="group" aria-label="Game">
          {GAMES.map((g) => (
            <button
              key={g.id}
              type="button"
              className={unseenKeyClass}
              aria-pressed={game === g.n}
              onClick={() => onGame(g.n)}
            >
              {g.name}
            </button>
          ))}
        </div>
      </div>
      <div role="group" aria-label="Who’s playing" className="flex gap-2">
        {HEROES.map((h) => (
          <Person
            key={h.key}
            name={h.name}
            art={faces?.[h.key]}
            on={picker.heroes.includes(h.key)}
            lively={lively === h.key}
            onClick={() => toggle(h.key)}
          />
        ))}
      </div>
    </div>
  );
}

export default function HogwartsPicker({
  picker,
  game,
  win,
  onGame,
  onPlayers,
  onWinShown,
}: {
  picker: CampaignPickerState;
  /** The campaign game whose rulebook is on screen. */
  game: number;
  /** The game just won for the first time, to stamp, or null. */
  win: number | null;
  onGame: (n: number) => void;
  onPlayers: (n: number) => void;
  onWinShown: () => void;
}) {
  const { admin, ready, attempts } = useCampaignRecord();
  const faces = useHeroFaces();
  const [open, setOpen] = useState(false);
  const next = ready ? nextGame(attempts)?.n : undefined;
  const show = (now: boolean) => {
    setOpen(now);
    if (!now) onWinShown();
  };
  const moveOn = useEffectEvent((n: number) => onGame(n));
  const close = useEffectEvent(() => show(false));
  useEffect(() => {
    if (win === null) return;
    const on = setTimeout(() => moveOn(win + 1), MOVES_ON);
    const off = setTimeout(() => close(), CLOSES);
    return () => {
      clearTimeout(on);
      clearTimeout(off);
    };
  }, [win]);
  const wins = GAMES.filter((g) => isWon(attempts, g)).length;
  const crew = HEROES.filter((h) => picker.heroes.includes(h.key));
  return (
    <>
      <Capsule
        title={`Game ${game}`}
        detail={
          <>
            <span className="sr-only">with {crew.map((h) => h.name).join(' and ')}</span>
            {faces && (
              <span aria-hidden="true" className="flex *:not-first:-ml-1.5">
                {crew.map((h) => (
                  <Face key={h.key} art={faces[h.key]} className="size-5.5" />
                ))}
              </span>
            )}
          </>
        }
        heading="Hogwarts Campaign"
        aside={
          admin && (
            <span className="text-[12px] font-semibold whitespace-nowrap text-blue">
              {wins} of {GAME_COUNT} won
            </span>
          )
        }
        open={open || win !== null}
        onOpen={show}
      >
        <Open
          picker={picker}
          game={game}
          attempts={attempts}
          faces={faces}
          win={win}
          onGame={onGame}
          onPlayers={onPlayers}
        />
      </Capsule>
      {next !== undefined && game !== next && (
        <Peek
          text={isWon(attempts, must(GAMES[game - 1])) ? 'You won this one.' : 'Looking ahead.'}
          back={`Back to Game ${next}`}
          onBack={() => onGame(next)}
        />
      )}
    </>
  );
}
