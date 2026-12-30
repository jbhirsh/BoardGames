import type { LiveSpec } from '../data/pads';
import { liveTotal, type LiveGame } from '../utils/livePad';
import { HEX, HEX_CUT, seatStyle } from './catanLook';
import { must } from '../../shared/must.ts';

const badgeClass = 'rounded-full bg-gold/16 px-2 py-0.5 text-[12px] font-semibold text-gold-text';

/** A seat's hex, with the player's initial on it. */
export function SeatHex({ name, color }: { name: string; color: number }) {
  return (
    // The edge, then the face inside it, with the initial in the face: boxes, so it reads against them.
    <span
      className={`grid h-11 w-10 flex-none p-0.5 ${HEX_CUT} bg-(--pc-edge)`}
      style={seatStyle(color)}
      aria-hidden="true"
    >
      <span className={`grid place-items-center bg-(--pc) text-[16px] font-bold text-(--pc-ink) ${HEX_CUT}`}>
        {[...name][0]}
      </span>
    </span>
  );
}

/** A row per player: their hex, awards, a hex a point to the target, and their total. Tap to choose. */
export default function CatanPlayers({
  spec,
  game,
  names,
  colors,
  chosen,
  onChoose,
}: {
  spec: LiveSpec;
  game: LiveGame;
  names: readonly string[];
  colors: readonly number[];
  chosen: number;
  onChoose: (player: number) => void;
}) {
  return (
    <ul className="list-none overflow-hidden rounded-panel border border-border bg-surface" aria-label="Players">
      {names.map((name, i) => {
        const points = liveTotal(spec, game, i);
        const left = spec.target - points;
        return (
          <li key={i} className="border-b border-border last:border-b-0">
            <button
              type="button"
              className={`flex min-h-15.5 w-full cursor-pointer items-center gap-2.5 py-1.5 pr-3 pl-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue ${i === chosen ? 'active bg-blue-tint/8 shadow-[inset_4px_0_0_var(--color-blue-fill)]' : ''}`}
              style={seatStyle(must(colors[i]))}
              aria-pressed={i === chosen}
              onClick={() => onChoose(i)}
            >
              <SeatHex name={name} color={must(colors[i])} />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[16px] font-semibold wrap-anywhere text-text">{name}</span>
                  {spec.awards
                    .filter((a) => game.held[a.id] === i)
                    .map((a) => (
                      <span key={a.id} className={badgeClass}>
                        {a.short}
                      </span>
                    ))}
                  {left > 0 && left <= 2 && <span className="text-[12px] text-text2">{left} to go</span>}
                </span>
                <span className="mt-1 flex flex-wrap gap-0.75" aria-hidden="true">
                  {Array.from({ length: spec.target }, (_, k) => (
                    <svg key={k} viewBox="-6 -6 112 112" preserveAspectRatio="none" className="h-4.5 w-4">
                      <polygon
                        points={HEX}
                        className={k < points ? 'fill-(--pc-mark) stroke-(--pc-edge)' : 'fill-none stroke-border2'}
                        strokeWidth="7"
                      />
                    </svg>
                  ))}
                </span>
              </span>
              <span className="min-w-11 text-right text-[30px] leading-none font-bold text-text tabular-nums">
                {points}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
