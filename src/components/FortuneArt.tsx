import { svgMask } from '../utils/svgMask';

/** The fortune draw's scenery: stars behind it, rays and sparkles round the card turned over. */

/** A four-pointed star centred on x, y and reaching r. */
const star = (x: number, y: number, r: number) => {
  const waist = r * 0.16;
  return `M${x} ${y - r}Q${x + waist} ${y - waist} ${x + r} ${y}Q${x + waist} ${y + waist} ${x} ${y + r}Q${x - waist} ${y + waist} ${x - r} ${y}Q${x - waist} ${y - waist} ${x} ${y - r}Z`;
};

/** The stars' places and sizes on a phone's 402 by 874. A wider screen takes the middle of it. */
const SKY = [
  [182, 442, 5],
  [78, 423, 3.5],
  [43, 339, 2.5],
  [300, 376, 5],
  [261, 464, 3.5],
  [29, 294, 3.5],
  [240, 529, 3.5],
  [256, 418, 2.5],
  [282, 344, 3.5],
  [206, 230, 2.5],
  [32, 225, 2.5],
  [189, 610, 5],
  [310, 326, 2.5],
  [127, 224, 5],
  [282, 222, 5],
  [170, 852, 5],
  [395, 842, 3.5],
  [22, 846, 5],
  [107, 862, 3.5],
  [330, 852, 2.5],
] as const;

/** The sky as a backdrop's mask: it lies under the whole draw. */
const SKY_MASK = svgMask(402, 874, `<path d="${SKY.map(([x, y, r]) => star(x, y, r)).join('')}"/>`);

export function FortuneSky() {
  return (
    <div
      className="pointer-events-none fixed inset-0 bg-gold/40 mask-cover mask-center"
      style={{ maskImage: SKY_MASK }}
      aria-hidden="true"
    />
  );
}

export function FortuneRays() {
  return (
    <div
      className="pointer-events-none absolute top-1/2 left-1/2 -m-100 size-200 opacity-40 motion-safe:animate-fortune-bloom"
      aria-hidden="true"
    >
      <div className="size-full bg-[repeating-conic-gradient(var(--color-gold)_0_5deg,transparent_5deg_15deg)] mask-[radial-gradient(closest-side,var(--color-black)_30%,transparent_88%)] motion-safe:animate-fortune-rays" />
    </div>
  );
}

/** Each sparkle: how far in from the card's side (left or right), how far down it, and its size. */
const SPARKLES = [
  { left: -33, top: '6%', size: 18 },
  { left: -16, top: '23%', size: 10 },
  { left: -35, top: '53%', size: 14 },
  { left: -26, top: '77%', size: 20 },
  { right: -28, top: '3%', size: 12 },
  { right: -36, top: '18%', size: 20 },
  { right: -19, top: '41%', size: 10 },
  { right: -36, top: '63%', size: 16 },
  { right: -24, top: '90%', size: 12 },
  { left: -25, top: '94%', size: 10 },
];

/** Left out on the narrowest phones, whose edge would cut them. */
export function FortuneSparkles() {
  return (
    <div className="pointer-events-none absolute inset-0 text-gold max-xs:hidden" aria-hidden="true">
      {SPARKLES.map(({ size, ...place }, i) => (
        <span
          key={i}
          className="absolute motion-safe:animate-fortune-spark"
          style={{ ...place, width: size, height: size, animationDelay: `${1 + i * 0.05}s` }}
        >
          <svg className="size-full" viewBox="0 0 20 20">
            <path d={star(10, 10, 10)} fill="currentColor" />
          </svg>
        </span>
      ))}
    </div>
  );
}
