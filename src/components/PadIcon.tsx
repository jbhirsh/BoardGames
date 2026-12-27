import type { CSSProperties } from 'react';
import type { PadIcon as Icon, PadTint, PictureName } from '../data/pads';
import { ScoreIcon } from './ScoreIcons';
import { PICTURES } from './scorePictures';
import trainCar from '../assets/score-icons/train-car.svg';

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

const pictureSize = { row: 'size-7', line: 'size-6', chip: 'size-5' } as const;

/** A picture, or its dark page's version, sized for a form's row, a line of text or a choice chip. */
export function PadPicture({ name, size = 'row' }: { name: PictureName; size?: keyof typeof pictureSize }) {
  const { src, dark, framed = false } = PICTURES[name];
  return (
    <picture className="block flex-none">
      {dark && <source srcSet={dark} media="(prefers-color-scheme: dark)" />}
      <img
        src={src}
        alt=""
        className={`block ${pictureSize[size]} ${framed ? 'rounded-control border border-border' : ''}`}
        data-picture={name}
      />
    </picture>
  );
}

/** A route as the board shows it: its train cars end to end, each 12px, in room for the longest (eight). */
export function TrainCars({ count }: { count: number }) {
  return (
    <span className="block w-24 flex-none" data-cars={count} aria-hidden="true">
      <span
        className="block h-2.25 bg-(image:--car) bg-size-[12px_9px] bg-repeat-x"
        style={{ '--car': `url("${trainCar}")`, width: count * 12 } as CSSProperties}
      />
    </span>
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
