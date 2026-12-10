import ExternalLink from './ExternalLink';
import { YouTubeIcon } from './Icons';
import { headerButtonClass, headerButtonLiveClass } from './sharedClasses';

/**
 * The header's "Tutorial" button, the same on a collection game's rules
 * page and a wishlist game's page: a blue YouTube mark and label, never a
 * look-alike of its own. `label` is the accessible name where the page needs
 * one more specific than the words.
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
