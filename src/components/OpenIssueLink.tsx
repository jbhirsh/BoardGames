import ExternalLink from './ExternalLink';
import { pillBaseClass } from './editRowParts';
import { GitHubIcon, OutArrowIcon } from './Icons';

/**
 * A link that opens GitHub's new-issue page, prefilled (the site never writes
 * to GitHub and needs no token): the GitHub mark, `label` and the out arrow
 * in the edit sheet's pill (as wide as its words and icons make it), or in
 * `className`'s own look. A tool idea's is the
 * two icons alone (`label` null). The page opens in a new tab through
 * ExternalLink, so the row or card it sits in doesn't toggle too.
 */
export default function OpenIssueLink({
  href,
  label = 'Open issue',
  className = pillBaseClass,
  'aria-label': ariaLabel,
}: {
  href: string;
  /** The words beside the mark; null for the icons alone. */
  label?: string | null;
  className?: string;
  'aria-label'?: string;
}) {
  return (
    <ExternalLink href={href} className={className} aria-label={ariaLabel}>
      <GitHubIcon />
      {label}
      {/* The arrow's drawing has 3.25px of empty space on its right; pulling it in centres the ink, not the box. */}
      <span className="mr-[-3.25px] flex">
        <OutArrowIcon />
      </span>
    </ExternalLink>
  );
}
