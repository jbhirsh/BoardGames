import type { Ref } from 'react';
import { FLOOR, WALL, type AzulRound, type ScoredRound } from '../utils/azulWall';
import { showScore } from '../utils/scoreInput';
import KeysFrame from './KeysFrame';
import { keyClass, nextKeyClass } from './scorePadClasses';
import WallSpaceTile from './WallSpaceTile';
import { must } from '../../shared/must.ts';

/**
 * A space fills its share of the width. A short screen caps it, at no less than 48px, so the sheet above keeps room.
 * Beside the sheet at a computer it's 44px.
 */
const wallClass =
  'flex flex-col gap-2 [--space:max(48px,calc((100svh-440px)/5))] min-[1344px]:gap-1 min-[1344px]:[--space:44px]';
const lineClass =
  'grid grid-cols-[repeat(5,minmax(0,var(--space)))_minmax(26px,1fr)] items-center gap-1 xs:gap-2 min-[1344px]:gap-1';
const spaceClass = 'block aspect-square w-full rounded-lg';
const pickedClass = 'animate-pick-pop shadow-[0_0_0_1px_var(--color-surface),0_0_0_3px_var(--color-blue-fill)]';

/** The round's sum: "5 + 2 − 3 points". */
function sumOf({ rows, floor, stopped }: ScoredRound): string {
  const gained = rows.flatMap((r) => (r ? [r.points] : [])).join(' + ');
  if (!gained && !floor) return 'Tap the tiles you just placed.';
  const sum = gained && floor ? `${gained} \u2212 ${floor}` : gained || showScore(-floor);
  if (stopped) return `${sum}, stops at 0`;
  return `${sum} ${/^\u2212?1$/.test(sum) ? 'point' : 'points'}`;
}

/** Azul's keys for one player's round: their own wall, where a tapped tile scores itself, then the floor line. */
export default function WallKeys({
  player,
  label,
  round,
  scored,
  last,
  onChange,
  onNext,
  ref,
}: {
  player: string;
  /** "Round 1". */
  label: string;
  round: AzulRound;
  scored: ScoredRound;
  /** The round's last player, whose Next is Done. */
  last: boolean;
  onChange: (round: AzulRound) => void;
  onNext: () => void;
  ref?: Ref<HTMLDivElement>;
}) {
  const place = (row: number, col: number) =>
    onChange({ ...round, tiles: round.tiles.map((was, r) => (r !== row ? was : was === col ? null : col)) });
  return (
    <KeysFrame
      ref={ref}
      label={`${label}, ${player}`}
      title={`${player}, ${label.toLowerCase()}`}
      sum={sumOf(scored)}
      result={showScore(scored.points)}
      wall
    >
      <div className={wallClass}>
        {WALL.map((colors, row) => {
          const got = scored.rows[row];
          return (
            <div key={row} className={lineClass}>
              {colors.map((color, col) => {
                const old = must(must(scored.before[row])[col]);
                const mine = !old && round.tiles[row] === col;
                const name = `${color}, row ${row + 1}, column ${col + 1}`;
                return (
                  <button
                    key={color}
                    type="button"
                    disabled={old}
                    aria-pressed={old || mine}
                    aria-label={old ? `${name}, already on the wall` : name}
                    onClick={() => place(row, col)}
                    className={`${spaceClass} ${old ? '' : 'cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue'} ${mine ? pickedClass : old ? '' : 'bg-bg2'}`}
                  >
                    <WallSpaceTile color={color} tiled={old || mine} />
                  </button>
                );
              })}
              {/* How a tile's points add up shows only where there's room, which larger text takes. */}
              <span className="@container min-w-0 text-right text-[16px] leading-tight tabular-nums">
                {got && got.across > 0 && got.down > 0 && (
                  // Over its points, and only where the text is small enough to fit beside the wall.
                  <span className="hidden justify-end text-[12px] leading-[1.333] whitespace-nowrap text-text2 max-[1344px]:@[1.6em]:flex">
                    {got.across} + {got.down}
                  </span>
                )}
                <span className="font-semibold text-text">{got?.points}</span>
              </span>
            </div>
          );
        })}
      </div>
      <div className="mt-3 mb-2 flex items-baseline justify-between text-[14px] leading-5">
        <span className="font-medium text-text2">Floor line</span>
        <span className="text-[16px] font-semibold text-text tabular-nums">
          {scored.floor > 0 && showScore(-scored.floor)}
        </span>
      </div>
      <div className="grid grid-cols-4 gap-2">
        {FLOOR.map((cost, i) => {
          const on = i < round.floor;
          return (
            <button
              key={i}
              type="button"
              aria-pressed={on}
              aria-label={`Floor space ${i + 1}, minus ${cost}`}
              // The last filled space empties itself; any other fills or empties up to it.
              onClick={() => onChange({ ...round, floor: round.floor === i + 1 ? i : i + 1 })}
              className={`${keyClass} text-[16px] ${on ? 'bg-bad-tint/20 font-semibold text-error-fg' : 'bg-bg2 font-medium text-text2'}`}
            >
              {showScore(-cost)}
            </button>
          );
        })}
        <button type="button" className={`${keyClass} ${nextKeyClass}`} onClick={onNext}>
          {last ? 'Done' : 'Next'}
        </button>
      </div>
    </KeysFrame>
  );
}
