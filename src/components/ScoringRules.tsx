import CardPictures, { WithCard } from './CardPictures';
import LineText from './LineText';
import PadIcon from './PadIcon';
import { use, useId, useState } from 'react';
import { InlinePadContext } from '../context/helperFrameValue';
import { Link, useLocation } from 'react-router';
import { cameFromPage } from '../utils/fromList';
import { rulebookPath } from '../utils/rulebooks';
import { groupRules, type RuleGroup } from '../utils/ruleGroups';
import { pageLabel, pageSpoken } from '../utils/pageLabel';
import type { PadField } from '../data/pads';
import type { RuleLine } from '../data/scoreCalculators';
import { hasColumns } from '../utils/howtoLayout';
import { citesIn } from '../data/setupTypes';

/** The card a line is about: "Estate" in "Each Estate is worth 1 victory point." */
const CARD = /^Each (\w+) is worth/;

/**
 * Rules, each with its page chip: ruled off from each other, or close together under a group's heading.
 * A line with columns has its chips under it.
 */
export function RuleLines({
  lines,
  slug,
  part,
  close,
}: {
  lines: readonly RuleLine[];
  slug?: string;
  part?: string;
  close?: boolean;
}) {
  return (
    <ul>
      {lines.map((line) => (
        <li
          key={line.text}
          className={`flex flex-wrap items-center ${close ? '' : 'border-t border-border first:border-t-0'}`}
        >
          <div
            className={`min-w-0 pl-4 text-[16px] leading-[1.4] text-text ${close ? 'py-1.5' : 'py-3'} ${hasColumns(line.text) ? 'w-full pr-4' : 'flex-1 pr-2'}`}
          >
            <WithCard name={CARD.exec(line.text)?.[1]}>
              <LineText text={line.text} />
            </WithCard>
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

/** A group's heading: its rows' pictures and name. */
function GroupHeading({ name, rows, optional, pictures }: RuleGroup) {
  return (
    <h2 className="flex min-h-7 items-center gap-2 px-4 text-[16px] font-semibold text-text">
      {pictures.length > 0 && (
        <span className="flex flex-none gap-1">
          {pictures.map((picture) => (
            <PadIcon key={picture} icon={{ picture }} />
          ))}
        </span>
      )}
      <span className="min-w-0">
        {name} {optional && <span className="text-[14px] font-normal text-text2">optional</span>}
        {rows && <span className="block text-[14px] font-normal text-text2">{rows}</span>}
      </span>
    </h2>
  );
}

/**
 * The "how a pad scores" card: opens to its rules in groups, the sheet's rows each with their own.
 * Chips share a width, ending at the chevron. **Starred** numbers draw blue for player-count rules.
 */
export default function ScoringRules({
  lines,
  fields,
  slug,
  part,
  title = 'Scoring Rules',
}: {
  lines: readonly RuleLine[];
  /** The score sheet's rows, for a game that has one. */
  fields?: readonly PadField[];
  slug?: string;
  part?: string;
  /** The card's name, Title Case: "Win or lose" beside a pad's scoring. */
  title?: string;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  // Inside the Rule Helper (#912), Game end shows them below the pad already.
  const inline = use(InlinePadContext);
  if (lines.length === 0 || inline) return null;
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
      <div id={id} hidden={!open}>
        {/* The pictures are fetched only once it is opened. */}
        <CardPictures game={open ? slug : undefined}>
          {groupRules(lines, fields).map((group) => (
            <div key={group.name} className="border-t border-border pt-3 pb-2">
              {group.name && <GroupHeading {...group} />}
              <RuleLines lines={group.lines} slug={slug} part={part} close />
            </div>
          ))}
        </CardPictures>
      </div>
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
