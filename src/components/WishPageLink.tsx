import { Link } from 'react-router';
import { FROM_LIST } from '../utils/fromList';
import { ArrowRightIcon } from './TimerIcons';
import { tapTargetClass } from './sharedClasses';

/**
 * The round arrow to /wish/:id: 32×24 drawn, 44px phone tap. FROM_LIST makes Back restore the list.
 */
export default function WishPageLink({ id, name, className = '' }: { id: string; name: string; className?: string }) {
  return (
    <Link
      to={`/wish/${id}`}
      state={FROM_LIST}
      aria-label={`Open page for ${name}`}
      onClick={(e) => e.stopPropagation()}
      className={`inline-flex h-6 w-8 shrink-0 items-center justify-center rounded-full border border-blue-tint/30 bg-blue-bg text-blue hover:border-blue-tint/50 hover:bg-blue-bg2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue [&_svg]:size-4 ${tapTargetClass} ${className}`}
    >
      <ArrowRightIcon />
    </Link>
  );
}
