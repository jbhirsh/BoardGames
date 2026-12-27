import type { CSSProperties } from 'react';
import type { PadIcon as Icon, PadTint, PictureName } from '../data/pads';
import { ScoreIcon } from './ScoreIcons';
import { PICTURES } from './scorePictures';

const tintClass: Readonly<Record<PadTint, string>> = {
  blue: 'text-blue',
  green: 'text-ok-fg',
  gold: 'text-award-fg',
  red: 'text-error-fg',
  orange: 'text-warn-fg',
  purple: 'text-version-fg',
  gray: 'text-text3',
};

/** A cover's square, as a background: its size and place as percentages of the box it fills. */
const cropClass =
  'block size-7 flex-none rounded-control border border-border bg-(image:--cover) bg-size-(--crop-size) bg-position-(--crop-at) bg-no-repeat';

const percent = (n: number) => `${(n * 100).toFixed(2)}%`;

/** A row's picture. */
function PadPicture({ name }: { name: PictureName }) {
  const { src, framed = false } = PICTURES[name];
  return (
    <img
      src={src}
      alt=""
      className={`block size-7 flex-none ${framed ? 'rounded-control border border-border' : ''}`}
      data-picture={name}
    />
  );
}

/**
 * A pad row's icon: the game's own cover, cut to the crop.
 * That holds while the cover is the one it was cut from (`cover`, the hash in its file name).
 * Otherwise it is the drawn glyph in its tint.
 */
export default function PadIcon({ icon, art, cover }: { icon: Icon; art?: string; cover?: string }) {
  const { crop, picture } = icon;
  if (picture) return <PadPicture name={picture} />;
  if (!crop || !art || !cover || !art.includes(cover))
    return <ScoreIcon kind={icon.glyph} className={`size-5 ${tintClass[icon.tint]}`} />;
  const [x, y, side] = crop;
  const style = {
    '--cover': `url("${art}")`,
    '--crop-size': percent(1 / side),
    '--crop-at': `${percent(x / (1 - side))} ${percent(y / (1 - side))}`,
  } as CSSProperties;
  return <span className={cropClass} style={style} aria-hidden="true" data-crop />;
}
