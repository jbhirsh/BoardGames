import type { ReactNode } from 'react';
import { ScoreIcon } from './ScoreIcons';
import { TEAM_TEXT } from './timerClasses';

interface ScoreCard {
  /** What the card is called: the player's or team's name as shown. */
  name: string;
  /** The running score. */
  score: ReactNode;
  /** A line under the name (Spades' bags). */
  note?: ReactNode;
  /** The score with its unit ("24 VP"), which a button's name says after the name; its text alone when absent. */
  description?: string;
  /** The card whose turn it is, or who is being scored: highlighted. */
  active?: boolean;
  /** Leads or has won: crowned and shaded. */
  leads?: boolean;
  /** Crowned without the shading (the winner on the finished team pad). */
  crown?: boolean;
}

interface Props {
  cards: readonly ScoreCard[];
  /** Given, each card is a button that takes the card's place: the way to pick whose scores are open. */
  onSelect?: (index: number) => void;
  label?: string;
}

// Two cards share a 320px row with room for a name or its score, not both side by side: there the score drops under the name, so it can grow without the card growing.
const cardClass =
  'relative flex w-full min-w-0 items-center justify-between gap-2 rounded-panel border px-4 py-2.5 text-left max-xs:flex-col max-xs:items-start max-xs:justify-center';

/**
 * Each player's or team's name and score, two to a row, in the colours of
 * TEAM_TEXT (the name and the score, so a name is known at a glance): what
 * every score pad shows once it has started. The team pads show them to
 * be read; the player-at-a-time pads make each one a button.
 */
export default function ScoreCards({ cards, onSelect, label = 'Scores' }: Props) {
  return (
    <ul className="mb-3 grid list-none grid-cols-2 gap-3" aria-label={label}>
      {cards.map((c, i) => {
        const tone = TEAM_TEXT[i % TEAM_TEXT.length];
        const look = c.leads
          ? 'sc-win border-award-fg/40 bg-award-fg/10'
          : c.active
            ? 'border-blue bg-blue/12'
            : 'border-border bg-surface';
        const body = (
          <>
            <span className="flex min-w-0 flex-col">
              <span className="flex min-w-0 items-center gap-1.5 text-[16px] font-semibold text-text">
                {(c.leads || c.crown) && <ScoreIcon kind="winner" className="size-4.5 flex-none text-award-fg" />}
                <span className={`min-w-0 wrap-anywhere ${tone}`}>{c.name}</span>
              </span>
              {c.note}
            </span>{' '}
            <span
              className={`flex-none text-[30px] leading-none font-bold tabular-nums ${tone}`}
              {...(onSelect ? {} : { 'aria-label': `${c.name}: ${c.score}` })}
            >
              {c.score}
            </span>
          </>
        );
        return (
          <li key={i} className="min-w-0">
            {onSelect ? (
              <button
                type="button"
                className={`${cardClass} cursor-pointer ${look} ${c.active ? 'active' : ''}`}
                aria-pressed={Boolean(c.active)}
                aria-label={c.description && `${c.name} ${c.description}`}
                onClick={() => onSelect(i)}
              >
                {body}
              </button>
            ) : (
              <div className={`${cardClass} ${look}`}>{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
