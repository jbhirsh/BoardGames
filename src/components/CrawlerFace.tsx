// Carl's and Donut's faces in the dungeon picker's buttons: each pulls a few while playing, fading from one to the next.
import { useEffect, useState } from 'react';
import { REDUCED_MOTION, useMediaQuery } from '../hooks/useMediaQuery';
import { must } from '../../shared/must.ts';

type Crawler = 'carl' | 'donut';

/** What each shows round and round: [face, ms]. */
const LOOKS: Record<Crawler, ReadonlyArray<readonly [string, number]>> = {
  carl: [
    ['grin', 5000],
    ['blink', 220],
    ['grin', 4000],
    ['brow', 2400],
    ['grin', 5000],
    ['blink', 220],
    ['grin', 3500],
    ['mask', 2400],
  ],
  donut: [
    ['open', 5500],
    ['blink', 240],
    ['open', 4000],
    ['meow', 1400],
    ['open', 5000],
    ['glow', 2200],
    ['blink', 240],
    ['open', 3000],
  ],
};
const REST: Record<Crawler, string> = { carl: 'grin', donut: 'open' };
const TAPPED: Record<Crawler, string> = { carl: 'shout', donut: 'meow' };

export function CrawlerFace({
  faces,
  crawler,
  on,
  tapped,
}: {
  /** The crawler's faces, by name. */
  faces: Record<string, string>;
  crawler: Crawler;
  on: boolean;
  /** Just tapped, so it pulls its own face. */
  tapped: boolean;
}) {
  const still = useMediaQuery(REDUCED_MOTION);
  const loop = LOOKS[crawler];
  // Donut starts part way round, so the two don't change together.
  const [at, setAt] = useState(crawler === 'carl' ? 0 : 2);
  const running = on && !still;
  useEffect(() => {
    if (!running) return;
    const next = setTimeout(() => setAt((i) => (i + 1) % loop.length), must(loop[at])[1]);
    return () => clearTimeout(next);
  }, [running, at, loop]);
  const playing = tapped ? TAPPED[crawler] : must(loop[at])[0];
  const face = running ? playing : REST[crawler];
  // A blink is quick, going and coming; any other face takes half a second.
  const before = must(loop[(at + loop.length - 1) % loop.length])[0];
  const fade = face === 'blink' || (!tapped && before === 'blink') ? 'duration-100' : 'duration-500';
  return (
    <span
      aria-hidden="true"
      className={`relative block size-9.5 flex-none overflow-hidden rounded-full transition-transform ${on ? '' : 'opacity-45 grayscale'} ${tapped && !still ? 'scale-115' : ''}`}
    >
      {Object.entries(faces).map(([name, src]) => (
        <img
          key={name}
          src={src}
          alt=""
          data-face={name}
          // The face before stays whole under the new one until that has faded in.
          className={`absolute inset-0 size-full object-cover transition-opacity ${name === face ? `z-1 opacity-100 ${fade}` : 'opacity-0 delay-500 duration-0'}`}
        />
      ))}
    </span>
  );
}
