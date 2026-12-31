import type { TileColor } from '../utils/azulWall';
import { tileColorClass } from './azulClasses';
import { PadPicture } from './PadIcon';

/** What one space of a wall shows: its tile, or the space's own faint picture. */
export default function WallSpaceTile({ color, tiled }: { color: TileColor; tiled: boolean }) {
  return (
    <PadPicture
      name={`azul-${tiled ? 'tile' : 'space'}-${color}`}
      size="size-full rounded-lg"
      blank={
        <span
          className={`block bg-current ${tileColorClass[color]} ${tiled ? 'size-full rounded-lg' : 'm-auto size-4 rounded-full'}`}
        />
      }
    />
  );
}
