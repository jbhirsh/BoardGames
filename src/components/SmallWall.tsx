import { WALL, type AzulWall } from '../utils/azulWall';
import { tileColorClass } from './azulClasses';
import { must } from '../../shared/must.ts';

/** From one tile to the next: 4px, and 1px between. */
const STEP = 5;

/** A player's wall as it stood at the end of a round, 24px: a row's picture on Azul's score sheet. */
export default function SmallWall({ wall, name }: { wall: AzulWall; name: string }) {
  return (
    <svg viewBox="0 0 24 24" className="size-6" role="img" aria-label={name}>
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
