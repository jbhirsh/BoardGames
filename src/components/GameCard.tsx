import { memo } from 'react';
import type { Game } from '../data/types';
import DifficultyMeta from './DifficultyMeta';
import { PlayActions } from './PlayLink';
import GamePopup from './GamePopup';
import CollectionCard from './CollectionCard';
import KindTag from './KindTag';
import { fromGame } from '../utils/editTarget';
import { useVersionPager } from '../hooks/useVersionPager';
import { gameAnchor } from '../utils/heroCovers';
import { pageArt } from '../data/deckIcons';
import { shownKind } from '../utils/subgames';
import { hasPlayPage } from '../utils/rulebooks';
import { usePollVote } from '../context/pollContext';
import { isAddition } from '../utils/isAddition';

interface Props {
  game: Game;
}

/**
 * A collection game's grid card (CollectionCard). Play only with a rulebook, calendar when arriving; on a poll the
 * vote tick instead. Memoized against filter changes.
 */
export default memo(GameCard);

function GameCard({ game }: Props) {
  const vote = usePollVote();
  const pager = useVersionPager(game);
  const { cur, shown } = pager;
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
      editTarget={isAddition(game) ? undefined : () => fromGame(game, cur)}
      short={shown.short}
      actions={vote ? vote(game.slug, true) : hasPlayPage(game) && <PlayActions game={game} />}
      footerActions={vote !== null}
      // A friend's added game has no keywords, so its sticker leaves less room above the card's contents than below.
      rootProps={
        vote && isAddition(game) && game.awards?.length
          ? {
              'data-lint-ok':
                'padded: Jess 2026-12-25 chose "Keep it there" for the awards sticker overlapping a game night card corner',
            }
          : undefined
      }
      popup={isAddition(game) ? undefined : (close) => <GamePopup game={game} shown={shown} onClose={close} />}
    />
  );
}
