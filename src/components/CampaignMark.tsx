import { CROSS, STAR } from '../data/hogwartsDrawings';

/** An attempt's mark: a gold star for a win, a grey cross for a loss. */
export default function CampaignMark({ won, className = 'h-5 w-4.25' }: { won: boolean; className?: string }) {
  return (
    <svg
      className={`block flex-none ${won ? 'fill-gold stroke-star-edge stroke-[1.4]' : 'fill-none stroke-text2 stroke-[2.4]'} ${className}`}
      viewBox="0 0 17 20"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={won ? STAR : CROSS} />
    </svg>
  );
}
