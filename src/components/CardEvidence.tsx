import { CheckIcon } from './Icons';
import { tapTargetClass } from './sharedClasses';
import { pageLabel } from '../utils/pageLabel';

/** A line's rulebook page and the rulebook's own words, as the review sheet draws them in its preview and its editor. */

const chipClass =
  'inline-flex h-6 w-22 flex-none items-center justify-center gap-1 rounded-control bg-blue-bg text-[12px] font-semibold text-blue [&_svg]:size-3 [&_svg]:fill-none [&_svg]:stroke-current [&_svg]:stroke-2 [&_svg]:text-ok-fg';
/** The rulebook's own words under a line, in italics so a quote reads as one. */
const quoteClass = 'mt-1 block border-l-2 border-border2 pl-2 text-[14px] leading-5 text-text2 italic';
export const noteClass = 'block text-[12px] leading-4 text-text2';

/** Letters and digits only, lower case: two texts that differ only in quote marks, spacing or markup compare equal. */
const words = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/**
 * The rulebook's words under a line: when the line is that very sentence, it
 * says "Direct quote" instead of printing it twice; when the line is
 * paraphrased, the full sentence it comes from.
 */
export function Quote({ quote, line }: { quote: string; line: string }) {
  if (words(quote) === words(line)) return <span className={noteClass}>Direct quote</span>;
  return <q className={quoteClass}>{quote}</q>;
}

/** A line's page, the way the setup card and Scoring Rules draw it: the rulebook's own words were checked on that page. */
export function Chip({ page, endPage }: { page: number; endPage?: number }) {
  return (
    <span className={chipClass}>
      <CheckIcon />
      <span>{pageLabel(page, endPage)}</span>
    </span>
  );
}

/** What the review sheet draws for a source: its page and the rulebook's own words on it. */
interface Evidence {
  page: number;
  endPage?: number;
  quote: string;
}

const evidenceRowClass = 'flex basis-full items-center gap-3';

function EvidenceRow({ source, line }: { source: Evidence; line: string }) {
  return (
    <div className={evidenceRowClass}>
      <span className="min-w-0 flex-1 [&>q]:mt-0">
        <Quote quote={source.quote} line={line} />
      </span>
      <Chip page={source.page} endPage={source.endPage} />
    </div>
  );
}

/**
 * The sources after a line's first, each a quote with its own page chip beside it (the first sits in the line's own
 * row, as a line with one source always has). The second shows; the rest fold under "N more quotes". Goes inside a
 * row that wraps (`flex-wrap`), so each takes a row of its own.
 */
export function MoreEvidence({ sources, line }: { sources: readonly Evidence[]; line: string }) {
  const [, second, ...rest] = sources;
  if (!second) return null;
  return (
    <>
      <EvidenceRow source={second} line={line} />
      {rest.length > 0 && (
        <details className="basis-full">
          <summary
            className={`block cursor-pointer text-[12px] leading-[1.334] text-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${tapTargetClass}`}
          >
            {rest.length} more {rest.length === 1 ? 'quote' : 'quotes'}
            <span aria-hidden="true" className="ml-1">
              ▾
            </span>
          </summary>
          {rest.map((s, i) => (
            <EvidenceRow key={`${i} ${s.page}`} source={s} line={line} />
          ))}
        </details>
      )}
    </>
  );
}
