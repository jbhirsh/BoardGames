import { Link, useLocation, useNavigate, type Location } from 'react-router';
import { backToPage, cameFromDeck, cameFromList } from '../utils/fromList';
import { useGames } from '../context/useGames';
import { findGame } from '../utils/subPages';
import { tapTargetClass } from './sharedClasses';

/**
 * "← The Game Room" on every sub-page (always the parent's name). Reached from the list (a link
 * there carries FROM_LIST), a plain click goes back in history, so the
 * filters (in the URL) and the scroll position (ScrollRestoration) come
 * back with it; the installed app has no browser Back to do that. Reached
 * any other way (a deep link, a fresh launch, the score page from a rules
 * page) it goes to the home page. It stays a real link to "/" either way,
 * so a middle or modified click opens a fresh home page and copying the
 * link works. A tool page a game's rules page opened (who starts, the timer,
 * the score pad) goes back to that page and just says Back. A game inside the
 * Card Deck goes back to the deck instead (`to`, `label`): back in history when
 * the overview opened it, else a plain link to the deck whose own Back goes home.
 */

/** A game's tool opened any other way (a card, a link, a reload) still goes back to the game's own page. */
function toolGamePage(pathname: string): string | undefined {
  const slug = /^\/(?:score|first|timer)\/([^/]+)/.exec(pathname)?.[1];
  return slug === undefined ? undefined : `/rules/${slug}`;
}

export default function BackLink({ to = '/', label = 'The Game Room' }: { to?: string; label?: string }) {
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
      className={`back-link mb-6 inline-flex items-center gap-1 text-[14px] font-medium text-blue [transition:opacity_0.15s] hover:opacity-70 ${tapTargetClass}`}
      onClick={(e) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        if (to !== '/') {
          // A deck game opened from the deck's overview goes back in history, so the overview's own Back still lands on the list rather than on this game.
          if (cameFromDeck(location.state) && location.key !== 'default') {
            e.preventDefault();
            navigate(-1);
          }
          return;
        }
        if (backTo !== undefined) {
          // Opened by a click on the rules page, the entry before is that page; a reload or a deep link has no such entry.
          e.preventDefault();
          if (location.key === 'default') navigate(backTo);
          else navigate(-1);
          return;
        }
        if (!fromList) return;
        e.preventDefault();
        navigate(-1);
      }}
    >
      &larr; {backTo === undefined ? label : (toolGame?.name ?? 'Back')}
    </Link>
  );
}
