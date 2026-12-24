import ExternalLink from './ExternalLink';
import { YouTubeIcon } from './Icons';
import { headerButtonClass, headerButtonLiveClass } from './sharedClasses';

/**
 * The header's "Tutorial" button, same on rules and wishlist pages: blue YouTube mark. `label`
 * gives a more specific accessible name.
 */
export default function TutorialButton({ href, label }: { href: string; label?: string }) {
  return (
    <ExternalLink
      href={href}
      aria-label={label}
      className={`${headerButtonClass} ${headerButtonLiveClass} [&_svg]:size-4 [&_svg]:fill-current`}
    >
      <YouTubeIcon /> Tutorial
    </ExternalLink>
  );
}
