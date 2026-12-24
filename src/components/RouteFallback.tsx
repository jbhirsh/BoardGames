import type { ReactNode } from 'react';
import { useParams } from 'react-router';
import { useGames } from '../context/useGames';
import { WORD_CHECKER_GAME } from '../data/wordChecker';
import { rulebooks } from '../utils/rulebooks';
import { findGame, scoreLink } from '../utils/subPages';
import PageHeader from './PageHeader';
import { AiRulesIcon, CalculatorIcon, YouTubeIcon } from './Icons';
import { headerActionsClass, headerButtonClass } from './sharedClasses';

interface Props {
  /** The page's heading, drawn as a bar its size (the words aren't shown). */
  title?: string;
  /** The line under the heading, likewise. */
  desc?: string;
  /** Whether the page's header has box art. */
  art?: boolean;
  /** Whether the page's header is centred and narrow (PageHeader's `narrow`). */
  narrow?: boolean;
  /** Its header's buttons, the same elements, greyed and inert. */
  children?: ReactNode;
}

/**
 * What a lazy page shows while loading: its header in grey under PageFrame's Back link. Hidden header text
 * in the page's fonts wraps identically, so nothing moves when it loads.
 */
export default function RouteFallback({
  title = 'The Game Room',
  desc = 'Loading',
  art = true,
  narrow = false,
  children,
}: Props) {
  return (
    <PageHeader title={title} desc={desc} art={art} narrow={narrow} loading>
      {children}
    </PageHeader>
  );
}

// The rules page's buttons in grey, their words and icons there but unseen.
const buttonClass = `${headerButtonClass} cursor-default border-transparent bg-bg3 text-transparent [&_svg]:invisible`;

/**
 * The rules page's, sized by name, rulebook line and RulesPage's buttons, which may wrap or stack
 * on phones. Plain grey until the games query brings the collection, which RulesPage also awaits.
 */
export function RulesFallback() {
  const { slug, part } = useParams<{ slug: string; part?: string }>();
  const games = useGames();
  const game = findGame(games, slug);
  const book = game && rulebooks(game).find((b) => b.part === part);
  if (!game || !book) return <RouteFallback />;
  const scorePath = scoreLink(games.cards, game.slug, book.part);
  const count = [game.yt, scorePath, game.slug === WORD_CHECKER_GAME].filter(Boolean).length + 1;
  return (
    <RouteFallback title={game.name} desc={book.short}>
      <div className={headerActionsClass(count)}>
        {game.yt && (
          <span className={`${buttonClass} [&_svg]:size-4`}>
            <YouTubeIcon /> Tutorial
          </span>
        )}
        {scorePath && (
          <span className={buttonClass}>
            <CalculatorIcon /> Score
          </span>
        )}
        {game.slug === WORD_CHECKER_GAME && (
          <button type="button" className={buttonClass} disabled>
            Word Checker
          </button>
        )}
        <button type="button" className={buttonClass} disabled>
          <AiRulesIcon size={16} />
          Rule Helper
        </button>
      </div>
    </RouteFallback>
  );
}
