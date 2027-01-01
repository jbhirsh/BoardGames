import { useEffect, useRef, useState } from 'react';
import CastleBuildings from './CastleBuildings';
import CastleFlyers from './CastleFlyers';
import CastleLake from './CastleLake';
import { GameRoom } from './CastleRooms';
import CastleSky from './CastleSky';
import { GAME_WINDOWS, arch } from '../data/castleDrawing';
import { REDUCED_MOTION, useMediaQuery } from '../hooks/useMediaQuery';
import { GAMES, isWon, nextGame, type Attempt, type Chapter } from '../utils/hogwartsCampaign';
import { must, present } from '../../shared/must.ts';

/** The drawing's two-stop and three-stop fills, by the ids its shapes name. */
function Fills() {
  return (
    <defs>
      <linearGradient id="castle-night" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" className="[stop-color:var(--color-castle-night-top)]" />
        <stop offset=".65" className="[stop-color:var(--color-castle-night-mid)]" />
        <stop offset="1" className="[stop-color:var(--color-castle-night-foot)]" />
      </linearGradient>
      <linearGradient id="castle-stone" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" className="[stop-color:var(--color-castle-stone-lit)]" />
        <stop offset="1" className="[stop-color:var(--color-castle-stone)]" />
      </linearGradient>
      <linearGradient id="castle-lake" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" className="[stop-color:var(--color-castle-lake-top)]" />
        <stop offset="1" className="[stop-color:var(--color-castle-lake)]" />
      </linearGradient>
      <linearGradient id="castle-wax" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" className="[stop-color:var(--color-castle-wax)]" />
        <stop offset="1" className="[stop-color:var(--color-castle-wax-shade)]" />
      </linearGradient>
      <radialGradient id="castle-glow">
        <stop offset="0" className="[stop-color:var(--color-castle-glow)]" stopOpacity=".9" />
        <stop offset="1" className="[stop-color:var(--color-castle-glow)]" stopOpacity="0" />
      </radialGradient>
      <radialGradient id="castle-steam">
        <stop offset="0" className="[stop-color:var(--color-castle-starlight)]" stopOpacity=".85" />
        <stop offset=".6" className="[stop-color:var(--color-castle-shut-ink)]" stopOpacity=".5" />
        <stop offset="1" className="[stop-color:var(--color-castle-shut-ink)]" stopOpacity="0" />
      </radialGradient>
      <radialGradient id="castle-mist">
        <stop offset="0" className="[stop-color:var(--color-castle-mist)]" stopOpacity=".38" />
        <stop offset="1" className="[stop-color:var(--color-castle-mist)]" stopOpacity="0" />
      </radialGradient>
      <radialGradient id="castle-moonlight">
        <stop offset=".35" className="[stop-color:var(--color-castle-moon)]" stopOpacity=".35" />
        <stop offset="1" className="[stop-color:var(--color-castle-moon)]" stopOpacity="0" />
      </radialGradient>
      <radialGradient id="castle-starlight">
        <stop offset="0" className="[stop-color:var(--color-castle-starlight)]" stopOpacity=".7" />
        <stop offset="1" className="[stop-color:var(--color-castle-starlight)]" stopOpacity="0" />
      </radialGradient>
      <radialGradient id="castle-flame-glow">
        <stop offset="0" className="[stop-color:var(--color-castle-flame-glow)]" stopOpacity=".75" />
        <stop offset="1" className="[stop-color:var(--color-castle-flame-glow)]" stopOpacity="0" />
      </radialGradient>
    </defs>
  );
}

/** A game's window: opened on a lit room once won, blue when it's next, else dark. The picked game's is ringed. */
function GameWindow({
  game,
  won,
  now,
  picked,
  stamped,
  dark,
}: {
  game: Chapter;
  won: boolean;
  now: boolean;
  picked: boolean;
  stamped: boolean;
  /** Drawn shut though it's next, as the picker does: there only the picked window stands out. */
  dark: boolean;
}) {
  const { cx, top } = must(GAME_WINDOWS[game.n - 1]);
  const looks =
    now && !dark
      ? { fill: 'fill-castle-next', ink: 'fill-castle-white' }
      : { fill: 'fill-castle-shut', ink: 'fill-castle-shut-ink' };
  return (
    <g data-window={game.id} data-won={won} data-next={now}>
      {won && <circle cx={cx} cy={top + 15} r="25" fill="url(#castle-glow)" />}
      {picked && (
        <path
          data-testid="castle-ring"
          data-ring
          data-window={game.id}
          className="animate-castle-glow scroll-mb-4 fill-none stroke-castle-ring"
          d={arch(cx, top - 4, 30, 37)}
          strokeWidth="2.5"
        />
      )}
      <g className={`origin-center transform-fill ${stamped ? 'animate-seal-stamp' : ''}`}>
        {won ? (
          <GameRoom n={game.n} />
        ) : (
          <>
            <path className={`stroke-castle-frame ${looks.fill}`} d={arch(cx, top, 22, 29)} strokeWidth="1.5" />
            <text className={`text-[14px] font-bold tabular-nums ${looks.ink}`} x={cx} y={top + 21} textAnchor="middle">
              {game.n}
            </text>
          </>
        )}
      </g>
    </g>
  );
}

/** How near a tap must be to a window's middle, in the drawing's units. No two windows' reaches overlap. */
const REACH = 26;

/** The game whose window is under a tap, if any. The drawing's foot sits at the bottom of its box. */
function windowAt(drawing: DOMRect, x: number, y: number): string | undefined {
  const scale = 370 / drawing.width;
  const across = (x - drawing.left) * scale;
  const down = (y - drawing.bottom) * scale + 384;
  return GAMES.find((game) => {
    const { cx, top } = must(GAME_WINDOWS[game.n - 1]);
    return Math.hypot(across - cx, down - top - 14.5) <= REACH;
  })?.id;
}

interface Props {
  attempts: readonly Attempt[];
  /** The game open in the rows, by its id, or null. */
  selected: string | null;
  /** The game just won for the first time, whose window is stamped on. */
  stamped: string | null;
  onPick: (id: string) => void;
  /** The next game's window stays shut until won. */
  darkNext?: boolean;
}

/**
 * A tap on a window is a shortcut to its row, which screen readers and keyboards use instead. A tall box gets more
 * sky above the towers.
 */
export default function CampaignCastle({ attempts, selected, stamped, onPick, darkNext = false }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [sky, setSky] = useState(0);
  useEffect(() => {
    const drawing = present(box.current);
    const watcher = new ResizeObserver(() => {
      const { clientWidth, clientHeight } = drawing;
      if (clientWidth > 0) setSky(Math.max(0, Math.round((clientHeight / clientWidth) * 370 - 384)));
    });
    watcher.observe(drawing);
    return () => watcher.disconnect();
  }, []);
  const still = useMediaQuery(REDUCED_MOTION);
  const next = nextGame(attempts)?.id;
  return (
    <div ref={box} className="relative overflow-hidden rounded-panel shadow-(--shadow-map)">
      {/* The drawing's own shape, the least its box stands. */}
      <div className="aspect-370/384" />
      <svg
        className="absolute inset-0 size-full"
        viewBox={`0 ${-sky} 370 ${384 + sky}`}
        preserveAspectRatio="xMidYMax slice"
        role="img"
        aria-label="A castle at night, with a numbered window for each game"
      >
        <Fills />
        <CastleSky more={sky} />
        <CastleBuildings busy={isWon(attempts, must(GAMES[3]))} still={still} />
        {GAMES.map((game) => (
          <GameWindow
            key={game.id}
            game={game}
            won={isWon(attempts, game)}
            now={next === game.id}
            picked={selected === game.id}
            stamped={stamped === game.id}
            dark={darkNext}
          />
        ))}
        <CastleLake />
        {!still && <CastleFlyers />}
      </svg>
      <button
        type="button"
        className="absolute inset-0 size-full"
        data-shortcut="castle"
        tabIndex={-1}
        aria-hidden="true"
        onClick={(tap) => {
          const id = windowAt(tap.currentTarget.getBoundingClientRect(), tap.clientX, tap.clientY);
          if (id) onPick(id);
        }}
      />
    </div>
  );
}
