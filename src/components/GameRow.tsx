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

interface Props {
  game: Game;
  /** Its pop-up is open. */
  isOpen: boolean;
  /**
   * Called with the game's name, so the list can pass one callback to every
   * row and a row it leaves alone isn't redrawn for a new one.
   */
  onToggle: (name: string) => void;
}

/**
 * A collection game in the list: its art with the honours' mark, name,
 * players, time, difficulty, one-line pitch and tiny keyword pills, and the
 * small Play at the right. A tap on the row opens its pop-up (GamePopup),
 * which shows the rest. Memoized: a filter change that leaves this game as it
 * was doesn't redraw it.
 */
export default memo(GameRow);

function GameRow({ game, isOpen, onToggle: toggleRow }: Props) {
  const onToggle = () => toggleRow(game.name);
  const pager = useVersionPager(game);
  const { shown, cur } = pager;
  return (
    <>
      <tr
        id={gameAnchor(game.slug)}
        className={`game-row group/row cursor-pointer scroll-mt-[calc(var(--thead-top,91px)+48px)] ${isOpen ? 'open' : ''}`}
        onClick={onToggle}
      >
        <TableRowCells
          name={shown.name}
          img={pageArt(game, cur)}
          artOverlay={<ArtPager pager={pager} />}
          edit={<CardEditButton name={game.name} target={() => fromGame(game, cur)} />}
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
          play={<PlayLink game={game} />}
        />
      </tr>
      {/* Beside the row, not in it: a click in the pop-up would bubble to the row's own. */}
      {isOpen && <GamePopup game={game} shown={shown} onClose={onToggle} />}
    </>
  );
}
