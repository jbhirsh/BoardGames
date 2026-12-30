import { useRulebookPages } from '../hooks/useRulebookPages';
import ExternalLink from './ExternalLink';
import RulebookPageColumn from './RulebookPageColumn';
import { reviewOpenClass } from './writeUpClasses';

/** The rulebook on the site, to turn through without leaving the edit sheet; the arrow opens the PDF itself. */
export default function RulebookViewPanel({ href, name, size }: { href: string; name: string; size: string }) {
  const drawn = useRulebookPages(href);
  const pages = drawn.pages === null ? '' : `${drawn.pages} ${drawn.pages === 1 ? 'page' : 'pages'}`;
  return (
    <div className="flex flex-col items-center gap-2" role="group" aria-label={`Rulebook for ${name}`}>
      <RulebookPageColumn
        drawn={drawn}
        name={`the rulebook for ${name}`}
        failed="The pages couldn't be drawn: open the PDF."
      >
        <ExternalLink href={href} className={reviewOpenClass} aria-label="Open the PDF in a new tab">
          <span aria-hidden="true">↗</span>
        </ExternalLink>
      </RulebookPageColumn>
      <p className="text-[14px] text-text2">{[pages, size].filter(Boolean).join(' · ')}</p>
    </div>
  );
}
