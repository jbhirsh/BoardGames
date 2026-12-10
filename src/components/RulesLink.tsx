import { Link } from 'react-router';
import type { Game } from '../data/types';
import { useItemFilter } from '../context/useFilter';
import { FROM_LIST } from '../utils/fromList';
import { rulesPathFor } from '../utils/rulebooks';
import { PlayIcon } from './TimerIcons';

/**
 * A game's Play action (its page of rules, assistant, setup, who goes first
 * and timer), on a list row's expanded panel. Thirty of them share a page,
 * so each is named for its game, and the name starts with the word on the
 * button (WCAG 2.5.3, label in name): "Play Catan". The tooltip says the
 * same, so no browser reads a bare "Play" after it as a description. The
 * click stops at the link, so the row it sits under doesn't toggle too. It
 * carries FROM_LIST, so the rules page's Back returns to the list as it was
 * left, and goes to the tab the filters point to (rulesPathFor). Only a game
 * with a bundled rulebook has one: the caller shows nothing without it.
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
