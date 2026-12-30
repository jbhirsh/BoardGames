import { Link } from 'react-router';
import { useItemFilter } from '../context/useFilter';
import type { Game } from '../data/types';
import { FROM_LIST } from '../utils/fromList';
import { hasPlayPage, rulesPathFor } from '../utils/rulebooks';
import ArrivingPill from './ArrivingPill';
import { ArrowRightIcon } from './TimerIcons';
import { tapTargetClass } from './sharedClasses';
import { must } from '../../shared/must.ts';

/**
 * A small round Play arrow (44px tap on phones) to the rulebook; none without
 * one. Stops its click.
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

/** Play plus, for arriving games, the calendar (date panel). `arriving` is the Arrives label, else undefined. */
export function PlayActions({ game }: { game: Game }) {
  const onItsWay = game.arriving !== undefined;
  if (!onItsWay) return <PlayLink game={game} />;
  return (
    <span className="relative z-10 inline-flex items-center gap-3">
      <ArrivingPill name={game.name} arriving={must(game.arriving)} />
      <PlayLink game={game} />
    </span>
  );
}
