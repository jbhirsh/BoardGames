import { memo } from 'react';
import type { Game } from '../data/types';
import DifficultyMeta from './DifficultyMeta';
import PlayLink from './PlayLink';
import GamePopup from './GamePopup';
import CollectionCard from './CollectionCard';
import KindTag from './KindTag';
import { fromGame } from '../utils/editTarget';
import { useVersionPager } from '../hooks/useVersionPager';
import { gameAnchor } from '../utils/heroCovers';
import ArrivingPill from './ArrivingPill';
import { pageArt } from '../data/deckIcons';
import { shownKind } from '../utils/subgames';
import { hasPlayPage } from '../utils/rulebooks';

interface Props {
  game: Game;
}

/**
 * A collection game in the grid: CollectionCard with this game's data (the wishlist's card is the same one). Its
 * picture is on the left with the trophy on its top-left corner, and a tap on the card opens its pop-up
 * (GamePopup). Under the description, at the right, is the small Play arrow, only for a game with a rulebook or on its
 * way (its calendar on the arrow's corner). Memoized: a filter change that leaves this game as it was doesn't
 * redraw it.
 */
export default memo(GameCard);

function GameCard({ game }: Props) {
  const pager = useVersionPager(game);
  const { cur, shown } = pager;
  const onItsWay = game.arriving !== undefined;
  const kind = cur && shownKind(cur.name, cur.kind);
  return (
    <CollectionCard
      anchor={gameAnchor(game.slug)}
      name={shown.name}
      tag={kind ? <KindTag>{kind}</KindTag> : undefined}
      players={shown.players}
      dur={shown.dur}
      difficulty={<DifficultyMeta item={cur ?? game} bars />}
      keywords={cur?.kw ?? game.kw}
      art={pageArt(game, cur)}
      awards={cur ? undefined : game.awards}
      pager={pager}
      editTarget={() => fromGame(game, cur)}
      short={shown.short}
      actions={
        hasPlayPage(game) && (
          // The calendar of a game on its way sits on its Play arrow's top right corner, or stands alone without one.
          <span className="relative inline-flex">
            <PlayLink game={game} />
            {onItsWay && <ArrivingPill corner name={game.name} arriving={game.arriving!} />}
          </span>
        )
      }
      popup={(close) => <GamePopup game={game} shown={shown} onClose={close} />}
    />
  );
}
