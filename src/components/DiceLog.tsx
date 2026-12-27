import { WAYS, diceTalk, rollCounts } from '../utils/livePad';
import { HEX_CUT } from './catanLook';
import { panelClass } from './scorePadClasses';

/** The land under each number's token. */
const LAND: Readonly<Record<number, string>> = {
  2: 'bg-catan-forest',
  3: 'bg-catan-fields',
  4: 'bg-catan-pasture',
  5: 'bg-catan-hills',
  6: 'bg-catan-mountains',
  7: 'bg-catan-desert',
  8: 'bg-catan-forest',
  9: 'bg-catan-pasture',
  10: 'bg-catan-hills',
  11: 'bg-catan-mountains',
  12: 'bg-catan-fields',
};

/** The tokens' rows, as the island lays them. */
const ROWS = [
  [2, 3, 4, 5],
  [6, 7, 8],
  [9, 10, 11, 12],
];

const hot = (roll: number) => roll === 6 || roll === 8;

/** A number token on its land: a tap logs that roll. */
function Token({ roll, onRoll }: { roll: number; onRoll: () => void }) {
  const ink = hot(roll) ? 'text-catan-token-hot' : 'text-catan-token-ink';
  return (
    <button
      type="button"
      className="relative grid aspect-90/104 w-[calc(25%-3px)] cursor-pointer place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-blue"
      aria-label={`Rolled ${roll}`}
      onClick={onRoll}
    >
      {/* Sand, then the land inside it: boxes, not a drawing, as the number sits on them. */}
      <span className={`absolute inset-0 bg-catan-sand ${HEX_CUT}`} aria-hidden="true" />
      <span className={`absolute inset-1 ${LAND[roll]} ${HEX_CUT}`} data-land aria-hidden="true" />
      <span className={`relative flex size-14 flex-col items-center justify-center rounded-full bg-catan-token ${ink}`}>
        <span className="text-[22px] leading-6.5 font-bold">{roll}</span>
        <span className="mt-0.5 flex h-1.25 gap-0.5" aria-hidden="true">
          {Array.from({ length: WAYS[roll] ?? 0 }, (_, k) => (
            <span key={k} className="size-1 rounded-full bg-current" />
          ))}
        </span>
      </span>
    </button>
  );
}

/** The dice rolled so far: what they say, a bar a number with what the odds expect, and the tokens. */
export default function DiceLog({ rolls, onRolls }: { rolls: readonly number[]; onRolls: (rolls: number[]) => void }) {
  const counts = rollCounts(rolls);
  const top = Math.max(3, ...counts.map((c) => c.count), ...counts.map((c) => c.expected));
  const height = (n: number) => `${(n / top) * 100}%`;
  const talk = diceTalk(rolls);
  const summary = counts.map((c) => `${c.roll} rolled ${c.count}`).join(', ');
  return (
    <>
      <section className={panelClass} aria-label="Dice so far">
        <p className="min-h-11" aria-live="polite">
          <span className="block text-[16px] font-semibold text-text">{talk.line}</span>
          <span className="block text-[14px] text-text2">{talk.sub}</span>
        </p>
        <div className="mt-3 grid grid-cols-11 gap-1.25 pt-4" role="img" aria-label={`Rolls so far: ${summary}`}>
          {counts.map((c) => (
            <div key={c.roll} className="text-center">
              <div className="relative h-32 border-b border-border2">
                <span
                  className="absolute inset-x-0.75 bottom-0 rounded-t-sm bg-blue-fill"
                  style={{ height: height(c.count) }}
                />
                <span
                  className="absolute inset-x-0 h-0.75 rounded-full bg-gold"
                  style={{ bottom: height(c.expected) }}
                />
                <span className="absolute inset-x-0 bottom-full text-[12px] font-semibold text-text tabular-nums">
                  {c.count}
                </span>
              </div>
              <span className={`block pt-1 text-[14px] ${hot(c.roll) ? 'font-bold text-error-fg' : 'text-text'}`}>
                {c.roll}
              </span>
            </div>
          ))}
        </div>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-text2">
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm bg-blue-fill" />
            Rolled
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-0.75 w-3.5 rounded-full bg-gold" />
            What the odds expect
          </span>
          <span className="ml-auto">
            {rolls.length} {rolls.length === 1 ? 'roll' : 'rolls'}
          </span>
        </p>
      </section>
      <section className="mt-3" aria-label="Tap what you rolled">
        <div className="flex min-h-11 items-center gap-1.5">
          <span className="text-[14px] text-text2">{rolls.length ? 'Last' : 'Tap what you rolled'}</span>
          {rolls
            .slice(-6)
            .reverse()
            .map((n, i) => (
              <span
                key={i}
                className={`grid h-7 min-w-7 place-items-center rounded-full text-[14px] font-semibold ${i === 0 ? 'bg-blue-fill text-on-fill' : 'bg-bg3 text-text'}`}
              >
                {n}
              </span>
            ))}
          <button
            type="button"
            className="ml-auto min-h-11 cursor-pointer rounded-control bg-blue-tint/8 px-3.5 text-[14px] font-semibold text-blue focus-visible:outline-2 focus-visible:outline-blue disabled:cursor-default disabled:text-text2"
            aria-label="Undo last roll"
            disabled={rolls.length === 0}
            onClick={() => onRolls(rolls.slice(0, -1))}
          >
            Undo
          </button>
        </div>
        <div className="mt-2 flex flex-col gap-1">
          {ROWS.map((row) => (
            <div key={row[0]} className="flex justify-center gap-1">
              {row.map((n) => (
                <Token key={n} roll={n} onRoll={() => onRolls([...rolls, n])} />
              ))}
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
