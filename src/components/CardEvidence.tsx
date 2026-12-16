import { CheckIcon } from './Icons';

/** A line's rulebook page and the rulebook's own words, as the review sheet draws them in its preview and its editor. */

const chipClass =
  'inline-flex h-6 w-22 flex-none items-center justify-center gap-1 rounded-control bg-blue-bg text-[12px] font-semibold text-blue [&_svg]:size-3 [&_svg]:fill-none [&_svg]:stroke-current [&_svg]:stroke-2 [&_svg]:text-ok-fg';
/** The rulebook's own words under a line, in italics so a quote reads as one. */
const quoteClass = 'mt-1 block border-l-2 border-border2 pl-2 text-[12px] leading-4 text-text2 italic';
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
export function Chip({ page }: { page: number }) {
  return (
    <span className={chipClass}>
      <CheckIcon />
      <span>p.{page}</span>
    </span>
  );
}
