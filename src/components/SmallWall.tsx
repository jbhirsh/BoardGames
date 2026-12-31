import { WALL, type AzulWall } from '../utils/azulWall';
import { tileColorClass } from './azulClasses';
import { must } from '../../shared/must.ts';

/** From one tile to the next: 4px, and 1px between. */
const STEP = 5;

/**
 * A player's wall as it stood at the end of a round: a row's picture on Azul's score sheet, and the button that
 * enlarges it. The tiles span 24px. The frame keeps that button visible where its empty spaces are faint.
 */
export default function SmallWall({ wall, name }: { wall: AzulWall; name: string }) {
  return (
    <svg viewBox="-2 -2 28 28" className="size-7" role="img" aria-label={name}>
      <rect x="-1.5" y="-1.5" width="27" height="27" rx="3" fill="none" className="stroke-text3" />
      {WALL.flatMap((colors, row) =>
        colors.map((color, col) => (
          <rect
            key={`${row}${color}`}
            x={col * STEP}
            y={row * STEP}
            width="4"
            height="4"
            rx="1"
            className={must(wall[row])[col] ? `fill-current ${tileColorClass[color]}` : 'fill-bg3'}
          />
        )),
      )}
    </svg>
  );
}
