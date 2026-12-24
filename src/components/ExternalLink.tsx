import type { AnchorHTMLAttributes } from 'react';

type Props = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'target' | 'rel' | 'onClick'> & { href: string };

/**
 * A third-party link in a new tab without opener or referrer, a plain
 * anchor for middle-click. Clicks stop here, so rows and cards don't
 * toggle.
 */
export default function ExternalLink({ href, children, ...rest }: Props) {
  return (
    <a {...rest} href={href} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>
      {children}
    </a>
  );
}
