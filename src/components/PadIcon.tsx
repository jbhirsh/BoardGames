import type { CSSProperties } from 'react';
import { useGames } from '../context/useGames';
import type { PadIcon as Icon, PadTint } from '../data/pads';
import { ScoreIcon } from './ScoreIcons';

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

/** A picture from the library, or its dark page's version. Its space is held while there is none to draw. */
function PadPicture({ name }: { name: string }) {
  const picture = useGames().pictures?.get(name);
  if (!picture) return <span className="block size-7 flex-none" />;
  return (
    <picture className="block flex-none">
      {picture.dark && <source srcSet={picture.dark} media="(prefers-color-scheme: dark)" />}
      <img
        src={picture.src}
        alt=""
        className={`block size-7 ${picture.framed ? 'rounded-control border border-border' : ''}`}
        data-picture={name}
      />
    </picture>
  );
}

/** A route as the board shows it: its train cars end to end, each 12px. */
export function TrainCars({ count }: { count: number }) {
  const car = useGames().pictures?.get('train-car')?.src;
  return (
    <span className="block flex-none" data-cars={count} aria-hidden="true">
      <span
        className="block h-2.25 bg-(image:--car) bg-size-[12px_9px] bg-repeat-x"
        style={{ '--car': car && `url("${car}")`, width: count * 12 } as CSSProperties}
      />
    </span>
  );
}

/**
 * A pad row's icon: its picture, or the game's own cover, cut to the crop. A cover whose file name
 * has another hash than `cover` gets the drawn glyph.
 */
export default function PadIcon({ icon, art, cover }: { icon: Icon; art?: string; cover?: string }) {
  if ('picture' in icon) return <PadPicture name={icon.picture} />;
  const { crop } = icon;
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
