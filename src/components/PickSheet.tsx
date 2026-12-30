import { useId } from 'react';
import cardBack from '../assets/fortune/card-back.svg';
import { WAYS, type Way } from '../utils/drawLines';
import SheetFrame from './SheetFrame';

/** The owner's switch: a card that is all one button. */
function FavorSwitch({ on, note, onToggle }: { on: boolean; note: string; onToggle: () => void }) {
  const id = useId();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-labelledby={`${id}-name`}
      aria-describedby={`${id}-note`}
      onClick={onToggle}
      className="mx-auto mt-3 flex w-full max-w-92.5 cursor-pointer items-center gap-3.5 rounded-panel border border-field bg-surface px-4 py-2.5 text-left shadow-(--shadow-sm) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
    >
      <span className="flex-1">
        <span
          id={`${id}-name`}
          className="block text-[14px] leading-tight font-semibold text-text [@media(min-height:800px)]:text-[16px]"
        >
          Favor games we haven't played lately
        </span>
        <span id={`${id}-note`} className="mt-0.75 block text-[14px] leading-[1.35] text-text2">
          {note}
        </span>
      </span>
      <span
        aria-hidden="true"
        className={`h-7.75 w-12.75 flex-none rounded-full p-0.5 [transition:background_0.2s] ${on ? 'bg-blue-fill' : 'bg-field'}`}
      >
        <span
          className={`block size-6.75 rounded-full bg-white shadow-(--shadow-sm) [transition:transform_0.2s] ${on ? 'translate-x-5' : ''}`}
        />
      </span>
    </button>
  );
}

const tileArtClass = 'bg-art-matte object-cover';

/** Each way's picture on its tile, made of the covers it would pick from. */
function WayArt({ way, covers }: { way: Way; covers: readonly (string | undefined)[] }) {
  const cover = (i: number) => covers[i % covers.length];
  if (way === 'light')
    return (
      <span className="grid grid-cols-3 gap-1.5">
        {Array.from({ length: 9 }, (_, i) => (
          <img
            key={i}
            src={cover(i)}
            alt=""
            className={`size-6.5 rounded-md ${tileArtClass} ${i === 4 ? 'outline-2 outline-offset-1 outline-gold' : 'opacity-50'}`}
          />
        ))}
      </span>
    );
  if (way === 'slot')
    return (
      <span className="flex h-22 w-20 flex-col items-center justify-center gap-1 overflow-hidden rounded-xl border-3 border-gold-edge bg-surface">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className={`flex w-full items-center gap-1.5 px-1.5 ${i === 1 ? 'border-y-2 border-gold bg-gold/14 py-1' : 'opacity-45'}`}
          >
            <img src={cover(i + 3)} alt="" className={`size-6 flex-none rounded-[5px] ${tileArtClass}`} />
            <span className="h-1.5 flex-1 rounded-full bg-text3" />
          </span>
        ))}
      </span>
    );
  // One drawing, as the cards of a fan lie over each other.
  return (
    <svg width="100" height="96" viewBox="-2 0 100 96">
      {[-12, 0, 12].map((turn, i) => {
        const x = 24 + (i - 1) * 16;
        const y = i === 1 ? 3 : 10;
        return (
          <g key={turn} transform={`rotate(${turn} ${x + 24} ${y + 40})`}>
            <rect x={x} y={y + 2} width="48" height="80" rx="6" fill="var(--color-black)" opacity="0.35" />
            <image href={cardBack} x={x} y={y} width="48" height="80" />
          </g>
        );
      })}
    </svg>
  );
}

/** Pick for us's sheet: how many games it picks from, the three ways, and the owner's switch. */
export default function PickSheet({
  line,
  covers,
  favor,
  onPick,
  onClose,
}: {
  line: string;
  covers: readonly (string | undefined)[];
  /** The owner's "Favor games we haven't played lately"; nobody else has it. */
  favor?: { on: boolean; failed: boolean; onToggle: () => void };
  onPick: (way: Way) => void;
  onClose: () => void;
}) {
  return (
    <SheetFrame title="Pick for us" onClose={onClose}>
      <p className="-mt-1 mb-4 text-[14px] leading-[1.45] text-text2">{line}</p>
      <div className="grid grid-cols-3 gap-2 pb-3 sm:gap-3">
        {(Object.keys(WAYS) as Way[]).map((way) => (
          <button
            key={way}
            type="button"
            onClick={() => onPick(way)}
            className="flex cursor-pointer flex-col items-center gap-3 rounded-panel border border-border bg-bg2 px-1 pt-3.5 pb-4 text-[14px] font-semibold text-text focus-visible:outline-2 focus-visible:outline-blue sm:py-3.5 sm:text-[16px] can-hover:hover:border-border-hover"
          >
            <span className="flex h-24 w-full items-center justify-center" aria-hidden="true">
              <WayArt way={way} covers={covers} />
            </span>
            {WAYS[way]}
          </button>
        ))}
      </div>
      {favor && (
        <div className="pb-3">
          <FavorSwitch
            on={favor.on}
            onToggle={favor.onToggle}
            note={
              favor.failed
                ? "The play log didn't load, so every game has the same odds."
                : 'The longer a game has waited, the better its odds.'
            }
          />
        </div>
      )}
    </SheetFrame>
  );
}
