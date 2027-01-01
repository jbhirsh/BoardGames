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
import { useState } from 'react';
import { must } from '../../shared/must.ts';
import CardPopup from './CardPopup';
import DifficultyMeta from './DifficultyMeta';
import { deckIconEdge, pageArt } from '../data/deckIcons';
import PopupPager, { VersionDots } from './PopupPager';
import CardEditButton from './CardEditButton';
import { fromGame } from '../utils/editTarget';
import { ArrowRightIcon } from './TimerIcons';
import { HistoryIcon } from './PlayLogIcons';
import { usePollVote } from '../context/pollContext';
import { reopenOnBack } from '../client/popupReopen';

interface Props {
  game: Game;
  /** The card's page, to open on: the name of the game inside it that it shows. */
  shown?: Pick<Game, 'name'>;
  onClose: () => void;
}

const playClass =
  'inline-flex h-11 flex-2 items-center justify-center gap-2 rounded-full bg-blue-fill text-[14px] font-semibold text-on-fill hover:bg-blue-fill-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue [&_svg]:size-4';

const historyClass =
  'inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full border border-border px-5 text-[14px] font-semibold text-text hover:bg-bg2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue [&_svg]:size-4';

/**
 * A game's pop-up (CardPopup). History is pinned, to the game's logged plays, but not on a poll. So is Play with a
 * rulebook, opening the shown page's book. Inner games matching filters are pages; it opens on the card's.
 */
export default function GamePopup({ game, shown, onClose }: Props) {
  const filter = useItemFilter();
  // A poll offers Play and no History.
  const onPoll = usePollVote() !== null;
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
        players={page.players}
        dur={page.dur}
        difficulty={<DifficultyMeta item={cur ?? game} bars labelled />}
        tag={kind && <KindTag>{kind}</KindTag>}
        kw={cur?.kw ?? game.kw}
        short={page.short}
        detail={page.detail ?? game.detail}
        awards={cur ? undefined : game.awards}
        foot={
          <>
            <VersionDots pager={pager} plain />
            <div className="flex gap-3 empty:hidden">
              {!onPoll && (
                <Link
                  className={historyClass}
                  to={`/plays?game=${encodeURIComponent(game.slug)}`}
                  state={FROM_LIST}
                  aria-label={`History of ${name}`}
                  onClick={() => reopenOnBack({ anchor: gameAnchor(game.slug), name: game.name })}
                >
                  <HistoryIcon />
                  History
                </Link>
              )}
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
            </div>
          </>
        }
        onClose={onClose}
      />
    </>
  );
}
