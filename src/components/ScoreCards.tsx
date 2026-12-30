import type { ReactNode } from 'react';
import { TEAM_TEXT } from './timerClasses';

interface ScoreCard {
  /** What the card is called: the player's or team's name as shown. */
  name: string;
  /** The running score. */
  score: number | string;
  /** A line under the name (Spades' bags). */
  note?: ReactNode;
  /** The card whose turn it is: highlighted. */
  active?: boolean;
  /** Leads or has won: shaded. */
  leads?: boolean;
}

interface Props {
  cards: readonly ScoreCard[];
  label?: string;
}

// Two cards on a 320px row can't fit name and score side by side, so the score drops below.
const cardClass =
  'relative flex w-full min-w-0 items-center justify-between gap-2 rounded-panel border px-4 py-2.5 text-left max-xs:flex-col max-xs:items-start max-xs:justify-center';

/**
 * Names and scores, two per row, in TEAM_TEXT colors, on a started pad that keeps score as it's played.
 */
export default function ScoreCards({ cards, label = 'Scores' }: Props) {
  return (
    <ul className="mb-3 grid list-none grid-cols-2 gap-3" aria-label={label}>
      {cards.map((c, i) => {
        const tone = TEAM_TEXT[i % TEAM_TEXT.length];
        const look = c.leads
          ? 'sc-win border-award-fg/40 bg-award-fg/10'
          : c.active
            ? 'border-blue bg-blue/12'
            : 'border-border bg-surface';
        return (
          <li key={i} className="min-w-0">
            <div className={`${cardClass} ${look}`}>
              <span className="flex min-w-0 flex-col">
                <span className={`min-w-0 text-[16px] font-semibold wrap-anywhere ${tone}`}>{c.name}</span>
                {c.note}
              </span>{' '}
              <span
                className={`flex-none text-[30px] leading-none font-bold tabular-nums ${tone}`}
                aria-label={`${c.name}: ${c.score}`}
              >
                {c.score}
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
