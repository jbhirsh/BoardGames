import { present } from '../../shared/must';
import { useEffect, useEffectEvent, useImperativeHandle, useRef, useState, type CSSProperties, type Ref } from 'react';
import { playHop } from '../client/tableSound';
import type { Game } from '../data/types';
import { REDUCED_MOTION, useMediaQuery } from '../hooks/useMediaQuery';
import { brakeHops, LIT_MS, planHops, spinMs } from '../utils/wheel';

export interface SpotlightHandle {
  /** Brakes the light early. */
  stop: () => void;
}

const artClass = 'block size-full rounded-[14px] border border-border bg-art-matte object-cover filter-(--art-dim)';

/**
 * The spotlight: up to 15 games and a hopping light that rests on the winner.
 * It starts at once. Hidden from screen readers: what it lands on is for its
 * owner to announce.
 */
export default function Spotlight({
  games,
  winner,
  sound,
  onLand,
  ref,
}: {
  games: readonly Game[];
  /** One of `games`. */
  winner: Game;
  sound: boolean;
  /** It has landed, with the winner's tile. `instant`: there was no spin. */
  onLand: (tile: HTMLElement, instant: boolean) => void;
  ref: Ref<SpotlightHandle>;
}) {
  const gridRef = useRef<HTMLDivElement>(null);
  const stopRef = useRef<() => void>(null);
  useImperativeHandle(ref, () => ({ stop: () => present(stopRef.current)() }), []);
  const [at, setAt] = useState<number | null>(null);
  const [done, setDone] = useState(false);
  const reduced = useMediaQuery(REDUCED_MOTION);
  const isStill = useEffectEvent(() => reduced);
  const hopTo = useEffectEvent((tile: number) => {
    setAt(tile);
    if (sound) playHop(tile);
  });
  const landed = useEffectEvent((tile: number, instant: boolean) =>
    onLand(present(gridRef.current).children[tile] as HTMLElement, instant),
  );

  useEffect(() => {
    const end = games.indexOf(winner);
    // With less motion asked for, or only one game, there is no spin to watch.
    const still = isStill() || games.length === 1;
    let hops = still ? [] : planHops(spinMs(Math.random), games.length, end, Math.random);
    const began = performance.now();
    let next = 0;
    let timer: ReturnType<typeof setTimeout>;
    const wait = () => {
      timer = setTimeout(
        () => {
          const t = performance.now() - began;
          // Hops overdue from a sleeping or slowed tab are skipped, to the last one due.
          while (next + 1 < hops.length && present(hops[next + 1]).at <= t) next++;
          hopTo(present(hops[next]).tile);
          if (++next < hops.length) return wait();
          setDone(true);
          timer = setTimeout(() => landed(end, false), present(hops.at(-1)).at + LIT_MS - t);
        },
        present(hops[next]).at - (performance.now() - began),
      );
    };
    if (still) timer = setTimeout(() => landed(end, true), 0);
    else wait();
    stopRef.current = () => {
      if (next >= hops.length) return;
      const braked = brakeHops(hops, performance.now() - began, games.length, Math.random);
      if (braked === hops) return;
      hops = [...braked];
      clearTimeout(timer);
      wait();
    };
    return () => clearTimeout(timer);
  }, [games, winner]);

  const cols = games.length <= 4 ? 2 : 3;
  const rows = Math.ceil(games.length / cols);
  return (
    // Sized from this box, not the window. A scrollbar then shrinks tiles, not columns.
    <div className="@container w-full">
      <div
        ref={gridRef}
        aria-hidden="true"
        className="mx-auto flex max-w-[calc(var(--cols)*(var(--tile)+12px))] flex-wrap justify-center gap-3 [--cols:var(--phone-cols)] [--tile:min(calc((100cqw-24px)/var(--cols)),calc((100dvh-var(--rest))/var(--rows)-12px))] sm:[--cols:5] sm:[--tile:clamp(90px,calc((100dvh-var(--rest)-120px)/3),130px)]"
        style={{ '--phone-cols': cols, '--rows': rows } as CSSProperties}
        data-lint-name="Games"
        data-testid="spotlight"
      >
        {games.map((g, i) => (
          <div
            key={g.slug}
            data-lit={i === at || undefined}
            className={`size-(--tile) flex-none rounded-[14px] [transition:opacity_0.15s,transform_0.15s,box-shadow_0.15s] motion-reduce:transition-none ${i === at ? 'z-1 scale-105 opacity-100 shadow-[0_0_32px_var(--color-gold)] outline-3 outline-offset-2 outline-gold' : done ? 'opacity-15' : 'opacity-45'}`}
          >
            {g.img ? (
              <img src={g.img} alt="" className={artClass} />
            ) : (
              <span className="block size-full rounded-[14px] bg-bg3" />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
