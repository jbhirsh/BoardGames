import type { CSSProperties, ReactNode } from 'react';
import { useGames } from '../context/useGames';
import type { PadIcon as Icon, PadTint } from '../data/pads';
import { ScoreIcon } from './ScoreIcons';

const tintClass: Readonly<Record<PadTint, string>> = {
  blue: 'text-blue',
  green: 'text-ok-fg',
  red: 'text-error-fg',
  gray: 'text-text3',
};

/** A picture from the library, or its dark page's version. While there is none to draw, `blank`, or its space held. */
export function PadPicture({ name, size = 'size-7', blank }: { name: string; size?: string; blank?: ReactNode }) {
  const picture = useGames().pictures?.get(name);
  if (!picture) return blank ?? <span className={`block flex-none ${size}`} />;
  return (
    <picture className="block flex-none">
      {picture.dark && <source srcSet={picture.dark} media="(prefers-color-scheme: dark)" />}
      <img
        src={picture.src}
        alt=""
        decoding="sync"
        className={`block ${size} ${picture.framed ? 'rounded-control border border-border' : ''}`}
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

/** A pad row's icon: its picture, or a drawn glyph in its tint. */
export default function PadIcon({ icon }: { icon: Icon }) {
  if ('picture' in icon) return <PadPicture name={icon.picture} />;
  return <ScoreIcon kind={icon.glyph} className={`size-5 ${tintClass[icon.tint]}`} />;
}
