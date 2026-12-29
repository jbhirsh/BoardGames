import { CROSS, STAR } from '../data/hogwartsDrawings';
import type { Attempt } from '../utils/hogwartsCampaign';

/** Marks to a line before they wrap. */
const ACROSS = 5;

/** A game's row of attempt marks, oldest first and drawn as one picture, the last line set to the right. */
export default function CampaignMarks({ tries }: { tries: readonly Attempt[] }) {
  if (!tries.length) return null;
  const across = Math.min(tries.length, ACROSS);
  const lines = Math.ceil(tries.length / ACROSS);
  // Each mark is 17 by 20, with 2 between them.
  const width = across * 19 - 2;
  const height = lines * 22 - 2;
  return (
    <svg
      className="block flex-none"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {tries.map((attempt, i) => {
        const line = Math.floor(i / ACROSS);
        const short = across - Math.min(tries.length - line * ACROSS, ACROSS);
        return (
          <path
            key={attempt.id}
            className={attempt.won ? 'fill-gold stroke-star-edge stroke-[1.4]' : 'fill-none stroke-text2 stroke-[2.4]'}
            transform={`translate(${(short + (i % ACROSS)) * 19} ${line * 22})`}
            d={attempt.won ? STAR : CROSS}
          />
        );
      })}
    </svg>
  );
}
