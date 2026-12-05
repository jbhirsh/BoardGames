import { useId, useState } from 'react';
import { Link } from 'react-router';
import { rulebookPath } from '../utils/rulebooks';
import type { RuleLine } from '../data/scoreCalculators';

/**
 * How a pad scores, in a card every score pad shares: closed to a title
 * and a chevron, open to a line a rule, each with the rulebook page it
 * comes from as a chip that opens the reader there (a line with no page,
 * a rule the pad applies itself, has no chip). The chips are one
 * width and end where the chevron's visible edge does. The title is the
 * type scale's header size (16px, semibold) and the lines its body (16px).
 */
export default function ScoringRules({
  lines,
  slug,
  part,
}: {
  lines: readonly RuleLine[];
  slug?: string;
  part?: string;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <section
      aria-label="Scoring rules"
      className="mt-3 overflow-hidden rounded-control border border-border bg-surface"
    >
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
        {lines.map((line) => (
          <li key={line.text} className="flex items-center border-t border-border first:border-t-0">
            <span className="min-w-0 flex-1 py-3 pr-2 pl-4 text-[16px] leading-[1.4] text-text">{line.text}</span>
            {line.page && slug && (
              <Link
                to={rulebookPath(slug, part, line.page)}
                aria-label={`Rulebook, page ${line.page}`}
                className="flex h-11 w-26 shrink-0 items-center justify-end pr-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue"
              >
                <span className="grid h-6 w-22 place-items-center rounded-control bg-blue-bg text-[12px] font-semibold text-blue">
                  p.{line.page}
                </span>
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
