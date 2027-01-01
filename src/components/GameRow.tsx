import { pageArt } from '../data/deckIcons';
import { difficultyOf } from '../utils/difficulty';
import { memo } from 'react';
import CardEditButton from './CardEditButton';
import { fromGame } from '../utils/editTarget';
import type { Game } from '../data/types';
import TableRowCells from './TableRowCells';
import GamePopup from './GamePopup';
import ArtPager from './ArtPager';
import { useVersionPager } from '../hooks/useVersionPager';
import { gameAnchor } from '../utils/heroCovers';
import PlayLink from './PlayLink';
import { glidingRowClass } from './sharedClasses';
import { usePollVote } from '../context/pollContext';
import { isAddition } from '../utils/isAddition';

interface Props {
  game: Game;
  /** Its pop-up is open. */
  isOpen: boolean;
  /**
   * Given the name, so one callback serves every row, keeping memoized rows
   * still.
   */
  onToggle: (name: string, anchor: string) => void;
}

/**
 * A collection list row: art, facts, pitch, keywords, Play; tap opens
 * GamePopup. Memoized.
 */
export default memo(GameRow);

function GameRow({ game, isOpen, onToggle: toggleRow }: Props) {
  const onToggle = () => toggleRow(game.name, gameAnchor(game.slug));
  const vote = usePollVote();
  const pager = useVersionPager(game);
  const { shown, cur } = pager;
  return (
    <>
      <tr
        id={gameAnchor(game.slug)}
        className={`game-row group/row cursor-pointer scroll-mt-[calc(var(--thead-top,91px)+48px)] ${glidingRowClass} ${isOpen ? 'open' : ''}`}
        onClick={onToggle}
      >
        <TableRowCells
          name={shown.name}
          img={pageArt(game, cur)}
          artOverlay={<ArtPager pager={pager} />}
          paged={pager.pages > 1}
          edit={!isAddition(game) && <CardEditButton name={game.name} target={() => fromGame(game, cur)} />}
          players={shown.players}
          dur={shown.dur}
          mins={shown.mins}
          short={shown.short}
          kw={cur?.kw ?? game.kw}
          awards={game.awards}
          difficulty={cur ? (difficultyOf(cur) === null ? null : cur) : game}
          arriving={game.arriving}
          isOpen={isOpen}
          onToggle={onToggle}
          play={vote ? vote(game.slug) : <PlayLink game={game} />}
        />
      </tr>
      {/* Beside the row, not in it: a click in the pop-up would bubble to the row's own. */}
      {isOpen && !isAddition(game) && <GamePopup game={game} shown={shown} onClose={onToggle} />}
    </>
  );
}
