import { Link } from 'react-router';
import { useItemFilter } from '../context/useFilter';
import type { Game } from '../data/types';
import { FROM_LIST } from '../utils/fromList';
import { hasPlayPage, rulesPathFor } from '../utils/rulebooks';
import { ArrowRightIcon } from './TimerIcons';
import { tapTargetClass } from './sharedClasses';

/**
 * A game's Play: a small round arrow (32 by 24px, its tap area 44px on a
 * phone) to its rulebook page, on a card and on a phone's Collection line alike.
 * Nothing for a game with no rulebook. It stops its click, so the card or
 * line behind it doesn't also open its pop-up.
 */
export default function PlayLink({ game, className = '' }: { game: Game; className?: string }) {
  const filter = useItemFilter();
  if (!hasPlayPage(game)) return null;
  return (
    <Link
      className={`inline-flex h-6 w-8 items-center justify-center rounded-full border border-blue-tint/30 bg-blue-bg text-blue hover:border-blue-tint/50 hover:bg-blue-bg2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${tapTargetClass} relative z-10 [&_svg]:size-4 ${className}`}
      to={rulesPathFor(game, filter)}
      state={FROM_LIST}
      aria-label={`Play ${game.name}`}
      title={`Play ${game.name}`}
      onClick={(e) => e.stopPropagation()}
    >
      <ArrowRightIcon />
    </Link>
  );
}
