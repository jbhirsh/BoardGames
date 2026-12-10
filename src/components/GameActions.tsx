import type { Game } from '../data/types';
import RulesLink from './RulesLink';
import { actionButtonClass, rowFootClass } from './sharedClasses';
import { hasPlayPage } from '../utils/rulebooks';

// Play, small and soft: the footer actions' radius and the 44px tap on a phone.
// On a phone it fills the open row's foot; from sm: up it is a small button
// at the right.
const playClass = `rules-btn rules-btn--primary ${actionButtonClass} h-9 flex-1 border-blue-tint/30 bg-blue-bg font-semibold text-blue hover:border-blue-tint/50 hover:bg-blue-bg2 sm:h-7 sm:flex-none [&_svg]:block [&_svg]:size-3.5 [&_svg]:shrink-0`;

/**
 * A game's one action on an open list row, phone line or table row: Play, to
 * its page, where its tools (rules, assistant, setup, who starts, timer,
 * score, word checker) and its tutorial video are. A game with no rulebook
 * has nothing to play from, so it shows no action at all. A card's Play is
 * the arrow in its description (GameCard).
 */
export default function GameActions({ game }: { game: Game }) {
  if (!hasPlayPage(game)) return null;
  return (
    <div className={rowFootClass}>
      <RulesLink game={game} className={playClass} />
    </div>
  );
}
