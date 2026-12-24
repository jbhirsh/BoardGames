import ExternalLink from './ExternalLink';
import { pillBaseClass } from './editRowParts';
import { GitHubIcon, OutArrowIcon } from './Icons';

/**
 * A prefilled GitHub new-issue link (no token): mark, `label` and arrow; tool
 * ideas pass null. New tab via ExternalLink, so parents don't toggle.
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
