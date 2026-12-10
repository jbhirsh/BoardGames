import type { ReactNode } from 'react';
import { useParams } from 'react-router';
import { useGames } from '../context/useGames';
import { scorePadLink } from '../data/scoreCalculators';
import { WORD_CHECKER_GAME } from '../data/wordChecker';
import { rulebooks } from '../utils/rulebooks';
import { findGame } from '../utils/subPages';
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
 * What a page shows while its code loads (main.tsx loads every page but the
 * home page when it is first opened): its header in grey, under the Back
 * link its frame already draws (PageFrame), so a slow connection shows where the page is going rather than a
 * blank screen. The bars are the header's own text, laid out in the page's
 * fonts and hidden, so they wrap where the page's would and the page drops in
 * without moving.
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
 * The rules page's, sized by its game's name and rulebook line and the
 * buttons RulesPage puts beside them, since on a phone a long name wraps and
 * two buttons may stack. Until the games query brings the collection (which
 * RulesPage also waits for behind this), the plain grey header.
 */
export function RulesFallback() {
  const { slug, part } = useParams<{ slug: string; part?: string }>();
  const game = findGame(useGames(), slug);
  const book = game && rulebooks(game).find((b) => b.part === part);
  if (!game || !book) return <RouteFallback />;
  const count =
    [game.yt, scorePadLink(game.slug, book.part), game.slug === WORD_CHECKER_GAME].filter(Boolean).length + 1;
  return (
    <RouteFallback title={game.name} desc={book.short}>
      <div className={headerActionsClass(count)}>
        {game.yt && (
          <span className={`${buttonClass} [&_svg]:size-4`}>
            <YouTubeIcon /> Tutorial
          </span>
        )}
        {scorePadLink(game.slug, book.part) && (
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
