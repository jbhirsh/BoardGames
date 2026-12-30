import { Link, useLocation, useNavigate, type Location } from 'react-router';
import { backToPage, cameFromDeck, cameFromList } from '../utils/fromList';
import { useGames } from '../context/useGames';
import { findGame } from '../utils/subPages';
import { tapTargetClass } from './sharedClasses';

/**
 * "← The Game Room" on every sub-page, named for the parent. From the list (FROM_LIST) it goes
 * back in history, restoring filters and scroll, as installed apps lack Back. Else home. Always
 * a real link, so new tabs and copying work.
 */

/** A tool opened any other way still goes back to its game's page. */
function toolGamePage(pathname: string): string | undefined {
  const slug = /^\/(?:score|first|timer)\/([^/]+)/.exec(pathname)?.[1];
  return slug === undefined ? undefined : `/rules/${slug}`;
}

export default function BackLink({ to = '/', label = 'The Game Room' }: { to?: string; label?: string }) {
  // A tool page opened from rules goes back there, saying just Back. A Card Deck game (`to`, `label`) goes
  // back to the deck: history, else a link whose Back goes home.
  const location: Location<unknown> = useLocation();
  const fromList = cameFromList(location.state);
  // A game's tool (who starts, the timer, the score pad) opened from its rules page goes back to that page.
  const backTo = to === '/' ? (backToPage(location.state) ?? toolGamePage(location.pathname)) : undefined;
  const navigate = useNavigate();
  const games = useGames();
  // A tool page names the game it goes back to; before the games are in, it just says Back.
  const toolGame = findGame(games, backTo?.match(/^\/rules\/([^/]+)/)?.[1]);

  return (
    <Link
      to={backTo ?? to}
      state={undefined}
      className={`back-link mb-6 inline-flex items-center gap-1 text-[14px] font-medium text-blue [transition:opacity_0.15s] hover:opacity-70 ${tapTargetClass} z-31`}
      onClick={(e) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        if (to !== '/') {
          // A deck game from the overview goes back in history, so the overview's Back reaches the list.
          if (cameFromDeck(location.state) && location.key !== 'default') {
            e.preventDefault();
            void navigate(-1);
          }
          return;
        }
        if (backTo !== undefined) {
          // Only a click from the rules page leaves it as the previous entry.
          e.preventDefault();
          if (location.key === 'default') void navigate(backTo);
          else void navigate(-1);
          return;
        }
        if (!fromList) return;
        e.preventDefault();
        void navigate(-1);
      }}
    >
      &larr; {backTo === undefined ? label : (toolGame?.name ?? 'Back')}
    </Link>
  );
}
