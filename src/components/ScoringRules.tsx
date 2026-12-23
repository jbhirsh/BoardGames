import { useId, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { cameFromPage } from '../utils/fromList';
import { rulebookPath } from '../utils/rulebooks';
import { pageLabel, pageSpoken } from '../utils/pageLabel';
import type { RuleLine } from '../data/scoreCalculators';
import { citesIn } from '../data/setupTypes';

const ENDINGS = { win: 'You win when', lose: 'You lose when', neither: 'The game ends when' } as const;

/**
 * The lines in the order drawn: those that only score, then each kind of
 * ending under its heading (on its first line), as the rules page's game end
 * card heads them, so a condition reads as one ("A player has 6 tokens").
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

/**
 * How a pad scores, in a card every score pad shares: closed to a title
 * and a chevron, open to a line a rule, each with the rulebook page it
 * comes from as a chip that opens the reader there (a line with no page,
 * a rule the pad applies itself, has no chip). The chips are one
 * width and end where the chevron's visible edge does. The title is the
 * type scale's header size (16px, semibold) and the lines its body (16px).
 * A **number** between stars in a line is drawn blue, as the setup card's
 * numbers are, for the rules that change with the players.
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
      <ul id={id} hidden={!open}>
        {grouped(lines).map(([line, heading]) => (
          <li key={line.text} className="flex flex-wrap items-center border-t border-border first:border-t-0">
            {heading && <p className="w-full px-4 pt-3 text-[14px] font-semibold text-text2">{heading}</p>}
            <span className="min-w-0 flex-1 py-3 pr-2 pl-4 text-[16px] leading-[1.4] text-text">
              {line.text.split(/\*\*(.+?)\*\*/).map((part, i) =>
                i % 2 ? (
                  <b key={i} className="font-semibold text-blue">
                    {part}
                  </b>
                ) : (
                  part
                ),
              )}
            </span>
            {slug && citesIn(line).length > 0 && (
              <div className="flex shrink-0 flex-col">
                {citesIn(line).map((c, i) => (
                  <RuleChip
                    key={`${i} ${c.page}`}
                    slug={slug}
                    part={part}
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
    </section>
  );
}

/**
 * A rule's page chip. Back on the rules page comes home to the pad it was
 * opened from, and the quote is what the reader marks there (a router
 * hook, so only a pad that has a rulebook to link to renders it). It is 44px
 * tall alone or one of several in a column, so stacked chips (20px apart)
 * never share a tap.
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
