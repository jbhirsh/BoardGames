import ExternalLink from './ExternalLink';
import { pillClass } from './editRowParts';
import { GitHubIcon, OutArrowIcon } from './Icons';

/**
 * A link that opens GitHub's new-issue page, prefilled (the site never writes
 * to GitHub and needs no token): the GitHub mark, `label` and the out arrow
 * in the edit sheet's pill, or in `className`'s own look. A tool idea's is the
 * two icons alone (`label` null). The page opens in a new tab through
 * ExternalLink, so the row or card it sits in doesn't toggle too.
 */
export default function OpenIssueLink({
  href,
  label = 'Open issue',
  className = pillClass,
  icons = true,
  'aria-label': ariaLabel,
}: {
  href: string;
  /** The words beside the mark; null for the icons alone. */
  label?: string | null;
  className?: string;
  /** The GitHub mark and out arrow around the words; the edit sheet's rows show the words alone. */
  icons?: boolean;
  'aria-label'?: string;
}) {
  return (
    <ExternalLink href={href} className={className} aria-label={ariaLabel}>
      {icons && <GitHubIcon />}
      {label}
      {icons && <OutArrowIcon />}
    </ExternalLink>
  );
}
