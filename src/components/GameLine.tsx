import { pageArt } from '../data/deckIcons';
import { memo } from 'react';
import CardEditButton from './CardEditButton';
import { fromGame } from '../utils/editTarget';
import type { Game } from '../data/types';
import { gameAnchor } from '../utils/heroCovers';
import ArrivingPill from './ArrivingPill';
import PhoneLine from './PhoneLine';
import LineMeta from './LineMeta';
import DifficultyMeta from './DifficultyMeta';
import KeywordRow from './KeywordRow';
import GamePopup from './GamePopup';
import PlayLink from './PlayLink';
import ArtPager from './ArtPager';
import { useVersionPager } from '../hooks/useVersionPager';
import { hasPlayPage } from '../utils/rulebooks';

interface Props {
  game: Game;
  /** Its pop-up is open. */
  isOpen: boolean;
  /** Called with the game's name, so one callback serves every line. */
  onToggle: (name: string) => void;
}

/**
 * A collection game on a phone's list: its art with the honours' mark, its
 * name, players, time and difficulty (LineMeta) and a line of tiny keyword
 * pills. A tap opens its pop-up (GamePopup), which shows the rest; Play
 * (a game with a rulebook) is the small arrow at the right. Memoized: a filter change that leaves this game as it was
 * doesn't redraw it.
 */
export default memo(GameLine);

function GameLine({ game, isOpen, onToggle }: Props) {
  const close = () => onToggle(game.name);
  const pager = useVersionPager(game);
  const { shown, cur } = pager;
  return (
    <PhoneLine
      id={gameAnchor(game.slug)}
      img={pageArt(game, cur)}
      edit={<CardEditButton name={game.name} target={() => fromGame(game, cur)} />}
      artOverlay={<ArtPager pager={pager} />}
      name={shown.name}
      headingLevel={3}
      badge={game.arriving !== undefined && <ArrivingPill corner name={game.name} arriving={game.arriving} />}
      meta={
        <LineMeta players={shown.players} dur={shown.dur} difficulty={<DifficultyMeta item={cur ?? game} bars />} />
      }
      awards={game.awards}
      // The line runs 44px under the Play arrow, which sits above it, so one more pill fits at 375px (a short column from 600px takes that room).
      tags={<KeywordRow tiny keywords={cur?.kw ?? game.kw} className="mt-1.5 -mr-11 min-[600px]:mr-0" />}
      short={shown.short}
      action={hasPlayPage(game) && <PlayLink game={game} />}
      isOpen={isOpen}
      onToggle={close}
    >
      {isOpen && <GamePopup game={game} shown={shown} onClose={close} />}
    </PhoneLine>
  );
}
