import LineText from './LineText';
import { useId, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { cameFromPage } from '../utils/fromList';
import { rulebookPath } from '../utils/rulebooks';
import { pageLabel, pageSpoken } from '../utils/pageLabel';
import type { RuleLine } from '../data/scoreCalculators';
import { hasColumns } from '../utils/howtoLayout';
import { citesIn } from '../data/setupTypes';

const ENDINGS = { win: 'You win when', lose: 'You lose when', neither: 'The game ends when' } as const;

/**
 * Draw order: scoring lines, then endings under headings, as the game end card does, so conditions
 * read as one.
 */
function grouped(lines: readonly RuleLine[]): [RuleLine, string | null][] {
  return [
    ...lines.filter((l) => !l.outcome).map((l): [RuleLine, null] => [l, null]),
    ...(['win', 'lose', 'neither'] as const).flatMap((outcome) =>
      lines
        .filter((l) => l.outcome === outcome)
        .map((l, i): [RuleLine, string | null] => [l, i === 0 ? ENDINGS[outcome] : null]),
    ),
  ];
}

/** Scoring Rules lines, each with its page chip: a line with columns has its chips under it. */
export function RuleLines({
  id,
  hidden,
  lines,
  slug,
  part,
}: {
  id?: string;
  hidden?: boolean;
  lines: readonly RuleLine[];
  slug?: string;
  part?: string;
}) {
  return (
    <ul id={id} hidden={hidden}>
      {grouped(lines).map(([line, heading]) => (
        <li key={line.text} className="flex flex-wrap items-center border-t border-border first:border-t-0">
          {heading && <p className="w-full px-4 pt-3 text-[14px] font-semibold text-text2">{heading}</p>}
          <div
            className={`min-w-0 py-3 pl-4 text-[16px] leading-[1.4] text-text ${hasColumns(line.text) ? 'w-full pr-4' : 'flex-1 pr-2'}`}
          >
            <LineText text={line.text} />
          </div>
          {slug && citesIn(line).length > 0 && (
            <div className={hasColumns(line.text) ? 'flex w-full flex-wrap justify-end' : 'flex shrink-0 flex-col'}>
              {citesIn(line).map((c, i) => (
                <RuleChip
                  key={`${i} ${c.page}`}
                  slug={slug}
                  part={line.part ?? part}
                  page={c.page}
                  endPage={c.endPage}
                  quote={c.quote}
                />
              ))}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

/**
 * The "how a pad scores" card: a line per rule with its page chip (none for pad-applied rules).
 * **Starred** numbers draw blue for player-count rules.
 */
export default function ScoringRules({
  lines,
  slug,
  part,
  title = 'Scoring Rules',
}: {
  lines: readonly RuleLine[];
  slug?: string;
  part?: string;
  /** The card's name, Title Case: "Win or lose" beside a pad's scoring. */
  title?: string;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  if (lines.length === 0) return null;
  return (
    <section
      aria-label={title.charAt(0) + title.slice(1).toLowerCase()}
      className="mt-3 overflow-hidden rounded-control border border-border bg-surface"
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 px-4 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue"
      >
        <span className="text-[16px] font-semibold text-text">{title}</span>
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
      <RuleLines id={id} hidden={!open} lines={lines} slug={slug} part={part} />
    </section>
  );
}

/**
 * A rule's page chip. Back returns to the pad; the reader marks the quote. 44px tall, so stacked
 * chips (20px apart) never share a tap.
 */
function RuleChip({
  slug,
  part,
  page,
  endPage,
  quote,
}: {
  slug: string;
  part?: string;
  page: number;
  endPage?: number;
  quote?: string;
}) {
  const { pathname } = useLocation();
  return (
    <Link
      to={rulebookPath(slug, part, page)}
      state={{ ...cameFromPage(pathname), quote, endPage }}
      className="flex h-11 w-26 shrink-0 items-center justify-end pr-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue"
    >
      <span className="sr-only">Rulebook,</span>{' '}
      {endPage !== undefined && <span className="sr-only">{pageSpoken(page, endPage)}</span>}
      <span
        aria-hidden={endPage !== undefined ? true : undefined}
        className="grid h-6 w-22 place-items-center rounded-control bg-blue-bg text-[12px] font-semibold text-blue"
      >
        {pageLabel(page, endPage)}
      </span>
    </Link>
  );
}
