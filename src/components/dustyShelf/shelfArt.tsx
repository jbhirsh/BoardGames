import { motes } from '../../utils/shelfLayout';
import type { Ornament } from '../../utils/shelfLayout';

/** A cobweb filling the top left corner of a 74 by 74 view. */
const WEB =
  'M0 0L72 0M0 0L63.1 19.3M0 0L48.5 35.3M0 0L36.4 50.2M0 0L18.7 61.2M0 0L0 70M14.4 0Q10.8 1.5 12.6 3.9M12.6 3.9Q8.9 4.4 9.7 7.1M9.7 7.1Q6.8 6.8 7.3 10M7.3 10Q4.4 8.9 3.7 12.2M3.7 12.2Q1.5 10.5 0 14M27.4 0Q20.5 2.9 24 7.3M24 7.3Q17 8.3 18.4 13.4M18.4 13.4Q12.9 13 13.8 19.1M13.8 19.1Q8.4 16.9 7.1 23.3M7.1 23.3Q2.8 19.9 0 26.6M40.3 0Q30.3 4.3 35.3 10.8M35.3 10.8Q25 12.2 27.2 19.7M27.2 19.7Q19 19.1 20.4 28.1M20.4 28.1Q12.4 24.9 10.5 34.3M10.5 34.3Q4.2 29.4 0 39.2M53.3 0Q40 5.7 46.7 14.3M46.7 14.3Q33.1 16.2 35.9 26.1M35.9 26.1Q25.2 25.3 27 37.1M27 37.1Q16.3 33 13.8 45.3M13.8 45.3Q5.5 38.8 0 51.8M64.8 0Q48.6 6.9 56.8 17.4M56.8 17.4Q40.2 19.6 43.7 31.7M32.8 45.1Q19.9 40.1 16.8 55.1M16.8 55.1Q6.7 47.2 0 63';

/** A cobweb in a corner: turn it by its class. */
export function Web({ className }: { className: string }) {
  return (
    <svg className={`absolute ${className}`} viewBox="0 0 74 74" fill="none" aria-hidden="true">
      <path d={WEB} strokeLinecap="round" />
    </svg>
  );
}

/** The same cobweb, `size` across, in the top left corner of another drawing. */
export function WebLines({ size, width }: { size: number; width: number }) {
  return <path d={WEB} strokeWidth={width} strokeLinecap="round" transform={`scale(${(size / 74).toFixed(3)})`} />;
}

const MEEPLE =
  'M12 2a4 4 0 0 1 4 4c0 1-.3 1.800-.8 2.400C19 9.5 23 11 23 13.5c0 1.200-1 1.5-2 1.5h-3.5c.5 2.5 2.5 5 3.5 7 .4.900 0 2-1 2h-5.5c-.8 0-1-.6-1.300-1.300L12 20l-1.200 2.700c-.3.700-.5 1.300-1.300 1.300H4c-1 0-1.400-1.100-1-2 1-2 3-4.5 3.5-7H3c-1 0-2-.3-2-1.5C1 11 5 9.5 8.800 8.400 8.300 7.800 8 7 8 6a4 4 0 0 1 4-4z';

// Where each leaf hangs on the plant: across, down, turned by, and how big.
const LEAVES = [
  [24, 11, -60, 0.9],
  [76, 12, 60, 0.9],
  [52, 6, 4, 1],
  [37, 22, -34, 0.85],
  [64, 20, 32, 0.85],
  [24, 38, -120, 0.8],
  [16, 56, -70, 0.85],
  [17, 74, -140, 0.8],
  [13, 90, -80, 0.75],
  [10, 107, -175, 0.85],
  [82, 38, 70, 0.8],
  [86, 56, 120, 0.8],
  [88, 72, 60, 0.75],
  [92, 86, 165, 0.85],
  [45, 24, -14, 0.8],
  [56, 24, 18, 0.8],
];
const LEAF_SHADES = ['', 'brightness-85', 'brightness-115'];

/** What stands on the bookcase: a trailing plant, a brass picture light, two meeples, and by night a moth. */
export function CaseTop() {
  return (
    <div className="pointer-events-none relative z-6 h-15.5" aria-hidden="true">
      <svg className="absolute top-0 left-2 h-32 w-31.5 overflow-visible" viewBox="0 0 126 128">
        <path
          className="fill-none stroke-(--shelf-stem)"
          d="M40 34C28 30 20 40 16 58S14 92 10 108M58 32c12-6 24 0 27 14s-2 26 6 40M46 32C42 18 32 10 24 10M54 32c2-14 12-22 22-20M50 32c0-12 0-18 2-26"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        {LEAVES.map(([x, y, turn, size], i) => (
          <path
            key={`${x} ${y}`}
            className={`fill-(--shelf-leaf) stroke-(--shelf-leaf-line) ${LEAF_SHADES[i % LEAF_SHADES.length]}`}
            d="M0 0C-9-3-10-13-3-16-1-17 0-15 0-14 0-15 1-17 3-16 10-13 9-3 0 0z"
            strokeWidth=".7"
            transform={`translate(${x} ${y}) rotate(${turn}) scale(${size})`}
          />
        ))}
        <path className="fill-(--shelf-pot)" d="M33 34h34l-4 25a4 4 0 0 1-4 3H41a4 4 0 0 1-4-3z" />
        <path className="fill-(--shelf-pot-rim)" d="M31 31h38v7H31z" />
        <path className="fill-black/15" d="M58 38h6l-3.6 22H56z" />
      </svg>
      <svg
        className="absolute bottom-0 left-1/2 h-16.5 w-37.5 -translate-x-[calc(50%-30px)] translate-y-3.5"
        viewBox="0 0 150 66"
      >
        <g className="stroke-(--shelf-brass-dark)">
          <path className="fill-none" d="M75 60V34c0-14 0-22-12-22" strokeWidth="4" strokeLinecap="round" />
          <path className="fill-(--shelf-brass)" d="M22 30c0-13 8-20 22-20h44c14 0 22 7 22 20zM66 52h18v8H66z" />
        </g>
        <path
          className="fill-none stroke-white/65"
          d="M30 24c1-7 6-10 14-10h36"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path className="fill-(--shelf-bulb)" d="M26 30h80l-3 4H29z" />
      </svg>
      <svg className="absolute right-4 -bottom-px h-8.5 w-15.5" viewBox="0 0 62 34">
        <path className="fill-(--shelf-red)" d={MEEPLE} transform="translate(4 5) scale(1.12)" />
        <path className="fill-(--shelf-blue)" d={MEEPLE} transform="translate(37 14) scale(.78)" />
      </svg>
      <svg
        className="absolute right-26 bottom-2 hidden h-4 w-5 animate-flutter fill-(--shelf-moth) stroke-(--shelf-moth-line) dark:block"
        viewBox="0 0 20 16"
        strokeLinecap="round"
      >
        <path
          d="M10 8C6 1 1 1 1 5s5 5 9 3c4 2 9 1 9-3s-5-4-9 3zM10 8c-3 2-6 3-5 5s4 0 5-5c1 5 4 7 5 5s-2-3-5-5z"
          strokeWidth=".6"
        />
        <path d="M10 5v7M10 5 8 2M10 5l2-3" />
      </svg>
    </div>
  );
}

function Spider({ drop }: { drop: number }) {
  return (
    <span className="absolute bottom-0 left-0 block w-14.5 origin-top animate-sway" style={{ height: drop }}>
      <svg className="absolute top-0 left-2 h-27.5 w-11 overflow-visible" viewBox="0 0 44 110">
        <path className="stroke-(--shelf-web)" d="M22-1V62" />
        <path
          className="fill-none stroke-(--shelf-ink)"
          d="M16 68l-8-6-3 6M15 72l-10-1-3 7M15 76l-9 4-1 7M17 79l-6 7 1 6M28 68l8-6 3 6M29 72l10-1 3 7M29 76l9 4 1 7M27 79l6 7-1 6"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <g className="fill-(--shelf-ink)">
          <circle cx="22" cy="68" r="6.5" />
          <ellipse cx="22" cy="78" rx="8.5" ry="9" />
        </g>
        <path className="fill-(--shelf-red)" d="m22 72.5 3 4-3 4-3-4z" />
        <circle className="fill-white" cx="19.3" cy="67.5" r="2.3" />
        <circle className="fill-white" cx="24.7" cy="67.5" r="2.3" />
        <circle className="fill-black" cx="18.7" cy="68" r="1.1" />
        <circle className="fill-black" cx="24.1" cy="68" r="1.1" />
      </svg>
    </span>
  );
}

function Candle() {
  return (
    <svg className="absolute -bottom-0.75 left-0 h-16.5 w-9 overflow-visible" viewBox="0 0 36 66">
      <ellipse className="fill-(--shelf-shade)" cx="18" cy="62" rx="17" ry="4" />
      <path className="fill-(--shelf-brass) stroke-(--shelf-brass-dark)" d="M3 55h30l-3 7H6z" strokeWidth=".8" />
      <path className="fill-(--shelf-wax)" d="M10 26c0-3 16-3 16 0v29H10z" />
      <path className="fill-(--shelf-wax-shade)" d="M20 24.5c3 .2 6 .6 6 1.5v29h-6z" />
      <path className="fill-white/70" d="M10 27c1 5 3 3 3 8s3 4 3-1 2-5 10-7c0-3-16-3-16 0z" />
      <path className="stroke-(--shelf-ink)" d="M18 24v-6" strokeWidth="1.5" strokeLinecap="round" />
      <g className="hidden origin-[18px_19px] animate-flame dark:block">
        <path className="fill-(--shelf-flame)" d="M18 1c5 7 6.5 10 6.5 13a6.5 6.5 0 0 1-13 0C11.5 11 13 8 18 1z" />
        <path className="fill-(--shelf-gleam)" d="M18 8c2.5 4 3.2 5 3.2 7a3.2 3.2 0 0 1-6.4 0c0-2 .7-3 3.2-7z" />
      </g>
    </svg>
  );
}

function Dice() {
  return (
    <svg className="absolute -bottom-0.75 left-0 size-11 overflow-visible" viewBox="0 0 44 44">
      <ellipse className="fill-(--shelf-shade)" cx="21" cy="42" rx="21" ry="3" />
      <path className="fill-white" d="M2 24l5-4h19l-4 4z" />
      <path className="fill-(--shelf-wax-shade)" d="M22 24l4-4v18l-4 4z" />
      <rect className="fill-(--shelf-wax)" x="2" y="24" width="20" height="18" rx="2" />
      <path
        className="stroke-(--shelf-red)"
        d="M7 29h0M17 29h0M12 33h0M7 37h0M17 37h0"
        strokeWidth="3.4"
        strokeLinecap="round"
      />
      <path className="fill-(--shelf-blue)" d="M28 30l3-3h12v12l-3 3H28.5a1.5 1.5 0 0 1-1.5-1.5V31.5z" />
      <path className="fill-white/25" d="M28 30l3-3h12l-3 3z" />
      <path className="fill-black/35" d="M40 30l3-3v12l-3 3z" />
      <path className="stroke-white" d="M30.5 33.5h0M36.5 38.5h0" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

/** What stands (or hangs, by `drop` px) in a shelf's spare room. */
export function OrnamentArt({ kind, drop }: { kind: Ornament; drop: number }) {
  if (kind === 'spider') return <Spider drop={drop} />;
  return kind === 'candle' ? <Candle /> : <Dice />;
}

/** The light over the bookcase: the sun by day, the picture light by night, and the dust in it. */
export function CaseLight() {
  return (
    <div
      className="pointer-events-none absolute inset-x-0 top-0 z-4 h-160 max-h-full overflow-hidden"
      aria-hidden="true"
    >
      <span className="absolute -top-10 left-[16%] h-155 w-18.5 origin-top -skew-x-24 bg-(image:--shelf-sun)" />
      <span className="absolute -top-10 left-[39%] h-155 w-18.5 origin-top -skew-x-24 bg-(image:--shelf-sun)" />
      <span className="absolute inset-x-0 top-1.5 h-150 bg-(image:--shelf-lamp)" />
      {motes().map((m) => (
        <span
          key={m.y}
          className="absolute animate-mote rounded-full bg-(--shelf-mote) opacity-60"
          style={{ left: `${m.x}%`, top: m.y, width: m.size, height: m.size, animationDuration: `${m.seconds}s` }}
        />
      ))}
    </div>
  );
}

/** The bookcase's feet, and the dust bunny that lives under it. */
export function CaseFoot() {
  return (
    <div className="relative h-6" aria-hidden="true">
      <span className="absolute inset-x-1 top-0 h-4.75 bg-(image:--shelf-floor)" />
      <span className="absolute top-0 left-0 h-5 w-8.5 rounded-b-lg bg-(image:--shelf-lip)" />
      <span className="absolute top-0 right-0 h-5 w-8.5 rounded-b-lg bg-(image:--shelf-lip)" />
      <svg
        className="absolute -top-2.25 left-[65%] h-8.5 w-11.5 animate-bob overflow-visible fill-(--shelf-bunny) stroke-(--shelf-bunny-line)"
        viewBox="0 0 46 34"
      >
        <path d="M15 15C10 4 12 0 15 1s5 7 5 12M26 13c0-6 3-13 7-12s2 8-2 14" />
        <path
          d="M5 28c-3-1-3-5 0-6-1-4 3-7 6-6 2-4 8-5 11-3 4-3 10-1 12 3 4-1 7 3 6 6 3 1 3 5 0 6-1 3-5 4-8 3H12c-3 1-6 0-7-3z"
          strokeDasharray="3 1.5"
        />
        <g className="origin-[23px_21px] animate-blink fill-(--shelf-ink) stroke-none">
          <circle cx="17.5" cy="21" r="2" />
          <circle cx="28.5" cy="21" r="2" />
        </g>
        <path
          className="fill-none stroke-(--shelf-ink)"
          d="M21.5 24.5l1.5 1.3 1.5-1.3"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}
