import KindTag from './KindTag';
import { Link } from 'react-router';
import type { Game } from '../data/types';
import { useItemFilter } from '../context/useFilter';
import { namesGame, shownKind } from '../utils/subgames';
import { PAGE_HUE, shiftHue } from '../utils/tint';
import { useVersionPager } from '../hooks/useVersionPager';
import { FROM_LIST } from '../utils/fromList';
import { hasPlayPage, rulebookPath, rulesPathFor } from '../utils/rulebooks';
import { useState } from 'react';
import CardPopup, { popupHeadButtonClass } from './CardPopup';
import DifficultyMeta from './DifficultyMeta';
import { deckIconEdge, pageArt } from '../data/deckIcons';
import PopupPager, { VersionDots } from './PopupPager';
import CardEditButton from './CardEditButton';
import { fromGame } from '../utils/editTarget';
import { ArrowRightIcon } from './TimerIcons';
import { useAuth } from '../context/useAuth';
import { useLastPlay } from '../hooks/useLastPlay';
import { lastPlayed, playsCount } from '../utils/playLog';
import { localDay } from '../utils/playQueue';
import LogPlayFlow from './LogPlayFlow';
import { playGames } from '../utils/playGames';
import { ArrowRightSmallIcon, CalendarLineIcon, CalendarPlusIcon } from './PlayLogIcons';

interface Props {
  game: Game;
  /** The card's page, to open on: the name of the game inside it that it shows. */
  shown?: Pick<Game, 'name'>;
  onClose: () => void;
}

const playClass =
  'inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-blue-fill text-[14px] font-semibold text-on-fill hover:bg-blue-fill-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue [&_svg]:size-4';

/**
 * A collection game's pop-up (CardPopup): what a card, a row or a line
 * opens. Play is pinned at the bottom for a game with a rulebook, and opens the rulebook of the page the pop-up is turned to. The games
 * inside it that fit the filters are its pages: dots and arrows over the
 * hero turn to them, the hero's colour, the name, the facts and the line
 * turning with the page.
 * It opens on the page its card was on.
 *
 * For the owner (#627) a calendar beside the ✕ logs a play of the page it's
 * turned to (LogPlaySheet), and a line under the keywords says when the
 * game was last played and how often, and opens her log on its plays: the
 * way to the log, as nothing on the collection leads there.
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
  const last = useLastPlay(admin ? game.slug : null);
  const [logging, setLogging] = useState(false);
  // A version named for its game already says so ("7 Wonders Duel"); one that doesn't ("Cities & Knights") is led by the game's name.
  const name =
    cur && cur.kind !== 'card-game' && !namesGame(page.name, game.name) ? `${game.name}: ${page.name}` : page.name;
  return (
    <>
      <CardPopup
        id={`pop-${game.slug}`}
        name={name}
        img={art}
        imgEdge={art === game.img ? pageEdge : (cur!.imgEdge ?? deckIconEdge(cur!.slug))}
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
        heroLine={
          last && (
            <Link
              className="-my-2.5 flex min-h-11 items-center gap-1.5 text-[14px] text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
              to={`/plays?game=${encodeURIComponent(game.slug)}`}
              state={FROM_LIST}
            >
              <CalendarLineIcon className="size-3.5 text-text2" />
              <span className="min-w-0 flex-1">
                {`Played ${lastPlayed(last.playedOn, localDay(new Date()))} · ${playsCount(last.count)}`}
              </span>
              <ArrowRightSmallIcon className="size-4 text-text2" />
            </Link>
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
        <LogPlayFlow
          // The page it's turned to, or on a box of games' own page, which of the games inside it.
          games={cur ? [{ gameId: game.slug, part: cur.slug, name, img: art }] : playGames([game])}
          onClose={() => setLogging(false)}
        />
      )}
    </>
  );
}
