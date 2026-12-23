import { useId, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { RuleLine } from '../data/scoreCalculators';
import { citesIn, type Cite } from '../data/setupTypes';
import { CalculatorIcon } from './Icons';
import LineChips from './LineChips';
import { CountChips } from './SetupCard';
import { headerButtonClass, headerButtonLiveClass } from './sharedClasses';

/** A line's text with a `**number**` drawn blue, the numbers a count changes. */
function Words({ text }: { text: string }) {
  return text.split(/\*\*(.+?)\*\*/).map((part, i) =>
    i % 2 ? (
      <b key={i} className="font-semibold text-blue">
        {part}
      </b>
    ) : (
      part
    ),
  );
}

const WIN = (
  <svg
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M4 8l3 3 5-6" />
  </svg>
);
const LOSE = (
  <svg
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />
  </svg>
);

const GROUPS = [
  { outcome: 'win', title: 'You win when', badge: 'bg-ok-tint/20 text-ok-fg', icon: WIN },
  { outcome: 'lose', title: 'You lose when', badge: 'bg-bad-tint/20 text-bad-fg', icon: LOSE },
  { outcome: 'neither', title: 'The game ends when', badge: 'bg-bg3 text-text2', icon: null },
] as const;

/** A win or lose line's condition alone: "The players lose if 8 outbreaks occur" reads "8 outbreaks occur". */
function conditionOf(line: RuleLine): string {
  // How a card drafted before the prompt asked for the condition alone opens a win or lose line.
  const LEAD = /^(?:the players?|you|players?)\s+(?:win|lose)\s+(?:together\s+)?(?:if|when|as soon as)\s+/i;
  const rest = line.outcome === 'win' || line.outcome === 'lose' ? line.text.replace(LEAD, '') : line.text;
  return rest.charAt(0).toUpperCase() + rest.slice(1);
}

/** One line of a group: its condition and the rulebook pages it comes from as chips that open the reader there. */
function Line({
  line,
  pdf,
  label,
  readerFailed,
  onOpen,
}: {
  line: RuleLine;
  pdf: string;
  label: string;
  readerFailed: boolean;
  onOpen: (cite: Cite) => void;
}) {
  return (
    <li className="flex items-center border-t border-border pl-4 first:border-t-0">
      <span className="min-w-0 flex-1 py-3 pr-2 text-[14px] leading-[1.4] text-text">
        <span className="block max-w-[70ch]">
          <Words text={conditionOf(line)} />
        </span>
      </span>
      <LineChips cites={citesIn(line)} pdf={pdf} label={label} readerFailed={readerFailed} onOpen={onOpen} />
    </li>
  );
}

/**
 * The Rule Helper's Game end tab (#624): every way the game ends, in a card for
 * the ways the players win ("You win when"), one for the ways they lose ("You
 * lose when") and, for a card that only says the game ends, one for those,
 * each line with the rulebook page it comes from. Then the Scoring Rules, the
 * lines that give or take points, folded to their title; where the game has no
 * calculator `intro` is the first of them (why no points are kept).
 */
export default function GameEnd({
  lines,
  picker,
  intro,
  extra,
  score,
  pdf,
  label,
  readerFailed,
  onOpen,
}: {
  lines: readonly RuleLine[];
  /** The player count to pick, where the Scoring Rules differ by it: the same choice as the other tabs'. */
  picker?: { counts: readonly number[]; players: number | null; onChoose: (n: number) => void };
  /** The first Scoring Rules line, from a card that says no points are kept. */
  intro?: string;
  /** What follows the Scoring Rules (the link to open an issue for a calculator a game needs). */
  extra?: ReactNode;
  /** The game's score pad, when it has one: a button at the end of the card. */
  score?: { to: string; state: unknown };
  pdf: string;
  /** The rulebook's name, for each chip's label. */
  label: string;
  readerFailed: boolean;
  onOpen: (cite: Cite) => void;
}) {
  const [open, setOpen] = useState(true);
  const id = useId();
  const points = lines.filter((l) => !l.outcome);
  const scoring = intro === undefined ? points : [{ text: intro }, ...points];
  return (
    <div aria-label="Game end" className="flex flex-col gap-3 p-4">
      {picker && (
        <div>
          {picker.players === null && <p className="mb-2 text-[14px] text-text2">How many are playing?</p>}
          <CountChips counts={picker.counts} players={picker.players} onChoose={picker.onChoose} />
        </div>
      )}
      {GROUPS.map(({ outcome, title, badge, icon }) => {
        const mine = lines.filter((l) => l.outcome === outcome);
        if (mine.length === 0) return null;
        return (
          <section
            key={outcome}
            aria-label={title}
            className="overflow-hidden rounded-control border border-border bg-surface"
          >
            <h2 className="flex min-h-11 items-center gap-3 px-4 text-[16px] font-semibold text-text">
              {icon && (
                <span
                  aria-hidden="true"
                  className={`grid size-5 place-items-center rounded-full [&_svg]:size-3 ${badge}`}
                >
                  {icon}
                </span>
              )}
              {title}
            </h2>
            <ul>
              {mine.map((l) => (
                <Line key={l.text} line={l} pdf={pdf} label={label} readerFailed={readerFailed} onOpen={onOpen} />
              ))}
            </ul>
          </section>
        );
      })}
      {scoring.length > 0 && (
        <section aria-label="Scoring rules" className="overflow-hidden rounded-control border border-border bg-surface">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={id}
            onClick={() => setOpen(!open)}
            className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 px-4 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue"
          >
            <span className="text-[16px] font-semibold text-text">Scoring Rules</span>
            <svg
              className={`-mr-1 size-5 text-text2 ${open ? 'rotate-180' : ''}`}
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M3 5.5l5 5 5-5" />
            </svg>
          </button>
          <ul id={id} hidden={!open}>
            {scoring.map((l) => (
              <Line key={l.text} line={l} pdf={pdf} label={label} readerFailed={readerFailed} onOpen={onOpen} />
            ))}
          </ul>
        </section>
      )}
      {extra}
      {score && (
        <Link
          to={score.to}
          state={score.state}
          className={`${headerButtonClass} ${headerButtonLiveClass} w-full justify-center`}
        >
          <CalculatorIcon /> Score
        </Link>
      )}
    </div>
  );
}
