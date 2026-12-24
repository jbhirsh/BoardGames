import { Link } from 'react-router';
import type { Game } from '../data/types';
import { useItemFilter } from '../context/useFilter';
import { FROM_LIST } from '../utils/fromList';
import { rulesPathFor } from '../utils/rulebooks';
import { PlayIcon } from './TimerIcons';

/**
 * A game's Play action on a list row's panel. Rows are many, so it's named for its game, starting
 * with the button's word (WCAG 2.5.3): "Play Catan". The tooltip matches, so no browser reads
 * "Play" as description. The click stops here so the row won't toggle. FROM_LIST makes Back restore
 * the list; it opens the filters' tab (rulesPathFor). Callers render it only for games with bundled
 * rulebooks.
 */
export default function RulesLink({ game, className }: { game: Game; className: string }) {
  const filter = useItemFilter();
  const label = `Play ${game.name}`;
  return (
    <Link
      className={className}
      to={rulesPathFor(game, filter)}
      state={FROM_LIST}
      aria-label={label}
      title={label}
      onClick={(e) => e.stopPropagation()}
    >
      <PlayIcon /> Play
    </Link>
  );
}
