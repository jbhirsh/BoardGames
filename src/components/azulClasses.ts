import type { TileColor } from '../utils/azulWall';

/** Each tile's color, for `fill-current` or `bg-current`: the small walls, and a tile with no picture to draw. */
export const tileColorClass: Readonly<Record<TileColor, string>> = {
  blue: 'text-azul-blue',
  yellow: 'text-azul-yellow',
  red: 'text-azul-red',
  black: 'text-azul-black',
  white: 'text-azul-white',
};
