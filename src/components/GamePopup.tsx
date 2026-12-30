import KindTag from './KindTag';
import { Link } from 'react-router';
import type { Game } from '../data/types';
import { useItemFilter } from '../context/useFilter';
import { namesGame, shownKind } from '../utils/subgames';
import { PAGE_HUE, shiftHue } from '../utils/tint';
import { useVersionPager } from '../hooks/useVersionPager';
import { gameAnchor } from '../utils/heroCovers';
import { FROM_LIST } from '../utils/fromList';
import { hasPlayPage, rulebookPath, rulesPathFor } from '../utils/rulebooks';
import { lazy, useState } from 'react';
import CardPopup, { popupHeadButtonClass } from './CardPopup';
import DifficultyMeta from './DifficultyMeta';
import { deckIconEdge, pageArt } from '../data/deckIcons';
import PopupPager, { VersionDots } from './PopupPager';
import CardEditButton from './CardEditButton';
import { fromGame } from '../utils/editTarget';
import { ArrowRightIcon } from './TimerIcons';
import { useAuth } from '../context/useAuth';
import LazySheet from './LazySheet';
import { coopOf, playGames } from '../utils/playGames';
import { CalendarPlusIcon } from './PlayLogIcons';
import { must } from '../../shared/must.ts';

// The owner's play sheets load when she first opens one.
const LogPlayFlow = lazy(() => import('./LogPlayFlow'));

interface Props {
  game: Game;
  /** The card's page, to open on: the name of the game inside it that it shows. */
  shown?: Pick<Game, 'name'>;
  onClose: () => void;
}

const playClass =
  'inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-blue-fill text-[14px] font-semibold text-on-fill hover:bg-blue-fill-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue [&_svg]:size-4';

/**
 * A game's pop-up (CardPopup): Play pinned (with rulebook) opens the shown page's book. Inner games matching filters
 * are pages; it opens on the card's. The owner (#627) gets a calendar to log a play (LogPlaySheet).
 */
export default function GamePopup({ game, shown, onClose }: Props) {
  const filter = useItemFilter();
  const pager = useVersionPager(game, shown?.name);
  const { cur, at } = pager;
  const page = pager.shown;
  // Which way the page last turned, for the text's slide.
  const [seen, setSeen] = useState({ at, turn: 0 });
  if (seen.at !== at) setSeen({ at, turn: Math.sign(at - seen.at) });
  const { turn } = seen;
  const art = pageArt(game, cur);
  const pageEdge = game.imgEdge && at > 0 ? shiftHue(game.imgEdge, at * PAGE_HUE) : game.imgEdge;
  const kind = cur && shownKind(cur.name, cur.kind);
  const { admin } = useAuth();
  const [logging, setLogging] = useState(false);
  // "7 Wonders Duel" names itself; "Cities & Knights" gets the game's name first.
  const name =
    cur && cur.kind !== 'card-game' && !namesGame(page.name, game.name) ? `${game.name}: ${page.name}` : page.name;
  return (
    <>
      <CardPopup
        id={`pop-${game.slug}`}
        anchor={gameAnchor(game.slug)}
        name={name}
        img={art}
        imgEdge={art === game.img ? pageEdge : (must(cur).imgEdge ?? deckIconEdge(must(cur).slug))}
        turn={turn}
        artEdit={<CardEditButton name={game.name} target={() => fromGame(game, cur)} large />}
        heroControls={pager.pages > 1 && <PopupPager pager={pager} footDots />}
        action={
          admin && (
            <button
              type="button"
              className={popupHeadButtonClass}
              aria-label={`Log a play of ${name}`}
              aria-haspopup="dialog"
              onClick={() => setLogging(true)}
            >
              <CalendarPlusIcon />
            </button>
          )
        }
        players={page.players}
        dur={page.dur}
        difficulty={<DifficultyMeta item={cur ?? game} bars labelled />}
        tag={kind && <KindTag>{kind}</KindTag>}
        kw={cur?.kw ?? game.kw}
        short={page.short}
        detail={page.detail ?? game.detail}
        awards={cur ? undefined : game.awards}
        foot={
          (pager.pages > 1 || hasPlayPage(game)) && (
            <>
              <VersionDots pager={pager} plain />
              {hasPlayPage(game) && (
                <Link
                  className={playClass}
                  to={cur?.rules ? rulebookPath(game.slug, cur.slug) : rulesPathFor(game, filter)}
                  state={FROM_LIST}
                  aria-label={`Play ${game.name}`}
                >
                  Play <ArrowRightIcon />
                </Link>
              )}
            </>
          )
        }
        onClose={onClose}
      />
      {logging && (
        <LazySheet title="Log a play" onClose={() => setLogging(false)}>
          <LogPlayFlow
            // The page it's turned to, or on a box of games' own page, which of the games inside it.
            games={cur ? [{ gameId: game.slug, part: cur.slug, name, img: art, ...coopOf(game) }] : playGames([game])}
            onClose={() => setLogging(false)}
          />
        </LazySheet>
      )}
    </>
  );
}
